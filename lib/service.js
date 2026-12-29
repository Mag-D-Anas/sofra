import C from '../public/core.js';
import { hostedScan } from './scan.js';

const LINK_LIFE = 30 * 24 * 60 * 60 * 1000;
const HEX = /^[0-9a-f]{32}$/;
// Everything a guest may do. The rules check ownership as well.
const GUEST = ['join', 'change', 'order', 'unorder', 'pay', 'void'];
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function deviceHash(code, token) {
  C.need(HEX.test(token), 'cookies', 400);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code + '.' + token));
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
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
async function readBody(req, limit) {
  C.need(req.headers.get('Content-Type')?.split(';')[0] === 'application/json', 'invalid', 415);
  C.need(Number(req.headers.get('Content-Length') || 0) <= limit, 'invalid', 413);
  const reader = req.body?.getReader();
  C.need(reader);
  const parts = [];
  let length = 0;
  const decoder = new TextDecoder();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.byteLength;
    C.need(length <= limit, 'invalid', 413);
    parts.push(decoder.decode(value, { stream: true }));
  }
  let body = null;
  try {
    body = JSON.parse(parts.join('') + decoder.decode());
  } catch {}
  C.need(body && typeof body === 'object' && !Array.isArray(body));
  return body;
}
// Order lines and payments live in their own tables, not in the bill.
const pack = (r) => {
  const { orders: _o, payments: _p, ...rest } = r;
  return JSON.stringify(rest);
};
const summary = (r) => JSON.stringify(C.brief(r));

async function load(db, stored, code) {
  const [orders, payments] = await db.batch([
    db.prepare('SELECT id,person,name,qty,note,backup,at FROM orders WHERE code=? ORDER BY at,id').bind(code),
    db
      .prepare(
        'SELECT id,person,contact,amount,kind,by,at,voided,voidedby FROM payments WHERE code=? ORDER BY at,id',
      )
      .bind(code),
  ]);
  return { ...JSON.parse(stored.data), orders: orders.results, payments: payments.results };
}
const poolSql =
  "SELECT -COALESCE(SUM(amount),0) FROM payments WHERE owner=? AND contact=? AND kind='credit' AND voided=0";
async function credits(db, owner) {
  const { results } = await db
    .prepare(
      "SELECT contact,-SUM(amount) AS credit FROM payments WHERE owner=? AND kind='credit' AND voided=0 GROUP BY contact",
    )
    .bind(owner)
    .all();
  return Object.fromEntries(results.map((x) => [x.contact, x.credit]));
}
async function view(db, r, id, tick, owner) {
  const out = { ...C.project(r, id), tick };
  if (id === 0) out.credit = await credits(db, owner);
  if (r.stage === 'order' && id !== undefined) {
    const { results } = await db
      .prepare('SELECT app,item,name,amount FROM prices WHERE owner=? AND place=? ORDER BY at DESC LIMIT 200')
      .bind(owner, C.nameKey(r.title))
      .all();
    out.known = results;
  }
  return out;
}

async function home(db, owner, user, env) {
  const [bills, sums, contacts] = await db.batch([
    db.prepare('SELECT summary FROM bills WHERE owner=? ORDER BY created DESC LIMIT 500').bind(owner),
    db
      .prepare(
        'SELECT code,person,SUM(amount) AS paid FROM payments WHERE owner=? AND voided=0 GROUP BY code,person',
      )
      .bind(owner),
    db.prepare('SELECT id,name FROM contacts WHERE owner=? ORDER BY name COLLATE NOCASE').bind(owner),
  ]);
  const paid = new Map(sums.results.map((x) => [x.code + ':' + x.person, x.paid]));
  const credit = await credits(db, owner);
  const people = contacts.results.map((x) => ({ ...x, owes: 0, credit: credit[x.id] || 0, rounds: [] }));
  const byContact = new Map(people.map((x) => [x.id, x]));
  const loose = [];
  const list = bills.results.map((row) => {
    const { shares, ...b } = JSON.parse(row.summary);
    b.received = b.outstanding = b.extra = b.owing = b.paidCount = 0;
    for (const s of shares) {
      const got = paid.get(b.code + ':' + s.id) || 0,
        balance = s.total - got;
      b.received += got;
      if (!b.locked) continue;
      if (s.total) b.owing++;
      if (s.total && balance <= 0) b.paidCount++;
      b.outstanding += Math.max(0, balance);
      b.extra += Math.max(0, -balance);
      if (!balance) continue;
      const line = { code: b.code, title: b.title, created: b.created, balance };
      const who = byContact.get(s.contact);
      if (who) {
        who.owes += balance;
        who.rounds.push(line);
      } else loose.push({ ...line, id: s.id, name: s.name });
    }
    b.status = b.locked
      ? b.outstanding || b.extra
        ? 'collecting'
        : 'settled'
      : { order: 'ordering', match: 'matching', open: 'open' }[b.stage];
    return b;
  });
  return { signed: true, email: user.email, scan: !!env.ANTHROPIC_API_KEY, bills: list, people, loose };
}

export async function serve(req, db, user = null, env = {}) {
  try {
    const url = new URL(req.url),
      path = url.pathname.replace(/\/$/, ''),
      owner = user?.id ?? null;
    C.need(
      req.headers.get('X-Sofra') === '1' &&
        !['cross-site', 'same-site'].includes(req.headers.get('Sec-Fetch-Site')),
      'forbidden',
      403,
    );
    C.need(['GET', 'POST'].includes(req.method), 'invalid', 405);
    const write = req.method === 'POST',
      invite = req.headers.get('X-Invite');
    if (path === '/api/home' && !write) {
      if (!owner) return respond({ signed: false, bills: [], people: [], loose: [] });
      return respond(await home(db, owner, user, env));
    }
    if (path === '/api/scan' && write) {
      C.need(owner && !invite, 'access', 401);
      C.need(env.ANTHROPIC_API_KEY, 'scanDisabled', 403);
      return respond(await hostedScan(await readBody(req, 8000000), db, owner, env));
    }
    const d = write ? await readBody(req, 60000) : null;
    if (path === '/api/contacts' && write) {
      C.need(owner && !invite, 'access', 401);
      const name = C.clean(d.name);
      C.need(name.length && name.length <= 36, 'name');
      if (d.id) {
        const done = await db
          .prepare('UPDATE contacts SET name=? WHERE id=? AND owner=?')
          .bind(name, String(d.id), owner)
          .run();
        C.need(done.meta.changes === 1, 'missing', 404);
        return respond({ id: d.id, name });
      }
      const id = C.freshId();
      await db
        .prepare('INSERT INTO contacts(id,owner,name,created) VALUES(?,?,?,?)')
        .bind(id, owner, name, Date.now())
        .run();
      return respond({ id, name }, 201);
    }
    if (['/api/bills', '/api/rounds'].includes(path) && write) {
      C.need(owner && !invite, 'access', 401);
      const r = (path === '/api/rounds' ? C.createRound : C.create)(C.freshId(), d, 'host');
      if (d.names !== undefined) {
        C.need(Array.isArray(d.names) && d.names.length <= 99, 'crowded');
        for (const name of d.names) C.act(r, 0, { action: 'add', name });
      }
      r.group = C.freshId();
      r.expires = Date.now() + LINK_LIFE;
      await db
        .prepare(
          'INSERT INTO bills(code,owner,data,summary,stage,closes,rev,created) VALUES (?,?,?,?,?,?,?,?)',
        )
        .bind(r.code, owner, pack(r), summary(r), r.stage, r.closes, r.rev, r.created)
        .run();
      return respond(await view(db, r, 0, 1, owner), 201);
    }
    const code = path.match(/^\/api\/bills\/([0-9a-f]{32})$/)?.[1];
    C.need(code, 'missing', 404);
    C.need(owner || invite, 'missing', 404);
    if (invite) C.need(HEX.test(invite), 'missing', 404);
    // A losing writer waits a moment, reads again and retries. Eleven tries
    // stay inside the free plan's limit on queries per request.
    for (let attempt = 0; attempt < 11; attempt++) {
      if (attempt) await pause(Math.random() * 40 * attempt);
      const stored = await db
        .prepare('SELECT owner,data,rev,tick FROM bills WHERE code=?')
        .bind(code)
        .first();
      C.need(stored, 'missing', 404);
      const head = JSON.parse(stored.data);
      let id, credential;
      if (!invite) {
        C.need(owner && stored.owner === owner, 'missing', 404);
        id = 0;
      } else {
        const personal = head.people.find((p) => p.id !== 0 && p.seat === invite);
        C.need(personal || invite === head.group, 'missing', 404);
        C.need(head.expires > Date.now(), 'expired', 410);
        if (personal) id = personal.id;
        else {
          credential = await deviceHash(code, req.headers.get('X-Device') || '');
          id = head.people.find((p) => p.credential === credential)?.id;
        }
      }
      if (!write && url.searchParams.get('tick') === String(stored.tick)) return respond({ same: true });
      const r = await load(db, stored, code);
      if (!write) return respond(await view(db, r, id, stored.tick, stored.owner));
      if (id !== 0) C.need(GUEST.includes(d.action), 'forbidden', 403);

      if (d.action === 'delete') {
        C.need(stored.rev === d.rev, 'changed', 409);
        C.need(!r.payments.length, 'keepRecord', 409);
        const [gone] = await db.batch([
          db
            .prepare(
              'DELETE FROM bills WHERE code=? AND owner=? AND rev=? AND NOT EXISTS (SELECT 1 FROM payments WHERE code=?)',
            )
            .bind(code, owner, stored.rev, code),
          db
            .prepare('DELETE FROM orders WHERE code=? AND NOT EXISTS (SELECT 1 FROM bills WHERE code=?)')
            .bind(code, code),
        ]);
        C.need(gone.meta.changes === 1, 'changed', 409);
        return respond({ deleted: true });
      }

      let effect = null;
      if (d.action === 'renew' || d.action === 'extend') {
        C.need(stored.rev === d.rev, 'changed', 409);
        // Extending keeps every link working. Renewing replaces the group link only.
        if (d.action === 'renew') r.group = C.freshId();
        r.expires = Date.now() + LINK_LIFE;
        r.rev++;
      } else {
        if (d.action === 'checkout') {
          const { results } = await db
            .prepare('SELECT typed,item FROM aliases WHERE owner=? AND place=?')
            .bind(owner, C.nameKey(r.title))
            .all();
          d.aliases = Object.fromEntries(results.map((x) => [x.typed, x.item]));
        }
        if (d.action === 'use') {
          const target = r.people.find((p) => p.id === d.id);
          d.available = (target?.contact && (await credits(db, owner))[target.contact]) || 0;
        }
        if (d.action === 'contact' && d.contact) {
          const found = await db
            .prepare('SELECT 1 AS ok FROM contacts WHERE id=? AND owner=?')
            .bind(String(d.contact), owner)
            .first();
          C.need(found, 'missing', 404);
        }
        effect = C.act(r, id, d, credential);
        if (d.action === 'join') id = r.people.at(-1).id;
      }

      if (effect?.put || effect?.drop) {
        const saved = await saveRow(db, effect, {
          code,
          owner: stored.owner,
          tick: stored.tick,
          guest: id !== 0,
          d,
        });
        if (saved) return respond(await view(db, r, id, saved, stored.owner));
        continue;
      }
      const guard =
        d.action === 'checkout'
          ? ' AND tick=' + Number(stored.tick)
          : d.action === 'remove'
            ? ' AND NOT EXISTS (SELECT 1 FROM payments WHERE code=bills.code AND person=' + Number(d.id) + ')'
            : '';
      const jobs = [
        db
          .prepare(
            'UPDATE bills SET data=?,summary=?,stage=?,closes=?,rev=?,tick=tick+1 WHERE code=? AND rev=? AND owner=?' +
              guard +
              ' RETURNING tick',
          )
          .bind(pack(r), summary(r), r.stage, r.closes, r.rev, code, stored.rev, stored.owner),
      ];
      const [change] = await db.batch(jobs);
      if (!change.results.length) continue;
      if (effect?.forget)
        await db.prepare('DELETE FROM orders WHERE code=? AND person=?').bind(code, effect.forget).run();
      if (effect?.learn) await learn(db, stored.owner, r, effect.learn);
      return respond(await view(db, r, id, change.results[0].tick, stored.owner));
    }
    throw new C.Problem('busy', 409);
  } catch (error) {
    if (error instanceof C.Problem) return respond({ error: error.message }, error.status);
    console.error(error);
    return respond({ error: 'server' }, 500);
  }
}

// Writes one order line or payment. Returns the new tick, or null to retry.
async function saveRow(db, effect, { code, owner, tick, guest, d }) {
  const bump = db.prepare('UPDATE bills SET tick=tick+1 WHERE code=? RETURNING tick').bind(code);
  const x = effect.row;
  let job;
  if (effect.put === 'orders') {
    // The round must still be open at the moment of writing.
    const open = guest ? ' AND (closes IS NULL OR closes>' + Date.now() + ')' : '';
    job = db
      .prepare(
        "INSERT INTO orders(id,code,person,name,qty,note,backup,at) SELECT ?,code,?,?,?,?,?,? FROM bills WHERE code=? AND stage='order'" +
          open +
          ' ON CONFLICT(id) DO UPDATE SET name=excluded.name,qty=excluded.qty,note=excluded.note,backup=excluded.backup WHERE orders.code=excluded.code AND orders.person=excluded.person',
      )
      .bind(x.id, x.person, x.name, x.qty, x.note, x.backup, x.at, code);
  } else if (effect.drop) {
    job = db
      .prepare(
        "DELETE FROM orders WHERE id=? AND code=? AND EXISTS (SELECT 1 FROM bills WHERE code=? AND stage='order')",
      )
      .bind(effect.id, code, code);
  } else if (effect.put === 'void') {
    // Credit already spent in another round cannot be cancelled.
    const pool = x.kind === 'credit' && x.amount < 0;
    job = db
      .prepare(
        'UPDATE payments SET voided=?,voidedby=? WHERE id=? AND code=? AND voided=0' +
          (pool ? ' AND (' + poolSql + ')>=?' : ''),
      )
      .bind(x.voided, x.voidedby, x.id, code, ...(pool ? [owner, x.contact, -x.amount] : []));
    const [done, next] = await db.batch([job, bump]);
    C.need(done.meta.changes === 1, pool ? 'creditSpent' : 'changed', 409);
    return next.results[0].tick;
  } else {
    // Decisions about a balance only apply to the balance the host was shown.
    const exact = ['return', 'keep', 'use'].includes(d.action);
    const spend = d.action === 'use';
    job = db
      .prepare(
        'INSERT INTO payments(id,code,owner,person,contact,amount,kind,by,at) SELECT ?,code,owner,?,?,?,?,?,? FROM bills WHERE code=?' +
          (exact ? ' AND tick=?' : '') +
          (spend ? ' AND (' + poolSql + ')>=?' : '') +
          ' ON CONFLICT(id) DO NOTHING',
      )
      .bind(
        x.id,
        x.person,
        x.contact,
        x.amount,
        x.kind,
        x.by,
        x.at,
        code,
        ...(exact ? [tick] : []),
        ...(spend ? [owner, x.contact, x.amount] : []),
      );
    const [done, next] = await db.batch([job, bump]);
    if (done.meta.changes === 1) return next.results[0].tick;
    // A repeated tap or a retried request lands here with the entry already saved.
    const same = await db
      .prepare('SELECT 1 AS ok FROM payments WHERE id=? AND code=? AND person=?')
      .bind(x.id, code, x.person)
      .first();
    return same ? next.results[0]?.tick : null;
  }
  const [done, next] = await db.batch([job, bump]);
  C.need(done.meta.changes === 1, 'closed', 409);
  return next.results[0].tick;
}

async function learn(db, owner, r, { aliases, prices }) {
  const place = C.nameKey(r.title),
    now = Date.now();
  const names = Object.entries(aliases).slice(0, 100),
    costs = Object.entries(prices).filter(([k]) => k);
  // One statement each keeps this inside the free plan's query limit.
  const jobs = [];
  if (names.length)
    jobs.push(
      db
        .prepare(
          "INSERT INTO aliases(owner,place,typed,item) SELECT ?,?,json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?) WHERE true ON CONFLICT DO UPDATE SET item=excluded.item",
        )
        .bind(owner, place, JSON.stringify(names)),
    );
  if (costs.length)
    jobs.push(
      db
        .prepare(
          "INSERT INTO prices(owner,place,app,item,name,amount,at) SELECT ?,?,?,json_extract(value,'$[0]'),json_extract(value,'$[1].name'),json_extract(value,'$[1].amount'),? FROM json_each(?) WHERE true ON CONFLICT DO UPDATE SET name=excluded.name,amount=excluded.amount,at=excluded.at",
        )
        .bind(owner, place, r.app || '', now, JSON.stringify(costs)),
    );
  if (jobs.length) await db.batch(jobs);
}
