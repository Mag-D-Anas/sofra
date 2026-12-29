/* Local recognition and receipt-specific consistency checks. No photo leaves the browser. */
'use strict';
const SofraReader = (() => {
  const canvas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };
  function prepare(image, turns = 0, make = canvas) {
    const w0 = image.width,
      h0 = image.height;
    const scale = Math.min(2.5, 2600 / Math.max(w0, h0), 1440 / (turns % 2 ? h0 : w0));
    const w = Math.max(1, Math.round(w0 * scale)),
      h = Math.max(1, Math.round(h0 * scale));
    const out = make(turns % 2 ? h : w, turns % 2 ? w : h);
    const ctx = out.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.save();
    ctx.translate(out.width / 2, out.height / 2);
    ctx.rotate((Math.PI * turns) / 2);
    ctx.filter = 'grayscale(1) contrast(1.18)';
    ctx.drawImage(image, -w / 2, -h / 2, w, h);
    ctx.restore();
    return out;
  }
  // Estimate text baselines from the projection of dark pixels. Retain the
  // original canvas for a separate reading when contrast enhancement loses dots.
  function enhance(input, make = canvas) {
    const w = input.width,
      h = input.height,
      stride = w + 1;
    const image = input.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h);
    const data = image.data,
      gray = new Uint8Array(w * h),
      sums = new Uint32Array(stride * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        const i = y * w + x,
          j = i * 4;
        gray[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
        row += gray[i];
        sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1] + row;
      }
    }
    const radius = Math.max(12, Math.round(w / 38)),
      xs = [],
      ys = [];
    const step = Math.max(2, Math.round(Math.sqrt((w * h) / 180000)));
    for (let y = 0; y < h; y++) {
      const top = Math.max(0, y - radius),
        btm = Math.min(h, y + radius + 1);
      for (let x = 0; x < w; x++) {
        const i = y * w + x,
          left = Math.max(0, x - radius),
          right = Math.min(w, x + radius + 1);
        const mean =
          (sums[btm * stride + right] -
            sums[top * stride + right] -
            sums[btm * stride + left] +
            sums[top * stride + left]) /
          ((btm - top) * (right - left));
        const v = gray[i],
          drop = mean - v;
        const val = Math.min(255, Math.max(0, 254 - (drop - 6) * 4.6));
        data[4 * i] = data[4 * i + 1] = data[4 * i + 2] = val;
        if (
          drop > 30 &&
          x % step === 0 &&
          y % step === 0 &&
          x > w * 0.04 &&
          x < w * 0.96 &&
          y > h * 0.03 &&
          y < h * 0.97
        ) {
          xs.push(x - w / 2);
          ys.push(y);
        }
      }
    }
    const filtered = make(w, h);
    filtered.getContext('2d', { willReadFrequently: true }).putImageData(image, 0, 0);
    let angle = 0;
    if (xs.length > 120 && xs.length < 42000) {
      const bins = new Uint32Array(h + 2 * w + 12);
      function score(a) {
        bins.fill(0);
        const m = Math.tan((a * Math.PI) / 180);
        for (let i = 0; i < xs.length; i++) bins[Math.floor((ys[i] + w - xs[i] * m) / 3)]++;
        let s = 0;
        for (let i = 1; i < bins.length; i++) s += bins[i] * bins[i];
        return s;
      }
      const start = score(0);
      let best = start;
      for (let i = -32; i <= 32; i++) {
        const s = score(i / 4);
        if (s > best) {
          angle = i / 4;
          best = s;
        }
      }
      if (best < 1.07 * start || Math.abs(angle) < 0.45) angle = 0;
    }
    if (!angle) return { image: filtered, angle };
    const rad = (-angle * Math.PI) / 180;
    const target = make(
      Math.ceil(w * Math.cos(rad) + h * Math.abs(Math.sin(rad))),
      Math.ceil(h * Math.cos(rad) + w * Math.abs(Math.sin(rad))),
    );
    const ctx = target.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.translate(target.width / 2, target.height / 2);
    ctx.rotate(rad);
    ctx.drawImage(filtered, -w / 2, -h / 2);
    return { image: target, angle };
  }
  function assess(reading, parse) {
    const d = parse(reading.text),
      words = [];
    const rows = (reading.blocks || []).flatMap((b) => b.paragraphs || []).flatMap((p) => p.lines || []);
    const lines = reading.text.split(/\r?\n/);
    let at = 0;
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      const row = rows[at++];
      if (
        row &&
        (row.confidence < 65 || row.words?.some((w) => w.confidence < 70 && /[0-9٠-٩۰-۹]/.test(w.text)))
      )
        words.push(i);
    }
    const issues = d.checks.filter((c) => c.risk || words.includes(c.index)).length;
    const rank =
      (d.matched ? 10000 : 0) +
      (d.items.length ? 800 : 0) +
      (d.expected !== null ? 150 : 0) +
      (d.printedSubtotal !== null && !d.subtotalMismatch ? 380 : 0) -
      (d.subtotalMismatch ? 260 : 0) +
      Math.min(40, d.items.length) * 12 +
      Math.min(100, Math.max(0, reading.confidence || 0)) -
      16 * issues -
      23 * d.skipped.filter((x) => /\d/.test(x)).length -
      60 * d.checks.filter((c) => c.conflict).length;
    return { text: reading.text, raw: reading.raw, source: reading.source, d, words, rank };
  }
  function compare(readings, parse) {
    const candidates = readings
      .filter((r) => r.text?.trim())
      .map((r) => assess(r, parse))
      .sort((a, b) => b.rank - a.rank);
    const chosen = candidates[0];
    if (!chosen) throw Error('unreadable');
    const other = candidates.find((c) => c.source !== chosen.source);
    const rows = new Set();
    const norm = (v) => v.toLowerCase().replace(/[\sـ.\-]/g, '');
    for (const [i, it] of chosen.d.items.entries()) {
      const ch = chosen.d.checks[i],
        peer = other?.d.items[i];
      if (
        ch.risk ||
        chosen.words.includes(ch.index) ||
        !peer ||
        peer.qty !== it.qty ||
        peer.amount !== it.amount ||
        norm(peer.name) !== norm(it.name)
      )
        rows.add(i);
    }
    return {
      chosen,
      other,
      rows: [...rows],
      disagree:
        !other ||
        chosen.d.expected !== other.d.expected ||
        chosen.d.items.length !== other.d.items.length ||
        Object.keys(chosen.d.fees).some((k) => chosen.d.fees[k] !== other.d.fees[k]),
    };
  }
  async function recognize(worker, base, settings) {
    const { parse, improve, update, active } = settings;
    const results = [];
    async function run(source, input, psm) {
      if (!active()) throw Error('cancelled');
      update(source);
      await worker.setParameters({
        tessedit_pageseg_mode: psm,
        preserve_interword_spaces: '1',
        user_defined_dpi: '300',
      });
      const { data } = await worker.recognize(input, {}, { text: true, blocks: true });
      if (!active()) throw Error('cancelled');
      const raw = data.text.trim();
      let fixed = raw;
      if (/[ء-ي]/.test(raw)) {
        try {
          fixed = await improve(input, raw);
        } catch {}
      }
      const entry = { source, raw, confidence: data.confidence, blocks: data.blocks };
      results.push({ ...entry, text: fixed });
      if (fixed !== raw) results.push({ ...entry, text: raw });
    }
    await run(0, base, '6');
    if (!active()) throw Error('cancelled');
    try {
      const clean = enhance(base);
      await run(1, clean.image, '6');
      // A different layout model can recover separated columns and wrapped names.
      if (active() && !results.some((x) => parse(x.text).matched)) await run(2, clean.image, '4');
    } catch (err) {
      if (!active() || !results.some((x) => x.text)) throw err;
    }
    return compare(results, parse);
  }
  return { prepare, enhance, compare, recognize };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = SofraReader;
