import assert from 'node:assert/strict';
import { test } from 'node:test';
import C from '../public/core.js';
import { database, client } from './db.mjs';

const PAY = 'https://ipn.eg/S/test/instapay/DUMMY';
const none = { delivery: 0, service: 0, tax: 0, discount: 0 };
const round = (names = ['Sara', 'Omar'], more = {}) => ({
  name: 'Anas',
  title: 'Gad',
  app: 'Talabat',
  pay: PAY,
  names,
  ...more,
});
const dish = (name, qty = 1, more = {}) => ({ action: 'order', key: C.freshId(), name, qty, ...more });
const money = (r, id) => C.calc(r).people.find((p) => p.id === id);
async function setup(names, delay = 0, more) {
  const { db, sql } = database(delay);
  const host = client(db, 'owner');
  const r = await host('rounds', round(names, more), 201);
  const guests = r.people.slice(1).map((p) => client(db, null, p.seat));
  return { db, sql, host, r, path: 'bills/' + r.code, guests };
}

test('the worked example: orders become a bill and shares match the checkout to the piastre', async () => {
  const {
    host,
    path,
    guests: [sara, omar],
    r,
  } = await setup();
  await host(path, dish('foul', 2));
  await sara(path, dish('Foul', 1, { note: 'no onions', backup: 'Taameya' }));
  await sara(path, dish('tea'));
  const seen = await omar(path, dish('taameya'));
  assert.equal(seen.orders.length, 4);
  assert.equal(seen.orders.find((o) => o.name === 'Foul').note, 'no onions');
  const checkout = {
    action: 'checkout',
    rev: r.rev,
    bill: {
      mode: 'equal',
      fees: { ...none, delivery: 3000, discount: 2000 },
      items: [
        { name: 'Foul Sandwich', qty: 3, amount: 9000 },
        { name: 'Taameya', qty: 1, amount: 3500 },
        { name: 'Tea', qty: 1, amount: 1500 },
      ],
    },
  };
  await sara(path, checkout, 403);
  const m = await host(path, checkout);
  assert.deepEqual(m.unmatched, []);
  const wait = await sara(path);
  assert.equal(wait.stage, 'match');
  assert.equal(wait.items.length, 0);
  assert.equal(wait.guestTotals.total, 0);
  await sara(path, dish('late'), 409);
  const done = await host(path, { action: 'lock', rev: m.rev });
  assert.deepEqual(
    C.calc(done).people.map((p) => p.total),
    [6143, 4857, 4000],
  );
  assert.equal(C.calc(done).total, 15000);
  const mine = await sara(path);
  assert.equal(mine.pay, PAY);
  assert.equal(mine.guestTotals.people[0].total, 4857);
});

test('twenty people joining and ordering at the same moment all succeed', async () => {
  const { db, host, path, r } = await setup([], 15);
  const people = Array.from({ length: 20 }, (_, i) =>
    client(db, null, r.group, i.toString(16).padStart(32, 'a')),
  );
  await Promise.all(people.map((p, i) => p(path, { action: 'join', name: 'Guest ' + i })));
  await Promise.all(people.flatMap((p, i) => [p(path, dish('a' + i)), p(path, dish('b' + i))]));
  const now = await host(path);
  assert.equal(now.people.length, 21);
  assert.equal(now.orders.length, 40);
});

test('twenty people picking from a priced bill at the same moment all succeed', async () => {
  const { db } = database(15);
  const host = client(db, 'owner');
  const names = Array.from({ length: 20 }, (_, i) => 'g' + i);
  const r = await host(
    'bills',
    {
      name: 'H',
      title: 'L',
      mode: 'equal',
      fees: none,
      names,
      items: [{ name: 'Meal', amount: 20000, qty: 20 }],
    },
    201,
  );
  const pick = { action: 'change', item: 0, previous: 0, delta: 1, edition: 1 };
  await Promise.all(r.people.slice(1).map((p) => client(db, null, p.seat)('bills/' + r.code, pick)));
  assert.equal(C.calc(await host('bills/' + r.code)).left, 0);
});

test('missing, extra and differently priced items wait for the host, then add up exactly', async () => {
  const {
    host,
    path,
    guests: [sara, omar],
    r,
  } = await setup();
  await host(path, dish('Koshary'));
  await sara(path, dish('koshary'));
  await omar(path, dish('Burger'));
  await sara(path, dish('Salad'));
  let m = await host(path, {
    action: 'checkout',
    rev: r.rev,
    bill: {
      mode: 'cost',
      fees: { ...none, tax: 333 },
      items: [
        { name: 'Koshary', qty: 1, amount: 4000 },
        { name: 'Burger large', qty: 1, amount: 9000 },
        { name: 'Burger small', qty: 1, amount: 6000 },
      ],
    },
  });
  assert.equal(m.unmatched.length, 4);
  await host(path, { action: 'lock', rev: m.rev }, 409);
  const of = (name, person) => m.unmatched.find((o) => o.name === name && o.person === person).id;
  assert.deepEqual(m.unmatched.find((o) => o.name === 'Burger').maybe, [1, 2]);
  m = await host(path, { action: 'assign', rev: m.rev, order: of('koshary', 1), item: 0 });
  await host(path, { action: 'assign', rev: m.rev, order: of('Koshary', 0), item: 0 }, 409);
  m = await host(path, { action: 'gone', rev: m.rev, order: of('Koshary', 0) });
  m = await host(path, { action: 'assign', rev: m.rev, order: of('Burger', 2), item: 1 });
  m = await host(path, { action: 'gone', rev: m.rev, order: of('Salad', 1) });
  await host(path, { action: 'lock', rev: m.rev }, 400);
  m = await host(path, { action: 'share', rev: m.rev, item: 2 });
  for (const id of [1, 2])
    m = await host(path, { action: 'change', id, item: 2, previous: 0, delta: 1, edition: m.edition });
  const c = C.calc(await host(path, { action: 'lock', rev: m.rev }));
  assert.equal(c.total, 19333);
  assert.equal(
    c.people.reduce((n, p) => n + p.total, 0),
    19333,
  );
  assert.equal(c.people[0].total, 0);
});

test('guest payments count at once, any amount or cash can be recorded, and cancelled entries stay', async () => {
  const {
    host,
    path,
    guests: [sara, omar],
    r,
  } = await setup();
  await host(path, dish('Tea'));
  await sara(path, dish('Rice'));
  await omar(path, dish('Rice'));
  // Cash before anyone knows the price.
  await host(path, { action: 'pay', id: 2, key: C.freshId(), amount: 2000, kind: 'cash' });
  let m = await host(path, {
    action: 'checkout',
    rev: r.rev,
    bill: {
      mode: 'cost',
      fees: none,
      items: [
        { name: 'Rice', qty: 2, amount: 9600 },
        { name: 'Tea', qty: 1, amount: 500 },
      ],
    },
  });
  m = await host(path, { action: 'lock', rev: m.rev });
  assert.equal(money(m, 2).balance, 2800);
  const key = C.freshId();
  const told = { action: 'pay', key, amount: 6000, kind: 'instapay' };
  await sara(path, told);
  const again = await sara(path, told);
  assert.equal(again.payments.length, 1);
  assert.equal(again.guestTotals.people[0].balance, -1200);
  const now = await host(path);
  assert.equal(money(now, 1).paid, 6000);
  assert.equal(C.calc(now).settled, false);
  await sara(path, { action: 'pay', id: 2, key: C.freshId(), amount: 100, kind: 'cash' }, 403);
  await sara(path, { action: 'pay', key: C.freshId(), amount: 0, kind: 'cash' }, 400);
  await omar(path, { action: 'void', key }, 403);
  const no = await host(path, { action: 'void', key });
  assert.equal(money(no, 1).paid, 0);
  assert.equal(no.payments.length, 2);
  assert.ok(no.payments.find((e) => e.id === key).voided);
  await host(path, { action: 'remove', id: 1, rev: no.rev }, 409);
  await host(path, { action: 'delete', rev: no.rev }, 409);
  // Omar cannot see Sara's money.
  assert.equal(JSON.stringify(await omar(path)).includes(key), false);
});

test('a price can be corrected after payments and only the balances move', async () => {
  const {
    host,
    path,
    guests: [sara],
    r,
  } = await setup(['Sara']);
  await sara(path, dish('Rice'));
  let m = await host(path, {
    action: 'checkout',
    rev: r.rev,
    bill: { mode: 'cost', fees: none, items: [{ name: 'Rice', qty: 1, amount: 5000 }] },
  });
  m = await host(path, { action: 'lock', rev: m.rev });
  await sara(path, { action: 'pay', key: C.freshId(), amount: 5000, kind: 'instapay' });
  m = await host(path, { action: 'unlock', rev: m.rev });
  const bill = {
    title: 'Gad',
    pay: PAY,
    mode: 'cost',
    fees: none,
    items: [{ name: 'Rice', qty: 1, amount: 5500, key: 0 }],
  };
  m = await host(path, { action: 'edit', rev: m.rev, bill });
  m = await host(path, { action: 'lock', rev: m.rev });
  assert.equal(money(m, 1).paid, 5000);
  assert.equal(money(m, 1).balance, 500);
});

test('extra money can be returned or kept as credit and used once in a later round', async () => {
  const { db } = database();
  const host = client(db, 'owner');
  const sara = await host('contacts', { name: 'Sara' }, 201);
  const locked = async (amount) => {
    const r = await host('rounds', round(['Sara']), 201),
      path = 'bills/' + r.code;
    await client(db, null, r.people[1].seat)(path, dish('Rice'));
    let m = await host(path, {
      action: 'checkout',
      rev: r.rev,
      bill: { mode: 'cost', fees: none, items: [{ name: 'Rice', qty: 1, amount }] },
    });
    m = await host(path, { action: 'lock', rev: m.rev });
    return { path, m };
  };
  const a = await locked(4800);
  await host(a.path, { action: 'pay', id: 1, key: C.freshId(), amount: 6000, kind: 'cash' });
  const keep = { action: 'keep', id: 1, key: C.freshId(), balance: -1200 };
  await host(a.path, keep, 409);
  await host(a.path, { action: 'contact', id: 1, contact: sara.id });
  await host(a.path, { ...keep, balance: -1100 }, 409);
  const kept = await host(a.path, keep);
  assert.equal(C.calc(kept).settled, true);
  assert.equal(kept.credit[sara.id], 1200);
  assert.equal((await host('home')).people[0].credit, 1200);

  const b = await locked(1000);
  await host(b.path, { action: 'contact', id: 1, contact: sara.id });
  assert.equal((await host('home')).people[0].owes, 1000);
  const used = await host(b.path, { action: 'use', id: 1, key: C.freshId(), balance: 1000 });
  assert.equal(C.calc(used).settled, true);
  assert.equal(used.credit[sara.id], 200);
  // The credit was spent, so the entry that created it is now protected.
  await host(a.path, { action: 'void', key: keep.key }, 409);

  const c = await locked(500);
  await host(c.path, { action: 'contact', id: 1, contact: sara.id });
  const both = await Promise.allSettled(
    [1, 2].map(() => host(c.path, { action: 'use', id: 1, key: C.freshId(), balance: 500 })),
  );
  assert.equal(both.filter((x) => x.status === 'fulfilled').length, 1);
  const end = await host('home');
  assert.equal(end.people[0].credit, 0);
  assert.equal(end.people[0].owes, 300);

  const d = await locked(1000);
  await host(d.path, { action: 'pay', id: 1, key: C.freshId(), amount: 1500, kind: 'cash' });
  const back = await host(d.path, { action: 'return', id: 1, key: C.freshId(), balance: -500 });
  assert.equal(C.calc(back).settled, true);
});

test('a finished round teaches names and last prices, separately for each app', async () => {
  const { db } = database();
  const host = client(db, 'owner');
  const run = async (app, typed, amount) => {
    const r = await host('rounds', round(['Sara'], { app }), 201),
      path = 'bills/' + r.code;
    await host(path, dish(typed));
    let m = await host(path, {
      action: 'checkout',
      rev: r.rev,
      bill: { mode: 'cost', fees: none, items: [{ name: 'فول', qty: 1, amount }] },
    });
    const before = m.unmatched.length;
    if (before) m = await host(path, { action: 'assign', rev: m.rev, order: m.unmatched[0].id, item: 0 });
    await host(path, { action: 'lock', rev: m.rev });
    return before;
  };
  assert.equal(await run('Talabat', 'foul', 3000), 1);
  assert.equal(await run('Breadfast', 'foul', 2800), 0);
  const r = await host('rounds', round(['Sara']), 201);
  assert.deepEqual(r.known.map((k) => [k.app, k.amount]).sort(), [
    ['Breadfast', 2800],
    ['Talabat', 3000],
  ]);
  const other = await client(db, 'other')('rounds', round(), 201);
  assert.deepEqual(other.known, []);
});

test('the deadline stops guests, not the host, and can be reopened', async () => {
  const {
    host,
    path,
    guests: [sara],
    r,
  } = await setup(['Sara']);
  const key = C.freshId();
  await sara(path, { ...dish('Tea'), key });
  await sara(path, { ...dish('Coffee'), key });
  await host(path, { action: 'closes', now: true });
  await sara(path, dish('Late'), 409);
  await sara(path, { action: 'unorder', key }, 409);
  await host(path, dish('For Sara', 1, { id: 1 }));
  await host(path, { action: 'closes', closes: null });
  const x = await sara(path, { action: 'unorder', key });
  assert.deepEqual(
    x.orders.map((o) => o.name),
    ['For Sara'],
  );
  const m = await host(path, {
    action: 'checkout',
    rev: (await host(path)).rev,
    bill: { mode: 'cost', fees: none, items: [{ name: 'For Sara', qty: 1, amount: 100 }] },
  });
  const back = await host(path, { action: 'collect', rev: m.rev });
  assert.equal(back.stage, 'order');
  await sara(path, dish('Again'));
  assert.ok(r.closes === null);
});

test('links: one person can be fixed without breaking others, strangers get nothing', async () => {
  const { db, sql, host, path, r } = await setup(['Sara']);
  const phone = client(db, null, r.group),
    newPhone = client(db, null, r.group, '9'.repeat(32));
  await phone(path, { action: 'join', name: 'Omar' });
  await phone(path, { action: 'join', name: 'Omar 2' }, 409);
  await newPhone(path, { action: 'join', name: 'omar' }, 409);
  const fixed = await host(path, { action: 'seat', id: 2 });
  const omar = client(db, null, fixed.people[2].seat, '9'.repeat(32));
  assert.equal((await omar(path)).me, 2);
  assert.equal((await client(db, null, r.people[1].seat)(path)).me, 1);
  const longer = await host(path, { action: 'extend', rev: fixed.rev });
  assert.equal(longer.group, r.group);
  const renewed = await host(path, { action: 'renew', rev: longer.rev });
  await phone(path, null, 404);
  assert.equal((await client(db, null, r.people[1].seat)(path)).me, 1);
  assert.equal((await client(db, null, renewed.group)(path)).me, 2);
  await client(db, 'someone')(path, null, 404);
  await client(db, null)(path, null, 404);
  await client(db, null)('rounds', round(), 401);
  const text = JSON.stringify(await omar(path));
  for (const secret of ['seat', 'credential', 'contact', renewed.group, r.people[1].seat, 'DUMMY'])
    assert.ok(!text.includes(secret), secret);
  await omar(path, { action: 'lock', rev: renewed.rev }, 403);
  sql.prepare("UPDATE bills SET data=json_set(data,'$.expires',1)").run();
  await omar(path, null, 410);
});

test('unchanged rounds answer in a few bytes, and every kind of change is noticed', async () => {
  const {
    host,
    path,
    guests: [sara],
    r,
  } = await setup(['Sara']);
  assert.deepEqual(await sara(path + '?tick=' + r.tick), { same: true });
  const key = C.freshId();
  for (const body of [
    { ...dish('Tea'), key },
    { action: 'unorder', key },
    { action: 'pay', key: C.freshId(), amount: 100, kind: 'cash' },
  ]) {
    const before = (await host(path)).tick;
    await sara(path, body);
    assert.notDeepEqual(await host(path + '?tick=' + before), { same: true });
  }
});

test('archiving hides a round and keeps it, deleting works only without payments', async () => {
  const { host, path, r, sql } = await setup(['Sara']);
  await host(path, { action: 'archive', value: true });
  assert.equal((await host('home')).bills[0].archived, true);
  await host(path, { action: 'delete', rev: (await host(path)).rev });
  await host(path, null, 404);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM orders').get().n, 0);
  assert.ok(r.code);
});

test('name matching handles Arabic spelling and does not join different dishes', () => {
  const like = (a, b) => C.likeness(C.nameKey(a), C.nameKey(b));
  assert.equal(like('ساندوتش طعميّة', 'طعميه'), 1);
  assert.ok(like('كشري كبير', 'كشري كبير بالكبدة') > 0.8);
  assert.ok(like('koshari', 'koshary') > 0.7);
  assert.ok(like('شاي', 'قهوة') < 0.5);
  assert.ok(like('Chicken burger', 'Beef burger') < 0.62);
});
