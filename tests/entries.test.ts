import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOps, isPermanentError, parseEntries, parseOps, retryDelay } from '../lib/entries.ts';
import type { Entry, Op } from '../lib/entries.ts';

const base = (id: string, created: string, extra: Partial<Entry> = {}): Entry => ({
  id,
  title: `Item ${id}`,
  kind: 'work',
  completed: false,
  created_at: created,
  ...extra,
});

test('applyOps keeps unsynced inserts on top of the server snapshot', () => {
  const server = [base('a', '2026-01-01T00:00:00Z')];
  const ops: Op[] = [{ opId: '1', type: 'insert', entry: base('b', '2026-01-02T00:00:00Z') }];
  assert.deepEqual(applyOps(server, ops).map(e => e.id), ['b', 'a']);
});

test('applyOps does not duplicate an insert the server already has', () => {
  const server = [base('a', '2026-01-01T00:00:00Z')];
  const ops: Op[] = [{ opId: '1', type: 'insert', entry: base('a', '2026-01-01T00:00:00Z') }];
  assert.equal(applyOps(server, ops).length, 1);
});

test('applyOps replays toggles and deletes in order', () => {
  const server = [base('a', '2026-01-01T00:00:00Z'), base('b', '2026-01-02T00:00:00Z')];
  const ops: Op[] = [
    { opId: '1', type: 'update', entryId: 'a', completed: true },
    { opId: '2', type: 'delete', entryId: 'b' },
  ];
  const result = applyOps(server, ops);
  assert.deepEqual(result.map(e => [e.id, e.completed]), [['a', true]]);
});

test('delete then undo (re-insert) leaves the entry visible', () => {
  const entry = base('a', '2026-01-01T00:00:00Z');
  const ops: Op[] = [
    { opId: '1', type: 'delete', entryId: 'a' },
    { opId: '2', type: 'insert', entry },
  ];
  assert.deepEqual(applyOps([entry], ops).map(e => e.id), ['a']);
});

test('applyOps sorts newest first by real time, not string order', () => {
  const server = [
    base('old', '2026-01-01T10:00:00+00:00'),
    base('new', '2026-01-01T12:00:00Z'),
  ];
  assert.deepEqual(applyOps(server, []).map(e => e.id), ['new', 'old']);
});

test('isPermanentError is true only for data and constraint errors', () => {
  assert.equal(isPermanentError({ code: '23514', message: 'check violation' }), true);
  assert.equal(isPermanentError({ code: '22001', message: 'too long' }), true);
  assert.equal(isPermanentError({ code: '42501', message: 'rls' }), false);
  assert.equal(isPermanentError(new TypeError('Failed to fetch')), false);
  assert.equal(isPermanentError(null), false);
});

test('retryDelay backs off exponentially and caps at 60s', () => {
  assert.equal(retryDelay(0), 2_000);
  assert.equal(retryDelay(1), 4_000);
  assert.equal(retryDelay(2), 8_000);
  assert.equal(retryDelay(20), 60_000);
});

test('parseEntries and parseOps reject corrupt cache data instead of throwing', () => {
  assert.deepEqual(parseEntries('not json'), []);
  assert.deepEqual(parseEntries(null), []);
  assert.deepEqual(parseEntries('{"a":1}'), []);
  assert.equal(parseEntries(JSON.stringify([base('a', '2026-01-01T00:00:00Z'), { junk: true }])).length, 1);
  assert.equal(parseOps(JSON.stringify([{ opId: '1', type: 'delete', entryId: 'a' }, { opId: '2', type: 'explode' }])).length, 1);
});
