import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../src/App';
import { fakeApi, person, renderAt } from './helpers';

const user = (id: string, email: string, name: string, role: string, disabledAt: string | null = null) => ({
  id,
  email,
  name,
  role,
  createdAt: new Date().toISOString(),
  disabledAt,
});

const invitation = (id: string, email: string, role: string, extra: Record<string, unknown> = {}) => ({
  id,
  email,
  name: '',
  role,
  invitedBy: 'usr_1',
  createdAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
  acceptedAt: null,
  revokedAt: null,
  ...extra,
});

const entry = (id: string, action: string, actorName: string, details: Record<string, unknown> = {}) => ({
  id,
  actorKind: 'user',
  actorId: 'usr_1',
  actorName,
  action,
  targetKind: action.split('.')[0],
  targetId: 'x_' + id,
  details: JSON.stringify(details),
  ip: '127.0.0.1',
  createdAt: new Date().toISOString(),
});

const dialerDefaults = () => ({
  scheduleEnabled: false,
  campaigns: [] as string[],
  minTalkSeconds: 20,
  dailyLimit: 200,
  batchLimit: 50,
  pollIntervalSeconds: 300,
  phoneDigits: 4,
  writebackEnabled: false,
});

const dialerStatus = (extra: Record<string, unknown> = {}) => ({
  databaseConfigured: true,
  scheduleEnabled: false,
  cursor: '2026-10-02 10:56:04',
  importedToday: 3,
  dailyLimit: 200,
  campaigns: [],
  minTalkSeconds: 20,
  writebackEnabled: false,
  archiveEnabled: true,
  version: '0.4.0',
  lastRunAt: null,
  lastRunSummary: '',
  ...extra,
});

const quiet = {
  Me: () => ({ me: person }),
  Users: () => ({ users: [user('usr_1', 'a@example.test', 'Asha', 'admin')] }),
  Invitations: () => ({ invitations: [] }),
  ApiKeys: () => ({ apiKeys: [] }),
  Settings: () => ({
    settings: { autoTranscribe: true, dialer: dialerDefaults(), insights: { model: '' } },
  }),
  DialerStatus: () => ({ dialerStatus: dialerStatus() }),
  DialerCampaigns: () => ({ dialerCampaigns: [] }),
  SystemStatus: () => ({
    systemStatus: { version: '0.11.0', checkedAt: new Date().toISOString(), services: [] },
  }),
  Engines: () => ({
    engines: [{ registryId: 'whisper-turbo', engine: 'faster-whisper', available: true, isDefault: true }],
  }),
  AuditPage: () => ({ auditPage: { items: [], total: 0, offset: 0, limit: 50 } }),
  SpeechModels: () => ({ speechModels: [] }),
  GoldSet: () => ({ goldSet: { items: [], audioSeconds: 0 } }),
  Evaluations: () => ({ evaluations: [] }),
  TrainingStats: () => ({
    trainingStats: {
      examples: 0,
      scriptExamples: 0,
      romanExamples: 0,
      recordings: 0,
      audioSeconds: 0,
      lastExampleAt: null,
    },
  }),
};

const rates = (wer: number) => ({ werScript: wer, cerScript: wer / 2, werRoman: wer, cerRoman: wer / 2 });
const speechModel = (id: string, isDefault: boolean, latest: number | null = null) => ({
  id,
  registryId: `faster-whisper/${id}`,
  engine: 'faster-whisper',
  name: id,
  description: '',
  languages: [],
  artifactUri: '',
  baseModelId: '',
  status: 'available',
  isDefault,
  latestEvaluationId: latest === null ? null : 'evl_' + id,
  latestScores: latest === null ? null : rates(latest),
  createdAt: new Date().toISOString(),
});

describe('the admin app', () => {
  it('shows people with their roles, and changes a role', async () => {
    const people = [
      user('usr_1', 'a@example.test', 'Asha', 'admin'),
      user('usr_2', 'v@example.test', 'Vee', 'viewer'),
      user('usr_3', 'd@example.test', 'Dev', 'member', new Date().toISOString()),
    ];
    const { client, calls } = fakeApi({
      ...quiet,
      Users: () => ({ users: people }),
      SetUserRole: (v) => {
        const found = people.find((p) => p.id === v.userId)!;
        found.role = v.role as string;
        return { setUserRole: found };
      },
      EnableUser: (v) => {
        const found = people.find((p) => p.id === v.userId)!;
        found.disabledAt = null;
        return { enableUser: found };
      },
    });
    renderAt('/admin', <App />, client);
    expect(await screen.findByRole('heading', { name: 'People' })).toBeInTheDocument();
    expect(await screen.findByText('3 people')).toBeInTheDocument();
    const rows = screen.getAllByRole('row').slice(1);
    expect(within(rows[0]!).getByText('(you)')).toBeInTheDocument();
    expect(within(rows[0]!).getByLabelText('Role of Asha')).toBeDisabled(); // not your own role
    expect(within(rows[0]!).queryByRole('button', { name: 'Disable' })).not.toBeInTheDocument();

    const u = userEvent.setup();
    await u.selectOptions(within(rows[1]!).getByLabelText('Role of Vee'), 'member');
    await waitFor(() =>
      expect(calls.find((c) => c.name === 'SetUserRole')?.variables).toEqual({
        userId: 'usr_2',
        role: 'member',
      }),
    );
    await waitFor(() => expect(within(rows[1]!).getByLabelText('Role of Vee')).toHaveValue('member'));

    await u.click(within(rows[2]!).getByRole('button', { name: 'Enable' }));
    await waitFor(() => expect(calls.some((c) => c.name === 'EnableUser')).toBe(true));
    await waitFor(() =>
      expect(within(rows[2]!).getByRole('button', { name: 'Disable' })).toBeInTheDocument(),
    );
  });

  it('invites a person and shows the link to pass on', async () => {
    const sent: Record<string, unknown>[] = [];
    const { client } = fakeApi({
      ...quiet,
      Invitations: () => ({ invitations: sent }),
      InviteUser: (v) => {
        const input = v.input as { email: string; role: string; name: string | null };
        const made = invitation('inv_1', input.email, input.role);
        sent.push(made);
        return { inviteUser: { invitation: made, link: 'http://localhost:8080/invite/t0k', sent: false } };
      },
      RevokeInvitation: () => {
        sent[0]!.revokedAt = new Date().toISOString();
        return { revokeInvitation: true };
      },
    });
    renderAt('/admin', <App />, client);
    const form = await screen.findByRole('form', { name: 'Invite' });
    const u = userEvent.setup();
    await u.type(within(form).getByLabelText('Email'), 'new@example.test');
    await u.selectOptions(within(form).getByLabelText('Role'), 'viewer');
    await u.click(within(form).getByRole('button', { name: 'Invite' }));
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Mail is not set up: pass this link to new@example.test yourself.');
    expect(status).toHaveTextContent('http://localhost:8080/invite/t0k');

    const list = screen.getByRole('list', { name: 'Invitations sent' });
    expect(await within(list).findByText('new@example.test')).toBeInTheDocument();
    expect(within(list).getByText('Open')).toBeInTheDocument();
    await u.click(within(list).getByRole('button', { name: 'Revoke' }));
    expect(await within(list).findByText('Revoked')).toBeInTheDocument();
  });

  it('makes an API key, shows it once, and lists the audit log by kind', async () => {
    const { client } = fakeApi({
      ...quiet,
      CreateApiKey: () => ({ createApiKey: { id: 'key_1', key: 'lk_secret' } }),
      ApiKeys: () => ({
        apiKeys: [{ id: 'key_1', name: 'dialer', createdAt: 't', lastUsedAt: null, revokedAt: null }],
      }),
      // likho-api filters on the server: the kind is a prefix of the action.
      AuditPage: (v) => {
        const filter = v.filter as { actionPrefix?: string };
        const items = [
          entry('aud_3', 'recording.deleted', 'Asha', { originalName: 'call.mp3' }),
          entry('aud_2', 'user.invited', 'Asha', { email: 'v@example.test', role: 'viewer' }),
          entry('aud_1', 'api_key.created', 'Asha', { name: 'dialer' }),
        ].filter((e) => !filter.actionPrefix || e.action.startsWith(filter.actionPrefix));
        return { auditPage: { items, total: items.length, offset: 0, limit: 50 } };
      },
    });
    renderAt('/admin', <App />, client);
    const u = userEvent.setup();
    const keys = await screen.findByRole('form', { name: 'Make a key' });
    await u.type(within(keys).getByLabelText('Name of the new key'), 'dialer');
    await u.click(within(keys).getByRole('button', { name: 'Make a key' }));
    expect(await screen.findByText('lk_secret')).toBeInTheDocument();

    const changes = await screen.findByRole('list', { name: 'Changes' });
    await waitFor(() => expect(within(changes).getAllByRole('listitem')).toHaveLength(3));
    expect(within(changes).getAllByRole('listitem')[0]).toHaveTextContent('Asha recording deleted');
    expect(within(changes).getAllByRole('listitem')[0]).toHaveTextContent('originalName: call.mp3');
    await u.click(screen.getByRole('button', { name: 'People' }));
    await waitFor(() => expect(within(changes).getAllByRole('listitem')).toHaveLength(1));
    expect(within(changes).getByRole('listitem')).toHaveTextContent('user invited');
  });

  it('pages the audit log on the server: search, exact action, dates and pages', async () => {
    const all = Array.from({ length: 120 }, (_, i) =>
      entry(`aud_${120 - i}`, i % 2 ? 'user.invited' : 'recording.deleted', 'Asha', { n: 120 - i }),
    );
    const { client, calls } = fakeApi({
      ...quiet,
      AuditPage: (v) => {
        const { filter, offset, limit } = v as {
          filter: { query?: string; action?: string; since?: string };
          offset: number;
          limit: number;
        };
        const found = all.filter(
          (e) =>
            (!filter.query || e.action.includes(filter.query)) &&
            (!filter.action || e.action === filter.action),
        );
        return {
          auditPage: { items: found.slice(offset, offset + limit), total: found.length, offset, limit },
        };
      },
    });
    renderAt('/admin', <App />, client);
    const u = userEvent.setup();
    const pages = await screen.findByRole('navigation', { name: 'Pages of the audit log' });
    expect(await within(pages).findByText('1–50 of 120')).toBeInTheDocument();
    expect(within(pages).getByText('Page 1 of 3')).toBeInTheDocument();
    const changes = screen.getByRole('list', { name: 'Changes' });
    expect(within(changes).getAllByRole('listitem')).toHaveLength(50);

    await u.click(within(pages).getByRole('button', { name: 'Next page' }));
    expect(await within(pages).findByText('51–100 of 120')).toBeInTheDocument();
    await u.click(within(pages).getByRole('button', { name: 'Next page' }));
    expect(await within(pages).findByText('101–120 of 120')).toBeInTheDocument();
    expect(within(pages).getByRole('button', { name: 'Next page' })).toBeDisabled();

    // A search goes back to the first page.
    await u.type(screen.getByRole('searchbox', { name: 'Search the audit log' }), 'invited');
    expect(await within(pages).findByText('1–50 of 60')).toBeInTheDocument();

    await u.type(screen.getByLabelText('From date'), '2026-12-01');
    await u.type(screen.getByLabelText('To date'), '2026-12-05');
    await waitFor(() => {
      const last = calls.filter((c) => c.name === 'AuditPage').at(-1)!.variables as {
        filter: { query: string; since: string; until: string };
        offset: number;
      };
      expect(last.filter.query).toBe('invited');
      expect(new Date(last.filter.since).getDate()).toBe(1);
      // "To" counts the whole day: up to the start of the next one.
      expect(new Date(last.filter.until).getDate()).toBe(6);
      expect(last.offset).toBe(0);
    });

    await u.type(screen.getByPlaceholderText('e.g. recording.deleted'), 'job.cancelled');
    expect(await within(changes).findByText('No change matches.')).toBeInTheDocument();
  });

  it('tells a member there is nothing here for them', async () => {
    const { client } = fakeApi({ ...quiet, Me: () => ({ me: { ...person, role: 'member' } }) });
    renderAt('/admin', <App />, client);
    expect(await screen.findByRole('alert')).toHaveTextContent('Only an admin can see this page.');
    expect(screen.queryByRole('heading', { name: 'People' })).not.toBeInTheDocument();
  });
});

describe('the dialer and the system', () => {
  it('lists the dialer’s campaigns to choose from, and saves the schedule, the campaigns and the limits', async () => {
    let dialer = dialerDefaults();
    const { client, calls } = fakeApi({
      ...quiet,
      Settings: () => ({ settings: { autoTranscribe: true, dialer, insights: { model: '' } } }),
      DialerStatus: () => ({
        dialerStatus: dialerStatus({
          lastRunAt: new Date().toISOString(),
          lastRunSummary: 'seen 50, taken 4',
        }),
      }),
      DialerCampaigns: () => ({
        dialerCampaigns: [
          { name: 'Sales', calls: 900, connected: 700, interactions: 880, talkSeconds: 90000 },
          { name: 'Support', calls: 300, connected: 120, interactions: 300, talkSeconds: 9000 },
        ],
      }),
      UpdateSettings: (v) => {
        dialer = { ...dialer, ...(v.input as { dialer: typeof dialer }).dialer };
        return { updateSettings: { autoTranscribe: true, dialer, insights: { model: '' } } };
      },
    });
    renderAt('/admin', <App />, client);
    const now = await screen.findByLabelText('The connector now');
    await waitFor(() => expect(now).toHaveTextContent('0.4.0, schedule off'));
    expect(now).toHaveTextContent('3 of 200 calls');
    expect(now).toHaveTextContent('seen 50, taken 4');

    const form = await screen.findByRole('form', { name: 'Dialer settings' });
    const group = within(form).getByRole('group', { name: 'Campaigns to choose from' });
    await waitFor(() => expect(within(group).getByText('Sales')).toBeInTheDocument());
    expect(within(group).getByText('700/900')).toBeInTheDocument();
    const save = within(form).getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled(); // nothing changed yet

    const u = userEvent.setup();
    await u.click(within(form).getByLabelText(/Fetch new calls by themselves/));
    await u.click(within(group).getByLabelText(/Sales/));
    const limit = within(form).getByLabelText(/Calls a day/);
    await u.clear(limit);
    await u.type(limit, '500');
    await u.click(save);
    await waitFor(() => expect(calls.some((c) => c.name === 'UpdateSettings')).toBe(true));
    expect(calls.find((c) => c.name === 'UpdateSettings')!.variables).toEqual({
      input: {
        dialer: { ...dialerDefaults(), scheduleEnabled: true, campaigns: ['Sales'], dailyLimit: 500 },
      },
    });
    expect(await within(form).findByRole('status')).toHaveTextContent('Saved');
  });

  it('shows whether every service answers', async () => {
    const { client } = fakeApi({
      ...quiet,
      SystemStatus: () => ({
        systemStatus: {
          version: '0.11.0',
          checkedAt: new Date().toISOString(),
          services: [
            { name: 'likho-media', address: 'localhost:5010', ok: true, detail: 'answers', latencyMs: 4 },
            {
              name: 'likho-connector-ameyo',
              address: 'localhost:5060',
              ok: false,
              detail: 'no answer within 3 s',
              latencyMs: 3000,
            },
          ],
        },
      }),
    });
    renderAt('/admin', <App />, client);
    const table = await screen.findByRole('table', { name: 'Services' });
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(3));
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent('likho-media');
    expect(rows[0]).toHaveTextContent('answering');
    expect(rows[1]).toHaveTextContent('not answering');
    expect(rows[1]).toHaveTextContent('no answer within 3 s');
    expect(screen.getByText(/1 not answering/)).toBeInTheDocument();
  });

  it('shows the speech models with their scores, evaluates one on the gold set and makes it the default', async () => {
    let models = [speechModel('turbo', true, 0.21), speechModel('large-v3', false)];
    const gold = [
      {
        recordingId: 'rec_1',
        transcriptId: 'trn_1',
        transcriptVersion: 3,
        language: 'hi',
        audioSeconds: 600,
        lines: 40,
        addedBy: 'usr_1',
        addedAt: new Date().toISOString(),
      },
    ];
    const { client, calls } = fakeApi({
      ...quiet,
      SpeechModels: () => ({ speechModels: models }),
      GoldSet: () => ({ goldSet: { items: gold, audioSeconds: 600 } }),
      StartEvaluation: (v) => ({
        startEvaluation: {
          id: 'evl_2',
          modelId: v.modelId,
          registryId: 'faster-whisper/large-v3',
          status: 'queued',
          scores: rates(0),
          itemsTotal: 1,
          itemsDone: 0,
          audioSeconds: 0,
          realtimeFactor: 0,
          error: '',
          startedBy: 'usr_1',
          createdAt: new Date().toISOString(),
          finishedAt: null,
        },
      }),
      SetDefaultSpeechModel: (v) => {
        models = models.map((m) => ({ ...m, isDefault: m.id === v.id }));
        return { setDefaultSpeechModel: models.find((m) => m.id === v.id) };
      },
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderAt('/admin', <App />, client);

    const section = await screen.findByRole('region', { name: 'Speech models' });
    const table = within(section).getAllByRole('table')[0]!;
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(3));
    const [turbo, large] = within(table).getAllByRole('row').slice(1);
    expect(turbo).toHaveTextContent('faster-whisper/turbo');
    expect(turbo).toHaveTextContent('default');
    expect(turbo).toHaveTextContent('21.0%');
    expect(large).toHaveTextContent('not evaluated');
    expect(within(section).getByText(/1 call, 10 min of audio/)).toBeInTheDocument();

    await userEvent.click(within(large!).getByRole('button', { name: 'Evaluate' }));
    await waitFor(() =>
      expect(calls.some((c) => c.name === 'StartEvaluation' && c.variables.modelId === 'large-v3')).toBe(
        true,
      ),
    );

    await userEvent.click(within(large!).getByRole('button', { name: 'Make default' }));
    await waitFor(() =>
      expect(calls.some((c) => c.name === 'SetDefaultSpeechModel' && c.variables.id === 'large-v3')).toBe(
        true,
      ),
    );
    await waitFor(() => expect(within(table).getAllByRole('row')[2]).toHaveTextContent('default'));
  });

  it('shows the AI models, marks the one in use, and switches the summaries to another', async () => {
    let model = '';
    const { client, calls } = fakeApi({
      ...quiet,
      Settings: () => ({
        settings: { autoTranscribe: true, dialer: dialerDefaults(), insights: { model } },
      }),
      UpdateSettings: (v) => {
        model = (v.input as { insights: { model: string } }).insights.model;
        return {
          updateSettings: { autoTranscribe: true, dialer: dialerDefaults(), insights: { model } },
        };
      },
    });
    renderAt('/admin', <App />, client);
    const card = (await screen.findByRole('heading', { name: 'AI models' })).closest('section')!;
    expect(within(card).getByText('Server default').parentElement).toHaveTextContent('in use');
    expect(within(card).getAllByText('sends text')).toHaveLength(3);

    const gpt4o = within(card).getByText('OpenAI GPT-4o').closest('li')!;
    await userEvent.click(within(gpt4o).getByRole('button', { name: 'Use this' }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) => c.name === 'UpdateSettings' && JSON.stringify(c.variables).includes('openai:gpt-4o'),
        ),
      ).toBe(true),
    );
    await waitFor(() => expect(within(gpt4o).getByText('in use')).toBeInTheDocument());
  });

  it('cannot evaluate before the gold set has a call', async () => {
    const { client } = fakeApi({
      ...quiet,
      SpeechModels: () => ({ speechModels: [speechModel('turbo', true)] }),
    });
    renderAt('/admin', <App />, client);
    const section = await screen.findByRole('region', { name: 'Speech models' });
    const evaluate = await within(section).findByRole('button', { name: 'Evaluate' });
    expect(evaluate).toBeDisabled();
    expect(within(section).getByText(/^0 calls, 0 min of audio\. Add calls/)).toBeInTheDocument();
  });
});
