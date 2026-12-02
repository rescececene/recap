// Canvas 2D basics for the recap image (the riso/zine collage look): fonts and their vertical metrics,
// text measuring, wrapping and drawing, seeded randomness and the strip range. No layout decisions here.

export const W = 1000;

// Device fonts only for glyphs the bundled subsets lack (rare syllables, emoji, Japanese in video titles).
const FALLBACK = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", "Noto Sans CJK KR", sans-serif';
/** The four collage fonts (vendor/fonts, OFL): big titles and numbers, handwriting, marker notes, small captions. */
export const FAMILY = {
  bhs: `Bhs, ${FALLBACK}`, // Black Han Sans
  pen: `Pen, ${FALLBACK}`, // Nanum Pen Script
  dokdo: `Dokdo, ${FALLBACK}`, // Dokdo
  gowun: `Gowun, ${FALLBACK}`, // Gowun Dodum
};
/** CSS font string, e.g. font('bhs', 120). */
export const font = (fam, px) => `400 ${Math.round(px)}px ${FAMILY[fam]}`;
export const pxOf = (f) => Number(/(\d+(?:\.\d+)?)px/.exec(f)?.[1] ?? 16);
export const famOf = (f) => (/\bBhs\b/.test(f) ? 'bhs' : /\bPen\b/.test(f) ? 'pen' : /\bDokdo\b/.test(f) ? 'dokdo' : 'gowun');

// Vertical metrics per em: [ascent, descent] of the line box (hhea; Gowun Dodum's typo metrics, which browsers lay out with),
// and INK = where the letters really are around the baseline [top above, bottom below] (glyph bounds of Hangul and digits).
export const METRICS = { bhs: [0.79, 0.21], pen: [0.8, 0.2], dokdo: [0.696, 0.304], gowun: [0.88, 0.12] };
export const INK = { bhs: [0.77, 0.03], pen: [0.72, 0.14], dokdo: [0.62, 0.24], gowun: [0.86, 0.08] };
/** Distance from the top of a line box (height lh) to the baseline, as CSS places it. */
export const baseline = (fam, px, lh = px) => (lh - (METRICS[fam][0] + METRICS[fam][1]) * px) / 2 + METRICS[fam][0] * px;

/* ---------- text ---------- */
const SEG = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ko', { granularity: 'grapheme' }) : null;
/** Grapheme clusters (emoji with modifiers stay whole). */
export const chars = (s) => (SEG ? [...SEG.segment(String(s))].map((x) => x.segment) : [...String(s)]);

/** Width of a string drawn with letter spacing ls (per-character advance, like text()). */
export function textWidth(measure, f, s, ls = 0) {
  if (!ls) return measure(f, s);
  const cs = chars(s);
  let w = 0;
  for (const ch of cs) w += measure(f, ch);
  return w + ls * Math.max(0, cs.length - 1);
}

/**
 * One line of text at baseline y. o: {font, color, align 'left'|'center'|'right', ls, alpha}.
 * Letter spacing is drawn character by character so every browser lays it out the same.
 */
export function text(ctx, s, x, y, o) {
  const str = String(s);
  if (!str) return 0;
  ctx.font = o.font;
  const ls = o.ls ?? 0;
  const m = (f, t) => ctx.measureText(t).width;
  const w = textWidth(m, o.font, str, ls);
  const x0 = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (o.alpha != null) { ctx.save(); ctx.globalAlpha = o.alpha; }
  ctx.fillStyle = o.color;
  if (!ls) ctx.fillText(str, x0, y);
  else {
    let cx = x0;
    for (const ch of chars(str)) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + ls; }
  }
  if (o.alpha != null) ctx.restore();
  return w;
}

/** Cut s to fit maxW, ending with '…'. */
export function ellipsize(measure, f, s, maxW, ls = 0) {
  const str = String(s);
  if (textWidth(measure, f, str, ls) <= maxW) return str;
  const cs = chars(str);
  let lo = 0;
  let hi = cs.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (textWidth(measure, f, `${cs.slice(0, mid).join('').trimEnd()}…`, ls) <= maxW) lo = mid; else hi = mid - 1;
  }
  return `${cs.slice(0, lo).join('').trimEnd()}…`;
}

/**
 * Wrap at spaces (Korean keep-all), at most maxLines; words longer than a line are cut by character;
 * the last line ends with '…' when text is left over.
 */
export function wrapText(measure, f, s, maxW, maxLines = 3, ls = 0) {
  const words = String(s).trim().split(/\s+/).filter(Boolean);
  const fits = (t) => textWidth(measure, f, t, ls) <= maxW;
  const lines = [];
  let cur = '';
  for (let wi = 0; wi < words.length; wi++) {
    const word = words[wi];
    const cand = cur ? `${cur} ${word}` : word;
    if (fits(cand)) { cur = cand; continue; }
    if (cur) { lines.push(cur); cur = ''; }
    if (fits(word)) { cur = word; continue; }
    let piece = '';
    for (const ch of chars(word)) {
      if (fits(piece + ch)) piece += ch;
      else { lines.push(piece); piece = ch; }
    }
    cur = piece;
  }
  if (cur) lines.push(cur);
  // a one-syllable word ('이', '그', '또') does not end a line when it can open the next one
  for (let i = 0; i + 1 < lines.length; i++) {
    const ws = lines[i].split(' ');
    const last = ws[ws.length - 1];
    if (ws.length < 2 || chars(last).length !== 1 || !/[가-힣]/.test(last)) continue;
    const next = `${last} ${lines[i + 1]}`;
    if (fits(next)) { lines[i] = ws.slice(0, -1).join(' '); lines[i + 1] = next; }
  }
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = ellipsize(measure, f, `${kept[maxLines - 1]} ${lines.slice(maxLines).join(' ')}`, maxW, ls);
  return kept;
}

/** A line (not the last) that ends with a one-syllable word. */
const orphan = (lines) => lines.slice(0, -1).some((l) => { const ws = l.split(' '); const w = ws[ws.length - 1]; return ws.length > 1 && chars(w).length === 1 && /[가-힣]/.test(w); });

/** Like wrapText, but lines of similar length (CSS text-wrap: balance) when it needs 2+ lines without cutting. */
export function wrapBalanced(measure, f, s, maxW, maxLines = 3, ls = 0) {
  const base = wrapText(measure, f, s, maxW, maxLines, ls);
  if (base.length < 2 || base[base.length - 1].endsWith('…')) return base;
  const allowOrphan = orphan(base);
  let lo = maxW * 0.4;
  let hi = maxW;
  let best = base;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    const t = wrapText(measure, f, s, mid, maxLines, ls);
    if (t.length === base.length && !t[t.length - 1].endsWith('…') && (allowOrphan || !orphan(t))) { best = t; hi = mid; } else lo = mid;
  }
  return best;
}

/* ---------- shapes ---------- */
export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

/* ---------- seeded randomness ---------- */
export function rng(seed) {
  let s = (seed >>> 0) % 4294967296;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** Visible local y-range of the strip being drawn (everything when unknown). */
export function visibleRange(ctx, height) {
  const m = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
  const ch = ctx.canvas && typeof ctx.canvas.height === 'number' ? ctx.canvas.height : null;
  if (!m || ch == null || !m.d) return [0, height];
  const top = -m.f / m.d;
  return [top - 4, top + ch / m.d + 4];
}
