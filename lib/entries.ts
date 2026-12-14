export type Kind = 'work' | 'purchase';

export type Entry = {
  id: string;
  title: string;
  kind: Kind;
  completed: boolean;
  created_at: string;
  due?: string;
  amount?: string;
  note?: string;
  owner_id?: string;
};

/**
 * A change made on this device that the server has not confirmed yet.
 * Ops are kept in order and replayed against the server snapshot.
 */
export type Op =
  | { opId: string; type: 'insert'; entry: Entry }
  | { opId: string; type: 'update'; entryId: string; completed: boolean }
  | { opId: string; type: 'delete'; entryId: string };

export const newId = (): string => `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

/** Replays pending ops on top of the last server snapshot and returns the list to display. */
export function applyOps(rows: Entry[], ops: Op[]): Entry[] {
  let list = rows.slice();
  for (const op of ops) {
    if (op.type === 'insert') {
      if (!list.some(entry => entry.id === op.entry.id)) list.push(op.entry);
    } else if (op.type === 'update') {
      list = list.map(entry => (entry.id === op.entryId ? { ...entry, completed: op.completed } : entry));
    } else {
      list = list.filter(entry => entry.id !== op.entryId);
    }
  }
  return list.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

/**
 * Postgres data errors (22xxx) and constraint violations (23xxx) will never succeed on retry,
 * so the op is dropped instead of blocking the queue. Anything else (network, auth, policy) is retried.
 */
export function isPermanentError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^(22|23)/.test(code);
}

/** Exponential backoff for sync retries: 2s, 4s, 8s … capped at 60s. */
export function retryDelay(attempt: number): number {
  return Math.min(60_000, 2_000 * 2 ** attempt);
}

function parseList<T>(raw: string | null | undefined, isValid: (value: Record<string, unknown>) => boolean): T[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter(
      (value): value is T => typeof value === 'object' && value !== null && isValid(value as Record<string, unknown>),
    );
  } catch {
    return [];
  }
}

export function parseEntries(raw: string | null | undefined): Entry[] {
  return parseList<Entry>(
    raw,
    value =>
      typeof value.id === 'string' &&
      typeof value.title === 'string' &&
      (value.kind === 'work' || value.kind === 'purchase') &&
      typeof value.completed === 'boolean' &&
      typeof value.created_at === 'string',
  );
}

export function parseOps(raw: string | null | undefined): Op[] {
  return parseList<Op>(raw, value => {
    if (typeof value.opId !== 'string') return false;
    if (value.type === 'insert') return typeof value.entry === 'object' && value.entry !== null;
    if (value.type === 'update') return typeof value.entryId === 'string' && typeof value.completed === 'boolean';
    if (value.type === 'delete') return typeof value.entryId === 'string';
    return false;
  });
}
