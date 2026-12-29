/* One set of rules for the server, the offline example and the browser. All money is integer piastres. */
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
  const KINDS = ['cash', 'instapay', 'other'];
  const freshId = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');
  const isId = (v) => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v);
  function addPerson(r, data, credential = '') {
    need(r.people.length < 100, 'crowded');
    const name = clean(data.name);
    need(name.length && name.length <= 36, 'name');
    need(!r.people.some((p) => p.name.toLowerCase() === name.toLowerCase()), 'duplicate', 409);
    const id = r.next++;
    const color = Number.isInteger(data.color) && data.color >= 0 && data.color < 6 ? data.color : id % 6;
    const p = { id, name, color, credential, counts: r.items.map(() => 0), contact: '' };
    r.people.push(p);
    return p;
  }
  function deadline(value) {
    if (value == null) return null;
    need(Number.isSafeInteger(value) && value > 0 && value < Date.now() + 14 * 86400000, 'deadline');
    return value;
  }
  function place(raw) {
    const title = clean(raw.title),
      app = clean(raw.app);
    need(title.length && title.length <= 70, 'title');
    need(app.length <= 40, 'title');
    return { title, app, pay: payment(raw.pay || '') };
  }
  const base = (code) => ({
    code,
    people: [],
    orders: [],
    payments: [],
    links: {},
    unmatched: [],
    locked: false,
    next: 0,
    rev: 1,
    edition: 1,
    created: Date.now(),
  });
  // A bill that already has prices. Guests pick their own items.
  function create(code, data, credential) {
    const r = { ...base(code), app: '', ...config(data), stage: 'open', closes: null };
    addPerson(r, data, credential);
    return r;
  }
  // A round collects orders first. Prices arrive later from the checkout.
  function createRound(code, data, credential) {
    const r = {
      ...base(code),
      ...place(data),
      items: [],
      fees: { delivery: 0, service: 0, tax: 0, discount: 0 },
      mode: 'equal',
      stage: 'order',
      closes: deadline(data.closes),
    };
    addPerson(r, data, credential);
    return r;
  }
  const closed = (r, now = Date.now()) => r.stage !== 'order' || (r.closes !== null && r.closes <= now);
  function orderLine(d) {
    const name = clean(d.name),
      note = clean(d.note),
      backup = clean(d.backup);
    need(name.length && name.length <= 90, 'dish');
    need(Number.isInteger(d.qty) && d.qty >= 1 && d.qty <= 99, 'dish');
    need(note.length <= 140 && backup.length <= 90, 'dish');
    return { name, qty: d.qty, note, backup };
  }
  // Names typed by people and names printed by apps rarely agree exactly.
  function nameKey(raw) {
    const full = digits(clean(raw))
      .toLowerCase()
      .replace(/[\u064b-\u0652\u0640]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
    const short = full
      .replace(/(^| )(?:ساندوتش|ساندويتش|سندوتش|سندويتش|sandwich|sandwiches)(?= |$)/g, ' ')
      .replace(/ +/g, ' ')
      .trim();
    return short || full;
  }
  function likeness(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const x = a.split(' '),
      y = b.split(' ');
    const [few, many] = x.length <= y.length ? [x, y] : [y, x];
    if (few.every((w) => many.includes(w))) return 0.65 + (0.3 * few.length) / many.length;
    const pairs = (s) => {
      const t = s.replace(/ /g, '');
      return Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2));
    };
    const p = pairs(a),
      q = pairs(b);
    if (!p.length || !q.length) return 0;
    const rest = [...q];
    let same = 0;
    for (const g of p) {
      const i = rest.indexOf(g);
      if (i >= 0) {
        same++;
        rest.splice(i, 1);
      }
    }
    return (0.94 * 2 * same) / (p.length + q.length);
  }
  // Suggest who ordered each checkout line. Anything doubtful stays with the host.
  function suggest(orders, items, aliases = {}) {
    const keys = items.map((it) => nameKey(it.name)),
      free = items.map((it) => it.qty),
      unit = (i) => items[i].amount / items[i].qty;
    const groups = new Map(),
      links = {},
      unmatched = [],
      picks = [];
    const doubt = (o, maybe) =>
      unmatched.push({
        id: o.id,
        person: o.person,
        name: o.name,
        qty: o.qty,
        note: o.note,
        backup: o.backup,
        maybe,
      });
    for (const o of orders) {
      const typed = nameKey(o.name),
        known = aliases[typed];
      const scores = keys.map((k) => (known && k === known ? 1.01 : likeness(typed, k)));
      const best = Math.max(0, ...scores);
      const maybe = scores.flatMap((n, i) => (best >= 0.62 && n >= best - 0.04 ? [i] : []));
      if (!maybe.length || maybe.some((i) => unit(i) !== unit(maybe[0]))) {
        doubt(o, maybe);
        continue;
      }
      const g = maybe.join();
      groups.set(g, [...(groups.get(g) || []), { o, maybe }]);
    }
    for (const list of groups.values()) {
      const { maybe } = list[0];
      const wanted = list.reduce((n, x) => n + x.o.qty, 0),
        room = maybe.reduce((n, i) => n + free[i], 0);
      // More were ordered than charged. Only the host knows who went without.
      if (wanted > room && !maybe.some((i) => items[i].shared)) {
        for (const { o } of list) doubt(o, maybe);
        continue;
      }
      for (const { o } of list) {
        links[o.id] = maybe[0];
        if (items[maybe[0]].shared) {
          picks.push({ person: o.person, item: maybe[0], n: 1, shared: true });
          continue;
        }
        let left = o.qty;
        for (const i of maybe) {
          const n = Math.min(left, free[i]);
          if (!n) continue;
          free[i] -= n;
          left -= n;
          links[o.id] = i;
          picks.push({ person: o.person, item: i, n });
        }
      }
    }
    return { links, unmatched, picks };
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
  const live = (r, id) => (r.payments || []).filter((e) => e.person === id && !e.voided);
  const paidBy = (r, id) => live(r, id).reduce((n, e) => n + e.amount, 0);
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
      received = 0,
      outstanding = 0,
      extra = 0;
    people.forEach((p, i) => {
      p.total = p.food + p.delivery + p.service + p.tax + p.discount;
      p.paid = i ? paidBy(r, p.id) : 0;
      // Below zero means the host is holding money that belongs to this person.
      p.balance = i ? p.total - p.paid : 0;
      if (i) {
        due += p.total;
        received += p.paid;
        outstanding += Math.max(0, p.balance);
        extra += Math.max(0, -p.balance);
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
      outstanding,
      extra,
      settled: r.locked && !outstanding && !extra,
    };
  }
  // Applies one action in memory. Order lines and payments also return the row
  // that changed, because the server stores those separately from the bill.
  function act(r, actorId, d, credential = '') {
    need(d && typeof d.action === 'string');
    if (d.action === 'change') need(d.edition === r.edition, 'changed', 409);
    const actor = r.people.find((p) => p.id === actorId);
    const host = actorId === 0;
    const target = r.people.find((p) => p.id === (d.id ?? actorId));
    const checkRev = () => need(d.rev === r.rev, 'changed', 409);
    const hostOnly = () => need(host, 'forbidden', 403);
    const editable = () => need(!r.locked, 'locked', 409);
    const ownOrHost = () => need(target && (target === actor || host), 'forbidden', 403);
    const matching = () => {
      hostOnly();
      editable();
      need(r.stage === 'match', 'changed', 409);
    };
    const ordering = () => {
      need(r.stage === 'order', 'closed', 409);
      if (!host) need(!closed(r), 'closed', 409);
    };
    const entry = (amount, kind) => {
      need(isId(d.key));
      const old = r.payments.find((e) => e.id === d.key);
      if (old) {
        need(old.person === target.id, 'changed', 409);
        return { put: 'payments', row: old };
      }
      need(r.payments.length < 1000, 'crowded');
      const row = {
        id: d.key,
        person: target.id,
        contact: target.contact || '',
        amount,
        kind,
        by: actorId,
        at: Date.now(),
        voided: 0,
        voidedby: -1,
      };
      r.payments.push(row);
      return { put: 'payments', row };
    };
    if (d.action === 'join') {
      editable();
      need(r.stage !== 'match', 'closed', 409);
      need(!closed(r) || r.stage === 'open', 'closed', 409);
      need(!actor, 'joined', 409);
      addPerson(r, d, credential);
      r.rev++;
      return null;
    }
    need(actor, 'forbidden', 403);
    let effect = null;
    switch (d.action) {
      // Collecting orders
      case 'order': {
        ordering();
        ownOrHost();
        const line = orderLine(d);
        need(isId(d.key));
        const mine = r.orders.filter((o) => o.person === target.id);
        const old = r.orders.find((o) => o.id === d.key);
        need(old || (mine.length < 30 && r.orders.length < 600), 'crowded');
        need(!old || old.person === target.id, 'forbidden', 403);
        const row = { id: d.key, person: target.id, ...line, at: old?.at || Date.now() };
        if (old) Object.assign(old, row);
        else r.orders.push(row);
        return { put: 'orders', row };
      }
      case 'unorder': {
        ordering();
        const old = r.orders.find((o) => o.id === d.key);
        need(old, 'changed', 409);
        need(host || old.person === actorId, 'forbidden', 403);
        r.orders = r.orders.filter((o) => o !== old);
        return { drop: 'orders', id: old.id };
      }
      case 'closes':
        hostOnly();
        need(r.stage === 'order', 'changed', 409);
        r.closes = d.now === true ? Date.now() : deadline(d.closes);
        break;
      case 'info':
        hostOnly();
        checkRev();
        Object.assign(r, place(d));
        break;
      case 'checkout': {
        hostOnly();
        editable();
        checkRev();
        need(['order', 'match'].includes(r.stage), 'changed', 409);
        need(r.orders.length, 'noOrders');
        const { items, fees, mode } = config({ ...d.bill, title: r.title, pay: r.pay });
        const s = suggest(r.orders, items, d.aliases);
        Object.assign(r, { items, fees, mode, links: s.links, unmatched: s.unmatched, stage: 'match' });
        for (const p of r.people) p.counts = items.map(() => 0);
        for (const k of s.picks) {
          const p = r.people.find((x) => x.id === k.person);
          if (p) p.counts[k.item] = k.shared ? 1 : p.counts[k.item] + k.n;
        }
        r.edition++;
        break;
      }
      case 'collect':
        matching();
        checkRev();
        Object.assign(r, {
          stage: 'order',
          closes: null,
          items: [],
          fees: { delivery: 0, service: 0, tax: 0, discount: 0 },
          links: {},
          unmatched: [],
        });
        for (const p of r.people) p.counts = [];
        r.edition++;
        break;
      case 'assign': {
        matching();
        checkRev();
        const o = r.unmatched.find((x) => x.id === d.order),
          it = r.items[d.item];
        need(o && it && Number.isInteger(d.item), 'changed', 409);
        const p = r.people.find((x) => x.id === o.person);
        need(p, 'changed', 409);
        const n = it.shared ? o.qty : Math.min(o.qty, calc(r).remaining[d.item]);
        need(n > 0, 'taken', 409);
        p.counts[d.item] = it.shared ? 1 : p.counts[d.item] + n;
        r.links[o.id] = d.item;
        o.qty -= n;
        if (!o.qty) r.unmatched = r.unmatched.filter((x) => x !== o);
        break;
      }
      case 'gone':
        matching();
        checkRev();
        need(
          r.unmatched.some((x) => x.id === d.order),
          'changed',
          409,
        );
        r.unmatched = r.unmatched.filter((x) => x.id !== d.order);
        break;
      case 'share': {
        matching();
        checkRev();
        const it = r.items[d.item];
        need(it, 'changed', 409);
        it.shared = !it.shared;
        const taken = r.people.reduce((n, p) => n + p.counts[d.item], 0);
        for (const p of r.people)
          p.counts[d.item] = it.shared || taken <= it.qty ? Math.min(1, p.counts[d.item]) : 0;
        r.edition++;
        break;
      }
      // People
      case 'add':
        hostOnly();
        editable();
        addPerson(r, d).seat = freshId();
        break;
      case 'remove':
        hostOnly();
        editable();
        checkRev();
        need(target && target.id !== 0);
        need(!r.payments.some((e) => e.person === target.id), 'hasPayments', 409);
        r.people = r.people.filter((p) => p !== target);
        r.orders = r.orders.filter((o) => o.person !== target.id);
        r.unmatched = r.unmatched.filter((o) => o.person !== target.id);
        effect = { forget: target.id };
        break;
      case 'seat':
        hostOnly();
        need(target && target.id !== 0);
        target.seat = freshId();
        break;
      case 'contact':
        hostOnly();
        need(target && target.id !== 0 && (d.contact === '' || isId(d.contact)));
        need(
          !r.payments.some((e) => e.person === target.id && e.kind === 'credit' && !e.voided),
          'creditLinked',
          409,
        );
        need(!d.contact || !r.people.some((p) => p !== target && p.contact === d.contact), 'linked', 409);
        target.contact = d.contact;
        break;
      // Picking and splitting
      case 'change': {
        editable();
        need(r.stage === 'open' || (host && r.stage === 'match'), 'closed', 409);
        ownOrHost();
        const i = d.item,
          it = r.items[i];
        need(Number.isInteger(i) && it && [1, -1].includes(d.delta));
        const old = target.counts[i],
          next = old + d.delta;
        need(d.previous === old, 'changed', 409);
        need(next >= 0 && (it.shared ? next <= 1 : d.delta === -1 || calc(r).remaining[i] > 0), 'taken', 409);
        target.counts[i] = next;
        break;
      }
      case 'edit': {
        hostOnly();
        editable();
        checkRev();
        need(r.stage !== 'order', 'changed', 409);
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
        for (const p of r.people) p.counts = keys.map((k) => (k === null ? 0 : p.counts[k]));
        const moved = (i) => keys.indexOf(i);
        r.links = Object.fromEntries(
          Object.entries(r.links)
            .map(([o, i]) => [o, moved(i)])
            .filter(([, i]) => i >= 0),
        );
        for (const o of r.unmatched) o.maybe = o.maybe.map(moved).filter((i) => i >= 0);
        Object.assign(r, b);
        r.edition++;
        break;
      }
      case 'lock': {
        hostOnly();
        editable();
        checkRev();
        need(r.stage !== 'order', 'changed', 409);
        need(!r.unmatched.length, 'unmatched', 409);
        const c = calc(r);
        need(c.left === 0 && c.people.some((p) => p.active), 'unclaimed');
        need(c.people.reduce((a, b) => a + b.total, 0) === c.total, 'invalid');
        r.locked = true;
        r.edition++;
        if (r.stage === 'match') effect = { learn: lessons(r) };
        break;
      }
      case 'unlock':
        // Payments stay as recorded. Balances follow the corrected prices.
        hostOnly();
        checkRev();
        need(r.locked, 'changed', 409);
        r.locked = false;
        r.edition++;
        break;
      // Money
      case 'pay': {
        ownOrHost();
        need(target.id !== 0 && KINDS.includes(d.kind));
        need(allowedAmount(d.amount) && d.amount > 0, 'amount');
        return entry(d.amount, d.kind);
      }
      case 'return':
      case 'keep':
      case 'use': {
        hostOnly();
        need(target && target.id !== 0);
        if (r.payments.some((e) => e.id === d.key)) return entry(0, '');
        need(r.locked, 'changed', 409);
        const { balance } = calc(r).people.find((p) => p.id === target.id);
        need(d.balance === balance, 'changed', 409);
        if (d.action === 'use') {
          need(balance > 0, 'changed', 409);
          need(target.contact, 'linkFirst', 409);
          const available = Math.min(balance, d.available || 0);
          need(available > 0, 'noCredit', 409);
          return entry(available, 'credit');
        }
        need(balance < 0, 'changed', 409);
        if (d.action === 'keep') need(target.contact, 'linkFirst', 409);
        return entry(balance, d.action === 'keep' ? 'credit' : 'return');
      }
      case 'void': {
        const e = r.payments.find((x) => x.id === d.key);
        need(e && !e.voided, 'changed', 409);
        need(host || (e.person === actorId && e.by === actorId), 'forbidden', 403);
        e.voided = Date.now();
        e.voidedby = actorId;
        return { put: 'void', row: e };
      }
      case 'archive':
        hostOnly();
        r.archived = d.value === true;
        break;
      default:
        throw new Problem('invalid');
    }
    r.rev++;
    return effect;
  }
  // What a finished round teaches Sofra for the next one.
  function lessons(r) {
    const aliases = {},
      prices = {};
    for (const o of r.orders) {
      const i = r.links[o.id],
        p = r.people.find((x) => x.id === o.person);
      if (i === undefined || !p?.counts[i]) continue;
      const typed = nameKey(o.name),
        printed = nameKey(r.items[i].name);
      if (typed && typed !== printed) aliases[typed] = printed;
    }
    for (const it of r.items)
      prices[nameKey(it.name)] = { name: it.name, amount: Math.round(it.amount / it.qty) };
    return { aliases, prices };
  }
  const orderView = (r) =>
    r.orders
      .filter((o) => r.people.some((p) => p.id === o.person))
      .map(({ id, person, name, qty, note, backup }) => ({ id, person, name, qty, note, backup }));
  function project(r, id) {
    const me = r.people.find((p) => p.id === id);
    const status = { stage: r.stage, closes: r.closes, app: r.app || '' };
    if (!me)
      return {
        invite: true,
        code: r.code,
        title: r.title,
        host: r.people[0].name,
        locked: r.locked,
        count: r.people.length,
        ...status,
      };
    if (id !== 0) {
      // Guests see what everyone ordered. Never send another person's payments,
      // totals, contact link or invitation secret.
      const c = calc(r);
      const own = c.people.find((p) => p.id === id);
      const hidden = r.stage === 'match' && !r.locked;
      const items = hidden ? [] : r.items;
      const counts = (p) => (hidden ? [] : p.counts);
      return {
        code: r.code,
        me: id,
        title: r.title,
        rev: r.rev,
        edition: r.edition,
        locked: r.locked,
        ...status,
        mode: r.mode,
        fees: hidden ? { delivery: 0, service: 0, tax: 0, discount: 0 } : r.fees,
        items,
        orders: orderView(r),
        payments: r.payments.filter((e) => e.person === id),
        pay: r.locked && own.total > 0 ? r.pay : '',
        people: r.people.map((p) => ({ id: p.id, name: p.name, color: p.color, counts: counts(p) })),
        guestTotals: {
          people: [hidden ? { ...own, food: 0, total: 0, lines: [], active: false } : own],
          remaining: hidden ? [] : c.remaining,
          subtotal: hidden ? 0 : c.subtotal,
          total: hidden ? 0 : c.total,
          left: hidden ? 0 : c.left,
          settled: r.locked && own.balance === 0,
        },
      };
    }
    return {
      ...r,
      orders: orderView(r),
      me: id,
      people: r.people.map(({ credential, ...p }) => ({ ...p, joined: !!credential })),
    };
  }
  function brief(r) {
    const c = calc(r);
    return {
      code: r.code,
      title: r.title,
      app: r.app || '',
      created: r.created,
      stage: r.stage,
      locked: r.locked,
      closes: r.closes,
      archived: !!r.archived,
      count: r.people.length,
      total: c.total,
      people: r.people.slice(0, 4).map(({ name, color }) => ({ name, color })),
      shares: r.people
        .slice(1)
        .map((p, i) => ({ id: p.id, name: p.name, contact: p.contact || '', total: c.people[i + 1].total })),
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
    createRound,
    closed,
    allocate,
    calc,
    act,
    project,
    brief,
    nameKey,
    likeness,
    suggest,
    freshId,
    parseReceipt,
    payment,
  };
})();
globalThis.Sofra = Sofra;
export default Sofra;
