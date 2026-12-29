import C from './rules.js';
import { allowed, hostedScan, pending, discard } from './scan.js';
const WEEK = 7 * 24 * 60 * 60 * 1000;
function random() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join(
    '',
  );
}
async function deviceHash(code, token) {
  C.need(/^[0-9a-f]{32}$/.test(token), 'cookies', 400);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code + '.' + token));
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
}
function issue(r) {
  r.group = random();
  r.expires = Date.now() + WEEK;
  for (const p of r.people) if (p.id !== 0 && !p.credential) p.seat = random();
}
function summary(r) {
  return JSON.stringify(C.brief(r, 0));
}
function respond(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      Vary: 'Cookie, X-Invite, X-Device',
    },
  });
}
async function readBody(req) {
  C.need(req.headers.get('Content-Type')?.split(';')[0] === 'application/json', 'invalid', 415);
  C.need(Number(req.headers.get('Content-Length') || 0) <= 60000, 'invalid', 413);
  const reader = req.body?.getReader();
  C.need(reader);
  let text = '',
    length = 0;
  const decoder = new TextDecoder();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.byteLength;
    C.need(length <= 60000, 'invalid', 413);
    text += decoder.decode(value, { stream: true });
  }
  let body = null;
  try {
    body = JSON.parse(text + decoder.decode());
  } catch {}
  C.need(body && typeof body === 'object' && !Array.isArray(body));
  return body;
}
/** @param {{user: {userId: string, email:string} | null, env: object} | null} runtime */
export async function serve(req, db, owner, login, logout = '', runtime = null) {
  try {
    const path = new URL(req.url).pathname.replace(/\/$/, '');
    C.need(
      req.headers.get('X-Sofra') === '1' &&
        !['cross-site', 'same-site'].includes(req.headers.get('Sec-Fetch-Site')),
      'forbidden',
      403,
    );
    C.need(['GET', 'POST'].includes(req.method), 'invalid', 405);
    const write = req.method === 'POST';
    if (path === '/api/home' && !write) {
      if (!owner) return respond({ signed: false, login, bills: [] });
      const { results } = await db
        .prepare('SELECT summary FROM bills WHERE owner=? ORDER BY created DESC LIMIT 500')
        .bind(owner)
        .all();
      const ai = runtime
        ? { cloud: allowed(runtime.user, runtime.env), inbox: await pending(db, owner) }
        : {};
      return respond({ signed: true, logout, ...ai, bills: results.map((row) => JSON.parse(row.summary)) });
    }
    if (write && path === '/api/scan') {
      C.need(owner && runtime?.user?.userId === owner && !req.headers.has('X-Invite'), 'access', 401);
      return respond(await hostedScan(req, db, runtime.user, runtime.env));
    }
    const d = write ? await readBody(req) : null;
    if (write && path === '/api/dismiss') {
      C.need(owner && !req.headers.has('X-Invite'), 'access', 401);
      await discard(db, owner, d.code);
      return respond({ done: true });
    }
    if (path === '/api/bills' && write) {
      C.need(owner, 'access', 401);
      const r = C.create(random(), d, 'host');
      if (d.names !== undefined) {
        C.need(Array.isArray(d.names) && d.names.length <= 99, 'crowded');
        for (const name of d.names) C.act(r, 0, { action: 'add', name });
      }
      issue(r);
      await db
        .prepare('INSERT INTO bills(code,owner,data,summary,rev,created) VALUES (?,?,?,?,?,?)')
        .bind(r.code, owner, JSON.stringify(r), summary(r), r.rev, r.created)
        .run();
      return respond(C.project(r, 0), 201);
    }
    const code = path.match(/^\/api\/bills\/([0-9a-f]{32})$/)?.[1];
    C.need(code, 'missing', 404);
    const invite = req.headers.get('X-Invite');
    C.need(owner || invite, 'missing', 404);
    if (invite) C.need(/^[0-9a-f]{32}$/.test(invite), 'missing', 404);
    // Optimistic concurrency control prevents double claims from two phones.
    for (let attempt = 0; attempt < 4; attempt++) {
      const stored = await db.prepare('SELECT owner,data,rev FROM bills WHERE code=?').bind(code).first();
      C.need(stored, 'missing', 404);
      const r = JSON.parse(stored.data);
      let id, credential;
      if (!invite) {
        C.need(owner && stored.owner === owner, 'missing', 404);
        id = 0;
      } else {
        const personal = r.people.find((p) => p.id !== 0 && p.seat === invite);
        C.need(personal || invite === r.group, 'missing', 404);
        C.need(r.expires > Date.now(), 'expired', 410);
        if (personal) id = personal.id;
        else {
          credential = await deviceHash(r.code, req.headers.get('X-Device') || '');
          id = r.people.find((p) => p.credential === credential)?.id;
        }
      }
      if (!write) return respond(C.project(r, id));
      if (d.action === 'delete') {
        C.need(id === 0, 'forbidden', 403);
        C.need(stored.rev === d.rev, 'changed', 409);
        const deleted = await db
          .prepare('DELETE FROM bills WHERE code=? AND owner=? AND rev=?')
          .bind(code, owner, stored.rev)
          .run();
        C.need(deleted.meta.changes === 1, 'changed', 409);
        return respond({ deleted: true });
      }
      if (d.action === 'renew') {
        C.need(id === 0, 'forbidden', 403);
        C.need(stored.rev === d.rev, 'changed', 409);
        issue(r);
        r.rev++;
      } else {
        if (id !== 0)
          C.need(
            ['join', 'change', 'report', 'ready', 'opened', 'release'].includes(d.action),
            'forbidden',
            403,
          );
        C.act(r, id, d, credential);
        if (d.action === 'join') id = r.people.at(-1).id;
        if (d.action === 'add') r.people.at(-1).seat = random();
      }
      const change = await db
        .prepare('UPDATE bills SET data=?,summary=?,rev=? WHERE code=? AND rev=? AND owner=?')
        .bind(JSON.stringify(r), summary(r), r.rev, code, stored.rev, stored.owner)
        .run();
      if (change.meta.changes === 1) return respond(C.project(r, id));
    }
    throw new C.Problem('changed', 409);
  } catch (error) {
    if (error instanceof C.Problem) return respond({ error: error.message }, error.status);
    return respond({ error: 'server' }, 500);
  }
}
