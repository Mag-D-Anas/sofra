'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const C = require('../lib/rules.js').default;
const fees = { delivery: 10000, service: 0, tax: 15000, discount: 0 };
const sample = () => ({
  name: 'Omar',
  title: 'Breakfast',
  mode: 'equal',
  pay: 'office@instapay',
  items: [
    { name: 'Crepe', amount: 17000, qty: 1 },
    { name: 'Sandwiches', amount: 82000, qty: 7 },
  ],
  fees: { ...fees },
});
const start = () => C.create('ABCDEFGHIJ', sample(), 'organizer');
const change = (r, user, i, n = 1) =>
  C.act(r, user, {
    action: 'change',
    edition: r.edition,
    previous: r.people.find((p) => p.id === user).counts[i],
    item: i,
    delta: n,
  });
const join = (r, name) => C.act(r, undefined, { action: 'join', name }, 'session-' + name);
test('Both Arabic and Latin receipt inputs support full line prices and explicit totals', () => {
  const ar = C.parseReceipt(
    '٢ × ساندوتش فول ٦٠ ج.م\n٣ × طعمية ٧٥\n١ × جبنة ٥٠\n٢ × شاي ٣٠\nتوصيل ٢٥\nضريبة ٣٠\nالإجمالي ٢٧٠',
  );
  const en = C.parseReceipt(
    '2 x Foul 60.00\nTaameya x3 75.00\nCheese 50.00\nTea 2 15 30\nSubtotal 215\nDelivery fee 25\nVAT 14% 30\nTotal EGP 270.00',
  );
  for (const x of [en, ar]) {
    assert.deepEqual(
      x.items.map((i) => [i.qty, i.amount]),
      [
        [2, 6000],
        [3, 7500],
        [1, 5000],
        [2, 3000],
      ],
    );
    assert.equal(x.fees.tax, 3000);
    assert.equal(x.fees.delivery, 2500);
    assert.equal(x.expected, 27000);
  }
  assert.equal(C.money('1,100.20'), 110020);
  assert.equal(C.money('٤٥٫٦٧'), 4567);
  for (const bad of ['-3', '', '3e5', '0.001', 'Infinity']) assert.equal(C.money(bad), null);
});
test('Eight eaters split EGP 100 delivery and EGP 150 tax like the example', () => {
  const r = start();
  for (let i = 1; i <= 7; i++) join(r, 'guest ' + i);
  change(r, 0, 0);
  for (let i = 1; i <= 7; i++) change(r, i, 1);
  C.act(r, 0, { action: 'lock', rev: r.rev });
  const result = C.calc(r);
  assert.equal(result.people[0].total, 20125);
  assert.equal(result.people[0].delivery, 1250);
  assert.equal(result.people[0].tax, 1875);
  assert.equal(result.total, 124000);
  assert.equal(result.due, 103875);
  assert.equal(result.left, 0);
});
test('Food, shared items, fees and discounts reconcile exactly over 1,500 generated bills', () => {
  let seed = 410;
  const num = (n) => {
    seed = (seed * 16807) % 2147483647;
    return seed % n;
  };
  for (let step = 0; step < 1500; step++) {
    const r = start();
    const size = 2 + num(11);
    for (let j = 1; j < size; j++) join(r, 'eater ' + j);
    r.items = Array.from({ length: 1 + num(10) }, () => ({
      qty: 1 + num(15),
      amount: 1 + num(99999998),
      shared: !!num(2),
    }));
    r.people.forEach((p) => (p.counts = r.items.map(() => 0)));
    r.items.forEach((it, i) => {
      if (it.shared) {
        for (let j = 0; j < 1 + num(size); j++) r.people[num(size)].counts[i] = 1;
      } else for (let j = 0; j < it.qty; j++) r.people[num(size)].counts[i]++;
    });
    r.mode = num(2) ? 'cost' : 'equal';
    const food = r.items.reduce((n, x) => n + x.amount, 0);
    r.fees = {
      tax: num(99999999),
      delivery: num(100000),
      service: num(3),
      discount: num(Math.min(food + 1, 99999999)),
    };
    const out = C.calc(r);
    assert.equal(out.left, 0);
    assert.equal(out.assigned, food);
    assert.equal(
      out.total,
      out.people.reduce((a, b) => a + b.total, 0),
    );
    assert.ok(
      out.people.every((q) => q.total >= 0 && Number.isSafeInteger(q.total) && (q.active || q.total === 0)),
    );
    for (const key of C.feeKeys)
      assert.equal(Math.abs(out.people.reduce((a, b) => a + b[key], 0)), r.fees[key]);
  }
});
test('Only the elected host can finalize or confirm, with no empty-item lock or double selection', () => {
  const r = start();
  join(r, 'Guest');
  change(r, 0, 0);
  assert.throws(() => change(r, 1, 0), /taken/);
  assert.throws(
    () => C.act(r, 1, { action: 'change', edition: 1, id: 0, previous: 1, item: 0, delta: -1 }),
    /forbidden/,
  );
  assert.throws(() => C.act(r, 1, { action: 'lock', rev: r.rev }), /forbidden/);
  assert.throws(() => C.act(r, 0, { action: 'lock', rev: r.rev }), /unclaimed/);
  assert.throws(() => join(r, ' guest '), /duplicate/);
  for (let j = 0; j < 7; j++) change(r, 1, 1);
  assert.throws(() => C.act(r, 0, { action: 'lock', rev: 1 }), /changed/);
  C.act(r, 0, { action: 'lock', rev: r.rev });
  assert.throws(() => change(r, 1, 1, -1), /locked/);
  assert.throws(() => join(r, 'Late'), /locked/);
  const report = { action: 'report', edition: r.edition, previous: 'due' };
  C.act(r, 1, report);
  assert.equal(C.calc(r).received, 0);
  assert.throws(() => C.act(r, 0, { action: 'unlock', rev: r.rev }), /hasPaid/);
  const confirm = { action: 'confirm', id: 1, edition: r.edition, previous: 'reported' };
  assert.throws(() => C.act(r, 1, confirm), /forbidden/);
  C.act(r, 0, confirm);
  assert.equal(C.calc(r).settled, true);
  C.act(r, 0, { action: 'reset', id: 1, edition: r.edition, previous: 'confirmed' });
  C.act(r, 0, { action: 'unlock', rev: r.rev });
  assert.throws(() => C.act(r, 1, report), /changed/);
});
test('Shared dishes cost the group one line total and an organizer without food gets no fees', () => {
  const r = start();
  r.items = [{ name: 'Fries', amount: 501, qty: 2, shared: true }];
  r.people[0].counts = [0];
  join(r, 'Sarah');
  join(r, 'Nour');
  change(r, 1, 0);
  change(r, 2, 0);
  const a = C.calc(r);
  assert.deepEqual(
    a.people.map((x) => x.food),
    [0, 251, 250],
  );
  assert.equal(a.people[0].total, 0);
  assert.equal(a.due, a.total);
  assert.throws(() => change(r, 2, 0), /taken/);
});
test('Editing keeps assignments attached to the same lines, rejecting stale changes', () => {
  const r = start();
  join(r, 'Nour');
  change(r, 1, 0);
  const bill = sample();
  bill.items = bill.items.map((item, key) => ({ ...item, key })).reverse();
  assert.throws(
    () => C.act(r, 0, { action: 'edit', rev: r.rev, bill: { ...bill, items: bill.items.slice(0, 1) } }),
    /inUse/,
  );
  C.act(r, 0, { action: 'edit', rev: r.rev, bill });
  assert.deepEqual(r.people[1].counts, [0, 1]);
  assert.throws(
    () => C.act(r, 1, { action: 'change', edition: 1, previous: 0, item: 0, delta: 1 }),
    /changed/,
  );
  C.act(r, 0, { action: 'remove', rev: r.rev, id: 1 });
  assert.equal(C.calc(r).left, 8);
});
test('Only simple InstaPay addresses and recognized HTTPS payment links can be stored', () => {
  assert.equal(
    C.payment('https://ipn.eg/S/user.example/instapay/ABC123\nuser.example@instapay'),
    'https://ipn.eg/S/user.example/instapay/ABC123',
  );
  assert.equal(C.payment('test@instapay'), 'test@instapay');
  for (const a of [
    'http://ipn.eg/S/aa/instapay/aaa',
    'https://example.org/S/t/instapay/ewfw',
    'https://ipn.eg.evil.org/S/abc/instapay/aaa',
    'https://ipn.eg/S/../instapay/123',
    'bad@site',
    'javascript:void(0)',
    'https://ipn.eg/S/a/instapay/aaa?a=b',
  ])
    assert.throws(() => C.payment(a), /pay/);
});
