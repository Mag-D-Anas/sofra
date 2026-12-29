/* The portable receipt format is deliberately limited to dish names, quantities
   and EGP values. It cannot configure payees, links, identities or actions. */
'use strict';
const SofraImport = (() => {
  const fields = ['subtotal', 'delivery', 'service', 'tax', 'discount', 'total'];
  function parse(raw, C) {
    const fail = () => {
      throw Error('badImport');
    };
    const lines = raw
      .replace(/^\s*```[^\n]*\n|\n```\s*$/g, '')
      .split(/\r?\n/)
      .map((s) => C.clean(s))
      .filter(Boolean);
    if (lines.length > 106 || raw.length > 16000) fail();
    const entries = {},
      items = [];
    const price = (s) => {
      const n = C.money(s);
      if (n === null || n > 99999999) fail();
      return n;
    };
    for (const line of lines) {
      const cells = line.split('|').map((v) => v.trim());
      if (cells.length === 2) {
        const field = cells[0].toLowerCase();
        if (!fields.includes(field) || Object.hasOwn(entries, field)) fail();
        entries[field] = price(cells[1]);
      } else if (cells.length === 3) {
        const qty = Number(C.digits(cells[0])),
          name = cells[1],
          amount = price(cells[2]);
        if (
          !Number.isInteger(qty) ||
          qty < 1 ||
          qty > 999 ||
          !/\p{L}/u.test(name) ||
          name.length > 90 ||
          items.length >= 100
        )
          fail();
        items.push({ name, qty, amount, unit: null, review: amount >= 1000000 || qty > 50 || !amount });
      } else fail();
    }
    if (!items.length) fail();
    const fees = Object.fromEntries(C.feeKeys.map((k) => [k, entries[k] || 0]));
    const subtotal = items.reduce((n, i) => n + i.amount, 0),
      total = subtotal + fees.delivery + fees.service + fees.tax - fees.discount;
    const printedSubtotal = entries.subtotal ?? null,
      expected = entries.total ?? null;
    return {
      items,
      fees,
      subtotal,
      total,
      printedSubtotal,
      expected,
      incomplete: expected === null,
      matched:
        (expected !== null || printedSubtotal !== null) &&
        (expected === null || expected === total) &&
        (printedSubtotal === null || printedSubtotal === subtotal),
    };
  }
  function decodeHash(str, C) {
    try {
      if (str.length > 24000) throw Error();
      const encoded = str.slice('#receipt='.length).replace(/-/g, '+').replace(/_/g, '/');
      const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
      return parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes), C);
    } catch {
      throw Error('badImport');
    }
  }
  function checks(draft, food, total, C) {
    const sub = C.money(draft.expectedSubtotal || ''),
      grand = C.money(draft.expected || '');
    const mismatchSub =
      (draft.requireSubtotal || draft.expectedSubtotal !== '') && (sub === null || sub !== food);
    const mismatchTotal =
      (draft.requireTotal || draft.expected !== '') && (grand === null || grand !== total);
    const source = sub !== null || grand !== null;
    const complete =
      draft.items.length > 0 &&
      draft.items.every(
        (it) => it.name.trim() && Number(C.digits(it.qty)) > 0 && C.money(it.amount) !== null,
      );
    return {
      mismatchSub,
      mismatchTotal,
      source,
      complete,
      ok: !!(source && complete && !mismatchSub && !mismatchTotal && draft.checked),
    };
  }
  return { parse, decodeHash, checks };
})();
