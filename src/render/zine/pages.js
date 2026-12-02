// The recap as a hand-made riso zine (approved draft 7): one page per story, grounds alternating paper / blue / yellow /
// black / pink. Each planner lays its page out top to bottom (measured text, seeded hand-made shapes) and returns
// {key, bg, height, els, keys, meta}; sections.js draws the elements. Deterministic: same stats + seed -> same pages.
import { W, font, textWidth, wrapBalanced, ellipsize, INK } from '../draw.js?v=20261202i';
import {
  PAL, INKC, PAPER, rnd, ringOps, strokeOps, arrowOps, tallyOps, tornPoly, stripPoly, tapePoly,
  rotExtent, rotExtentX, opsExtent, textExtent, textExtentX,
} from './kit.js?v=20261202i';
import { chooseTitle } from '../../title.js?v=20261202i';
import {
  envOf, buildTopics, littleTopic, dn, ds, kd, hm, partOfDay, clock12, timeKo, timeLong, dateKo, durKo, spanKo,
  dec, pct, N, clean, shortTitle, storyName,
} from './topics.js?v=20261202i';

export const SITE = 'rescececene.github.io/recap';
const X = 60;
const XR = 940;
const CW = XR - X;
const LEAD = { bhs: 0.98, pen: 1.12, dokdo: 1.1, gowun: 1.45 };
const BOTTOM = 96;
/** The 바람 지수 / 그날 나는 caps and how many story days a notebook page lists at most. */
export const NOTEBOOK_MAX = 8;
const BIG_DAYS = new Set(['comeback', 'win', 'debut', 'award', 'milestone', 'concert']);

/* ---------- page and element helpers ---------- */
function newPage(env, key, bg) {
  return { key, bg, pal: PAL[bg], els: [], keys: new Set(), y: 0, env, M: env.M, seed: env.seed, meta: { bg } };
}
const R = (P, k) => rnd(P.seed, `${P.key}|${k}`);
const U = (Rr, a, b) => a + (b - a) * Rr();
const inkBlend = (P) => P.pal.blend; // 'multiply' where ink prints over paper/yellow/pink, plain on blue/black

function push(P, e, z = 5) {
  e.z = e.z ?? z;
  P.els.push(e);
  return e;
}

/** One line of text, baseline at `base`. o: {align, rot, blend, ls (em), maxW, alpha, z}. */
function put(P, s, x, base, fam, px, color, o = {}) {
  const f = font(fam, px);
  const ls = (o.ls ?? 0) * px;
  const w = textWidth(P.M, f, s, ls);
  const align = o.align ?? 'left';
  const e = {
    t: 'text', s: String(s), x, y: base, f, color, align, rot: o.rot ?? 0, blend: o.blend ?? null, ls, w,
    maxW: o.maxW ?? (align === 'left' ? XR - x : align === 'right' ? x - X : CW),
  };
  if (o.alpha != null) e.alpha = o.alpha;
  [e.y0, e.y1] = textExtent(e);
  e.xr = textExtentX(e);
  return push(P, e, o.z ?? 5);
}

const fits = (P, fam, px, s, maxW, ls = 0) => textWidth(P.M, font(fam, px), s, ls * px) <= maxW;
/** Largest size from px down to pxMin (step 2) at which s fits maxW. */
function fitPx(P, fam, s, maxW, px, pxMin, ls = 0) {
  let p = px;
  while (p > pxMin && !fits(P, fam, p, s, maxW, ls)) p -= 2;
  return Math.max(pxMin, p);
}

/**
 * A text block from the current y: one line shrunk to fit, or wrapped (balanced) into maxLines, shrinking from px to
 * pxMin before anything is cut. Advances P.y to below the letters (+ gap). Returns the line elements and size.
 */
const MINPX = { bhs: 40, pen: 56, dokdo: 56, gowun: 34 };
function block(P, s, o) {
  const { fam, px, color } = o;
  if (!String(s ?? '').trim()) return { els: [], px, top: P.y, bottom: P.y, lines: [] }; // nothing to write (a title that was only emoji)
  const pxMin = Math.min(px, o.pxMin ?? Math.max(MINPX[fam], Math.round(px * 0.72)));
  const x = o.x ?? X;
  const maxW = o.maxW ?? XR - x;
  const maxLines = o.maxLines ?? 1;
  const align = o.align ?? 'left';
  let p = px;
  let lines;
  for (;;) {
    const f = font(fam, p);
    lines = maxLines === 1 ? [s] : wrapBalanced(P.M, f, s, maxW, maxLines);
    const ok = lines.every((l) => textWidth(P.M, f, l) <= maxW) && !lines[lines.length - 1].endsWith('…');
    if (ok || p <= pxMin) break;
    p = Math.max(pxMin, p - 2);
  }
  const f = font(fam, p);
  lines = lines.map((l) => (textWidth(P.M, f, l) <= maxW ? l : ellipsize(P.M, f, l, maxW)));
  const pitch = Math.round((o.lead ?? LEAD[fam]) * p);
  const top = P.y;
  let base = top + INK[fam][0] * p;
  const els = [];
  const ax = align === 'center' ? x + maxW / 2 : align === 'right' ? x + maxW : x;
  for (const l of lines) {
    els.push(put(P, l, ax, base, fam, p, color, { rot: o.rot, blend: o.blend, align, maxW, z: o.z }));
    base += pitch;
  }
  const bottom = Math.max(...els.map((e) => e.y1));
  P.y = bottom + (o.gap ?? 0);
  return { els, px: p, top, bottom, lines };
}

/** Big number with an optional smaller unit on the same baseline (Bhs), shrunk together to fit. */
function bigNum(P, numS, unit, o = {}) {
  const x = o.x ?? X;
  const maxW = o.maxW ?? XR - x;
  const ratio = o.unitRatio ?? 0.42;
  const gap = (p) => (unit ? p * 0.06 : 0);
  const width = (p) => textWidth(P.M, font('bhs', p), numS, -0.01 * p) + (unit ? gap(p) + textWidth(P.M, font('bhs', Math.max(56, Math.round(p * ratio))), unit) : 0);
  let p = o.px ?? 300;
  const pMin = o.pxMin ?? 120;
  while (p > pMin && width(p) > maxW) p -= 4;
  const top = P.y;
  const base = top + INK.bhs[0] * p;
  const ne = put(P, numS, x, base, 'bhs', p, o.color ?? P.pal.num, { blend: o.blend === undefined ? inkBlend(P) : o.blend, ls: -0.01, maxW });
  let ue = null;
  if (unit) {
    const up = Math.max(56, Math.round(p * ratio));
    ue = put(P, unit, x + ne.w + gap(p), base, 'bhs', up, o.unitColor ?? P.pal.fg, { maxW: maxW - ne.w - gap(p) });
  }
  P.y = base + INK.bhs[1] * p + (o.gap ?? 0);
  return { ne, ue, px: p, base, top, x0: x, x1: x + ne.w + (ue ? gap(p) + ue.w : 0) };
}

/** Letter box of a text element (unrotated): [x0, top, x1, bottom]. */
function boxOf(e) {
  const fam = /\bBhs\b/.test(e.f) ? 'bhs' : /\bPen\b/.test(e.f) ? 'pen' : /\bDokdo\b/.test(e.f) ? 'dokdo' : 'gowun';
  const px = Number(/(\d+)px/.exec(e.f)[1]);
  const x0 = e.align === 'center' ? e.x - e.w / 2 : e.align === 'right' ? e.x - e.w : e.x;
  return [x0, e.y - INK[fam][0] * px, x0 + e.w, e.y + INK[fam][1] * px];
}

/** Marker loop around a box [x0, y0, x1, y1] (draft hl()): drawn right over the words. */
function ringAround(P, box, color, key, o = {}) {
  const [x0, y0, x1, y1] = box;
  const padX = o.padX ?? 26;
  const padY = o.padY ?? 16;
  const Rr = R(P, `ring|${key}`);
  const ops = ringOps((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2 + padX, (y1 - y0) / 2 + padY, Rr, { tilt: o.tilt ?? U(Rr, -6, -2), wob: o.wob ?? 0.05 });
  const [a, b] = opsExtent(ops);
  return push(P, { t: 'path', ops, color, w: o.w ?? 6, blend: o.blend === undefined ? inkBlend(P) : o.blend, y0: a - 6, y1: b + 6, xr: [x0 - padX * 1.3, x1 + padX * 1.3] }, 6);
}

function arrow(P, x0, y0, x1, y1, color, key, o = {}) {
  const ops = arrowOps(x0, y0, x1, y1, R(P, `arrow|${key}`), { head: o.head ?? 24, bend: o.bend ?? 0.18 });
  const [a, b] = opsExtent(ops);
  return push(P, { t: 'path', ops, color, w: o.w ?? 5, blend: o.blend ?? null, y0: a - 6, y1: b + 6, xr: [Math.min(x0, x1) - 30, Math.max(x0, x1) + 30] }, 6);
}

/** Native width of a photo key: big 640, story 480, sprite cell 128. */
const nativeW = (key) => (key.startsWith('big:') ? 640 : key.startsWith('story:') ? 480 : 128);

/** A torn-out photo (never wider than the picture itself) with tape; returns its rotated bounds. */
function cutout(P, ph, x, y, w, rot, key, o = {}) {
  const pw = Math.min(w, nativeW(ph.key));
  const phH = Math.round((pw * 9) / 16);
  const m = 16;
  const bw = pw + 2 * m;
  const bh = phH + 2 * m;
  const Rr = R(P, `cut|${key}`);
  const cx = x + bw / 2;
  const cy = y + bh / 2;
  const [a, b] = rotExtent(x, y, bw, bh, rot);
  const xr = rotExtentX(x, y, bw, bh, rot);
  push(P, { t: 'cut', key: ph.key, cx, cy, bw, bh, m, pw, ph: phH, rot, poly: tornPoly(bw, bh, Rr), y0: a - 14, y1: b + 30, xr }, 2);
  P.keys.add(ph.key);
  // tape: one across the top edge, one on a lower corner (draft: 140-170 px strips at 4-30 degrees)
  const tapes = o.tapes ?? 2;
  const at = (u, v) => {
    const dx = (u - 0.5) * bw;
    const dy = (v - 0.5) * bh;
    const t = (rot * Math.PI) / 180;
    return [cx + dx * Math.cos(t) - dy * Math.sin(t), cy + dx * Math.sin(t) + dy * Math.cos(t)];
  };
  if (tapes >= 1) {
    const [tx, ty] = at(U(Rr, 0.22, 0.62), 0);
    tape(P, tx, ty, U(Rr, 130, 170), rot + U(Rr, -10, 6), `${key}|1`);
  }
  if (tapes >= 2) {
    const right = Rr() < 0.6;
    const [tx, ty] = at(right ? 0.97 : 0.03, 0.96);
    tape(P, Math.min(W - 70, Math.max(70, tx)), ty, U(Rr, 110, 140), rot + (right ? 1 : -1) * U(Rr, 25, 40), `${key}|2`);
  }
  return { x0: xr[0], x1: xr[1], y0: a, y1: b, cx, cy, bw, bh };
}

function tape(P, cx, cy, w, rot, key) {
  const pts = tapePoly(cx, cy, w, rot, R(P, `tape|${key}`));
  let y0 = Infinity; let y1 = -Infinity; let x0 = Infinity; let x1 = -Infinity;
  for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); }
  push(P, { t: 'tape', pts, y0: y0 - 4, y1: y1 + 6, xr: [x0, x1] }, 3);
}

/** Small contact-sheet frame. Sprite cells only up to 192 px wide; big/story pictures never above their own size. */
function frame(P, ph, x, y, w, h, o = {}) {
  const maxW = ph.key.startsWith('cell:') ? 192 : nativeW(ph.key);
  const ww = Math.min(w, maxW);
  const hh = Math.round((h * ww) / w);
  const b = o.border ?? 0;
  const [a, bb] = rotExtent(x - b, y - b, ww + 2 * b, hh + 2 * b, o.rot ?? 0);
  const xr = rotExtentX(x - b, y - b, ww + 2 * b, hh + 2 * b, o.rot ?? 0);
  push(P, { t: 'frame', key: ph.key, x, y, w: ww, h: hh, border: b, rot: o.rot ?? 0, label: o.label ? { s: o.label, f: font('gowun', 28) } : null, y0: a - 6, y1: bb + 10, xr }, 2);
  P.keys.add(ph.key);
  return { x0: x, y0: y, x1: x + ww, y1: y + hh };
}

/** Words for a sticker: two lines when it reads better (at a space, or halves of a long word). */
function stickerLines(s) {
  const t = String(s).trim();
  const words = t.split(/\s+/);
  if (words.length > 1) {
    // two lines as even as possible ('첫 1위 기수' -> '첫 1위' / '기수')
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' ');
      const b = words.slice(i).join(' ');
      const score = Math.max([...a].length, [...b].length);
      if (!best || score < best.score) best = { score, lines: [a, b] };
    }
    return best.lines;
  }
  const cs = [...t];
  return cs.length >= 5 ? [cs.slice(0, Math.ceil(cs.length / 2)).join(''), cs.slice(Math.ceil(cs.length / 2)).join('')] : [t];
}
function sticker(P, cx, cy, r, bg, lines, o = {}) {
  let px = o.px ?? 54;
  while (px > 34 && lines.some((l) => !fits(P, 'bhs', px, l, r * 1.55))) px -= 2;
  const f = font('bhs', px);
  const pitch = px * 1.05;
  const ls = lines.map((s, i) => ({ s, f, color: o.color ?? INKC.black, y: (i - (lines.length - 1) / 2) * pitch + 0.385 * px }));
  const e = push(P, { t: 'sticker', cx, cy, r, bg, lines: ls, rot: o.rot ?? -8, y0: cy - r - 12, y1: cy + r + 34, xr: [cx - r - 12, cx + r + 12] }, 7);
  e.texts = ls.map((l) => ({ s: l.s, f: l.f, w: textWidth(P.M, l.f, l.s), maxW: r * 1.55 }));
  return e;
}

/** Label-maker tape (다이모) with the 칭호. */
function dymo(P, x, y, s, o = {}) {
  const maxW = o.maxW ?? CW;
  let px = o.px ?? 64;
  const inner = (p) => textWidth(P.M, font('bhs', p), s, 0.06 * p);
  while (px > 40 && inner(px) + 68 > maxW) px -= 2;
  let str = s;
  if (inner(px) + 68 > maxW) str = ellipsize(P.M, font('bhs', px), s, maxW - 68, 0.06 * px);
  const f = font('bhs', px);
  const tw = textWidth(P.M, f, str, 0.06 * px);
  const w = Math.round(tw + 68);
  const h = Math.round(px + 36);
  const rot = o.rot ?? -2;
  const [a, b] = rotExtent(x, y, w, h, rot, x, y);
  const xr = rotExtentX(x, y, w, h, rot, x, y);
  const e = push(P, { t: 'dymo', x, y, w, h, s: str, f, ls: 0.06 * px, tx: 34, ty: 20 + INK.bhs[0] * px, bg: o.bg ?? INKC.black, rot, y0: a - 4, y1: b + 24, xr }, 7);
  e.texts = [{ s: str, f, w: tw, maxW: maxW - 68 }];
  return { e, x0: xr[0], x1: xr[1], y0: a, y1: b };
}

function exampleStamp(P, cx, cy) {
  if (!P.env.example) return;
  push(P, { t: 'exstamp', cx, cy, rot: -8, color: P.pal.ex, f: font('bhs', 50), y0: cy - 70, y1: cy + 70, xr: [cx - 95, cx + 95] }, 9);
  P.meta.example = true;
}
/** Where a page's first line starts: below a band kept free for the 예시 stamp in the example. */
function startAt(P, y) {
  P.y = y + (P.env.example ? 84 : 0);
  return P.y;
}

/** The fan's line from the bank (lines.js), handwritten. */
function handLine(P, s, o = {}) {
  if (!s) return null;
  return block(P, clean(s), { fam: 'pen', px: o.px ?? 76, pxMin: 60, color: o.color ?? P.pal.hand, maxLines: 3, rot: o.rot ?? -1.5, x: o.x ?? X, maxW: o.maxW ?? CW, gap: o.gap ?? 0, lead: 1.1 });
}

/** Little filled/empty tiles like a fraction drawn by hand (draft: three squares, one filled). */
function fractionSquares(P, a, b, x, y, maxW, key) {
  const gapR = 0.2;
  const perRow = b <= 10 ? b : 10;
  const s = Math.min(190, Math.floor(maxW / (perRow + gapR * (perRow - 1))));
  const gap = Math.round(s * gapR);
  const ops = [];
  const Rr = R(P, `sq|${key}`);
  for (let i = 0; i < b; i++) {
    const x0 = x + (i % perRow) * (s + gap);
    const y0 = y + Math.floor(i / perRow) * (s + gap);
    if (i < a) push(P, { t: 'poly', pts: [x0 + U(Rr, 0, 3), y0 + U(Rr, 0, 3), x0 + s - U(Rr, 0, 3), y0 + U(Rr, 0, 3), x0 + s - U(Rr, 0, 3), y0 + s - U(Rr, 0, 3), x0 + U(Rr, 0, 3), y0 + s - U(Rr, 0, 3)], fill: P.pal.fg, blend: inkBlend(P), y0: y0 - 4, y1: y0 + s + 4, xr: [x0, x0 + s] }, 4);
    const w = (k) => U(Rr, -k, k);
    strokeOps(x0, y0, x0 + s, y0 + w(2), Rr, { bend: 0.006, wob: 1.2 }, ops);
    strokeOps(x0 + s, y0 + w(2), x0 + s + w(2), y0 + s, Rr, { bend: 0.006, wob: 1.2 }, ops);
    strokeOps(x0 + s + w(2), y0 + s, x0, y0 + s + w(2), Rr, { bend: 0.006, wob: 1.2 }, ops);
    strokeOps(x0, y0 + s + w(2), x0 + w(2), y0, Rr, { bend: 0.006, wob: 1.2 }, ops);
  }
  const rows = Math.ceil(b / perRow);
  const [ya, yb] = opsExtent(ops);
  push(P, { t: 'path', ops, color: P.pal.fg, w: 7, blend: inkBlend(P), y0: ya - 6, y1: yb + 6, xr: [x - 6, x + perRow * (s + gap) + 6] }, 5);
  return y + rows * s + (rows - 1) * gap;
}

/** a out of b the way people say it: halves, thirds or quarters when close ('3개 보면 1개'), else tenths; 1 in N when rare. */
export function fractionOf(share) {
  if (!(share > 0)) return null;
  if (share >= 0.95) return [10, 10];
  if (share < 0.1) { const b = Math.min(40, Math.max(10, Math.round(1 / share))); return [1, b]; }
  for (let b = 2; b <= 4; b++) {
    const a = Math.round(share * b);
    if (a >= 1 && a < b && Math.abs(a / b - share) <= 0.025) return [a, b];
  }
  return [Math.min(9, Math.max(1, Math.round(share * 10))), 10];
}

/** A nice unit so that n / unit marks stay at most max. */
function unitFor(n, max) {
  if (n <= max) return 1;
  for (const u of [2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000]) if (n / u <= max) return u;
  return Math.ceil(n / max);
}

/* ---------- the plan ---------- */
/**
 * Every page of the recap image: [{key, bg, height, els, keys, meta}], in order.
 * opts: {seed, hideOthers, today (ms, optional)}.
 */
export function planZine(stats, assets, opts = {}) {
  const env = envOf(stats, assets, opts);
  const S = stats;
  const little = !!S.little || !env.entry;
  const specs = [{ key: 'cover', fixed: 'paper', make: (bg) => pageCover(env, bg) }];
  if (little) {
    const tp = littleTopic(env);
    specs.push({ key: 'p:little', make: (bg) => pageLittle(env, tp, bg) });
  } else {
    specs.push({ key: 'total', pref: 'blue', make: (bg) => pageTotal(env, bg) });
    for (const tp of buildTopics(env)) {
      const mk = PAGES[tp.id];
      if (!mk) continue;
      specs.push({ key: `p:${tp.id}`, fixed: tp.id === 'dawn' ? 'black' : undefined, pref: PREF[tp.id], make: (bg) => mk(env, tp, bg) });
    }
    if ((S.thatDay ?? []).length) specs.push({ key: 'notebook', fixed: 'paper', make: (bg) => pageNotebook(env, bg) });
    specs.push({ key: 'totals', pref: 'yellow', make: (bg) => pageTotals(env, bg) });
  }
  if (!opts.hideOthers) specs.push({ key: 'others', fixed: 'blue', make: (bg) => pageOthers(env, bg) });
  specs.push({ key: 'end', fixed: 'black', make: (bg) => pageEnd(env, bg) });
  assignGrounds(specs);
  return specs.map((sp) => finish(sp.make(sp.bg)));
}

const PREF = { streak: 'yellow', member: 'pink', comeback: 'pink', completion: 'yellow', anniv: 'yellow', binge: 'blue', song: 'pink', ontime: 'blue', live: 'blue' };

/**
 * Grounds change every page (paper, blue, yellow, black, pink; never the same twice in a row). Fixed pages keep theirs;
 * the rest are chosen together (a small shortest-path over the page list) so that paper and ink mostly alternate,
 * preferred inks are honoured, the same ink does not come back right after one page, and black stays rare.
 */
export function assignGrounds(specs) {
  const C = ['paper', 'blue', 'yellow', 'pink', 'black'];
  const n = specs.length;
  const key = (a, b) => a * 5 + b; // state: (colour two back, previous colour)
  let cost = new Map([[key(0, 0), { c: 0, path: [] }]]);
  for (let i = 0; i < n; i++) {
    const sp = specs[i];
    const next = new Map();
    const opts = sp.fixed ? [C.indexOf(sp.fixed)] : [0, 1, 2, 3, 4];
    for (const [k, st] of cost) {
      const p2 = Math.floor(k / 5);
      const p1 = k % 5;
      for (const c of opts) {
        if (i > 0 && c === p1) continue;
        let add = 0;
        if (!sp.fixed) {
          if (sp.pref && C[c] !== sp.pref) add += 3;
          if (C[c] === 'black') add += 2;
        }
        if (i > 0 && c !== 0 && p1 !== 0) add += 2.5; // two inks in a row
        if (i > 1 && c !== 0 && c === p2) add += 1; // the same ink right back
        const tot = st.c + add;
        const nk = key(p1, c);
        const cur = next.get(nk);
        if (!cur || tot < cur.c - 1e-9) next.set(nk, { c: tot, path: [...st.path, c] });
      }
    }
    cost = next;
  }
  let best = null;
  for (const st of cost.values()) if (!best || st.c < best.c - 1e-9) best = st;
  specs.forEach((sp, i) => { sp.bg = best ? C[best.path[i]] : sp.fixed ?? 'paper'; });
  return specs;
}

function finish(P) {
  const height = Math.max(400, Math.ceil(P.height ?? P.y + BOTTOM));
  const order = P.els.map((e, i) => ({ e, i })).sort((a, b) => (a.e.z ?? 5) - (b.e.z ?? 5) || a.i - b.i).map((x) => x.e);
  return { key: P.key, bg: P.bg, height, els: order, keys: [...P.keys], meta: { ...P.meta, bg: P.bg } };
}

/* ---------- cover ---------- */
function pageCover(env, bg) {
  const P = newPage(env, 'cover', bg);
  const { S, A, period } = env;
  const lines = period === '2026' ? ['26년', '너튜브', '결산'] : ['입덕부터', '너튜브', '결산'];
  P.meta.title = period === '2026' ? '26년 너튜브 결산 · 리센느편' : '너튜브 결산 · 리센느편 · 입덕부터';
  // the first two lines stay left of the sticker (it reaches down to the second line)
  const room = (i) => (i < 2 ? 630 : CW);
  let px = 250;
  lines.forEach((l, i) => { px = Math.min(px, fitPx(P, 'bhs', l, room(i), 250, 120, -0.01)); });
  const pitch = Math.round(px * 0.98);
  const top0 = 40;
  const titleEls = lines.map((l, i) => put(P, l, 52, top0 + i * pitch + 0.79 * px, 'bhs', px, INKC.blue, { blend: 'multiply', ls: -0.01, maxW: room(i) }));
  sticker(P, 825, 195, 125, INKC.yellow, ['리센느편'], { px: 54, rot: -10 });
  const l3top = top0 + 2 * pitch;
  const lastRight = 52 + titleEls[2].w;
  // collage of the most watched videos (pictures that can be shown large only; sprite cells as small prints)
  const pics = [];
  for (const x of S.top3 ?? []) {
    if (!env.fe(x.id)) continue;
    const ph = A.photo(x.id);
    if (ph) pics.push(ph);
  }
  const ax = Math.max(520, Math.round(lastRight + 50));
  const ay = l3top + Math.round(px * 0.44);
  const slots = [
    { x: ax, y: ay, w: Math.min(430, 940 - ax - 32), rot: 4 },
    { x: 40, y: ay + 220, w: 420, rot: -5 },
    { x: 560, y: ay + 320, w: 340, rot: -2 },
  ];
  let bottom = l3top + px * 0.82;
  pics.slice(0, 3).forEach((ph, i) => {
    const s = slots[i];
    if (ph.hi) {
      const c = cutout(P, ph, s.x, s.y, s.w, s.rot, `c${i}`, { tapes: i === 2 ? 1 : 2 });
      bottom = Math.max(bottom, c.y1);
    } else {
      const fw = 180;
      const f = frame(P, ph, s.x + 20, s.y + 20, fw, Math.round((fw * 9) / 16), { border: 10, rot: s.rot });
      tape(P, f.x0 + 60, f.y0 - 8, 110, s.rot - 8, `cf${i}`);
      bottom = Math.max(bottom, f.y1 + 20);
    }
  });
  const d = dymo(P, 48, Math.round(bottom + (pics.length ? 80 : 70)), chooseTitle(S), { px: 64, rot: -2, maxW: 880 });
  P.y = d.y1 + 70;
  // '98일 동안 9,184번 봄' with the count circled
  const n = S.resceneCount ?? 0;
  const days = env.days;
  const parts = n === 0 ? ['리센느 영상 아직', '0개', ''] : days ? [`${N(days)}일 동안`, `${N(n)}번`, '봄'] : ['리센느', `${N(n)}번`, '봄'];
  ringedLine(P, parts, 64, 'dokdo', 86, INKC.pink, INKC.pink, -2, 'cover', 870);
  if (env.example) { exampleStamp(P, 830, P.y + 80); P.y += 140; }
  P.height = P.y + 120;
  return P;
}

/**
 * pre + [word] + post on one baseline from the current y, with a marker loop around the middle word (room left on both
 * sides so the loop never runs over the neighbours). The whole line tilts by rot about its start.
 */
function ringedLine(P, parts, x, fam, pxMax, color, ringColor, rot, key, maxW = XR - x, o = {}) {
  const gapEm = 0.42;
  const width = (p) => {
    const f = font(fam, p);
    return parts.reduce((a, s) => a + (s ? textWidth(P.M, f, s) : 0), 0) + (parts[0] ? gapEm * p : 0) + (parts[2] ? gapEm * p : 0);
  };
  let p = pxMax;
  while (p > (o.pxMin ?? 56) && width(p) > maxW) p -= 2;
  const f = font(fam, p);
  const base = P.y + INK[fam][0] * p;
  const t = (rot * Math.PI) / 180;
  const at = (dx) => [x + dx * Math.cos(t), base + dx * Math.sin(t)];
  let dx = 0;
  const els = [];
  let ring = null;
  parts.forEach((s, i) => {
    if (!s) return;
    if (i === 1 && parts[0]) dx += gapEm * p;
    if (i === 2) dx += gapEm * p;
    const [ax, ay] = at(dx);
    const e = put(P, s, ax, ay, fam, p, color, { rot, maxW: x + maxW - ax, blend: o.blend });
    els.push(e);
    if (i === 1) {
      // the letter box of the word, moved to where the tilt puts its middle
      const [, y0, , y1] = boxOf(e);
      const [cx, cy] = at(dx + e.w / 2);
      const half = (y1 - y0) / 2;
      const mid = cy + (y0 - e.y) + half;
      ring = [cx - e.w / 2, mid - half, cx + e.w / 2, mid + half];
    }
    dx += e.w;
  });
  if (ring) ringAround(P, ring, ringColor, key, { padX: o.padX ?? Math.round(0.3 * p), padY: o.padY ?? Math.round(0.17 * p), tilt: rot - 3, w: o.w ?? 6, blend: o.ringBlend });
  P.y = Math.max(...els.map((e) => e.y1), ring ? ring[3] + 0.17 * p : 0) + (o.gap ?? 0);
  return { els, px: p, base };
}

/* ---------- total ---------- */
function pageTotal(env, bg) {
  const P = newPage(env, 'total', bg);
  const { S } = env;
  const pal = P.pal;
  startAt(P, 80);
  const days = env.days;
  block(P, days ? `${N(days)}일 동안 본 리센느 영상` : '본 리센느 영상', { fam: 'gowun', px: 44, color: pal.sub, gap: 40 });
  bigNum(P, N(S.resceneCount ?? 0), '번', { px: 300, pxMin: 160, color: pal.num, unitRatio: 0.4, maxW: 860, blend: inkBlend(P), gap: 50 });
  exampleStamp(P, 860, 58);
  if (days) {
    const avg = (S.resceneCount ?? 0) / days;
    const s = `하루 평균 ${avg >= 10 ? N(avg) : dec(avg)}번`;
    const px = fitPx(P, 'dokdo', s, 420, 84, 60);
    const w = textWidth(P.M, font('dokdo', px), s);
    const e = put(P, s, Math.max(X, XR - w - 10), P.y + INK.dokdo[0] * px, 'dokdo', px, pal.mark, { rot: -4 });
    P.y = e.y1 + 70;
  }
  const fr = fractionOf(S.share ?? 0);
  if (fr && S.ytCount > 0) {
    const [a, b] = fr;
    P.y = fractionSquares(P, a, b, 64, P.y, 860, 'total') + 56;
    const s = a === b ? `유튜브 ${b}개 보면 ${b}개 다 리센느` : `유튜브 ${b}개 보면 ${a}개는 리센느`;
    block(P, s, { fam: 'bhs', px: 70, pxMin: 48, color: pal.fg, gap: 34 });
    block(P, `유튜브 전체 ${N(S.ytCount)}개 중 ${pct(S.share ?? 0)}`, { fam: 'gowun', px: 36, color: pal.sub, gap: 56 });
  }
  handLine(P, env.L('total'), { color: pal.hand });
  return P;
}

/* ---------- pages per topic ---------- */
const PAGES = {
  start: pageStart, firstFancam: pageFirstFancam, firstSearch: pageFirstSearch, ring: pageRing, peak: pagePeak,
  comeback: pageComeback, streak: pageStreak, hiatus: pageHiatus, binge: pageBinge, dayRepeat: pageDayRepeat,
  dawn: pageDawn, member: pageMember, fast: pageFast, slow: pageSlow, ontime: pageOnTime, live: pageLive,
  completion: pageCompletion, song: pageSong, lowest: pageLowest, anniv: pageAnniv,
};

function topicPage(env, tp, bg) {
  const P = newPage(env, `p:${tp.id}`, bg);
  P.meta.topic = tp.id;
  exampleStamp(P, 860, 58);
  return P;
}

/** Photo with its caption (video title, small) — only for featurable videos (topics only carry those). */
function photoBlock(P, photo, o = {}) {
  if (!photo) return null;
  const ph = P.env.A.photo(photo.id);
  if (!ph) return null;
  const Rr = R(P, `pb|${o.key ?? ''}`);
  const rot = o.rot ?? U(Rr, -3.5, 3.5);
  let c;
  if (ph.hi) {
    const w = Math.min(o.w ?? 600, nativeW(ph.key));
    const x = o.x ?? (o.right ? XR - (w + 32) - 8 : X - 8);
    c = cutout(P, ph, x, P.y + 20, w, rot, o.key ?? 'p', { tapes: o.tapes ?? 2 });
  } else {
    // only the 128x72 sprite cell: a small print (<= 192 px) with the title beside it, never blown up
    const fw = 180;
    const x = o.x ?? (o.right ? XR - fw - 30 : X + 14);
    const top = P.y;
    const f = frame(P, ph, x, top + 30, fw, 101, { border: 10, rot: Math.max(-3, Math.min(3, rot)) });
    tape(P, f.x0 + 50, f.y0 - 12, 110, rot - 7, `${o.key ?? ''}|f`);
    c = { x0: f.x0 - 10, x1: f.x1 + 10, y0: f.y0 - 10, y1: f.y1 + 10, small: true };
    if (o.caption !== false && photo.title && !o.right) {
      const cap = shortTitle(photo.title);
      const cx = c.x1 + 36;
      if (cap) {
        P.y = top + 46;
        block(P, cap, { fam: 'gowun', px: 34, color: P.pal.sub, maxLines: 3, x: cx, maxW: XR - cx });
      }
      P.y = Math.max(P.y, c.y1) + 30;
      return c;
    }
  }
  P.y = c.y1 + 30;
  if (o.caption !== false && photo.title) {
    const cap = shortTitle(photo.title);
    if (cap) block(P, cap, { fam: 'gowun', px: 34, color: P.pal.sub, maxLines: 2, x: o.capX ?? X, maxW: o.capW ?? CW, gap: 0 });
  }
  return c;
}

/** A row of day circles: `days` of them (or one per unit), the last one filled (the day it happened). */
function dayRow(P, days, o = {}) {
  if (!(days > 0)) return;
  const unit = unitFor(days, 60);
  const n = Math.ceil(days / unit);
  const cols = 15;
  const pitch = 57;
  const r = 19;
  const items = [];
  for (let i = 0; i < n; i++) items.push(X + 24 + (i % cols) * pitch, P.y + r + 4 + Math.floor(i / cols) * pitch, r, i === n - 1 ? 1 : 0);
  const rows = Math.ceil(n / cols);
  push(P, { t: 'dots', items, onColor: o.on ?? P.pal.num2, offColor: P.pal.fg, blend: inkBlend(P), y0: P.y - 4, y1: P.y + rows * pitch + 8, xr: [X, XR] }, 4);
  P.y += rows * pitch + 8;
  block(P, unit > 1 ? `동그라미 하나 = ${unit}일` : '동그라미 하나 = 하루', { fam: 'gowun', px: 34, color: P.pal.sub });
}

function pageStart(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 70);
  block(P, '기록에 남은 첫 리센느 영상', { fam: 'gowun', px: 38, color: pal.sub, gap: 30, maxW: 700 });
  block(P, dateKo(tp.date, env.refYear), { fam: 'bhs', px: 150, pxMin: 90, color: pal.fg, gap: 34 });
  const [h, m] = hm(tp.t);
  ringedLine(P, [partOfDay(h), clock12(h, m), ''], X, 'bhs', 200, pal.num, pal.mark, 0, 'clock', 820, { pxMin: 110, blend: inkBlend(P), w: 7, gap: 70 });
  const say = stickerLines(tp.say);
  if (tp.photo && env.A.photo(tp.photo.id)) {
    const top = P.y;
    const c = photoBlock(P, tp.photo, { key: 'first', w: 560, caption: false });
    const space = XR - c.x1;
    const r = Math.min(120, Math.floor((space - 30) / 2));
    if (r >= 90) sticker(P, c.x1 + space / 2 + 10, top + (c.y1 - top) / 2 + 20, r, pal.mark === INKC.black ? INKC.yellow : INKC.pink, say, { color: PAPER, rot: 12 });
    else sticker(P, XR - 110, c.y1 - 20, 100, INKC.pink, say, { color: PAPER, rot: 12 });
    block(P, shortTitle(tp.title), { fam: 'gowun', px: 34, color: pal.sub, maxLines: 2, gap: 56 });
    handLine(P, tp.line, { px: 80 });
  } else {
    const top = P.y;
    handLine(P, tp.line, { px: 80, maxW: 620 });
    sticker(P, 805, Math.max(top + 120, P.y - 40), 115, INKC.pink, say, { color: PAPER, rot: 12 });
    P.y = Math.max(P.y, top + 260) + 40;
    if (tp.title) block(P, shortTitle(tp.title), { fam: 'gowun', px: 34, color: pal.sub, maxLines: 2 });
  }
  return P;
}

function pageFirstFancam(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 70);
  block(P, `처음 본 직캠 · ${dateKo(tp.date, env.refYear)}`, { fam: 'gowun', px: 38, color: pal.sub, gap: 30, maxW: 700 });
  block(P, tp.member ? `${tp.member} 직캠` : '첫 직캠', { fam: 'bhs', px: 140, pxMin: 90, color: pal.fg, gap: 30 });
  const b = bigNum(P, tp.days > 0 ? `${N(tp.days)}일` : '첫날', tp.days > 0 ? '만에' : null, { px: 240, pxMin: 120, color: pal.num2, unitRatio: 0.4, gap: 30 });
  sideNote(P, tp.say, b);
  dayRow(P, tp.days);
  P.y += 30;
  photoBlock(P, tp.photo, { key: 'fc', w: 600 });
  P.y += 50;
  handLine(P, tp.line);
  return P;
}

/** The marker note to the right of a big number when there is room, else under it. */
function sideNote(P, s, b, o = {}) {
  if (!s) return;
  const px = o.px ?? 80;
  const w = textWidth(P.M, font('dokdo', px), s);
  const x = b.x1 + 50;
  if (x + w <= XR + 20) put(P, s, x, b.base - (o.lift ?? 40), 'dokdo', px, P.pal.mark, { rot: -5, maxW: 980 - x });
  else {
    const bx = Math.max(X, XR - 40 - Math.min(w, CW));
    block(P, s, { fam: 'dokdo', px, color: P.pal.mark, rot: -4, x: bx, maxW: XR - bx, gap: 20 });
  }
}

function pageFirstSearch(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 70);
  block(P, '처음 직접 검색한 날', { fam: 'gowun', px: 38, color: pal.sub, gap: 30, maxW: 700 });
  block(P, dateKo(tp.date, env.refYear), { fam: 'bhs', px: 140, pxMin: 90, color: pal.fg, gap: 50 });
  // a search box drawn by hand, with the query in it
  const top = P.y;
  const h = 130;
  const Rr = R(P, 'box');
  push(P, { t: 'poly', pts: [X, top, XR, top + U(Rr, -3, 3), XR + U(Rr, -3, 3), top + h, X + U(Rr, -3, 3), top + h + U(Rr, -3, 3)], fill: '#fbfaf6', y0: top - 4, y1: top + h + 6, xr: [X - 4, XR + 4] }, 3);
  const ops = [];
  strokeOps(X, top, XR, top, Rr, { bend: 0.004, wob: 1 }, ops);
  strokeOps(XR, top, XR, top + h, Rr, { bend: 0.01, wob: 1 }, ops);
  strokeOps(XR, top + h, X, top + h, Rr, { bend: 0.004, wob: 1 }, ops);
  strokeOps(X, top + h, X, top, Rr, { bend: 0.01, wob: 1 }, ops);
  // magnifier
  const mx = XR - 80;
  const my = top + h / 2 - 8;
  ops.push(...ringOps(mx, my, 26, 26, Rr, { turns: 1.04, wob: 0.03, tilt: 0 }));
  strokeOps(mx + 19, my + 19, mx + 44, my + 44, Rr, { bend: 0.01, wob: 0.6 }, ops);
  push(P, { t: 'path', ops, color: INKC.black, w: 6, y0: top - 8, y1: top + h + 12, xr: [X - 6, XR + 6] }, 4);
  const q = `'${tp.q}'`;
  const qp = fitPx(P, 'gowun', q, CW - 180, 60, 38);
  const qs = fits(P, 'gowun', qp, q, CW - 180) ? q : ellipsize(P.M, font('gowun', qp), q, CW - 180);
  put(P, qs, X + 40, top + h / 2 + 0.36 * qp, 'gowun', qp, INKC.black, { maxW: CW - 180 });
  P.y = top + h + 60;
  bigNum(P, tp.days > 0 ? `입덕 ${N(tp.days)}일` : '입덕 첫날', tp.days > 0 ? '만에' : null, { px: 150, pxMin: 90, color: pal.num, unitRatio: 0.5, gap: 60 });
  handLine(P, tp.line);
  return P;
}

function pageRing(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 60);
  block(P, '같은 영상', { fam: 'bhs', px: 110, color: pal.fg, gap: 30, maxW: 700 });
  const b = bigNum(P, `${N(tp.count)}번`, null, { px: 300, pxMin: 160, color: pal.num2, gap: 70 });
  sideNote(P, tp.say, b, { px: 90, lift: 60 });
  const ph = tp.photo ? env.A.photo(tp.photo.id) : null;
  if (ph) {
    // contact sheet: the same picture once per watch (capped, the last one is the record)
    const n = tp.count;
    const show = n <= 20 ? n : 20;
    const fw = 192;
    const fh = 108;
    const px0 = 76;
    const pitchX = 212;
    const pitchY = 124;
    const top = P.y;
    let last = null;
    for (let i = 0; i < show; i++) {
      const x = px0 + (i % 4) * pitchX;
      const y = top + Math.floor(i / 4) * pitchY;
      const skip = n > 20 && i === 18;
      const no = n > 20 && i === 19 ? n : i + 1;
      if (skip) {
        put(P, '…', x + fw / 2, y + fh / 2 + 22, 'bhs', 64, pal.fg, { align: 'center', maxW: fw });
        continue;
      }
      last = frame(P, ph, x, y, fw, fh, { label: N(no) });
    }
    const rows = Math.ceil(show / 4);
    P.y = top + rows * pitchY;
    if (last) {
      ringAround(P, [last.x0, last.y0, last.x1, last.y1], pal.mark, 'last', { padX: 16, padY: 14 });
      const lx = last.x1 + 40;
      const note = `← ${N(n)}번째`;
      if (fits(P, 'dokdo', 56, note, 975 - lx)) put(P, note, lx, last.y0 + 64, 'dokdo', fitPx(P, 'dokdo', note, 975 - lx, 62, 56), pal.mark, { rot: -6, maxW: 975 - lx });
      else { P.y += 24; block(P, `${N(n)}번째`, { fam: 'dokdo', px: 62, color: pal.mark, x: Math.max(X, Math.min(last.x0, XR - 300)), rot: -6 }); }
    }
    P.y += 40;
  } else {
    const t = tallyOps(Math.min(tp.count, 400), 70, P.y, 860, R(P, 'tally'));
    push(P, { t: 'path', ops: t.ops, color: pal.fg, w: 4.5, blend: inkBlend(P), y0: P.y - 8, y1: P.y + t.h + 8, xr: [60, 940] }, 4);
    P.y += t.h + 60;
  }
  if (tp.photo?.title) block(P, shortTitle(tp.photo.title), { fam: 'gowun', px: 38, color: pal.sub, maxLines: 2, gap: 14 });
  if (tp.dur) block(P, `${durKo(tp.dur)}짜리라 합치면 ${spanKo(tp.dur * tp.count)}`, { fam: 'gowun', px: 38, color: pal.sub, gap: 0 });
  P.y += 56;
  handLine(P, tp.line, { color: pal.mark === INKC.black ? pal.hand : pal.mark, px: 80, rot: -3 });
  return P;
}

function pagePeak(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 60);
  block(P, `${dateKo(tp.date, env.refYear)}, 하루에`, { fam: 'bhs', px: 96, pxMin: 70, color: pal.fg, gap: 20, maxW: 720 });
  bigNum(P, N(tp.count), '개', { px: 400, pxMin: 180, color: pal.num, unitRatio: 0.38, gap: 60 });
  const unit = unitFor(tp.count, 400);
  const marks = Math.ceil(tp.count / unit);
  const t = tallyOps(marks, 70, P.y, 870, R(P, 'tally'));
  push(P, { t: 'path', ops: t.ops, color: pal.fg, w: 4.5, blend: inkBlend(P), y0: P.y - 8, y1: P.y + t.h + 8, xr: [60, 945] }, 4);
  P.y += t.h + 30;
  if (unit > 1) block(P, `막대 하나 = ${N(unit)}개`, { fam: 'gowun', px: 34, color: pal.sub, gap: 10 });
  if (tp.binge) block(P, `그중 ${N(tp.binge.count)}개는 안 끊고 연속 · ${timeKo(tp.binge.start)}부터 ${spanKo(tp.binge.minutes * 60)}`, { fam: 'gowun', px: 36, color: pal.sub, maxLines: 2, gap: 0 });
  P.y += 50;
  if (tp.rel) {
    const ph = env.A.photo(tp.rel.id);
    const note = tp.rel.sameDay ? '그날 올라온 영상' : '전날 올라온 영상';
    if (ph?.hi) {
      // the release as a print, a handwritten note beside it with an arrow
      const top = P.y;
      const c = photoBlock(P, { id: tp.rel.id, title: tp.rel.title }, { key: 'rel', w: 520, rot: -3, caption: false });
      const nx = c.x1 + 40;
      const [n1, n2] = [tp.rel.sameDay ? '그날' : '전날', '올라온 영상'];
      if (fits(P, 'pen', 56, n2, 975 - nx)) {
        const px = fitPx(P, 'pen', n2, 975 - nx, 66, 56);
        put(P, n1, nx, top + 110, 'pen', px, pal.hand, { rot: 2, maxW: 975 - nx });
        put(P, n2, nx, top + 182, 'pen', px, pal.hand, { rot: 2, maxW: 975 - nx });
        arrow(P, nx + 50, top + 232, c.x1 - 26, top + 172, pal.hand, 'rel', { bend: -0.25 });
      } else block(P, note, { fam: 'pen', px: 64, color: pal.hand });
      block(P, shortTitle(tp.rel.title), { fam: 'gowun', px: 34, color: pal.sub, maxLines: 2, gap: 0 });
      P.y += 50;
    } else if (ph) {
      // only a small print: the note and the title beside it
      const top = P.y;
      const f = frame(P, ph, X + 14, top + 30, 180, 101, { border: 10, rot: -3 });
      tape(P, f.x0 + 50, f.y0 - 12, 110, -10, 'rel|f');
      const tx = f.x1 + 46;
      P.y = top + 30;
      block(P, note, { fam: 'pen', px: 66, color: pal.hand, x: tx, maxW: XR - tx, gap: 12 });
      block(P, shortTitle(tp.rel.title), { fam: 'gowun', px: 34, color: pal.sub, maxLines: 2, x: tx, maxW: XR - tx });
      P.y = Math.max(P.y, f.y1 + 10) + 60;
    }
  }
  handLine(P, tp.line, { color: pal.mark === INKC.black ? pal.hand : pal.mark, px: 84, rot: -3 });
  return P;
}

function pageComeback(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 70);
  block(P, `${dateKo(tp.date, env.refYear)} 컴백`, { fam: 'gowun', px: 38, color: pal.sub, gap: 26, maxW: 700 });
  block(P, tp.song ? `'${tp.song}' 컴백` : '컴백 주간', { fam: 'bhs', px: 120, pxMin: 80, color: pal.fg, gap: 30, maxW: 760 });
  const r = tp.ratio;
  bigNum(P, r != null ? (r < 1 ? String(Number(r.toFixed(2))) : dec(r)) : dec(tp.after), r != null ? '배' : '개', { px: 300, pxMin: 160, color: pal.num, unitRatio: 0.4, gap: 70 });
  // before / after as torn strips, length by the daily average
  const max = Math.max(tp.before, tp.after, 0.1);
  const rows = [['컴백 전 2주', tp.before], ['컴백 뒤 2주', tp.after]];
  const f = font('gowun', 36);
  rows.forEach(([lab, v], i) => {
    const val = `하루 ${dec(v)}개`;
    const need = textWidth(P.M, f, lab) + textWidth(P.M, f, val) + 22 + 24 + 30;
    const w = Math.min(870, Math.max(need, Math.round(870 * (v / max))));
    const h = 70;
    const y = P.y + i * 96;
    const Rr = R(P, `bar${i}`);
    const rot = U(Rr, -0.8, 0.8);
    const e = push(P, { t: 'strip', x: X, y, rot, pts: stripPoly(w, h, Rr), fill: pal.strip, texts: [{ s: lab, x: 22, y: 47, f, color: INKC.black }, { s: val, x: w - 24, y: 47, f, color: INKC.black, align: 'right' }], y0: y - 12, y1: y + h + 14, xr: [X, X + w] }, 4);
    const lw = textWidth(P.M, f, lab);
    const vw = textWidth(P.M, f, val);
    e.texts[0].w = lw; e.texts[0].maxW = w - 22 - 24 - vw - 20;
    e.texts[1].w = vw; e.texts[1].maxW = w - 22 - 24 - lw - 20;
  });
  P.y += 2 * 96 + 50;
  handLine(P, tp.line);
  return P;
}

function pageStreak(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 70);
  block(P, `${N(tp.days)}일 연속 출석`, { fam: 'bhs', px: 140, pxMin: 90, color: pal.fg, gap: 34, maxW: 760 });
  block(P, `${dateKo(tp.from, env.refYear)}부터 ${dateKo(tp.to, env.refYear)}까지 하루도 안 빠짐`, { fam: 'gowun', px: 36, color: pal.sub, maxLines: 2, gap: 50 });
  P.y = stampGrid(P, tp.days, P.y, 'streak', { color: pal.stamp }) + 60;
  handLine(P, tp.line, { px: 80, rot: -2 });
  return P;
}

/** Attendance stamps, one per day (smaller for long runs; one per week beyond that). Returns the bottom y. */
function stampGrid(P, days, top, key, o = {}) {
  let unit = 1;
  if (days > 600) { unit = 7; }
  const n = Math.ceil(days / unit);
  // a few stamps are big, a long run gets smaller ones
  const cols = n <= 4 ? 4 : n <= 12 ? 6 : n <= 120 ? 12 : n <= 300 ? 16 : 22;
  const pitch = Math.min(150, Math.floor(860 / cols));
  const r = Math.round(pitch * 0.4);
  // a full row is centred; a short one starts at the left edge like the letters above it
  const x0 = (cols * pitch > CW - 100 ? X + Math.round((CW - cols * pitch) / 2) : X - 6) + pitch / 2;
  const items = [];
  for (let i = 0; i < n; i++) {
    const Rr = R(P, `${key}|${i}`);
    const cx = x0 + (i % cols) * pitch;
    const cy = top + r + 6 + Math.floor(i / cols) * pitch;
    const gaps = [];
    let a = U(Rr, 0, 6.28);
    const end = a + Math.PI * 2;
    const stamped = o.on == null || i < o.on;
    // two or three dry gaps in an inked ring; an empty place is a faint dashed ring
    if (stamped) {
      const cuts = 2 + Math.floor(Rr() * 2);
      for (let k = 0; k < cuts; k++) {
        const len = ((end - a) / (cuts - k)) * U(Rr, 0.7, 0.95);
        gaps.push(a, a + len);
        a += len + U(Rr, 0.12, 0.3);
      }
    } else {
      const slot = (Math.PI * 2) / 12;
      for (let k = 0; k < 12; k++) gaps.push(a + k * slot, a + k * slot + slot * 0.55);
    }
    items.push({ t: 'stamp', cx, cy, r, rot: U(Rr, -25, 25), alpha: stamped ? U(Rr, 0.8, 0.97) : 0.45, color: stamped ? o.color ?? P.pal.stamp : P.pal.fg, lw: stamped ? Math.max(5, Math.round(r * 0.17)) : Math.max(4, Math.round(r * 0.1)), arcs: gaps,
      glyph: stamped && r >= 26 && o.glyph !== false ? { s: o.glyphS ?? '출', f: font('bhs', Math.round(r * 1.2)), y: Math.round(r * 0.45) } : null, blend: inkBlend(P),
      y0: cy - r - 8, y1: cy + r + 8, xr: [cx - r - 8, cx + r + 8] });
  }
  for (const e of items) push(P, e, 4);
  const rows = Math.ceil(n / cols);
  let bottom = top + rows * pitch + 6;
  if (unit > 1) {
    P.y = bottom + 20;
    block(P, `도장 하나 = ${unit}일`, { fam: 'gowun', px: 34, color: P.pal.sub });
    bottom = P.y;
  }
  return bottom;
}

function pageHiatus(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 70);
  block(P, `${dateKo(tp.from, env.refYear)}부터 ${dateKo(ds(dn(tp.to) - 1), env.refYear)}까지`, { fam: 'gowun', px: 38, color: pal.sub, gap: 26, maxW: 760 });
  block(P, '잠수', { fam: 'bhs', px: 140, color: pal.fg, gap: 20 });
  const b = bigNum(P, `${N(tp.days)}일`, null, { px: 300, pxMin: 160, color: pal.num, gap: 50 });
  sideNote(P, tp.say, b, { lift: 50 });
  // the empty days: dotted rings where the stamps would have been
  const unit = unitFor(tp.days, 84);
  const n = Math.ceil(tp.days / unit);
  const cols = 12;
  const pitch = Math.floor(860 / cols);
  const r = Math.round(pitch * 0.34);
  const items = [];
  for (let i = 0; i < n; i++) {
    const cx = X + pitch / 2 + (i % cols) * pitch;
    const cy = P.y + r + 4 + Math.floor(i / cols) * pitch;
    items.push(cx, cy, r, 0);
  }
  const rows = Math.ceil(n / cols);
  push(P, { t: 'dots', items, onColor: pal.fg, offColor: pal.fg, blend: inkBlend(P), y0: P.y - 6, y1: P.y + rows * pitch + 6, xr: [X, XR] }, 4);
  P.y += rows * pitch + 16;
  block(P, unit > 1 ? `빈 동그라미 하나 = ${unit}일` : '리센느 기록 없는 날', { fam: 'gowun', px: 34, color: pal.sub, gap: 50 });
  if (tp.back) {
    block(P, `${dateKo(tp.back.date, env.refYear)} 복귀`, { fam: 'bhs', px: 110, pxMin: 80, color: pal.fg, gap: 10, maxW: 760 });
    if (tp.back.photo) photoBlock(P, tp.back.photo, { key: 'back', w: 560 });
    P.y += 50;
  }
  handLine(P, tp.line);
  return P;
}

function pageBinge(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 70);
  block(P, dateKo(tp.date, env.refYear), { fam: 'gowun', px: 40, color: pal.sub, gap: 26, maxW: 700 });
  block(P, '안 끊고 연속', { fam: 'bhs', px: 120, color: pal.fg, gap: 20 });
  bigNum(P, `${N(tp.count)}개`, null, { px: 300, pxMin: 160, color: pal.num, gap: 40 });
  block(P, `${timeKo(tp.start)}부터 ${timeKo(tp.end)}까지 · ${spanKo(tp.minutes * 60)}`, { fam: 'gowun', px: 38, color: pal.sub, maxLines: 2, gap: 50 });
  // the run as a chain of dots
  const unit = unitFor(tp.count, 120);
  const n = Math.ceil(tp.count / unit);
  const cols = 14;
  const pitch = 60;
  const Rr = R(P, 'chain');
  const pts = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols);
    const k = i % cols;
    const col = row % 2 ? cols - 1 - k : k;
    pts.push([X + 30 + col * pitch + U(Rr, -4, 4), P.y + 20 + row * 70 + U(Rr, -5, 5)]);
  }
  const ops = [];
  for (let i = 1; i < pts.length; i++) strokeOps(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], Rr, { bend: 0.05, wob: 1 }, ops);
  const rows = Math.ceil(n / cols);
  if (ops.length) push(P, { t: 'path', ops, color: pal.fg, w: 4, blend: inkBlend(P), y0: P.y, y1: P.y + rows * 70 + 30, xr: [X, XR] }, 4);
  const items = [];
  for (const [x, y] of pts) items.push(x, y, 13, 1);
  push(P, { t: 'dots', items, onColor: pal.num2, offColor: pal.num2, blend: inkBlend(P), y0: P.y, y1: P.y + rows * 70 + 30, xr: [X, XR] }, 5);
  P.y += rows * 70 + 20;
  if (unit > 1) block(P, `점 하나 = ${unit}개`, { fam: 'gowun', px: 34, color: pal.sub });
  P.y += 50;
  handLine(P, tp.line);
  return P;
}

function pageDayRepeat(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 70);
  block(P, `${dateKo(tp.date, env.refYear)} 하루에`, { fam: 'gowun', px: 40, color: pal.sub, gap: 26, maxW: 700 });
  block(P, '같은 영상', { fam: 'bhs', px: 120, color: pal.fg, gap: 20 });
  bigNum(P, `${N(tp.count)}번`, null, { px: 300, pxMin: 160, color: pal.num2, gap: 50 });
  const ph = env.A.photo(tp.photo.id);
  if (ph) {
    const n = Math.min(12, tp.count);
    const top = P.y;
    for (let i = 0; i < n; i++) {
      const Rr = R(P, `dr${i}`);
      frame(P, ph, 80 + (i % 4) * 212, top + Math.floor(i / 4) * 130, 180, 101, { border: 6, rot: U(Rr, -4, 4) });
    }
    P.y = top + Math.ceil(n / 4) * 130 + 10;
  }
  block(P, shortTitle(tp.photo.title), { fam: 'gowun', px: 36, color: pal.sub, maxLines: 2, gap: 50 });
  handLine(P, tp.line);
  return P;
}

function pageDawn(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 70);
  block(P, '새벽에', { fam: 'bhs', px: 120, color: pal.fg, gap: 24 });
  bigNum(P, `${N(tp.count)}번`, null, { px: 230, pxMin: 140, color: pal.fg, gap: 40 });
  block(P, `자정부터 새벽 5시 전까지 · 전체의 ${pct(tp.share)}`, { fam: 'gowun', px: 36, color: pal.sub, gap: 60 });
  // 24-hour clock: dotted wedge from 0 to 5 o'clock, a hand at the latest time
  const r = 200;
  const cx = 690;
  const cy = P.y + 300;
  const a0 = -Math.PI / 2;
  const toA = (hh) => a0 + (hh / 24) * Math.PI * 2;
  push(P, { t: 'wedge', cx, cy, r: r - 6, a0: toA(0), a1: toA(5), color: pal.accent ?? INKC.pink, dot: 5.5, pitch: 17, y0: cy - r, y1: cy + r, xr: [cx - r, cx + r] }, 3);
  const Rr = R(P, 'clock');
  const ops = ringOps(cx, cy, r, r, Rr, { turns: 1.04, wob: 0.015, tilt: 0 });
  for (let h = 0; h < 24; h++) {
    const a = toA(h);
    const k = h % 6 === 0 ? 30 : 18;
    strokeOps(cx + (r - k) * Math.cos(a), cy + (r - k) * Math.sin(a), cx + (r - 2) * Math.cos(a), cy + (r - 2) * Math.sin(a), Rr, { bend: 0, wob: 0.6 }, ops);
  }
  push(P, { t: 'path', ops, color: pal.fg, w: 5, y0: cy - r - 12, y1: cy + r + 12, xr: [cx - r - 12, cx + r + 12] }, 4);
  let labBottom = cy + r;
  for (const [lab, hh, dx, dy] of [['0시', 0, -24, -18], ['6시', 6, 14, 10], ['12시', 12, -30, 40], ['18시', 18, -76, 10]]) {
    const a = toA(hh);
    const e = put(P, lab, cx + (r + 26) * Math.cos(a) + dx, cy + (r + 26) * Math.sin(a) + dy, 'gowun', 30, pal.sub, { maxW: 80 });
    labBottom = Math.max(labBottom, e.y1);
  }
  let leftBottom = cy - r;
  if (tp.latest) {
    const [h, m] = hm(tp.latest.t);
    const at = h + m / 60;
    const a = toA(at);
    const hops = strokeOps(cx, cy, cx + (r + 34) * Math.cos(a), cy + (r + 34) * Math.sin(a), Rr, { bend: 0.01, wob: 1 });
    push(P, { t: 'path', ops: hops, color: pal.mark, w: 8, y0: cy - r - 40, y1: cy + r + 40, xr: [cx - r - 40, cx + r + 40] }, 6);
    const lab = clock12(h, m);
    const lx = Math.min(XR - textWidth(P.M, font('dokdo', 80), lab) - 10, cx + 110);
    put(P, lab, lx, cy - r - 46, 'dokdo', 80, pal.mark, { rot: -6, maxW: 980 - lx });
    arrow(P, lx + 70, cy - r - 30, cx + (r + 20) * Math.cos(a) + 6, cy + (r + 20) * Math.sin(a) - 12, pal.mark, 'late', { bend: -0.15, w: 5 });
    // '10월 9일엔 / 새벽 4시 59분에도 / 보는 중이었음' beside the clock (under it when it does not fit there)
    const d = kd(tp.latest.t);
    const notes = [`${dateKo(d, env.refYear)}엔`, `새벽 ${h}시${m ? ` ${m}분` : ''}에도`, '보는 중이었음'];
    const colW = cx - r - 60 - X;
    const beside = notes.every((s) => fits(P, 'pen', 56, s, colW));
    if (beside) {
      const px = Math.min(...notes.map((s) => fitPx(P, 'pen', s, colW, 62, 56)));
      notes.forEach((s, i) => put(P, s, X, cy - r + 40 + i * 70, 'pen', px, pal.hand, { maxW: colW }));
      leftBottom = cy - r + 40 + 2 * 70 + 20;
    } else {
      P.y = cy + r + 70;
      block(P, notes.join(' '), { fam: 'pen', px: 62, color: pal.hand, maxLines: 2 });
      leftBottom = P.y;
    }
  }
  P.y = Math.max(labBottom + 50, leftBottom);
  if (tp.latest?.photo && env.A.photo(tp.latest.photo.id)) {
    const [h, m] = hm(tp.latest.t);
    block(P, `새벽 ${clock12(h, m)}에 보던 영상`, { fam: 'gowun', px: 36, color: pal.sub, gap: 0 });
    photoBlock(P, tp.latest.photo, { key: 'late', w: 520, rot: -2 });
    P.y += 30;
  }
  P.y += 40;
  handLine(P, tp.line, { color: pal.mark, px: 84, rot: -3 });
  return P;
}

function pageMember(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 50);
  const ph = tp.photo ? env.A.photo(tp.photo.id) : null;
  if (ph?.hi) { photoBlock(P, tp.photo, { key: 'fan', w: 640, rot: -3, caption: false }); P.y += 20; } else startAt(P, 70);
  if (ph && !ph.hi) {
    // a small print of the fancam beside the name
    const f = frame(P, ph, XR - 200, P.y + 30, 180, 101, { border: 10, rot: 4 });
    tape(P, f.x0 + 60, f.y0 - 12, 110, -6, 'fan|f');
  }
  block(P, tp.name ?? '리센느 전체', { fam: 'bhs', px: 200, pxMin: 110, color: pal.fg, gap: 20, maxW: ph && !ph.hi ? CW - 260 : CW });
  bigNum(P, `${N(tp.n)}번`, null, { px: 200, pxMin: 120, color: pal.fg, gap: 30, blend: null });
  block(P, tp.name ? `제목에 ${tp.name} 이름이 나온 영상` : '멤버 이름이 골고루 나옴', { fam: 'gowun', px: 36, color: pal.sub, gap: 50 });
  const list = Object.entries(tp.counts).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const max = Math.max(1, list[0][1]);
  list.forEach(([name, c], i) => {
    const fm = font('gowun', 36);
    const need = Math.ceil(textWidth(P.M, fm, name) + textWidth(P.M, fm, N(c)) + 42 + 40);
    const w = Math.min(870, Math.max(need, Math.round(860 * (c / max))));
    const h = 56;
    const y = P.y + i * 70;
    const Rr = R(P, `m${i}`);
    const f = font('gowun', 36);
    const e = push(P, { t: 'strip', x: X + 4, y, rot: U(Rr, -0.8, 0.8), pts: stripPoly(w, h, Rr), fill: pal.strip, texts: [{ s: name, x: 20, y: 40, f, color: INKC.black }, { s: N(c), x: w - 22, y: 40, f, color: INKC.black, align: 'right' }], y0: y - 12, y1: y + h + 14, xr: [X, X + 4 + w] }, 4);
    const [a, b] = e.texts.map((t) => textWidth(P.M, t.f, t.s));
    e.texts[0].w = a; e.texts[0].maxW = w - 42 - b - 16;
    e.texts[1].w = b; e.texts[1].maxW = w - 42 - a - 16;
  });
  P.y += list.length * 70 + 50;
  handLine(P, tp.line, { px: 80, rot: -3 });
  return P;
}

function pageFast(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 70);
  const ph = tp.photo ? env.A.photo(tp.photo.id) : null;
  const head = put(P, '공개', X, P.y + INK.bhs[0] * 130, 'bhs', 130, pal.fg, { maxW: 300 });
  let top = head.y1 + 30;
  if (ph) {
    const pw = Math.min(ph.hi ? 600 : 180, nativeW(ph.key));
    const y0 = P.y - 10;
    const c = ph.hi ? cutout(P, ph, XR - pw - 32 + 10, y0, pw, 4, 'fast') : frame(P, ph, XR - 210, y0 + 30, 180, 101, { border: 10, rot: 4 });
    if (!ph.hi) tape(P, c.x0 + 60, c.y0 - 12, 110, -4, 'fast|f');
    top = Math.max(top, (c.y1 ?? 0) + 30);
  }
  P.y = top;
  bigNum(P, `${N(tp.lag)}분 컷`, null, { px: 260, pxMin: 140, color: pal.num2, gap: 50 });
  if (tp.pubT != null) block(P, `${dateKo(kd(tp.pubT), env.refYear)} ${timeLong(tp.pubT)} 공개`, { fam: 'gowun', px: 38, color: pal.sub, gap: 12 });
  if (tp.photo?.title) block(P, shortTitle(tp.photo.title), { fam: 'gowun', px: 38, color: pal.sub, gap: 12, maxLines: 2 });
  block(P, `공개 1시간 안에 본 영상 ${N(tp.within1h)}개`, { fam: 'gowun', px: 38, color: pal.sub, gap: 60 });
  handLine(P, tp.line, { color: pal.mark === INKC.black ? pal.hand : pal.mark, px: 84, rot: -3 });
  return P;
}

function pageSlow(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 70);
  block(P, '제일 빨리 본 것도', { fam: 'bhs', px: 110, pxMin: 80, color: pal.fg, gap: 30, maxW: 760 });
  bigNum(P, tp.hrs < 24 ? `${N(tp.hrs)}시간` : `${N(Math.floor(tp.hrs / 24))}일`, '뒤', { px: 260, pxMin: 140, color: pal.num, unitRatio: 0.42, gap: 30 });
  if (tp.pubT != null) block(P, `${dateKo(kd(tp.pubT), env.refYear)} ${timeLong(tp.pubT)} 공개`, { fam: 'gowun', px: 38, color: pal.sub, gap: 10 });
  photoBlock(P, tp.photo, { key: 'slow', w: 560 });
  P.y += 50;
  handLine(P, tp.line);
  return P;
}

function pageOnTime(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 70);
  block(P, '라방 정각 입장', { fam: 'bhs', px: 120, pxMin: 80, color: pal.fg, gap: 26, maxW: 760 });
  block(P, '최초 공개 · 라방 시작 5분 안', { fam: 'gowun', px: 36, color: pal.sub, gap: 40 });
  bigNum(P, N(tp.count), `/ ${N(tp.total)}`, { px: 260, pxMin: 140, color: pal.num, unitRatio: 0.45, gap: 50 });
  circles(P, tp.count, tp.total);
  handLine(P, tp.line);
  return P;
}

/** n circles (one per item, or per unit when many), the first `on` filled. */
function circles(P, on, total) {
  const unit = unitFor(total, 48);
  const n = Math.ceil(total / unit);
  const onN = on > 0 ? Math.max(1, Math.round(on / unit)) : 0;
  const cols = 12;
  const pitch = 72;
  const r = 27;
  const items = [];
  for (let i = 0; i < n; i++) items.push(X + 36 + (i % cols) * pitch, P.y + r + 4 + Math.floor(i / cols) * pitch, r, i < onN ? 1 : 0);
  const rows = Math.ceil(n / cols);
  push(P, { t: 'dots', items, onColor: P.pal.num2, offColor: P.pal.fg, blend: inkBlend(P), y0: P.y - 4, y1: P.y + rows * pitch + 8, xr: [X, XR] }, 4);
  P.y += rows * pitch + 10;
  if (unit > 1) block(P, `동그라미 하나 = ${unit}번`, { fam: 'gowun', px: 34, color: P.pal.sub });
  P.y += 50;
}

function pageLive(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 70);
  block(P, '라방 실시간 입장', { fam: 'bhs', px: 120, pxMin: 80, color: pal.fg, gap: 26, maxW: 760 });
  block(P, `라방 ${N(tp.watched)}개 봄`, { fam: 'gowun', px: 36, color: pal.sub, gap: 40 });
  bigNum(P, `${N(tp.realtime)}번`, null, { px: 260, pxMin: 140, color: pal.num, gap: 50 });
  const t = tallyOps(Math.min(tp.realtime, 400), 70, P.y, 860, R(P, 'tally'));
  if (t.h) {
    push(P, { t: 'path', ops: t.ops, color: pal.fg, w: 4.5, blend: inkBlend(P), y0: P.y - 8, y1: P.y + t.h + 8, xr: [60, 940] }, 4);
    P.y += t.h + 60;
  }
  handLine(P, tp.line);
  block(P, '최초 공개를 실시간으로 본 건 기록에 안 남아요', { fam: 'gowun', px: 34, color: pal.sub, gap: 10, maxW: 860 });
  return P;
}

function pageCompletion(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 70);
  block(P, '공식 영상 정주행', { fam: 'bhs', px: 120, pxMin: 80, color: pal.fg, gap: 30, maxW: 760 });
  bigNum(P, N(tp.seen), `/ ${N(tp.total)}`, { px: 260, pxMin: 140, color: pal.num, unitRatio: 0.42, gap: 50 });
  const unit = tp.total <= 240 ? 1 : unitFor(tp.total, 240) < 5 ? 5 : unitFor(tp.total, 240);
  const n = Math.ceil(tp.total / unit);
  const on = Math.min(n, Math.max(1, Math.round(tp.seen / unit)));
  const cols = 22;
  const pitch = 39;
  const size = 31;
  const x0 = X + Math.round((CW - cols * pitch) / 2);
  push(P, { t: 'cells', x: x0, y: P.y, cols, n, on, size, pitch, onColor: pal.num, offColor: pal.fg, blend: inkBlend(P), y0: P.y - 4, y1: P.y + Math.ceil(n / cols) * pitch + 4, xr: [x0, x0 + cols * pitch] }, 4);
  P.y += Math.ceil(n / cols) * pitch + 16;
  block(P, `${unit > 1 ? `한 칸 = 영상 ${unit}개 · ` : ''}남은 영상 ${N(tp.total - tp.seen)}개`, { fam: 'gowun', px: 36, color: pal.sub, gap: 60 });
  handLine(P, tp.line);
  return P;
}

function pageSong(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 70);
  block(P, '제일 많이 들은 곡', { fam: 'gowun', px: 40, color: pal.sub, gap: 30, maxW: 700 });
  block(P, `'${tp.ko ?? tp.name}'`, { fam: 'bhs', px: 170, pxMin: 80, color: pal.fg, gap: 30 });
  const b = bigNum(P, `${N(tp.count)}번`, null, { px: 260, pxMin: 140, color: pal.num, gap: 50 });
  sideNote(P, tp.say, b, { lift: 60 });
  if (tp.versions >= 2) {
    block(P, `버전만 ${N(tp.versions)}개`, { fam: 'pen', px: 72, color: pal.hand, gap: 20 });
    // little records, one per version (capped)
    const n = Math.min(tp.versions, 36);
    const items = [];
    const cols = 12;
    for (let i = 0; i < n; i++) items.push(X + 34 + (i % cols) * 72, P.y + 32 + Math.floor(i / cols) * 72, 28, 1);
    const rows = Math.ceil(n / cols);
    push(P, { t: 'dots', items, onColor: pal.fg, offColor: pal.fg, blend: inkBlend(P), y0: P.y, y1: P.y + rows * 72 + 10, xr: [X, XR] }, 4);
    const holes = [];
    for (let i = 0; i < items.length; i += 4) holes.push(items[i], items[i + 1], 7, 1);
    push(P, { t: 'dots', items: holes, onColor: pal.num2, offColor: pal.num2, y0: P.y, y1: P.y + rows * 72 + 10, xr: [X, XR] }, 5);
    P.y += rows * 72 + 10;
    if (tp.versions > n) block(P, `외 ${N(tp.versions - n)}개`, { fam: 'gowun', px: 34, color: pal.sub });
    P.y += 50;
  }
  handLine(P, tp.line);
  return P;
}

function pageLowest(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 70);
  block(P, '본 영상 중 조회수 제일 낮은 것', { fam: 'gowun', px: 38, color: pal.sub, gap: 20, maxW: 720 });
  const big = tp.photo ? env.A.photo(tp.photo.id)?.hi : false;
  if (big) { photoBlock(P, tp.photo, { key: 'low', w: 560, caption: false }); P.y += 20; } else P.y += 10;
  block(P, '조회수', { fam: 'bhs', px: 110, color: pal.fg, gap: 16 });
  const b = bigNum(P, `${N(tp.views)}회`, null, { px: 260, pxMin: 130, color: pal.num2, gap: 40 });
  sideNote(P, tp.say, b, { lift: 50 });
  if (big && tp.photo?.title) block(P, shortTitle(tp.photo.title), { fam: 'gowun', px: 36, color: pal.sub, maxLines: 2, gap: 10 });
  else if (!big) {
    const c = photoBlock(P, tp.photo, { key: 'low' });
    if (!c && tp.photo?.title) block(P, shortTitle(tp.photo.title), { fam: 'gowun', px: 36, color: pal.sub, maxLines: 2, gap: 0 });
    P.y += 10;
  }
  block(P, '조회수는 자료 모은 날 기준', { fam: 'gowun', px: 34, color: pal.sub, gap: 60 });
  handLine(P, tp.line);
  return P;
}

function pageAnniv(env, tp, bg) {
  const P = topicPage(env, tp, bg);
  const pal = P.pal;
  startAt(P, 70);
  block(P, '기념일 출석', { fam: 'bhs', px: 130, color: pal.fg, gap: 26, maxW: 760 });
  block(P, '멤버 생일 · 데뷔일', { fam: 'gowun', px: 36, color: pal.sub, gap: 40 });
  bigNum(P, N(tp.attended), `/ ${N(tp.total)}`, { px: 260, pxMin: 140, color: pal.num, unitRatio: 0.45, gap: 50 });
  // one stamp per birthday or debut day: stamped when the fan watched that day, an empty ring when not
  P.y = stampGrid(P, tp.total, P.y, 'anniv', { on: tp.attended }) + 60;
  handLine(P, tp.line);
  return P;
}

/* ---------- little record ---------- */
function pageLittle(env, tp, bg) {
  const P = newPage(env, 'p:little', bg);
  P.meta.topic = 'little';
  const pal = P.pal;
  exampleStamp(P, 860, 58);
  startAt(P, 70);
  block(P, tp.head, { fam: 'gowun', px: 40, color: pal.sub, gap: 30, maxW: 760, maxLines: 2 });
  if (tp.date && tp.t) {
    block(P, dateKo(tp.date, env.refYear), { fam: 'bhs', px: 130, pxMin: 90, color: pal.fg, gap: 20 });
    block(P, timeKo(tp.t), { fam: 'bhs', px: 110, pxMin: 80, color: pal.num, blend: inkBlend(P), gap: 60 });
  }
  block(P, env.period === '2026' ? '올해 본 리센느 영상' : '지금까지 본 리센느 영상', { fam: 'gowun', px: 38, color: pal.sub, gap: 24 });
  bigNum(P, `${N(tp.count)}개`, null, { px: 300, pxMin: 160, color: tp.date ? pal.fg : pal.num, gap: 50 });
  // the first video's picture, unless the cover already shows it
  const onCover = (env.S.top3 ?? []).slice(0, 3).some((x) => x.id === tp.photo?.id);
  if (tp.photo && !onCover) { photoBlock(P, tp.photo, { key: 'little', w: 560 }); P.y += 40; }
  if (tp.line) handLine(P, tp.line, { px: 80 });
  else block(P, tp.say, { fam: 'dokdo', px: 96, color: pal.mark, rot: -3 });
  P.y += 20;
  if (tp.line && tp.date) block(P, tp.say, { fam: 'dokdo', px: 84, color: pal.mark, rot: -3 });
  return P;
}

/* ---------- 그날 나는 (notebook) ---------- */
/** The story days to list (at most NOTEBOOK_MAX): days the fan saw that day's video and big days first, then by count; in date order. */
export function notebookItems(thatDay, max = NOTEBOOK_MAX) {
  const all = Array.isArray(thatDay) ? thatDay : [];
  const score = (d) => (d.sawVideo && d.sawAt ? 3 : 0) + (BIG_DAYS.has(d.kind) ? 2 : 0) + (d.count >= 10 ? 1 : 0);
  const ranked = all.map((d, i) => ({ d, i })).sort((a, b) => score(b.d) - score(a.d) || b.d.count - a.d.count || a.i - b.i);
  const keep = ranked.slice(0, max).sort((a, b) => (a.d.date < b.d.date ? -1 : a.d.date > b.d.date ? 1 : a.i - b.i)).map((x) => x.d);
  return { items: keep, rest: all.length - keep.length };
}

function pageNotebook(env, bg) {
  const P = newPage(env, 'notebook', bg);
  const pal = P.pal;
  const { items, rest } = notebookItems(env.S.thatDay);
  P.meta.items = items.length;
  P.meta.rest = rest;
  exampleStamp(P, 860, 58);
  startAt(P, 60);
  block(P, '그날 나는', { fam: 'bhs', px: 110, color: pal.fg, gap: 34 });
  block(P, '리센느 공식 일정이 있던 날, 내 기록', { fam: 'gowun', px: 36, color: pal.sub, gap: 40, maxW: 760 });
  const pitch = 92;
  const first = Math.ceil(P.y / pitch) * pitch + pitch; // first ruled line under the heading
  let line = first;
  const bigCount = items.reduce((a, d) => (d.sawVideo && d.sawAt ? a : Math.max(a, d.count)), 0);
  for (const d of items) {
    const head = `${dateKo(d.date, env.refYear)} ${storyName(d.title)}`;
    const hp = fitPx(P, 'pen', head, 850, 64, 56);
    const hs = fits(P, 'pen', hp, head, 850) ? head : ellipsize(P.M, font('pen', hp), head, 850);
    put(P, hs, 80, line - 16, 'pen', hp, pal.hand, { maxW: 850 });
    line += pitch;
    const res = d.sawVideo && d.sawAt ? `${timeLong(d.sawAt)}에 봄` : `그날 나 ${N(d.count)}개`;
    const e1 = put(P, '→', 120, line - 18, 'pen', 64, INKC.blue, { blend: 'multiply', maxW: 60 });
    const e2 = put(P, res, 120 + e1.w + 18, line - 16, 'pen', 64, INKC.blue, { blend: 'multiply', maxW: 800 });
    if (!(d.sawVideo && d.sawAt) && d.count === bigCount && bigCount > 0) {
      const f = font('pen', 64);
      const pre = '그날 나 ';
      const x0 = e2.x + textWidth(P.M, f, pre);
      ringAround(P, [x0, line - 16 - 44, e2.x + e2.w, line - 16 + 6], INKC.pink, `nb${d.date}`, { padX: 14, padY: 10, w: 5 });
    }
    line += pitch;
  }
  if (rest > 0) {
    put(P, `외 ${N(rest)}개 더 있음`, 80, line - 16, 'pen', 64, pal.hand, { maxW: 760 });
    line += pitch;
  }
  // ruled lines across the whole page
  const ruleTop = first - pitch;
  for (let y = ruleTop; y < line + 10; y += pitch) push(P, { t: 'rule', x0: 0, x1: W, y, w: 2, color: 'rgba(0,120,191,0.35)', blend: 'multiply', y0: y - 2, y1: y + 2, xr: [0, W] }, 1);
  P.height = line + 40;
  return P;
}

/* ---------- 숫자 모음 (mixtape track list) ---------- */
function pageTotals(env, bg) {
  const P = newPage(env, 'totals', bg);
  const pal = P.pal;
  const { S } = env;
  exampleStamp(P, 860, 58);
  startAt(P, 70);
  block(P, env.period === '2026' ? '26년 리센느 믹스테이프' : '입덕부터 리센느 믹스테이프', { fam: 'gowun', px: 40, color: pal.sub, gap: 26, maxW: 720 });
  block(P, '숫자 모음', { fam: 'bhs', px: 130, color: pal.fg, gap: 50 });
  const rows = [];
  if (S.daysSinceFirst) rows.push(['입덕한 지', `${N(S.daysSinceFirst)}일`]);
  rows.push(['본 리센느 영상', `${N(S.resceneCount ?? 0)}번`, true]);
  if (S.top3?.[0]) rows.push(['같은 영상 최다', `${N(S.top3[0].count)}번`]);
  if (S.peak) rows.push(['하루 최다', `${N(S.peak.count)}개`]);
  if (S.completion?.total) rows.push(['공식 영상 정주행', `${N(S.completion.seen)} / ${N(S.completion.total)}`]);
  if (S.dawn) rows.push(['새벽에 본 것', `${N(S.dawn.count)}번`]);
  if (S.member?.name) rows.push([`최애 ${S.member.name}`, `${N(S.member.counts[S.member.name])}번`]);
  if (S.live) rows.push(['라방 실시간 입장', `${N(S.live.realtime)}번`]);
  if (S.ytCount > 0) rows.push(['리센느 비율', pct(S.share ?? 0)]);
  if (S.streak) rows.push(['연속 출석', `${N(S.streak.days)}일`]);
  if (S.music) rows.push(['유튜브 뮤직', `${N(S.music.plays)}번`]);
  if (S.search) rows.push(['직접 검색', `${N(S.search.count)}번`]);
  const top = P.y;
  const pitch = 92;
  const fName = font('gowun', 40);
  const fVal = font('bhs', 50);
  // cassette J-card frame
  const h = rows.length * pitch + 70;
  const Rr = R(P, 'card');
  const ops = [];
  strokeOps(X - 10, top, XR + 10, top + U(Rr, -2, 2), Rr, { bend: 0.003, wob: 1 }, ops);
  strokeOps(XR + 10, top, XR + 10 + U(Rr, -2, 2), top + h, Rr, { bend: 0.004, wob: 1 }, ops);
  strokeOps(XR + 10, top + h, X - 10, top + h + U(Rr, -2, 2), Rr, { bend: 0.003, wob: 1 }, ops);
  strokeOps(X - 10, top + h, X - 10 + U(Rr, -2, 2), top, Rr, { bend: 0.004, wob: 1 }, ops);
  push(P, { t: 'path', ops, color: pal.line, w: 5, blend: inkBlend(P), y0: top - 8, y1: top + h + 8, xr: [X - 16, XR + 16] }, 3);
  rows.forEach(([name, val, ring], i) => {
    const base = top + 40 + i * pitch + 52;
    put(P, String(i + 1).padStart(2, '0'), X + 20, base, 'bhs', 44, pal.fg, { maxW: 70, blend: inkBlend(P), alpha: 0.6 });
    const vw = textWidth(P.M, fVal, val);
    const vx = XR - 20;
    const nameMax = vx - vw - 40 - (X + 110);
    const nm = textWidth(P.M, fName, name) <= nameMax ? name : ellipsize(P.M, fName, name, nameMax);
    const ne = put(P, nm, X + 110, base, 'gowun', 40, pal.fg, { maxW: nameMax });
    const ve = put(P, val, vx, base, 'bhs', 50, pal.fg, { align: 'right', maxW: vx - (X + 110) });
    // dotted leader between name and value
    const d0 = ne.x + ne.w + 18;
    const d1 = vx - vw - 18;
    const dots = [];
    for (let x = d0; x < d1; x += 16) dots.push(x, base - 8, 3.2, 1);
    if (dots.length) push(P, { t: 'dots', items: dots, onColor: pal.fg, offColor: pal.fg, y0: base - 14, y1: base, xr: [d0 - 4, d1 + 4] }, 4);
    if (ring) ringAround(P, boxOf(ve), pal.mark, 'total', { padX: 20, padY: 14, w: 6 });
  });
  P.y = top + h + 60;
  handLine(P, env.L(S.share >= 0.5 ? 'shareHigh' : 'shareLow'));
  return P;
}

/* ---------- 바람 지수 ---------- */
function pageOthers(env, bg) {
  const P = newPage(env, 'others', bg);
  const pal = P.pal;
  const { S } = env;
  const o = S.others ?? null;
  const named = (o?.top ?? []).filter((x) => x.ch);
  const q = o ? env.L('others') : null;
  P.meta.fallback = !q;
  exampleStamp(P, 860, 58);
  startAt(P, 70);
  block(P, '바람 지수 · 리센느 말고 본 채널', { fam: 'gowun', px: 38, color: pal.sub, gap: 34, maxW: 720 });
  if (o?.ratio != null) {
    const [a, b] = o.ratio >= 0.1 || o.ratio === 0 ? ['리센느 1번 볼 때', `딴 영상 ${dec(o.ratio)}번`] : [`리센느 ${N(1 / o.ratio)}번 볼 때`, '딴 영상 1번'];
    block(P, a, { fam: 'bhs', px: 100, pxMin: 64, color: pal.fg, gap: 30 });
    ringedLine(P, ['딴 영상', b.slice('딴 영상 '.length), ''], X, 'bhs', 150, pal.fg, pal.mark, 0, 'ratio', 820, { pxMin: 80, w: 7, ringBlend: null, gap: 90 });
  } else if (o?.total) {
    block(P, `딴 영상 ${N(o.total)}개`, { fam: 'bhs', px: 130, pxMin: 80, color: pal.fg, gap: 70 });
  } else P.y += 20;
  const bgs = [INKC.yellow, INKC.pink, PAPER];
  const xs = [70, 300, 120];
  named.slice(0, 3).forEach((ch, i) => {
    const f = font('bhs', 60);
    const cnt = `${N(ch.count)}번`;
    const cw = textWidth(P.M, f, cnt);
    const maxName = 800 - 68 - 40 - cw - 20;
    let nf = f;
    let px = 60;
    while (px > 40 && textWidth(P.M, nf, clean(ch.ch)) > maxName) { px -= 2; nf = font('bhs', px); }
    const nm = textWidth(P.M, nf, clean(ch.ch)) <= maxName ? clean(ch.ch) : ellipsize(P.M, nf, clean(ch.ch), maxName);
    const nw = textWidth(P.M, nf, nm);
    const w = Math.round(nw + 40 + cw + 68);
    const h = 104;
    const x = Math.min(xs[i], XR - w - 10);
    const Rr = R(P, `lab${i}`);
    const rot = [-4, 3, -2][i] + U(Rr, -1, 1);
    const y = P.y;
    const [a, b] = rotExtent(x, y, w, h, rot);
    const e = push(P, { t: 'label', x, y, w, h, r: 14, bg: bgs[i], rot, texts: [{ s: nm, x: 34, y: 52 + 0.36 * px, f: nf, color: INKC.black }, { s: cnt, x: w - 34, y: 52 + 0.36 * 60, f, color: INKC.black, align: 'right' }], y0: a - 12, y1: b + 34, xr: rotExtentX(x, y, w, h, rot) }, 5);
    e.texts[0].w = nw; e.texts[0].maxW = maxName;
    e.texts[1].w = cw; e.texts[1].maxW = cw + 1;
    P.y = b + 70;
  });
  P.y += 20;
  const line = q ?? (named.length && o.total ? `딴 영상 ${N(o.total)}개 리센느는 0개 ㅋㅋ 바람 인정`
    : o?.total ? `딴 영상 ${N(o.total)}개는 채널 이름이 기록에 없음 ㅋㅋ 증거 불충분` : '딴 채널 기록 0 리센느 외길 인증');
  handLine(P, line, { color: pal.mark, px: 84, rot: -3 });
  return P;
}

/* ---------- end ---------- */
function pageEnd(env, bg) {
  const P = newPage(env, 'end', bg);
  const pal = P.pal;
  const { S } = env;
  startAt(P, 80);
  block(P, env.period === '2026' ? '올해의 칭호' : '지금까지 칭호', { fam: 'gowun', px: 40, color: pal.sub, gap: 30 });
  const d = dymo(P, 44, P.y, chooseTitle(S), { px: 68, bg: INKC.red, rot: -2, maxW: 900 });
  P.meta.title = d.e.s;
  P.y = d.y1 + 60;
  const stTop = P.y;
  if (S.entryEra) {
    sticker(P, 810, stTop + 120, 130, INKC.yellow, stickerLines(S.entryEra.label), { px: 56, rot: 8 });
  }
  // the era line only for a fan whose record starts in this view (a lapsed fan is never called new)
  const eraLine = S.lapsed ? null : env.L('era');
  if (eraLine) handLine(P, eraLine, { maxW: S.entryEra ? 600 : CW, px: 66, color: pal.hand, rot: -1 });
  const now = S.first && S.daysSinceFirst && env.today && env.inWin(env.today) ? S.daysSinceFirst : null;
  if (now) { P.y += 20; block(P, `오늘로 입덕 ${N(now)}일째`, { fam: 'dokdo', px: 72, pxMin: 56, color: pal.mark, rot: -2, maxW: S.entryEra ? 600 : CW }); }
  P.y = Math.max(P.y, S.entryEra ? stTop + 280 : 0) + 60;
  // the closing line, unless it is the one the page prints anyway ('이 기록 갤에 올릴 용기 ㅇㅈ 다음 타자 나와라')
  const outro = env.L('outro');
  if (outro && !outro.includes('올릴 용기')) handLine(P, outro, { color: pal.hand, px: 72, rot: -1.5, gap: 70 });
  block(P, '이 기록 갤에', { fam: 'bhs', px: 112, color: pal.fg, gap: 18 });
  block(P, '올릴 용기 ㅇㅈ', { fam: 'bhs', px: 112, color: pal.fg, gap: 44 });
  block(P, '다음 타자 나와라', { fam: 'dokdo', px: 100, color: pal.mark, rot: -2, gap: 150 });
  if (env.example) block(P, '예시 그림 · 실제 기록 아님', { fam: 'gowun', px: 34, color: pal.sub, gap: 16 });
  const title = env.period === '2026' ? '26년 너튜브 결산 · 리센느편' : '너튜브 결산 · 리센느편 · 입덕부터';
  block(P, title, { fam: 'gowun', px: 34, color: pal.sub, gap: 10 });
  block(P, SITE, { fam: 'gowun', px: 34, color: pal.sub });
  exampleStamp(P, 860, 58);
  return P;
}

export { ds };
