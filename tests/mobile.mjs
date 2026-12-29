import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { serve } from '../lib/service.js';
import C from '../lib/rules.js';

const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync('drizzle/' + fs.readdirSync('drizzle').find((n) => n.endsWith('.sql')), 'utf8'));
// Adapter exercises the same prepared SQL as D1. Calls yield between SELECT and UPDATE.
const db = {
  prepare(q) {
    const stmt = sql.prepare(q);
    return {
      bind(...params) {
        return {
          async all() {
            return { results: stmt.all(...params) };
          },
          async first() {
            return stmt.get(...params);
          },
          async run() {
            return { meta: stmt.run(...params) };
          },
        };
      },
    };
  },
};
function client(owner, token, key = '1'.repeat(32)) {
  return async (path, body, expected = 200) => {
    const headers = { 'X-Sofra': '1', 'Content-Type': 'application/json' };
    if (token) {
      headers['X-Invite'] = token;
      headers['X-Device'] = key;
    }
    const response = await serve(
      new Request('https://example.test/api/' + path, {
        headers,
        method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined,
      }),
      db,
      owner,
      '/signin-with-chatgpt',
    );
    const data = await response.json();
    assert.equal(response.status, expected, path + ' ' + body?.action + ' ' + data?.error);
    return data;
  };
}
const host = client('owner'),
  anon = client(null);
const create = () => ({
  name: 'Host',
  title: 'Lunch',
  names: ['Nadia', 'Alaa'],
  pay: 'https://ipn.eg/S/test/instapay/DUMMY',
  fees: { tax: 3000, delivery: 2500, service: 0, discount: 0 },
  mode: 'equal',
  items: [{ name: 'Meal', amount: 21500, qty: 1 }],
});
test('no access to other bills, no leaked names, account or link tokens, and exactly one winner for the last portion', async () => {
  await anon('bills', create(), 401);
  const r = await host('bills', create(), 201);
  const path = 'bills/' + r.code;
  const a = client(null, r.people[1].seat),
    b = client(null, r.people[2].seat);
  await client('someone')(path, null, 404);
  await anon(path, null, 404);
  assert.equal((await client('other')('home')).bills.length, 0);
  const me = await a(path);
  for (const secret of ['Alaa', 'seat', 'credential', r.group, r.people[1].seat, r.pay, 'DUMMY'])
    assert.ok(!JSON.stringify(me).includes(secret), secret);
  await a(path, { action: 'change', id: 2, item: 0, previous: 0, delta: 1, edition: 1 }, 403);
  await a(path, { action: 'lock', rev: r.rev }, 403);
  const action = { action: 'change', item: 0, previous: 0, delta: 1, edition: 1 };
  const both = await Promise.allSettled([a(path, action), b(path, action)]);
  assert.equal(both.filter((x) => x.status === 'fulfilled').length, 1);
  assert.match(both.find((x) => x.status === 'rejected').reason.message, /taken/);
  const latest = await host(path);
  assert.equal(C.calc(latest).left, 0);
  const locked = await host(path, { action: 'lock', rev: latest.rev });
  const id = locked.people.find((x) => x.counts[0]).id;
  const winner = id === 1 ? a : b;
  const before = await winner(path);
  assert.equal(before.pay, r.pay);
  assert.equal(before.guestTotals.people[0].total, 27000);
  await winner(path, { action: 'confirm', id, previous: 'due', edition: 2 }, 403);
  await winner(path, { action: 'opened', edition: 2, counts: '[1]', amount: 27000 });
  const tapped = await host(path);
  assert.ok(tapped.people[id].openedAt);
  assert.equal(C.calc(tapped).received, 0);
  await winner(path, { action: 'report', edition: 2, previous: 'due' });
  assert.equal(C.calc(await host(path)).received, 0);
  const paid = await host(path, { action: 'confirm', id, previous: 'reported', edition: 2 });
  assert.equal(C.calc(paid).received, 27000);
  assert.ok(paid.people[id].confirmedAt);
  assert.equal((await host('home')).bills[0].paidCount, 1);
  assert.equal((await winner(path)).people[1].payment, 'confirmed');
  await host(path, { action: 'unlock', rev: paid.rev }, 409);
  const undo = await host(path, { action: 'reset', id, previous: 'confirmed', edition: 2 });
  assert.equal(C.calc(undo).received, 0);
  assert.equal(C.calc(undo).due, 27000);
  const renew = await host(path, { action: 'renew', rev: undo.rev });
  await winner(path, null, 404);
  assert.equal((await client(null, renew.people[id].seat)(path)).me, id);
});
test('group devices get distinct identities, invitations expire, owner keeps history and can remove a bill', async () => {
  const r = await host('bills', create(), 201),
    path = 'bills/' + r.code;
  const a = client(null, r.group),
    b = client(null, r.group, '2'.repeat(32));
  assert.equal((await a(path)).invite, true);
  const mine = await a(path, { action: 'join', name: 'Mina' });
  assert.equal((await a(path)).me, mine.me);
  assert.equal((await b(path)).invite, true);
  await b(path, { action: 'join', name: 'mina' }, 409);
  const other = await b(path, { action: 'join', name: 'Sara' });
  assert.notEqual(mine.me, other.me);
  await a(path, { action: 'delete', rev: other.rev }, 403);
  sql.prepare("UPDATE bills SET data=json_set(data,'$.expires',1) WHERE code=?").run(r.code);
  await a(path, null, 410);
  await client(null, r.people[1].seat)(path, null, 410);
  await host(path, { action: 'delete', rev: (await host(path)).rev });
  await host(path, null, 404);
});
test('receipt columns in either order, Arabic digits, quantities and full totals', () => {
  const receipt = C.parseReceipt(
    'ساندوتشات ٣ ٢٥ ٧٥\nCoffee 2 x 15.00 30.00\nTea 12.50 4 50.00\nTax 25\nTOTAL 180',
  );
  assert.deepEqual(
    receipt.items.map((i) => [i.name, i.qty, i.amount]),
    [
      ['ساندوتشات', 3, 7500],
      ['Coffee', 2, 3000],
      ['Tea', 4, 5000],
    ],
  );
  assert.equal(receipt.fees.tax, 2500);
  assert.equal(receipt.expected, 18000);
});
test('browser and server use the same calculation source', () => {
  assert.equal(
    fs.readFileSync('lib/rules.js', 'utf8').split('export default Sofra')[0],
    fs.readFileSync('public/core.js', 'utf8').split('if (typeof module')[0],
  );
});

test('personal and group guests can pay before finalization, orders sync and finalization deducts receipts', async () => {
  const r = await host(
    'bills',
    {
      ...create(),
      items: [
        { name: 'Falafel', amount: 12000, qty: 3 },
        { name: 'Salad', amount: 5000, qty: 1, shared: true },
      ],
    },
    201,
  );
  const path = 'bills/' + r.code;
  const a = client(null, r.people[1].seat),
    b = client(null, r.group);
  const bView = await b(path, { action: 'join', name: 'Sara' });
  const pick = (item, previous = 0) => ({ action: 'change', item, previous, delta: 1, edition: 1 });
  await a(path, pick(0));
  await a(path, pick(0, 1));
  const mine = await a(path, pick(1));
  assert.equal(mine.hasPayLink, true);
  assert.equal(mine.pay, '');
  assert.equal(mine.guestTotals.people[0].payNow, 8000);
  const tap = { action: 'opened', edition: 1, counts: '[2,1]', amount: 8000 };
  await a(path, { ...tap, amount: 5000 }, 409);
  await a(path, { ...tap, counts: '[1,1]' }, 409);
  await b(path, tap, 400);
  const opened = await a(path, tap);
  assert.equal(opened.pay, r.pay);
  const h = await host(path);
  assert.equal(h.locked, false);
  assert.equal(h.people[1].checkout.amount, 8000);
  assert.deepEqual(h.people[1].checkout.counts, [2, 1]);
  assert.equal(h.people[1].payment, 'due');
  await a(path, { ...pick(0, 2), delta: -1 }, 409);
  await b(path, { action: 'release', edition: 1, id: 1, stamp: h.people[1].checkout.at }, 403);
  await a(path, { action: 'report', edition: 1, previous: 'due' });
  const received = await host(path, {
    action: 'confirm',
    id: 1,
    amount: 8000,
    edition: 1,
    previous: 'reported',
  });
  assert.equal(C.calc(received).received, 8000);
  await host(path, { action: 'confirm', id: 1, amount: 8000, edition: 1, previous: 'reported' }, 409);
  await b(path, pick(0));
  await b(path, pick(1));
  const bTap = await b(path, { ...tap, counts: '[1,1]', amount: 4000 });
  assert.equal(bTap.pay, r.pay);
  assert.equal(bTap.me, bView.me);
  assert.ok(!JSON.stringify(bTap).includes('Nadia'));
  const final = await host(path, { action: 'lock', rev: bTap.rev });
  assert.equal(C.calc(final).total, 22500);
  const after = await a(path);
  assert.equal(after.guestTotals.people[0].payNow, 5250);
  const aMore = await a(path, { ...tap, edition: 2, amount: 5250 });
  await a(path, { action: 'report', edition: 2, previous: 'partial', stamp: aMore.people[1].checkout.at });
  const corrected = await host(path, {
    action: 'reset',
    id: 1,
    previous: 'reported',
    edition: 2,
    stamp: aMore.people[1].checkout.at,
  });
  assert.equal(corrected.people[1].payment, 'partial');
  assert.equal(C.calc(corrected).received, 8000);
  assert.equal(C.calc(corrected).people[1].payNow, 5250);
  await host(path, {
    action: 'confirm',
    id: 1,
    previous: 'partial',
    amount: 5250,
    edition: 2,
    stamp: aMore.people[1].checkout.at,
  });
  const first = await host(path, {
    action: 'confirm',
    id: bView.me,
    previous: 'due',
    amount: 4000,
    edition: 2,
  });
  assert.equal(C.calc(first).received, 17250);
  assert.equal((await b(path)).guestTotals.people[0].payNow, 5250);
  const settled = await host(path, {
    action: 'confirm',
    id: bView.me,
    previous: 'partial',
    amount: 5250,
    edition: 2,
  });
  assert.equal(C.calc(settled).received, 22500);
  assert.equal(C.calc(settled).settled, true);
});
test('payment tap can be undone before paying, no request allowed with an empty selection, address or changed edition', async () => {
  const r = await host('bills', create(), 201),
    path = 'bills/' + r.code;
  const a = client(null, r.people[1].seat);
  const tap = { action: 'opened', edition: 1, counts: '[1]', amount: 21500 };
  await a(path, tap, 400);
  const pick = { action: 'change', edition: 1, item: 0, delta: 1, previous: 0 };
  await a(path, pick);
  const o = await a(path, tap);
  await a(path, { action: 'release', edition: 1, stamp: o.people[1].checkout.at });
  const cleared = await a(path, { ...pick, previous: 1, delta: -1 });
  assert.equal(cleared.people[1].counts[0], 0);
  assert.equal(cleared.pay, '');
  const r2 = await host('bills', { ...create(), pay: 'host@instapay' }, 201);
  const a2 = client(null, r2.people[1].seat),
    path2 = 'bills/' + r2.code;
  await a2(path2, pick);
  await a2(path2, tap, 403);
});

import { mcp } from '../lib/receipt-tool.js';
import { normalizeReceipt, hostedScan, pending, discard } from '../lib/scan.js';
import vm from 'node:vm';
const ctx = vm.createContext({ TextDecoder, atob });
vm.runInContext(fs.readFileSync('public/import.js', 'utf8') + ';this.imp=SofraImport', ctx);
const scan = {
  items: [
    { name: 'فول', quantity: 2, line_total: 75.5, unit_price: 37.75, uncertain: false },
    { name: 'شاي', quantity: 1, line_total: 13.5, unit_price: null, uncertain: false },
  ],
  subtotal: 89,
  total: null,
  delivery: 10.24,
  service: null,
  tax: null,
  discount: 15,
  incomplete: true,
};
sql.exec(
  fs.readFileSync(
    'drizzle/' + fs.readdirSync('drizzle').find((n) => n.startsWith('0001_') && n.endsWith('.sql')),
    'utf8',
  ),
);
const tool = async (owner, method = 'tools/call', args = scan) => {
  const response = await mcp(
    new Request('https://example.test/mcp', {
      method: 'POST',
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method,
        params: { name: 'send_receipt_draft', arguments: args },
      }),
    }),
    db,
    owner,
  );
  return (await response.json()).result;
};
test('only signed-in hosts can send structured drafts and only the same host can see or clear them', async () => {
  assert.ok((await tool(null, 'server/discover')).capabilities.tools);
  assert.equal((await tool(null, 'tools/list')).tools.length, 1);
  assert.equal((await tool(null)).isError, true);
  const a = await tool('alpha');
  assert.equal(a.isError, false);
  assert.equal(JSON.parse(a.content[0].text).calculated_EGP, 84.24);
  assert.equal((await tool('alpha')).content[0].text, a.content[0].text);
  const saved = await pending(db, 'alpha');
  assert.equal(saved.receipt.items[0].name, 'فول');
  assert.equal(await pending(db, 'beta'), null);
  await discard(db, 'beta', saved.code);
  assert.ok(await pending(db, 'alpha'));
  const home = async (owner) =>
    (
      await serve(
        new Request('https://example.test/api/home', { headers: { 'X-Sofra': '1' } }),
        db,
        owner,
        '/sign-in',
        '',
        { user: { userId: owner }, env: {} },
      )
    ).json();
  assert.equal((await home(null)).inbox, undefined);
  assert.equal((await home('alpha')).inbox.code, saved.code);
  assert.equal((await home('beta')).inbox, null);
  assert.equal((await home('alpha')).bills.length, 0);
  assert.equal((await tool('alpha', 'tools/call', { ...scan, delivery: 35 })).isError, true);
  sql.prepare('UPDATE scan_inbox SET created=0 WHERE owner=?').run('alpha');
  assert.equal(await pending(db, 'alpha'), null);
});
test('on a cropped order card use the printed subtotal, omit a missing grand total, keep bad prices for review', () => {
  const d = normalizeReceipt(scan);
  assert.equal(d.subtotal, 8900);
  assert.equal(d.total, 8424);
  assert.equal(d.expected, null);
  assert.equal(d.matched, true);
  assert.equal(normalizeReceipt({ ...scan, total: 89 }).matched, false);
  assert.equal(normalizeReceipt({ ...scan, subtotal: 18 }).matched, false);
  assert.throws(() => normalizeReceipt({ ...scan, discount: -210 }));
  assert.throws(() => normalizeReceipt({ ...scan, items: [{ ...scan.items[0], name: '45.00EGP' }] }));
  const unsure = normalizeReceipt({ ...scan, items: [{ ...scan.items[0], line_total: 277717 }] });
  assert.equal(unsure.matched, false);
  assert.ok(unsure.items[0].review);
});
test('hosted scan restricts API use, sends only the photo and fixed instructions, then verifies arithmetic', async () => {
  const env = { OPENAI_API_KEY: 'test-only', SOFRA_SCAN_HOST: 'alpha' },
    user = { userId: 'alpha' };
  const photo = () =>
    new Request('https://example.test/api/scan', {
      method: 'POST',
      headers: { 'X-Sofra': '1', 'Content-Type': 'image/jpeg' },
      body: new Uint8Array([255, 216, 255, ...new Array(120).fill(0), 255, 217]),
    });
  const response = await serve(photo(), db, null, '/login', '', { user: null, env });
  assert.equal(response.status, 401);
  await assert.rejects(hostedScan(photo(), db, { userId: 'another' }, env), /scanDisabled/);
  await assert.rejects(hostedScan(photo(), db, user, {}), /scanDisabled/);
  const send = async (url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    assert.equal(body.input[0].content[0].type, 'input_image');
    assert.equal(body.input[0].content[0].detail, 'high');
    assert.equal(init.body.includes('test-only'), false);
    assert.equal(init.body.includes('instapay'), false);
    return Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(scan) }] }],
    });
  };
  const d = await hostedScan(photo(), db, user, env, send);
  assert.equal(d.total, 8424);
  assert.equal(d.items[1].amount, 1350);
  assert.equal(await pending(db, user.userId), null);
  await assert.rejects(hostedScan(photo(), db, user, env, send), /scanLimit/);
});
test('portable AI draft cannot set a payee, mark paid, bypass review or hide a mismatch', () => {
  const raw = '٢|فول|75.50\n1|شاي|13.50\nSubtotal|89\nDelivery|10.24\nDiscount|15';
  const a = ctx.imp.decodeHash('#receipt=' + Buffer.from(raw).toString('base64url'), C);
  assert.equal(a.total, 8424);
  assert.equal(a.items[0].qty, 2);
  assert.throws(() => ctx.imp.parse(raw + '\npay|evil', C));
  const draft = {
    items: [{ name: 'Tea', amount: '89', qty: '1' }],
    expected: '',
    expectedSubtotal: '89',
    requireSubtotal: true,
    checked: false,
  };
  assert.equal(ctx.imp.checks(draft, 8900, 8424, C).ok, false);
  draft.checked = true;
  assert.equal(ctx.imp.checks(draft, 8900, 8424, C).ok, true);
  assert.equal(ctx.imp.checks(draft, 8901, 8425, C).ok, false);
  draft.expected = '90';
  assert.equal(ctx.imp.checks(draft, 8900, 8424, C).ok, false);
  draft.expected = '84.24';
  draft.expectedSubtotal = '';
  assert.equal(ctx.imp.checks(draft, 8900, 8424, C).ok, false);
});
