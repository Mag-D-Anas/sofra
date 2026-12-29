// Runs the real migrations and SQL in memory, with network-like delays.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { serve } from '../lib/service.js';
export function database(delay = 0) {
  const sql = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync('migrations').sort()) sql.exec(fs.readFileSync('migrations/' + f, 'utf8'));
  const wait = () => (delay ? new Promise((r) => setTimeout(r, Math.random() * delay)) : null);
  const exec = (q, params) => {
    const stmt = sql.prepare(q);
    if (/^\s*SELECT|RETURNING/i.test(q)) return { results: stmt.all(...params), meta: {} };
    return { results: [], meta: { changes: Number(stmt.run(...params).changes) } };
  };
  const db = {
    prepare: (q) => ({
      bind: (...params) => ({
        q,
        params,
        all: async () => (await wait(), exec(q, params)),
        first: async () => (await wait(), exec(q, params).results[0] ?? null),
        run: async () => (await wait(), exec(q, params)),
      }),
    }),
    async batch(list) {
      await wait();
      sql.exec('BEGIN');
      try {
        const out = list.map((x) => exec(x.q, x.params));
        sql.exec('COMMIT');
        return out;
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return { sql, db };
}
export const client =
  (db, user, invite, device = '1'.repeat(32), env = {}) =>
  async (path, body, expected = 200) => {
    const headers = { 'X-Sofra': '1', 'Content-Type': 'application/json' };
    if (invite) Object.assign(headers, { 'X-Invite': invite, 'X-Device': device });
    const response = await serve(
      new Request('https://example.test/api/' + path, {
        headers,
        method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined,
      }),
      db,
      user ? { id: user, email: user + '@example.test' } : null,
      env,
    );
    const data = await response.json();
    assert.equal(response.status, expected, path + ' ' + (body?.action || '') + ' ' + data?.error);
    return data;
  };
