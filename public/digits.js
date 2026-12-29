/* Secondary reader for clear, right-aligned Arabic receipts with a separate
 * left-hand amount column. All comparisons use the browser's local fonts.
 * It deliberately skips ambiguous columns, decimal points and joined glyphs.
 */
'use strict';
const SofraColumns = (() => {
  const W = 16,
    H = 24;
  function bitmap(canvas) {
    const w = canvas.width,
      h = canvas.height,
      ctx = canvas.getContext('2d', { willReadFrequently: true });
    const rgba = ctx.getImageData(0, 0, w, h).data,
      ink = new Uint8Array(w * h);
    let count = 0;
    for (let i = 0; i < ink.length; i++) {
      const p = 4 * i;
      ink[i] = rgba[p + 3] >= 150 && rgba[p] + rgba[p + 1] * 2 + rgba[p + 2] < 640 ? 1 : 0;
      count += ink[i];
    }
    return { w, h, ink, ratio: count / ink.length };
  }
  function runs(profile, min, bridge) {
    const out = [];
    for (let i = 0; i < profile.length; i++) {
      if (profile[i] < min) continue;
      const prev = out.at(-1);
      if (prev && i - prev.end <= bridge) prev.end = i + 1;
      else out.push({ start: i, end: i + 1 });
    }
    return out;
  }
  function shape(pic, x1, x2, y1, y2) {
    let a = x2,
      b = x1,
      c = y2,
      d = y1;
    for (let y = y1; y < y2; y++)
      for (let x = x1; x < x2; x++)
        if (pic.ink[y * pic.w + x]) {
          if (x < a) a = x;
          if (x >= b) b = x + 1;
          if (y < c) c = y;
          if (y >= d) d = y + 1;
        }
    if (b <= a || d <= c) return null;
    const width = b - a,
      height = d - c,
      grid = new Uint8Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        grid[y * W + x] =
          pic.ink[
            (c + Math.floor(((y + 0.5) * height) / H)) * pic.w + a + Math.floor(((x + 0.5) * width) / W)
          ];
      }
    return { width, height, ratio: width / height, grid };
  }
  function templates(make) {
    const sample = make(120, 120),
      ctx = sample.getContext('2d', { willReadFrequently: true }),
      patterns = [];
    for (const font of ['Ar', '"Noto Sans Arabic"', '"Noto Naskh Arabic"', 'Tahoma', 'Arial', 'sans-serif']) {
      for (const weight of ['400', '650']) {
        ctx.font = weight + ' 70px ' + font;
        ctx.textAlign = 'center';
        for (let digit = 0; digit < 10; digit++) {
          ctx.fillStyle = 'white';
          ctx.fillRect(0, 0, 120, 120);
          ctx.fillStyle = 'black';
          ctx.fillText(String.fromCharCode(1632 + digit), 60, 82);
          const a = shape(bitmap(sample), 0, 120, 0, 120);
          if (a) patterns.push({ ...a, digit: String(digit) });
        }
      }
    }
    return patterns;
  }
  function recognize(glyph, patterns, lineHeight) {
    if (!glyph || glyph.width < 2 || glyph.height < 3 || glyph.width > lineHeight * 0.98) return null;
    const scores = new Array(10).fill(1);
    for (const ref of patterns) {
      if ((ref.digit === '0') !== glyph.height < 0.48 * lineHeight) continue;
      let mismatch = 0;
      for (let i = 0; i < ref.grid.length; i++) mismatch += ref.grid[i] !== glyph.grid[i] ? 1 : 0;
      const score = mismatch / ref.grid.length + 0.16 * Math.abs(Math.log(ref.ratio / glyph.ratio));
      scores[ref.digit] = Math.min(score, scores[ref.digit]);
    }
    const score = Math.min(...scores),
      digit = scores.indexOf(score);
    if (score > 0.225 || scores.some((v, i) => i !== digit && v < score + 0.045)) return null;
    return { digit, score };
  }
  function improve(canvas, raw, make) {
    if (!/[ء-ي]/.test(raw)) return raw;
    const rows = raw
      .trim()
      .split(/\r?\n/)
      .filter((line) => line.trim());
    if (rows.length < 2) return raw;
    const pic = bitmap(canvas),
      { w, h, ink } = pic;
    if (pic.ratio < 0.002 || pic.ratio > 0.24) return raw;
    const ys = new Uint32Array(h);
    for (let j = 0; j < ink.length; j++) ys[Math.floor(j / w)] += ink[j];
    const lines = runs(ys, Math.max(2, w * 0.002), Math.max(3, Math.round((h / rows.length) * 0.17))).filter(
      (a) => a.end - a.start >= (h / rows.length) * 0.12,
    );
    if (lines.length !== rows.length) return raw;
    const patterns = templates(make);
    let count = 0;
    const improved = lines.map(({ start, end }, index) => {
      const text = rows[index],
        letters = text.match(/[ء-يً-ٟ]+/g);
      if (!letters || !letters.some((v) => v.length >= 2) || /[.%٪٫][0-9٠-٩]{1,2}\s*$/.test(text))
        return text;
      const xs = new Uint32Array(w);
      for (let y = start; y < end; y++) for (let x = 0; x < w; x++) xs[x] += ink[y * w + x];
      const chars = runs(xs, 1, 0).filter((c) => c.end - c.start >= 2);
      if (chars.length < 2) return text;
      const lh = end - start;
      const gap = chars.findIndex(
        (c, i) => i > 0 && c.start - chars[i - 1].end > Math.max(lh * 1.4, w * 0.085),
      );
      if (gap < 1 || gap > 5 || chars[gap - 1].end > w * 0.48) return text;
      const match = (c) => recognize(shape(pic, c.start, c.end, start, end), patterns, lh);
      const values = chars.slice(0, gap).map(match);
      if (values.some((v) => v === null) || values.every((v) => v.digit === 0) || values[0].digit === 0)
        return text;
      const amount = values.map((v) => v.digit).join('');
      const last = chars.at(-1),
        prev = chars.at(-2);
      const qty = last.start - prev.end > lh * 0.16 ? match(last) : null;
      const label = letters.join(' ');
      if (!qty && !/ضريب|توصيل|دليفري|خدم|خصم|جمال|مجموع/.test(label) && /^\s*[١-٩1-9]/.test(text))
        return text;
      count++;
      return (qty?.digit ? qty.digit + ' × ' : '') + label + '  ' + amount;
    });
    return count >= 2 ? improved.join('\n') : raw;
  }
  return { improve };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = SofraColumns;
