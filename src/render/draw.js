// Canvas 2D primitives for the recap image (the v4 'real map' look). No layout decisions here:
// colors, fonts, text (letter spacing, halo, wrapping), hand-drawn ring/arrow, route curves and small map parts.

export const W = 1000;

export const C = {
  paper: '#F2EFE7', ink: '#1E3A33', ink2: '#5C6B65', mapbg: '#F0ECE3', street: '#FBF9F4', sub: '#3F5049',
  acc: '#C0402A', accN: '#E8775B', tint: '#F5E2D8', tintN: '#3A2B28', nb: '#1C2A33', lit: '#E9C47A',
  tun: '#101716', tunText: '#8E9A96', night: '#EFEAE0', nightSub: '#B9C2BD', black: '#111111', white: '#FFFFFF',
  rule: '#C9CBC2', titleText: '#F2EDE2', kickInk: '#E9DDBF',
};

// Device fonts only for glyphs the bundled subsets lack (rare syllables, emoji, Japanese in video titles).
const FALLBACK = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", "Noto Sans CJK KR", sans-serif';
const FAMILY = { sr: `Sr, ${FALLBACK}`, ds: `Ds, Sr, ${FALLBACK}`, sn: `Sn, ${FALLBACK}` };
// Weights that exist in vendor/fonts (others would be synthesized or substituted): Sr 400/700/800/900, Ds 400, Sn 800.
const WEIGHTS = { sr: [400, 700, 800, 900], ds: [400], sn: [800] };
const snap = (fam, w) => WEIGHTS[fam].reduce((b, x) => (Math.abs(x - w) < Math.abs(b - w) || (Math.abs(x - w) === Math.abs(b - w) && x > b) ? x : b));
/** CSS font string, e.g. font('sr', 700, 38). */
export const font = (fam, weight, px) => `${snap(fam, weight)} ${px}px ${FAMILY[fam]}`;
export const pxOf = (f) => Number(/(\d+(?:\.\d+)?)px/.exec(f)?.[1] ?? 16);

// Vertical metrics (hhea ascent/descent per em) so a baseline can sit inside a CSS-like line box.
const METRICS = { sr: [1.151, 0.286], ds: [1.036, 0.335], sn: [0.798, 0.202] };
/** Distance from the top of a line box (height lh) to the baseline, as CSS places it. */
export const baseline = (fam, px, lh) => (lh - (METRICS[fam][0] + METRICS[fam][1]) * px) / 2 + METRICS[fam][0] * px;

/* ---------- text ---------- */
const SEG = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ko', { granularity: 'grapheme' }) : null;
/** Grapheme clusters (emoji with modifiers stay whole). */
export const chars = (s) => (SEG ? [...SEG.segment(String(s))].map((x) => x.segment) : [...String(s)]);

/** Width of a string drawn with letter spacing ls (per-character advance, like draw()). */
export function textWidth(measure, f, s, ls = 0) {
  if (!ls) return measure(f, s);
  const cs = chars(s);
  let w = 0;
  for (const ch of cs) w += measure(f, ch);
  return w + ls * Math.max(0, cs.length - 1);
}

/**
 * One line of text at baseline y. o: {font, color, align 'left'|'center'|'right', ls, halo, haloW, alpha}.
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
  const run = (fn) => {
    if (!ls) { fn(str, x0); return; }
    let cx = x0;
    for (const ch of chars(str)) { fn(ch, cx); cx += ctx.measureText(ch).width + ls; }
  };
  if (o.alpha != null) { ctx.save(); ctx.globalAlpha = o.alpha; }
  if (o.halo) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = o.haloW ?? 10;
    ctx.strokeStyle = o.halo;
    run((t, cx) => ctx.strokeText(t, cx, y));
  }
  ctx.fillStyle = o.color;
  run((t, cx) => ctx.fillText(t, cx, y));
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
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = ellipsize(measure, f, `${kept[maxLines - 1]} ${lines.slice(maxLines).join(' ')}`, maxW, ls);
  return kept;
}

/** Like wrapText, but lines of similar length (CSS text-wrap: balance) when it needs 2+ lines without cutting. */
export function wrapBalanced(measure, f, s, maxW, maxLines = 3, ls = 0) {
  const base = wrapText(measure, f, s, maxW, maxLines, ls);
  if (base.length < 2 || base[base.length - 1].endsWith('…')) return base;
  let lo = maxW * 0.4;
  let hi = maxW;
  let best = base;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    const t = wrapText(measure, f, s, mid, maxLines, ls);
    if (t.length === base.length && !t[t.length - 1].endsWith('…')) { best = t; hi = mid; } else lo = mid;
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

export function fillRect(ctx, x, y, w, h, color, alpha) {
  if (alpha != null) { ctx.save(); ctx.globalAlpha = alpha; }
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  if (alpha != null) ctx.restore();
}

export function line(ctx, x1, y1, x2, y2, color, width, dash) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  if (dash) ctx.setLineDash(dash);
  ctx.stroke();
  ctx.restore();
}

export function circle(ctx, x, y, r, fill, stroke, sw) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = sw ?? 1; ctx.stroke(); }
}

/* ---------- seeded randomness (same as the v4 draft's annotate()) ---------- */
export function rng(seed) {
  let s = (seed >>> 0) % 4294967296;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** Hand-drawn ellipse around (cx, cy): wobbling radius, ends overlapping, slightly tilted. */
export function handRing(ctx, cx, cy, rx, ry, R, color, width = 6) {
  const a0 = -2.7 + R() * 0.5;
  const n = 96;
  const tot = Math.PI * 2 + 0.5 + R() * 0.25;
  const k1 = R() * 6;
  const k2 = R() * 6;
  const rot = ((-3 + R() * 2) * Math.PI) / 180;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = a0 + tot * t;
    const w = 1 + 0.04 * Math.sin(a * 2 + k1) + 0.028 * Math.sin(a * 3 + k2) + (t * 0.09 - 0.045);
    const px = rx * w * Math.cos(a);
    const py = ry * w * Math.sin(a) + 0.07 * ry * Math.cos(a + k1);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

/** Hand-drawn arrow from (x1, y1) to (x2, y2): a bent stroke and two uneven barbs. */
export function handArrow(ctx, x1, y1, x2, y2, R, color, width = 5) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L;
  const ny = dx / L;
  const b = (R() - 0.5) * 0.5 * L + 0.12 * L;
  const mx = (x1 + x2) / 2 + nx * b;
  const my = (y1 + y2) / 2 + ny * b;
  const ang = Math.atan2(y2 - my, x2 - mx);
  const h = 24;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(mx, my, x2, y2);
  ctx.moveTo(x2 - h * Math.cos(ang - 0.5), y2 - h * Math.sin(ang - 0.5));
  ctx.lineTo(x2, y2);
  ctx.lineTo(x2 - (h + 5) * Math.cos(ang + 0.58), y2 - (h + 5) * Math.sin(ang + 0.58));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

/* ---------- route curves ---------- */
/** Path through pts with vertical tangents at every point (the drafts' smooth()). */
export function routePath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    if (x0 === x1) ctx.lineTo(x1, y1);
    else {
      const my = (y0 + y1) / 2;
      ctx.bezierCurveTo(x0, my, x1, my, x1, y1);
    }
  }
}

/** x of that curve at height y (points sorted by y; straight up/down beyond the ends). */
export function routeXAt(pts, y) {
  if (!pts.length) return W / 2;
  if (y <= pts[0][1]) return pts[0][0];
  if (y >= pts[pts.length - 1][1]) return pts[pts.length - 1][0];
  let lo = 0;
  let hi = pts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid][1] <= y) lo = mid; else hi = mid;
  }
  const [x0, y0] = pts[lo];
  const [x1, y1] = pts[hi];
  if (x0 === x1 || y1 === y0) return x0;
  // cubic (x0,y0) (x0,my) (x1,my) (x1,y1): y(t) is monotone, solve by bisection
  const my = (y0 + y1) / 2;
  const by = (t) => (1 - t) ** 3 * y0 + 3 * (1 - t) ** 2 * t * my + 3 * (1 - t) * t * t * my + t ** 3 * y1;
  let a = 0;
  let b = 1;
  for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (by(m) < y) a = m; else b = m; }
  const t = (a + b) / 2;
  return (1 - t) ** 3 * x0 + 3 * (1 - t) ** 2 * t * x0 + 3 * (1 - t) * t * t * x1 + t ** 3 * x1;
}

/** Stroke a route with a light casing (walked road) or as dots (road not walked). */
export function strokeRoute(ctx, pts, style) {
  ctx.save();
  routePath(ctx, pts);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (style.dots) {
    ctx.strokeStyle = style.case;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 18;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.setLineDash([0, 16]);
    ctx.strokeStyle = style.color;
    ctx.lineWidth = style.width ?? 7;
    ctx.stroke();
  } else {
    ctx.strokeStyle = style.case;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 20;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = style.color;
    ctx.lineWidth = style.width ?? 9;
    ctx.stroke();
  }
  ctx.restore();
}

/* ---------- map parts ---------- */
/** Numbered circle of the fan's own record (v4 mark()). */
export function numMark(ctx, x, y, n, { night = false, big = false } = {}) {
  const r = big ? 36 : 30;
  circle(ctx, x, y, r + 5, night ? C.nb : C.street);
  circle(ctx, x, y, r, night ? C.accN : C.acc);
  text(ctx, String(n), x, y + 12, { font: font('ds', 400, 34), color: night ? C.nb : C.paper, align: 'center' });
}

/** Small numbered dot (legend, folded map). */
export function numDot(ctx, x, y, n, r = 26) {
  circle(ctx, x, y, r, C.acc);
  text(ctx, String(n), x, y + 12, { font: font('ds', 400, 34), color: C.paper, align: 'center' });
}

/** Everyone's landmark (text-only label): ink dot with a light ring. */
export function landmarkDot(ctx, x, y, night = false) {
  circle(ctx, x, y, 9, night ? C.night : C.ink, night ? C.tun : C.mapbg, 3);
}

/** A real place: paper ring with a thick ink stroke. */
export function placeRing(ctx, x, y, night = false) {
  circle(ctx, x, y, 17, night ? C.tun : C.paper, night ? C.night : C.ink, 7);
}

/** Pale rounded backing behind map lettering so map names under it don't clash. */
export function plate(ctx, x, y, w, h, color, alpha = 0.8) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.restore();
}

/** One car of the traffic jam (v4 jam): body, lit windscreen, two tail lights. */
export function car(ctx, x, y) {
  ctx.save();
  roundRect(ctx, x - 13, y - 22, 26, 44, 7);
  ctx.fillStyle = '#56636F';
  ctx.fill();
  ctx.strokeStyle = '#1A242B';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  roundRect(ctx, x - 9, y - 12, 18, 10, 2);
  ctx.fillStyle = C.lit;
  ctx.fill();
  circle(ctx, x - 7, y + 19, 3, C.accN);
  circle(ctx, x + 7, y + 19, 3, C.accN);
  ctx.restore();
}

/** Spiral of `turns` laps from radius r0 in to r1 (the roundabout of the most-repeated video). */
export function spiral(ctx, cx, cy, r0, r1, turns, color, width = 1.6) {
  const per = 140;
  const n = turns * per;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy - r0 - 6);
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 + (i / per) * 2 * Math.PI;
    const rr = r0 - ((r0 - r1) * i) / n;
    ctx.lineTo(cx + rr * Math.cos(a), cy + rr * Math.sin(a));
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

/** Rotated rounded stamp with two lines (칭호 '882 일째', '예시'). */
export function stamp(ctx, cx, cy, size, big, small, { rot = 6, color = C.acc, ink = C.paper, bigFont, smallFont } = {}) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((rot * Math.PI) / 180);
  const h = size / 2;
  roundRect(ctx, -h, -h, size, size, size * 0.125);
  ctx.fillStyle = color;
  ctx.fill();
  roundRect(ctx, -h + 13, -h + 13, size - 26, size - 26, size * 0.087);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.stroke();
  if (small) {
    text(ctx, big, 0, size * 0.05, { font: bigFont ?? font('ds', 400, Math.round(size * 0.48)), color: ink, align: 'center', ls: -2 });
    text(ctx, small, 0, size * 0.31, { font: smallFont ?? font('sr', 700, 36), color: ink, align: 'center', ls: 6 });
  } else {
    text(ctx, big, 0, size * 0.14, { font: bigFont ?? font('sr', 800, Math.round(size * 0.36)), color: ink, align: 'center', ls: 2 });
  }
  ctx.restore();
}

/** Visible local y-range of the strip being drawn (everything when unknown). */
export function visibleRange(ctx, height) {
  const m = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
  const ch = ctx.canvas && typeof ctx.canvas.height === 'number' ? ctx.canvas.height : null;
  if (!m || ch == null || !m.d) return [0, height];
  const top = -m.f / m.d;
  return [top - 4, top + ch / m.d + 4];
}
