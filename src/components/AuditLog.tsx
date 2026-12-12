/**
 * Who changed what, newest first: by kind of change, by words, by exact action and by dates, one
 * numbered page at a time. likho-api's database filters, counts and cuts.
 */
import { Button } from '@likho-ai/ui';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { firstAuditPage, isFiltered, PAGE_SIZES, useAuditPage, type AuditAsk } from '../lib/auditPage';
import { actionWords, detailWords, moment } from '../lib/format';

const KINDS: { key: string; label: string }[] = [
  { key: '', label: 'Everything' },
  { key: 'user.', label: 'People' },
  { key: 'invitation.', label: 'Invitations' },
  { key: 'recording.', label: 'Recordings' },
  { key: 'job.', label: 'Jobs' },
  { key: 'transcript.', label: 'Transcripts' },
  { key: 'glossary.', label: 'Glossary' },
  { key: 'spelling.', label: 'Spellings' },
  { key: 'import.', label: 'Imports' },
  { key: 'api_key.', label: 'API keys' },
  { key: 'settings.', label: 'Settings' },
];

/** How long typing pauses before the search is asked for. */
export const TYPING_PAUSE_MS = 300;

const input =
  'min-h-9 rounded-full border border-line bg-surface px-4 text-sm text-ink focus-visible:outline-accent';

export function AuditLog() {
  const [ask, setAsk] = useState<AuditAsk>(firstAuditPage);
  const [query, setQuery] = useState('');
  const [action, setAction] = useState('');
  const log = useAuditPage(ask);
  const entries = log.data?.items ?? [];
  const total = log.data?.total ?? 0;

  // A change of filter starts from the first page.
  const narrow = (change: Partial<AuditAsk>) => setAsk((now) => ({ ...now, ...change, offset: 0 }));

  // Words are asked for once typing pauses.
  useEffect(() => {
    if (query === ask.query && action === ask.action) return;
    const timer = setTimeout(() => setAsk((now) => ({ ...now, query, action, offset: 0 })), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [query, action, ask.query, ask.action]);

  const pages = Math.max(1, Math.ceil(total / ask.limit));
  const page = Math.floor(ask.offset / ask.limit) + 1;
  const go = (to: number) => setAsk((now) => ({ ...now, offset: (to - 1) * now.limit }));

  return (
    <section className="rounded-card border border-line bg-surface p-6 shadow-card" aria-labelledby="audit">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="audit" className="text-xl font-bold">
          Audit log
        </h2>
        <p className="text-sm text-ink-3">Every change, with who made it.</p>
      </div>

      <div role="group" aria-label="Kind of change" className="mt-4 flex flex-wrap gap-1">
        {KINDS.map((option) => (
          <button
            key={option.key}
            type="button"
            aria-pressed={ask.kind === option.key}
            onClick={() => narrow({ kind: option.key })}
            className={`min-h-9 rounded-full px-3 text-sm font-medium ${
              ask.kind === option.key ? 'bg-surface-2 text-ink' : 'text-ink-2 hover:bg-surface-2'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div
        className="mt-3 grid gap-2 sm:grid-cols-[1fr_14rem_auto_auto]"
        role="search"
        aria-label="Search the audit log"
      >
        <label className="relative">
          <span className="sr-only">Search the audit log</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 left-3 size-4 text-ink-3"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Who, what, a name, an id…"
            className={`${input} w-full pl-9`}
          />
        </label>
        <label>
          <span className="sr-only">Exact action</span>
          <input
            value={action}
            onChange={(e) => setAction(e.target.value)}
            placeholder="e.g. recording.deleted"
            className={`${input} w-full font-mono text-xs`}
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-ink-2">
          From
          <input
            type="date"
            aria-label="From date"
            value={ask.from}
            max={ask.to || undefined}
            onChange={(e) => narrow({ from: e.target.value })}
            className={input}
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-ink-2">
          To
          <input
            type="date"
            aria-label="To date"
            value={ask.to}
            min={ask.from || undefined}
            onChange={(e) => narrow({ to: e.target.value })}
            className={input}
          />
        </label>
      </div>

      {log.isError && (
        <p role="alert" className="mt-3 text-sm text-[var(--likho-status-failed-ink)]">
          {log.error.message}
        </p>
      )}
      <ol className="mt-4 divide-y divide-line text-sm" aria-label="Changes" aria-busy={log.isFetching}>
        {entries.map((entry) => (
          <li key={entry.id} className="grid gap-x-4 gap-y-0.5 py-2 sm:grid-cols-[9rem_1fr]">
            <time dateTime={entry.createdAt} className="text-ink-3">
              {moment(entry.createdAt)}
            </time>
            <div>
              <p>
                <span className="font-medium text-ink">{entry.actorName || 'Someone'}</span>{' '}
                <span className="text-ink-2">{actionWords(entry.action).toLowerCase()}</span>
                {entry.targetId && (
                  <code className="ml-2 font-mono text-xs text-ink-3">{entry.targetId}</code>
                )}
              </p>
              {entry.details !== '{}' && <p className="text-xs text-ink-3">{detailWords(entry.details)}</p>}
            </div>
          </li>
        ))}
        {log.isSuccess && entries.length === 0 && (
          <li className="py-3 text-ink-3">{isFiltered(ask) ? 'No change matches.' : 'Nothing to show.'}</li>
        )}
        {log.isPending && (
          <li className="animate-pulse py-3">
            <div className="h-4 w-1/2 rounded bg-surface-2" />
          </li>
        )}
      </ol>

      <nav
        aria-label="Pages of the audit log"
        className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-2"
      >
        <p aria-live="polite">
          {total === 0
            ? 'Nothing to show'
            : `${ask.offset + 1}–${Math.min(ask.offset + ask.limit, total)} of ${total}`}
        </p>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2">
            Rows
            <select
              aria-label="Changes per page"
              value={ask.limit}
              onChange={(e) => narrow({ limit: Number(e.target.value) })}
              className={input}
            >
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => go(page - 1)}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </Button>
          <span className="tabular-nums">
            Page {page} of {pages}
          </span>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Next page"
            disabled={page >= pages}
            onClick={() => go(page + 1)}
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        </div>
      </nav>
    </section>
  );
}
