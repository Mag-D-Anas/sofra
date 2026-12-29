/* Sofra's rules are shared by the server, offline example and browser. All money is integer piastres. */
'use strict';
const Sofra = (() => {
  class Problem extends Error {
    constructor(code, status = 400) {
      super(code);
      this.status = status;
    }
  }
  function need(ok, error = 'invalid', status = 400) {
    if (!ok) throw new Problem(error, status);
  }
  const clean = (s) =>
    (typeof s === 'string' ? s : '')
      .normalize('NFC')
      .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
      .trim();
  const digits = (s) =>
    String(s)
      .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 1632)
      .replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 1776)
      .replace(/٫/g, '.')
      .replace(/٬/g, '');
  function money(str) {
    let s = digits(str).trim();
    if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s = s.replace(/,/g, '');
    if (!/^(?:\d{1,8}(?:[.,]\d{0,2})?|[.,]\d{1,2})$/.test(s)) return null;
    const [w, f = ''] = s.split(/[,.]/);
    return Number(w) * 100 + Number(f.padEnd(2, '0'));
  }
  const allowedAmount = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 99999999;
  const feeKeys = ['delivery', 'service', 'tax', 'discount'];
  function payment(raw) {
    need(typeof raw === 'string' && raw.length <= 450, 'pay');
    const p = clean(raw.replace(/\s+/g, ' '));
    if (!p) return '';
    if (/^[a-zA-Z0-9._-]{1,64}@instapay$/i.test(p)) return p;
    const link = p
      .split(/\s+/)
      .find((s) =>
        /^https:\/\/ipn\.eg\/S\/[a-zA-Z0-9._-]{1,64}\/instapay\/[a-zA-Z0-9_-]{1,100}\/?$/i.test(s),
      );
    need(
      link && new URL(link).pathname.split('/').length >= 5 && !['.', '..'].includes(link.split('/')[4]),
      'pay',
    );
    return link;
  }
  function config(raw) {
    need(raw && typeof raw === 'object');
    const title = clean(raw.title);
    need(title.length && title.length <= 70, 'title');
    need(Array.isArray(raw.items) && raw.items.length > 0 && raw.items.length <= 100, 'items');
    const items = raw.items.map((it) => {
      need(
        it &&
          clean(it.name).length > 0 &&
          clean(it.name).length <= 90 &&
          Number.isInteger(it.qty) &&
          it.qty >= 1 &&
          it.qty <= 999 &&
          allowedAmount(it.amount),
        'items',
      );
      return { name: clean(it.name), qty: it.qty, amount: it.amount, shared: it.shared === true };
    });
    const fees = {};
    for (const k of feeKeys) {
      need(allowedAmount(raw.fees?.[k]), 'fees');
      fees[k] = raw.fees[k];
    }
    const food = items.reduce((n, it) => n + it.amount, 0);
    need(food > 0, 'items');
    need(fees.discount <= food, 'discount');
    need(['equal', 'cost'].includes(raw.mode), 'fees');
    return { title, items, fees, mode: raw.mode, pay: payment(raw.pay || '') };
  }
  function addPerson(r, data, credential = '') {
    need(r.people.length < 100, 'crowded');
    const name = clean(data.name);
    need(name.length && name.length <= 36, 'name');
    need(!r.people.some((p) => p.name.toLowerCase() === name.toLowerCase()), 'duplicate', 409);
    const id = r.next++;
    const color = Number.isInteger(data.color) && data.color >= 0 && data.color < 6 ? data.color : id % 6;
    const p = { id, name, color, credential, counts: r.items.map(() => 0), ready: false, payment: 'due' };
    r.people.push(p);
    return p;
  }
  function create(code, data, credential) {
    const r = {
      code,
      ...config(data),
      people: [],
      locked: false,
      next: 0,
      rev: 1,
      edition: 1,
      created: Date.now(),
    };
    addPerson(r, data, credential);
    return r;
  }
  // Largest remainder, using stable join order to resolve exact ties.
  function allocate(total, weights) {
    const sum = weights.reduce((a, b) => a + b, 0);
    if (!sum || !total) return weights.map(() => 0);
    const parts = weights.map((w, i) => {
      const n = BigInt(w) * BigInt(total);
      return { i, v: Number(n / BigInt(sum)), rem: Number(n % BigInt(sum)) };
    });
    let left = total - parts.reduce((a, b) => a + b.v, 0);
    for (const p of [...parts].sort((a, b) => b.rem - a.rem || a.i - b.i)) {
      if (left-- <= 0) break;
      p.v++;
    }
    return parts.map((p) => p.v);
  }
  // An early quote never depends on another diner's future choices. Round
  // down to piastres, reserve shared dishes and per-person charges until close.
  function early(r, person, subtotal) {
    let food = 0,
      variable = false;
    for (let i = 0; i < r.items.length; i++) {
      const n = person.counts[i],
        it = r.items[i];
      if (!n) continue;
      if (it.shared) {
        variable = true;
        continue;
      }
      if ((it.amount * n) % it.qty) variable = true;
      food += Math.floor((it.amount * n) / it.qty);
    }
    let amount = food;
    const fees = {};
    for (const k of feeKeys) {
      const net = BigInt(r.fees[k]) * BigInt(food);
      const base = BigInt(subtotal || 1);
      if (k === 'discount') fees[k] = -Number((net + base - 1n) / base);
      else if (r.mode === 'cost') fees[k] = Number(net / base);
      else fees[k] = 0;
      if ((k !== 'discount' && r.mode === 'equal' && r.fees[k]) || net % base !== 0n) variable = true;
      amount += fees[k];
    }
    return { amount, food, fees, variable };
  }
  function reserved(person) {
    return !!(
      person?.checkout ||
      person?.paid ||
      person?.payment === 'reported' ||
      person?.payment === 'confirmed'
    );
  }
  function calc(r) {
    if (r.guestTotals) return r.guestTotals;
    const people = r.people.map((p) => ({ id: p.id, food: 0, lines: [], active: p.counts.some(Boolean) }));
    let subtotal = 0,
      assigned = 0;
    const remaining = r.items.map((it, i) => {
      subtotal += it.amount;
      const weights = r.people.map((p) => p.counts[i]);
      const taken = weights.reduce((a, b) => a + b, 0);
      const left = it.shared ? Number(!taken) : it.qty - taken;
      const values = allocate(it.amount, [...weights, left]);
      people.forEach((p, j) => {
        p.food += values[j];
        p.lines.push(values[j]);
        assigned += values[j];
      });
      return left;
    });
    const weights = people.map((p) => p.food);
    const equal = people.map((p) => Number(p.active));
    let total = subtotal;
    for (const k of feeKeys) {
      const sign = k === 'discount' ? -1 : 1;
      const w = k === 'discount' || r.mode === 'cost' ? weights : equal;
      // Unclaimed items still carry their portion of cost-based charges.
      const portions = allocate(r.fees[k], w === weights ? [...w, subtotal - assigned] : w);
      people.forEach((p, i) => (p[k] = portions[i] * sign));
      total += r.fees[k] * sign;
    }
    let due = 0,
      received = 0;
    people.forEach((p, i) => {
      p.total = p.food + p.delivery + p.service + p.tax + p.discount;
      const person = r.people[i];
      p.paid = person.paid ?? (person.payment === 'confirmed' ? p.total : 0);
      p.balance = Math.max(0, p.total - p.paid);
      const quote = r.locked ? null : early(r, person, subtotal);
      p.quote = quote;
      p.payNow = r.locked ? p.balance : Math.max(0, quote.amount - p.paid);
      p.pending = person.checkout?.pending ? person.checkout.amount : 0;
      if (i) {
        due += p.total;
        received += p.paid;
      }
    });
    const left = remaining.reduce((a, b) => a + b, 0);
    return {
      people,
      remaining,
      subtotal,
      assigned,
      total,
      left,
      due,
      received,
      settled: r.locked && received === due,
    };
  }
  function act(r, actorId, d, credential = '') {
    need(d && typeof d.action === 'string');
    if (['change', 'ready', 'confirm', 'reset', 'report', 'opened', 'release'].includes(d.action))
      need(d.edition === r.edition, 'changed', 409);
    const actor = r.people.find((p) => p.id === actorId);
    const host = actorId === 0;
    const target = r.people.find((p) => p.id === (d.id ?? actorId));
    const checkRev = () => need(d.rev === r.rev, 'changed', 409);
    const hostOnly = () => need(host, 'forbidden', 403);
    const editable = () => {
      need(!r.locked, 'locked', 409);
    };
    const ownOrHost = () => need(target && (target === actor || host), 'forbidden', 403);
    if (d.action === 'join') {
      editable();
      need(!actor, 'joined', 409);
      addPerson(r, d, credential);
    } else {
      need(actor, 'forbidden', 403);
      switch (d.action) {
        case 'add':
          hostOnly();
          editable();
          addPerson(r, d);
          break;
        case 'remove':
          hostOnly();
          editable();
          checkRev();
          need(target && target.id !== 0);
          need(!reserved(target), 'submitted', 409);
          r.people = r.people.filter((p) => p !== target);
          break;
        case 'change':
          editable();
          ownOrHost();
          need(!reserved(target), 'submitted', 409);
          need(
            Number.isInteger(d.item) && d.item >= 0 && d.item < r.items.length && [1, -1].includes(d.delta),
          );
          {
            const i = d.item,
              it = r.items[i];
            const old = target.counts[i],
              next = old + d.delta;
            need(d.previous === old, 'changed', 409);
            need(
              next >= 0 && (it.shared ? next <= 1 : d.delta === -1 || calc(r).remaining[i] > 0),
              'taken',
              409,
            );
            target.counts[i] = next;
            target.ready = false;
          }
          break;
        case 'ready':
          editable();
          ownOrHost();
          need(typeof d.value === 'boolean' && (!d.value || target.counts.some(Boolean)), 'nothing');
          need(d.previous === JSON.stringify(target.counts), 'changed', 409);
          target.ready = d.value;
          break;
        case 'edit': {
          hostOnly();
          editable();
          checkRev();
          need(!r.people.some(reserved), 'submitted', 409);
          const b = config(d.bill);
          // Row keys preserve selections when editing an open bill.
          const keys = d.bill.items.map((it) => it.key);
          const oldKeys = keys.filter((k) => k !== null);
          need(
            oldKeys.every((k) => Number.isInteger(k) && k >= 0 && k < r.items.length) &&
              new Set(oldKeys).size === oldKeys.length,
          );
          for (let i = 0; i < r.items.length; i++) {
            const selected = r.people.reduce((n, p) => n + p.counts[i], 0);
            if (!selected) continue;
            const updated = b.items[keys.indexOf(i)];
            need(
              updated && updated.shared === r.items[i].shared && (updated.shared || updated.qty >= selected),
              'inUse',
              409,
            );
          }
          for (const p of r.people) {
            p.counts = keys.map((k) => (k === null ? 0 : p.counts[k]));
            p.ready = false;
          }
          Object.assign(r, b);
          r.edition++;
          break;
        }
        case 'lock': {
          hostOnly();
          editable();
          checkRev();
          const c = calc(r);
          need(c.left === 0 && c.people.some((p) => p.active), 'unclaimed');
          need(c.people.reduce((a, b) => a + b.total, 0) === c.total, 'invalid');
          for (const [i, p] of r.people.entries()) {
            if (p.paid > 0)
              p.payment =
                p.paid === c.people[i].total
                  ? 'confirmed'
                  : p.payment === 'reported'
                    ? 'reported'
                    : 'partial';
          }
          r.locked = true;
          r.edition++;
          break;
        }
        case 'unlock':
          hostOnly();
          checkRev();
          need(r.locked && r.people.every((p) => !reserved(p)), 'hasPaid', 409);
          for (const p of r.people) p.openedAt = 0;
          r.locked = false;
          r.edition++;
          break;
        case 'opened': {
          need(
            !host && actor === target && (/^https:\/\//i.test(r.pay) || r.code === 'DEMO000001'),
            'forbidden',
            403,
          );
          const q = calc(r).people.find((p) => p.id === actor.id);
          need(
            q.active &&
              actor.payment !== 'confirmed' &&
              actor.payment !== 'reported' &&
              (q.payNow > 0 || (!r.locked && q.quote.variable && !q.paid)),
            'nothing',
          );
          // The server owns the quote and snapshot. Reject a phone with stale choices.
          need(d.counts === JSON.stringify(actor.counts) && d.amount === q.payNow, 'changed', 409);
          if (actor.checkout?.pending && actor.checkout.amount !== q.payNow && actor.checkout.amount > 0)
            throw new Problem('checkTransfer', 409);
          actor.openedAt = Date.now();
          actor.checkout = {
            at: actor.openedAt,
            amount: q.payNow,
            counts: [...actor.counts],
            early: !r.locked,
            pending: true,
          };
          break;
        }
        case 'release':
          ownOrHost();
          need(target.checkout && !target.paid && target.payment === 'due', 'hasPaid', 409);
          need(target.checkout.at === d.stamp, 'changed', 409);
          delete target.checkout;
          target.openedAt = 0;
          break;
        case 'report':
        case 'confirm':
        case 'reset': {
          need(target && target.id !== 0);
          if (d.action === 'report') need(actor === target, 'forbidden', 403);
          else hostOnly();
          const q = calc(r).people.find((p) => p.id === target.id);
          need(r.locked || target.checkout, 'forbidden', 403);
          need(d.previous === target.payment, 'changed', 409);
          if (d.stamp !== undefined) need(d.stamp === (target.checkout?.at || 0), 'changed', 409);
          if (d.action === 'reset') {
            // Declining a later claim must preserve an earlier confirmed transfer.
            if (q.paid && target.payment === 'reported') {
              target.payment = 'partial';
              target.reportedAt = 0;
              if (target.checkout) target.checkout.pending = false;
              break;
            }
            target.payment = 'due';
            target.confirmedAt = 0;
            target.openedAt = 0;
            target.paid = 0;
            target.reportedAt = 0;
            delete target.checkout;
            break;
          }
          const amount = q.pending || q.payNow;
          need(
            amount > 0 && amount <= q.balance && (d.amount === undefined || amount === d.amount),
            'changed',
            409,
          );
          if (d.action === 'report') {
            need(['due', 'partial'].includes(target.payment), 'changed', 409);
            target.payment = 'reported';
            target.reportedAt = Date.now();
          } else {
            target.paid = q.paid + amount;
            target.payment =
              target.paid === q.total && (r.locked || !q.quote.variable) ? 'confirmed' : 'partial';
            target.confirmedAt = Date.now();
            target.reportedAt = 0;
            if (target.checkout) target.checkout.pending = false;
          }
          break;
        }
        default:
          throw new Problem('invalid');
      }
    }
    r.rev++;
    return r;
  }
  function project(r, id) {
    const me = r.people.find((p) => p.id === id);
    if (!me)
      return {
        invite: true,
        code: r.code,
        title: r.title,
        host: r.people[0].name,
        locked: r.locked,
        count: r.people.length,
      };
    if (id !== 0) {
      // Return the visitor's own portion and aggregate availability. Never send
      // identifiers, choices, invitation secrets or payments of other diners.
      const c = calc(r);
      const own = c.people.find((p) => p.id === id);
      const { credential, seat, ...mine } = me;
      return {
        code: r.code,
        me: id,
        title: r.title,
        rev: r.rev,
        edition: r.edition,
        locked: r.locked,
        mode: r.mode,
        fees: r.fees,
        items: r.items,
        hasPayLink: /^https:\/\//i.test(r.pay) && own.active,
        pay:
          (r.locked && own.total > 0) || me.checkout || (own.active && !/^https:/i.test(r.pay)) ? r.pay : '',
        people: [
          { id: 0, name: r.people[0].name, color: r.people[0].color, counts: r.items.map(() => 0) },
          mine,
        ],
        guestTotals: {
          people: [own],
          remaining: c.remaining,
          subtotal: c.subtotal,
          total: c.total,
          left: c.left,
          picked: r.items.map((_, i) => r.people.filter((p) => p.counts[i]).length),
          settled: r.locked && (me.payment === 'confirmed' || own.total === 0),
        },
      };
    }
    return {
      ...r,
      me: id,
      pay: id === 0 || r.locked ? r.pay : '',
      people: r.people.map(({ credential, ...p }) => ({ ...p, manual: !credential })),
    };
  }
  function brief(r, id) {
    const c = calc(r);
    return {
      code: r.code,
      title: r.title,
      created: r.created,
      host: r.people[0].name,
      owner: id === 0,
      status: c.settled ? 'settled' : r.locked ? 'collecting' : 'open',
      count: r.people.length,
      total: c.total,
      people: r.people.slice(0, 4).map(({ name, color }) => ({ name, color })),
      mine: c.people.find((p) => p.id === id)?.total,
      received: c.received,
      due: c.due,
      outstanding: c.due - c.received,
      paidCount: r.people.filter((p) => p.payment === 'confirmed').length,
      owingCount: c.people.filter((p) => p.id !== 0 && p.total > 0).length,
    };
  }
  function parseReceipt(input) {
    const items = [],
      skipped = [],
      flagged = [],
      fees = { delivery: 0, service: 0, tax: 0, discount: 0 };
    let expected = null,
      printedSubtotal = null,
      unitHeader = false,
      columnHeader = false;
    const checks = [];
    const feeType = (label) =>
      [
        ['discount', /\b(?:discount|voucher|coupon|promo)\b|خصم|كوبون/i],
        ['delivery', /\b(?:delivery|shipping|courier)\b|توصيل|دل[يى]فر[يى]|ديل[يى]فر[يى]/i],
        ['tax', /\bvat\b|\btax\b|ضريب|قيم[ةه] مضاف[ةه]|ضرا[ئي]ب/i],
        ['service', /\b(?:service|tip|gratuity)\b|خدم|بقشيش/i],
      ].find(([, re]) => re.test(label))?.[0];
    let source = digits(input)
      .split(/\r?\n/)
      .map((raw) =>
        clean(raw.replace(/\t/g, ' '))
          .replace(/\b(?:e\.?g\.?p|l\.?e)\b\.?|جنيه(?:ات)?|(?<![ء-ي])ج\.?\s*م\.?(?![ء-ي])|ـ|£/gi, ' ')
          .replace(/٪/g, '%')
          .replace(/[✕✖]/g, '×')
          .replace(/[–—−]/g, '-')
          .replace(/[|¦]/g, ' ')
          .replace(/(\d)\s*[.,]\s+(\d{2})(?=\s|$)/g, '$1.$2')
          .replace(/(\d)\s+\.(\d\d)\b/g, '$1.$2')
          .replace(/\s+/g, ' ')
          .replace(/^[#:\s]+|[:=·\s]+$/g, '')
          .trim(),
      );
    const isSubtotal = /\bsub[ -]?total\b|[اإ]جمال[يى] فرع[يى]|مجموع فرع[يى]|قبل الضريب/i;
    const isTotal =
      /\b(?:total|amount due|balance due|net amount|net payable|payable)\b|[اإ]جمال|المجموع|المطلوب|الصاف[يى]|صافي الحساب/i;
    for (let index = 0; index < source.length; index++) {
      let line = source[index];
      if (!line || /^[-=_.: *]+$/.test(line)) continue;
      if (
        /^(?:total (?:qty|quantity|items|pieces)|(?:order|vat|tax|receipt|invoice|check|bill)\s*(?:number|no\b|#|id|ref)|(?:cash(?:ier)?|card|visa|payment|paid|change|date|phone|mobile|tel|time|table|server|waiter|invoice|branch|ref|transaction|customer)\b|thank you|www\.|https?:|رقم|تاريخ|التاريخ|الوقت|الباق[يى]|تليفون|هاتف|مدفوع|المدفوع|نقد[يى]|كاشير|الكاشير|عدد [اأ]ل|عدد الأصناف|الرقم الضريب|فاتورة رقم|شكرا)/i.test(
          line,
        ) ||
        (/(?:VAT|tax)\s*(?:incl\.?|included|inclusive)|(?:incl\.?|included|inclusive)\s*(?:VAT|tax)|شامل[ةه]? الضريب/i.test(
          line,
        ) &&
          !isTotal.test(line)) ||
        /^(?:\d{1,4}[-/:]){1,2}\d{1,4}(?:\s|$)/.test(line)
      )
        continue;
      if (!/\d/.test(line) && /\bqty\b|quantity|الكمي[ةه]|العدد|unit price|سعر الوحد/i.test(line)) {
        columnHeader = true;
        unitHeader =
          /unit price|\bprice\b|سعر/i.test(line) &&
          !isTotal.test(line) &&
          !/amount|القيم[ةه]|المبلغ/i.test(line);
        continue;
      }
      let risk = false;
      // Some printers wrap the amount onto its own line.
      if (
        /[\p{L}]/u.test(line) &&
        !/\d$/.test(line) &&
        /^-?\d+(?:[.,]\d\d)?$/.test(source[index + 1] || '')
      ) {
        line += ' ' + source[++index];
        risk = true;
      }
      line = line.replace(/(?:^|\s)([0-9OoIl]{1,6}[.,][0-9OoIl]{2})$/g, (all, v) => {
        if (!/[0-9]/.test(v) || !/[OoIl]/.test(v)) return all;
        risk = true;
        return ' ' + v.replace(/[Oo]/g, '0').replace(/[Il]/g, '1');
      });
      if (/\(\s*[\d,.]+\s*\)$/.test(line) && feeType(line) === 'discount') line = line.replace(/[()]/g, '');
      const lead = line.match(/^(-?[\d.,]+)\s+/);
      let tail = line.match(/(-?\d[\d.,]*)\s*(?:ج)?$/);
      const arab = /[ء-ي]/.test(line);
      if (
        lead &&
        (!tail || (arab && (/\s+[x×*]\s*\d+$/i.test(line) || /^\d+[.,]\d\d\s+.+\s+\d{1,2}$/.test(line))))
      ) {
        line = line.slice(lead[0].length).trim() + ' ' + lead[1];
        tail = line.match(/(-?\d[\d.,]*)$/);
      }
      if (!tail || tail.index === 0) {
        skipped.push(line);
        continue;
      }
      let amount = money(tail[1].replace(/^-/, ''));
      let label = line
        .slice(0, tail.index)
        .replace(/[\s·.:=\-–|]+$/, '')
        .trim();
      if (amount === null || !allowedAmount(amount) || !label) {
        skipped.push(line);
        continue;
      }
      if (isSubtotal.test(label)) {
        printedSubtotal = amount;
        continue;
      }
      if (/grand\s*total|net total|amount due|الإجمالي النهائي|المبلغ المطلوب/i.test(label)) {
        expected = amount;
        continue;
      }
      const type = feeType(label);
      if (type) {
        if (risk) flagged.push(line);
        fees[type] += amount;
        continue;
      }
      if (isTotal.test(label)) {
        if (expected !== null && expected !== amount) flagged.push(line);
        expected = amount;
        continue;
      }
      if (tail[1].startsWith('-')) {
        skipped.push(line);
        continue;
      }
      let qty = 1,
        printedUnit = null,
        explicit = false;
      const left = label.match(/^(\d{1,3})(?:\s*[xX×*]\s*|\s+)(.+)$/);
      const right = label.match(/^(.+?)\s+(?:[xX×*]\s*(\d{1,3})|(\d{1,3})\s*[xX×*])$/);
      const at = label.match(/^(.+?)\s+(\d{1,3})\s*[@x×*]\s*([\d.,]+)$/i);
      const qtyAndUnit = label.match(/^(.+?)\s+(\d{1,3})\s+([\d.,]+)$/);
      const unitAndQty = label.match(/^(.+?)\s+([\d.,]+)\s+(\d{1,3})$/);
      const rtl = label.match(/^([\d.,]+)\s+([\d.,]+)\s+(.+)$/);
      if (arab && rtl && /^\d{1,3}$/.test(tail[1]) && money(rtl[2]) * Number(tail[1]) === money(rtl[1])) {
        qty = Number(tail[1]);
        amount = money(rtl[1]);
        printedUnit = money(rtl[2]);
        label = rtl[3];
        explicit = true;
      } else if (at) {
        qty = Number(at[2]);
        label = at[1];
        printedUnit = money(at[3]);
        explicit = true;
      } else if (
        unitAndQty &&
        money(unitAndQty[2]) * Number(unitAndQty[3]) === amount &&
        (!qtyAndUnit || money(qtyAndUnit[3]) * Number(qtyAndUnit[2]) !== amount)
      ) {
        label = unitAndQty[1];
        qty = Number(unitAndQty[3]);
        printedUnit = money(unitAndQty[2]);
        explicit = true;
      } else if (qtyAndUnit && !left) {
        qty = Number(qtyAndUnit[2]);
        label = qtyAndUnit[1];
        printedUnit = money(qtyAndUnit[3]);
        explicit = true;
        if (unitAndQty && !columnHeader && qty !== Number(unitAndQty[3])) risk = true;
      } else {
        if (left) {
          qty = Number(left[1]);
          label = left[2];
          explicit = true;
        } else if (right) {
          qty = Number(right[2] || right[3]);
          label = right[1];
          explicit = true;
        }
        const col = label.match(/^(.+?)\s+([\d.,]+)$/);
        if (col && (explicit || money(col[2]) === amount) && money(col[2]) !== null) {
          printedUnit = money(col[2]);
          label = col[1];
        } else if (col && /^\d{1,3}$/.test(col[2])) {
          qty = Number(col[2]);
          label = col[1];
          explicit = true;
          if (!columnHeader) risk = true;
        }
      }
      // A detached quantity glyph can be read twice as a number and a lone alef.
      // Only clean it alongside a separate numerical quantity, and still flag it for review.
      if (explicit && arab && /^ا\s+[ء-ي]{2}/.test(label)) {
        label = label.replace(/^ا\s+/, '');
        risk = true;
      }
      if (!qty || qty > 999 || !/[\p{L}]/u.test(label) || items.length >= 100 || !allowedAmount(amount)) {
        skipped.push(line);
        continue;
      }
      const conflict = printedUnit !== null && printedUnit * qty !== amount;
      if (!amount || qty > 50 || conflict || label.length > 90) risk = true;
      if (risk) flagged.push(line);
      items.push({ name: label.trim().slice(0, 90), qty, amount, shared: false, key: null });
      checks.push({
        line,
        index,
        printedUnit,
        conflict,
        risk,
        mayBeUnit: explicit && qty > 1 && printedUnit === null,
      });
    }
    const extra = fees.delivery + fees.tax + fees.service - fees.discount;
    let subtotal = items.reduce((n, i) => n + i.amount, 0);
    const target = printedSubtotal ?? (expected !== null ? expected - extra : null);
    const byUnit = items.reduce((n, i, k) => n + i.amount * (checks[k].mayBeUnit ? i.qty : 1), 0);
    // Accept a unit-only column only with a header or an exact independent total.
    if (byUnit !== subtotal && (target === byUnit || (unitHeader && target === null))) {
      items.forEach((it, i) => {
        if (!checks[i].mayBeUnit || !allowedAmount(it.amount * it.qty)) return;
        checks[i].printedUnit = it.amount;
        it.amount *= it.qty;
        checks[i].inferred = true;
        checks[i].risk = true;
        flagged.push(checks[i].line);
      });
      subtotal = items.reduce((n, i) => n + i.amount, 0);
    }
    const total = subtotal + extra;
    return {
      items,
      fees,
      expected,
      skipped,
      flagged,
      checks,
      printedSubtotal,
      subtotal,
      total,
      matched: expected !== null && expected === total && items.length > 0,
      subtotalMismatch: printedSubtotal !== null && printedSubtotal !== subtotal,
    };
  }
  return {
    need,
    Problem,
    digits,
    money,
    clean,
    config,
    feeKeys,
    create,
    allocate,
    reserved,
    calc,
    act,
    project,
    brief,
    parseReceipt,
    payment,
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Sofra;
