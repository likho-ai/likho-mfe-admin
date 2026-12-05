/**
 * One numbered page of the audit log, filtered, counted and cut by likho-api's database, so the
 * browser holds only the entries on screen however long the log grows.
 *
 * The query lives here until @likho-ai/web-sdk carries it.
 */
import { useLikho, type AuditEntry } from '@likho-ai/web-sdk';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { parse, type DocumentNode } from 'graphql';

/** The shape LikhoClient.request reads the result and variable types from. */
interface Typed<Result, Variables> extends DocumentNode {
  __apiType?: (variables: Variables) => Result;
}

export const PAGE_SIZES = [25, 50, 100] as const;

/** What the admin asked to see. Dates are the yyyy-mm-dd of a date input, in local time. */
export interface AuditAsk {
  kind: string;
  action: string;
  query: string;
  from: string;
  to: string;
  offset: number;
  limit: number;
}

export const firstAuditPage: AuditAsk = {
  kind: '',
  action: '',
  query: '',
  from: '',
  to: '',
  offset: 0,
  limit: 50,
};

export const isFiltered = (ask: AuditAsk) =>
  Boolean(ask.kind || ask.action.trim() || ask.query.trim() || ask.from || ask.to);

interface Filter {
  actionPrefix?: string;
  action?: string;
  query?: string;
  since?: string;
  until?: string;
}

interface Variables {
  filter: Filter;
  offset: number;
  limit: number;
}

export interface AuditPage {
  items: AuditEntry[];
  total: number;
  offset: number;
  limit: number;
}

const AuditPageQuery = parse(`
  query AuditPage($filter: AuditFilterInput, $offset: Int, $limit: Int) {
    auditPage(filter: $filter, offset: $offset, limit: $limit) {
      items { id actorKind actorId actorName action targetKind targetId details ip createdAt }
      total
      offset
      limit
    }
  }
`) as Typed<{ auditPage: AuditPage }, Variables>;

/** The start of a local day, as an instant. */
const dayStart = (day: string) => new Date(`${day}T00:00:00`);

export function auditVariables(ask: AuditAsk): Variables {
  const filter: Filter = {};
  if (ask.kind) filter.actionPrefix = ask.kind;
  if (ask.action.trim()) filter.action = ask.action.trim();
  if (ask.query.trim()) filter.query = ask.query.trim();
  if (ask.from) filter.since = dayStart(ask.from).toISOString();
  if (ask.to) {
    // "To" includes the whole day: up to the start of the next one.
    const next = dayStart(ask.to);
    next.setDate(next.getDate() + 1);
    filter.until = next.toISOString();
  }
  return { filter, offset: ask.offset, limit: ask.limit };
}

export function useAuditPage(ask: AuditAsk) {
  const client = useLikho();
  const vars = auditVariables(ask);
  return useQuery({
    // Under the SDK's ['auditLog']: what refreshes its audit log refreshes these pages.
    queryKey: ['auditLog', 'page', vars],
    queryFn: async () => (await client.request(AuditPageQuery, vars)).auditPage,
    placeholderData: keepPreviousData,
  });
}
