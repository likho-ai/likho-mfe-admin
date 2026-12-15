/**
 * The models that write the call summaries, mood and score: which one is used, and where the
 * call's text goes when it is. The choice is the workspace's; likho-insights reads it for every call.
 */
import { useSettings, useUpdateSettings } from '@likho-ai/web-sdk';

interface Choice {
  value: string;
  name: string;
  note: string;
  /** The call's text is sent to the provider's servers. */
  sendsText: boolean;
}

// Keep in step with INSIGHTS_MODELS in likho-api (src/settings/catalogue.ts).
export const CHOICES: Choice[] = [
  {
    value: '',
    name: 'Server default',
    note: 'What the insights service is set up with (its MODEL_PROVIDER).',
    sendsText: false,
  },
  {
    value: 'local',
    name: 'Local model',
    note: 'Runs on this computer (Ollama). Slow on a CPU, but the text never leaves.',
    sendsText: false,
  },
  {
    value: 'openai:gpt-4o',
    name: 'OpenAI GPT-4o',
    note: 'Best at who said what; fast. Needs an OpenAI key on the server.',
    sendsText: true,
  },
  {
    value: 'openai:gpt-4o-mini',
    name: 'OpenAI GPT-4o mini',
    note: 'Cheaper and faster, but mixes up agent and customer more often.',
    sendsText: true,
  },
  {
    value: 'anthropic',
    name: 'Anthropic Claude',
    note: 'Needs an Anthropic key on the server.',
    sendsText: true,
  },
];

export function AiModels() {
  const settings = useSettings();
  const update = useUpdateSettings();
  // The shell may still serve an older web-sdk whose settings carry no insights: show the default then.
  const current = (settings.data as { insights?: { model?: string } } | undefined)?.insights?.model ?? '';
  const busy = settings.isPending || update.isPending;

  return (
    <section
      className="rounded-card border border-line bg-surface p-6 shadow-card"
      aria-labelledby="ai-models"
    >
      <h2 id="ai-models" className="text-xl font-bold">
        AI models
      </h2>
      <p className="mt-1 text-sm text-ink-2">
        The model that writes each call’s summary, mood and score. A change applies to the next call analysed.
        Models marked “sends text” send the call’s transcript (never the audio) to that company.
      </p>
      {update.error && (
        <p role="alert" className="mt-3 text-sm text-[var(--likho-status-failed-ink)]">
          {update.error.message}
        </p>
      )}
      {settings.isError && (
        <p role="alert" className="mt-3 text-sm text-ink-2">
          The settings could not be read right now.
        </p>
      )}
      <ul className="mt-4 divide-y divide-line">
        {CHOICES.map((choice) => {
          const active = choice.value === current;
          return (
            <li key={choice.value || 'default'} className="flex items-center justify-between gap-4 py-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{choice.name}</span>
                  {active && (
                    <span className="rounded-full bg-[var(--likho-accent)] px-2 py-0.5 text-xs font-medium text-white">
                      in use
                    </span>
                  )}
                  {choice.sendsText && (
                    <span className="rounded-full border border-line px-2 py-0.5 text-xs text-ink-2">
                      sends text
                    </span>
                  )}
                </div>
                <p className="text-sm text-ink-2">{choice.note}</p>
              </div>
              {!active && (
                <button
                  type="button"
                  className="rounded-full border border-line px-4 py-1.5 text-sm font-medium disabled:opacity-50"
                  disabled={busy}
                  onClick={() => update.mutate({ insights: { model: choice.value } })}
                >
                  Use this
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
