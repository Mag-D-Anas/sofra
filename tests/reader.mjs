import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import C from '../public/core.js';
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync('public/reader.js', 'utf8') + ';this.reader=SofraReader', ctx);
test('unit-only tables, Arabic text and independent receipt totals', () => {
  const a = C.parseReceipt('اسم الصنف الكمية سعر الوحدة\n٢ × فول ١٢٫٥٠\n٣ × شاي ١٠\nتوصيل ١٥\nالإجمالي ٧٠');
  assert.deepEqual(
    a.items.map((x) => [x.qty, x.amount]),
    [
      [2, 2500],
      [3, 3000],
    ],
  );
  assert.equal(a.matched, true);
  const b = C.parseReceipt(
    'Qty Item Price Total\n2 Latte 45.00 90.00\nWater 1 15.00 15.00\nSubtotal 105\nService 10\nVAT 14% 14.70\nDiscount -5\nTotal EGP 124.70\nCash 130\nChange 5.30',
  );
  assert.equal(b.matched, true);
  assert.equal(b.items.length, 2);
  assert.equal(b.printedSubtotal, 10500);
  assert.equal(b.subtotalMismatch, false);
  assert.equal(b.items[0].name, 'Latte');
  assert.equal(b.items[0].qty, 2);
});
test('ambiguous readings get review flags, unread rows stay visible, duplicate dishes survive', () => {
  const d = C.parseReceipt('Tea 2 12.50 26.00\nTea 2 12.50 25.00\nCoffee 4O.OO\nMissing price\nTotal 91.00');
  assert.equal(d.items.length, 3);
  assert.ok(d.checks[0].conflict);
  assert.ok(d.checks[2].risk);
  assert.ok(d.skipped.includes('Missing price'));
  assert.equal(d.items[2].amount, 4000);
});
test('reading with matching total takes priority over high OCR confidence with a wrong price', () => {
  const x = ctx.reader.compare(
    [
      { text: '2 x Tea 90\nTax 5\nTotal 25', confidence: 98, source: 0 },
      { text: '2 x Tea 20\nTax 5\nTotal 25', confidence: 86, source: 1 },
    ],
    C.parseReceipt,
  );
  assert.equal(x.chosen.d.items[0].amount, 2000);
  assert.ok(x.rows.includes(0));
  assert.ok(x.chosen.d.matched);
});
test('controls for same-total quantity changes, uncertain digits, unmatched totals and noisy columns', () => {
  const text = '2 x Tea 40\nJuice 30\nTotal 70';
  const r = ctx.reader.compare(
    [
      {
        text,
        confidence: 96,
        source: 0,
        blocks: [
          {
            paragraphs: [
              { lines: [{ confidence: 92 }, { confidence: 81, words: [{ confidence: 31, text: '30' }] }] },
            ],
          },
        ],
      },
      { text: text.replace('2 x', '1 x'), confidence: 50, source: 1 },
    ],
    C.parseReceipt,
  );
  assert.ok(r.rows.includes(0) && r.rows.includes(1));
  const d = C.parseReceipt('2 x Tea 40\nJuice 30\nSubtotal 50\nTotal 80');
  assert.equal(d.matched, false);
  assert.equal(d.subtotalMismatch, true);
  assert.equal(C.parseReceipt('١٢٠٫٠٠ ٦٠٫٠٠ شاورما ٢\nالإجمالي ١٢٠').items[0].amount, 12000);
});
test('detached Arabic quantity glyph is reviewed without changing real dish names', () => {
  const d = C.parseReceipt('٣ × ا طعمية ٧٥\n٢ × ارز ٦٠\nالإجمالي ١٣٥');
  assert.equal(d.items[0].name, 'طعمية');
  assert.equal(d.items[0].qty, 3);
  assert.ok(d.checks[0].risk);
  assert.equal(d.items[1].name, 'ارز');
  assert.equal(d.matched, true);
});
