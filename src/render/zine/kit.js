// The collage kit (approved draft 7, 'riso zine'): palette, paper and ink textures made at run time from a fixed seed,
// seeded hand-made shapes (torn paper, tape, marker rings, strokes, arrows, tally marks, stamps) and one drawer per
// element type. Geometry is computed when a page is planned, so every strip draws exactly the same shapes.
import { W, text, roundRect, rng, INK, famOf, pxOf } from '../draw.js?v=20261202h';

/* ---------- palette ---------- */
export const INKC = { blue: '#0078bf', pink: '#ff48b0', yellow: '#ffe200', black: '#1c1b1a', red: '#ff665e' };
export const PAPER = '#f3efe6'; // knocked-out letters on an ink page
export const CUT = '#fbfaf6'; // the white of printed photo paper, stickers and label rims
const PAPER_RGB = [242, 238, 229];
const INK_RGB = { blue: [0, 120, 191], pink: [255, 72, 176], yellow: [255, 226, 0], black: [28, 27, 26] };
/** Flat colour of each page ground (what the textures average to). */
export const GROUND = { paper: '#f2eee5', blue: '#0e77ae', yellow: '#f2d40d', black: '#262522', pink: '#f24da2' };

/**
 * Colours per page ground. fg/sub: letters (small letters on an ink page are only ever paper or black);
 * num: the big number; mark: marker rings and marker notes (>= 56 px); hand: handwriting; blend: how ink lands.
 */
export const PAL = {
  paper: { fg: INKC.black, sub: INKC.black, num: INKC.blue, num2: INKC.pink, mark: INKC.pink, hand: INKC.black, hand2: INKC.blue, stamp: INKC.pink, blend: 'multiply', ex: INKC.pink, strip: '#f8f5ee', line: INKC.black },
  blue: { fg: PAPER, sub: PAPER, num: PAPER, num2: INKC.yellow, mark: INKC.yellow, hand: PAPER, hand2: INKC.yellow, stamp: INKC.yellow, blend: null, ex: INKC.yellow, strip: '#f8f5ee', line: PAPER },
  // stamps on yellow in a deeper red than the pink: thin pink-on-yellow strokes go soft in DC's WebP
  yellow: { fg: INKC.black, sub: INKC.black, num: INKC.black, num2: INKC.pink, mark: INKC.pink, hand: INKC.black, hand2: INKC.black, stamp: '#e0342c', blend: 'multiply', ex: '#e0342c', strip: '#f8f5ee', line: INKC.black },
  black: { fg: PAPER, sub: PAPER, num: PAPER, num2: INKC.yellow, mark: INKC.yellow, hand: PAPER, hand2: INKC.yellow, stamp: INKC.yellow, blend: null, ex: INKC.yellow, strip: '#f8f5ee', line: PAPER, accent: INKC.pink },
  pink: { fg: INKC.black, sub: INKC.black, num: INKC.black, num2: PAPER, mark: INKC.black, hand: INKC.black, hand2: INKC.black, stamp: INKC.black, blend: 'multiply', ex: INKC.black, strip: '#f8f5ee', line: INKC.black },
};

/* ---------- textures (paper grain, riso ink field) ---------- */
const TILE = 512;
const tiles = new Map();
const patterns = new WeakMap();

function makeCanvas(w, h) {
  try {
    if (typeof document !== 'undefined' && document.createElement) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      return c;
    }
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  } catch { /* no canvas here (tests) */ }
  return null;
}

/** Periodic value noise (seamless over the tile), smoothstep between lattice points; about -1..1. */
function valueNoise(cells, R) {
  const L = new Float32Array(cells * cells);
  for (let i = 0; i < L.length; i++) L[i] = R() * 2 - 1;
  const out = new Float32Array(TILE * TILE);
  const step = TILE / cells;
  const sm = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < TILE; y++) {
    const gy = y / step;
    const y0 = Math.floor(gy) % cells;
    const y1 = (y0 + 1) % cells;
    const fy = sm(gy - Math.floor(gy));
    for (let x = 0; x < TILE; x++) {
      const gx = x / step;
      const x0 = Math.floor(gx) % cells;
      const x1 = (x0 + 1) % cells;
      const fx = sm(gx - Math.floor(gx));
      const a = L[y0 * cells + x0] + (L[y0 * cells + x1] - L[y0 * cells + x0]) * fx;
      const b = L[y1 * cells + x0] + (L[y1 * cells + x1] - L[y1 * cells + x0]) * fx;
      out[y * TILE + x] = a + (b - a) * fy;
    }
  }
  return out;
}

/**
 * A 512 px seamless tile of the page ground: paper with a very faint cloudy grain (no pixel noise: DC's WebP smears it and
 * PNG grows), and for an ink page that paper printed over with riso ink at an uneven ~95% density and a few soft misses.
 */
function groundTile(kind) {
  if (tiles.has(kind)) return tiles.get(kind);
  const c = makeCanvas(TILE, TILE);
  let out = null;
  if (c) {
    const g = c.getContext('2d');
    if (g && typeof g.createImageData === 'function') {
      const im = g.createImageData(TILE, TILE);
      const R = rng(0x5eed + (kind === 'paper' ? 0 : kind.length * 977));
      const coarse = valueNoise(8, R);
      const fine = valueNoise(32, R);
      const blot = kind === 'paper' ? null : valueNoise(6, R);
      const blot2 = kind === 'paper' ? null : valueNoise(24, R);
      const miss = new Float32Array(TILE * TILE);
      if (kind !== 'paper') {
        for (let k = 0; k < 7; k++) {
          const mx = R() * TILE;
          const my = R() * TILE;
          const rr = 1.6 + R() * 1.8;
          for (let y = Math.floor(my - 6); y <= my + 6; y++) {
            for (let x = Math.floor(mx - 6); x <= mx + 6; x++) {
              const d = Math.hypot(x - mx, y - my);
              if (d > rr + 1.5) continue;
              const i = ((y + TILE) % TILE) * TILE + ((x + TILE) % TILE);
              miss[i] = Math.max(miss[i], 0.45 * Math.min(1, Math.max(0, rr + 1.5 - d) / 1.5));
            }
          }
        }
      }
      const ink = INK_RGB[kind];
      const d = im.data;
      for (let i = 0, p = 0; i < TILE * TILE; i++, p += 4) {
        const grain = coarse[i] * 3.6 + fine[i] * 1.5;
        let r = PAPER_RGB[0] + grain;
        let gg = PAPER_RGB[1] + grain;
        let b = PAPER_RGB[2] + grain;
        if (ink) {
          const den = Math.max(0, Math.min(1, 0.955 + blot[i] * 0.03 + blot2[i] * 0.012 - miss[i]));
          r *= 1 - den * (1 - ink[0] / 255);
          gg *= 1 - den * (1 - ink[1] / 255);
          b *= 1 - den * (1 - ink[2] / 255);
        }
        d[p] = r; d[p + 1] = gg; d[p + 2] = b; d[p + 3] = 255;
      }
      g.putImageData(im, 0, 0);
      out = c;
    }
  }
  tiles.set(kind, out);
  return out;
}

/** Fill style of a page ground: the texture as a pattern (anchored at the page top, so every strip matches), else flat. */
export function groundStyle(ctx, kind) {
  let m = patterns.get(ctx);
  if (!m) { m = new Map(); patterns.set(ctx, m); }
  if (m.has(kind)) return m.get(kind);
  let style = GROUND[kind] ?? GROUND.paper;
  const tile = groundTile(kind);
  if (tile && typeof ctx.createPattern === 'function') {
    try { const p = ctx.createPattern(tile, 'repeat'); if (p) style = p; } catch { /* flat */ }
  }
  m.set(kind, style);
  return style;
}

/* ---------- seeded shapes ---------- */
/** A random source for one element, from the page seed and the element's own name (independent of drawing order). */
export function rnd(seed, key) {
  let h = 0x811c9dc5 ^ (seed >>> 0);
  for (const c of String(key)) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return rng(h);
}
const U = (R, a, b) => a + (b - a) * R();
const r1 = (v) => Math.round(v * 10) / 10;

/** Catmull-Rom through points -> path ops [0,x,y, 3,c1x,c1y,c2x,c2y,x,y, ...] (0 move, 1 line, 3 cubic). */
export function crPath(pts, ops = []) {
  ops.push(0, r1(pts[0][0]), r1(pts[0][1]));
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = i ? pts[i - 1] : pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = i + 2 < pts.length ? pts[i + 2] : p2;
    ops.push(3, r1(p1[0] + (p2[0] - p0[0]) / 6), r1(p1[1] + (p2[1] - p0[1]) / 6), r1(p2[0] - (p3[0] - p1[0]) / 6), r1(p2[1] - (p3[1] - p1[1]) / 6), r1(p2[0]), r1(p2[1]));
  }
  return ops;
}

/** Hand-drawn marker loop around (cx, cy): slightly more than one turn, wobbling, tilted (draft fx.ring). */
export function ringOps(cx, cy, rx, ry, R, { turns = 1.13, wob = 0.05, tilt = -6 } = {}) {
  const n = 40;
  const pts = [];
  const ph = R() * 6.28;
  const t = (tilt * Math.PI) / 180;
  for (let i = 0; i <= Math.floor(n * turns); i++) {
    const a = ph + (2 * Math.PI * i) / n;
    const k = 1 + U(R, -wob, wob) + (i / n) * 0.06;
    const x = rx * k * Math.cos(a);
    const y = ry * k * Math.sin(a);
    pts.push([cx + x * Math.cos(t) - y * Math.sin(t), cy + x * Math.sin(t) + y * Math.cos(t)]);
  }
  return crPath(pts);
}

/** A hand stroke from (x0, y0) to (x1, y1) with a little bend and wobble (draft fx.stroke). */
export function strokeOps(x0, y0, x1, y1, R, { bend = 0.08, wob = 1.5 } = {}, ops = []) {
  const nx = -(y1 - y0);
  const ny = x1 - x0;
  const pts = [[x0, y0]];
  for (let k = 1; k < 4; k++) {
    const t = k / 4;
    const b = Math.sin(t * Math.PI) * bend;
    pts.push([x0 + (x1 - x0) * t + nx * b + U(R, -wob, wob), y0 + (y1 - y0) * t + ny * b + U(R, -wob, wob)]);
  }
  pts.push([x1, y1]);
  return crPath(pts, ops);
}

/** Bent arrow with an open two-line head at (x1, y1). */
export function arrowOps(x0, y0, x1, y1, R, { head = 24, bend = 0.18 } = {}) {
  const ops = strokeOps(x0, y0, x1, y1, R, { bend });
  // the head follows the end of the bent body (last control point -> end)
  const n = ops.length;
  const a = Math.atan2(y1 - ops[n - 3], x1 - ops[n - 4]);
  ops.push(0, r1(x1 - head * Math.cos(a - 0.5)), r1(y1 - head * Math.sin(a - 0.5)), 1, r1(x1), r1(y1), 1, r1(x1 - head * Math.cos(a + 0.55)), r1(y1 - head * Math.sin(a + 0.55)));
  return ops;
}

/** Tally marks in groups of five (four bars and a slash), wrapped to width w (draft fx.tally). Returns {ops, h}. */
export function tallyOps(n, x, y, w, R, { gap = 10, groupGap = 26, h = 58, rowGap = 26 } = {}) {
  const ops = [];
  let cx = x;
  let cy = y;
  const gw = 4 * gap + groupGap;
  const full = Math.floor(n / 5);
  const rest = n % 5;
  const groups = Array(full).fill(5);
  if (rest) groups.push(rest);
  for (const g of groups) {
    if (cx + gw > x + w + 1) { cx = x; cy += h + rowGap; }
    for (let i = 0; i < Math.min(g, 4); i++) {
      const xx = cx + i * gap + U(R, -1.5, 1.5);
      strokeOps(xx, cy + U(R, -3, 3), xx + U(R, -3, 3), cy + h + U(R, -3, 3), R, { bend: 0.02, wob: 1 }, ops);
    }
    if (g === 5) strokeOps(cx - 6, cy + h * 0.78 + U(R, -4, 4), cx + 3 * gap + 8, cy + h * 0.2 + U(R, -4, 4), R, { bend: 0.03, wob: 1 }, ops);
    cx += gw;
  }
  return { ops, h: groups.length ? cy + h - y : 0 };
}

/** Jagged torn edge between two corners (random walk, smoothed; draft fx._jagged). */
function jagged(x0, y0, x1, y1, amp, R, step, out) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(2, Math.floor(len / step));
  const nx = -(y1 - y0) / (len || 1);
  const ny = (x1 - x0) / (len || 1);
  let walk = 0;
  for (let i = 0; i < n; i++) {
    walk = walk * 0.75 + U(R, -amp, amp);
    if (R() < 0.04) walk += U(R, -amp * 2.2, amp * 2.2);
    const t = i / n;
    out.push(r1(x0 + (x1 - x0) * t + nx * walk), r1(y0 + (y1 - y0) * t + ny * walk));
  }
}

/** Outline of a hand-torn sheet w x h (corners inset 4 px), as flat [x, y, ...] in the sheet's own coordinates. */
export function tornPoly(w, h, R, { amp = 3.2, step = 6 } = {}) {
  const m = 4;
  const c = [[m, m], [w - m, m], [w - m, h - m], [m, h - m]];
  const out = [];
  for (let i = 0; i < 4; i++) jagged(c[i][0], c[i][1], c[(i + 1) % 4][0], c[(i + 1) % 4][1], amp, R, step, out);
  return out;
}

/** Torn strip with one ragged end (member bars): flat points in the strip's coordinates. */
export function stripPoly(w, h, R) {
  return [0, r1(h * U(R, 0, 0.12)), r1(w - U(R, 0, 6)), 0, w, r1(h * U(R, 0.3, 0.6)), r1(w - U(R, 0, 10)), h, 0, r1(h - h * U(R, 0, 0.12))];
}

/** Masking tape: w x 46 with torn ends, rotated about its centre; absolute flat points. */
export function tapePoly(cx, cy, w, rotDeg, R, h = 46) {
  const pts = [];
  const n = 7;
  for (let i = 0; i <= n; i++) pts.push([U(R, 0, 0.05) * w, (i * h) / n]);
  for (let i = n; i >= 0; i--) pts.push([w - U(R, 0, 0.05) * w, (i * h) / n]);
  const a = (rotDeg * Math.PI) / 180;
  const out = [];
  for (const [x, y] of pts) {
    const dx = x - w / 2;
    const dy = y - h / 2;
    out.push(r1(cx + dx * Math.cos(a) - dy * Math.sin(a)), r1(cy + dx * Math.sin(a) + dy * Math.cos(a)));
  }
  return out;
}

/** Vertical extent [y0, y1] of a w x h box at (x, y) rotated by rotDeg about (cx, cy). */
export function rotExtent(x, y, w, h, rotDeg, cx = x + w / 2, cy = y + h / 2) {
  const a = (rotDeg * Math.PI) / 180;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
    const yy = cy + (px - cx) * Math.sin(a) + (py - cy) * Math.cos(a);
    y0 = Math.min(y0, yy); y1 = Math.max(y1, yy);
  }
  return [y0, y1];
}
/** Horizontal extent of the same rotated box. */
export function rotExtentX(x, y, w, h, rotDeg, cx = x + w / 2, cy = y + h / 2) {
  const a = (rotDeg * Math.PI) / 180;
  let x0 = Infinity;
  let x1 = -Infinity;
  for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
    const xx = cx + (px - cx) * Math.cos(a) - (py - cy) * Math.sin(a);
    x0 = Math.min(x0, xx); x1 = Math.max(x1, xx);
  }
  return [x0, x1];
}
export function opsExtent(ops) {
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < ops.length;) {
    const k = ops[i];
    const n = k === 3 ? 6 : 2;
    for (let j = 0; j < n; j += 2) { const y = ops[i + 2 + j]; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    i += 1 + n;
  }
  return [y0, y1];
}

/* ---------- drawing ---------- */
function opsPath(ctx, ops) {
  ctx.beginPath();
  for (let i = 0; i < ops.length;) {
    const k = ops[i];
    if (k === 0) { ctx.moveTo(ops[i + 1], ops[i + 2]); i += 3; }
    else if (k === 1) { ctx.lineTo(ops[i + 1], ops[i + 2]); i += 3; }
    else { ctx.bezierCurveTo(ops[i + 1], ops[i + 2], ops[i + 3], ops[i + 4], ops[i + 5], ops[i + 6]); i += 7; }
  }
}
function polyPath(ctx, pts, ox = 0, oy = 0) {
  ctx.beginPath();
  ctx.moveTo(ox + pts[0], oy + pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(ox + pts[i], oy + pts[i + 1]);
  ctx.closePath();
}
const deg = (d) => (d * Math.PI) / 180;
function shadow(ctx, color, blur, dy) {
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = dy;
}
function noShadow(ctx) {
  ctx.shadowColor = 'rgba(0,0,0,0)';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

/** Draws one planned element. A is the assets (image(key)). */
export function drawEl(ctx, e, A) {
  switch (e.t) {
    case 'text': return drawText(ctx, e);
    case 'path': {
      ctx.save();
      if (e.blend) ctx.globalCompositeOperation = e.blend;
      if (e.alpha != null) ctx.globalAlpha = e.alpha;
      opsPath(ctx, e.ops);
      ctx.strokeStyle = e.color;
      ctx.lineWidth = e.w;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
      return undefined;
    }
    case 'poly': {
      ctx.save();
      if (e.blend) ctx.globalCompositeOperation = e.blend;
      if (e.alpha != null) ctx.globalAlpha = e.alpha;
      polyPath(ctx, e.pts);
      ctx.fillStyle = e.fill;
      ctx.fill();
      ctx.restore();
      return undefined;
    }
    case 'rect': {
      ctx.save();
      if (e.blend) ctx.globalCompositeOperation = e.blend;
      if (e.alpha != null) ctx.globalAlpha = e.alpha;
      ctx.fillStyle = e.color;
      ctx.fillRect(e.x, e.y, e.w, e.h);
      ctx.restore();
      return undefined;
    }
    case 'rule': {
      ctx.save();
      if (e.blend) ctx.globalCompositeOperation = e.blend;
      ctx.fillStyle = e.color;
      ctx.fillRect(e.x0, e.y - e.w / 2, e.x1 - e.x0, e.w);
      ctx.restore();
      return undefined;
    }
    case 'cut': return drawCut(ctx, e, A);
    case 'frame': return drawFrame(ctx, e, A);
    case 'tape': {
      ctx.save();
      polyPath(ctx, e.pts);
      shadow(ctx, 'rgba(0,0,0,0.10)', 3, 1);
      ctx.fillStyle = 'rgba(236,226,196,0.84)';
      ctx.fill();
      ctx.restore();
      return undefined;
    }
    case 'sticker': return drawSticker(ctx, e);
    case 'dymo': return drawDymo(ctx, e);
    case 'strip': {
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(deg(e.rot));
      polyPath(ctx, e.pts);
      shadow(ctx, 'rgba(0,0,0,0.22)', 4, 3);
      ctx.fillStyle = e.fill;
      ctx.fill();
      noShadow(ctx);
      for (const t of e.texts) text(ctx, t.s, t.x, t.y, { font: t.f, color: t.color, align: t.align });
      ctx.restore();
      return undefined;
    }
    case 'label': {
      ctx.save();
      ctx.translate(e.x + e.w / 2, e.y + e.h / 2);
      ctx.rotate(deg(e.rot));
      ctx.translate(-e.w / 2, -e.h / 2);
      roundRect(ctx, -8, -8, e.w + 16, e.h + 16, e.r + 8);
      shadow(ctx, 'rgba(0,0,0,0.26)', 18, 12);
      ctx.fillStyle = CUT;
      ctx.fill();
      noShadow(ctx);
      roundRect(ctx, 0, 0, e.w, e.h, e.r);
      ctx.fillStyle = e.bg;
      ctx.fill();
      for (const t of e.texts) text(ctx, t.s, t.x, t.y, { font: t.f, color: t.color, align: t.align });
      ctx.restore();
      return undefined;
    }
    case 'stamp': return drawStamp(ctx, e);
    case 'wedge': return drawWedge(ctx, e);
    case 'cells': {
      ctx.save();
      if (e.blend) ctx.globalCompositeOperation = e.blend;
      for (let i = 0; i < e.n; i++) {
        const x = e.x + (i % e.cols) * e.pitch;
        const y = e.y + Math.floor(i / e.cols) * e.pitch;
        if (i < e.on) { ctx.fillStyle = e.onColor; ctx.fillRect(x, y, e.size, e.size); }
        else { ctx.strokeStyle = e.offColor; ctx.lineWidth = 3; ctx.strokeRect(x + 1.5, y + 1.5, e.size - 3, e.size - 3); }
      }
      ctx.restore();
      return undefined;
    }
    case 'dots': {
      ctx.save();
      if (e.blend) ctx.globalCompositeOperation = e.blend;
      for (let i = 0; i < e.items.length; i += 4) {
        const [x, y, r, on] = [e.items[i], e.items[i + 1], e.items[i + 2], e.items[i + 3]];
        ctx.beginPath();
        ctx.arc(x, y, on ? r : r - 2.5, 0, Math.PI * 2);
        if (on) { ctx.fillStyle = e.onColor; ctx.fill(); }
        else { ctx.strokeStyle = e.offColor; ctx.lineWidth = 5; ctx.stroke(); }
      }
      ctx.restore();
      return undefined;
    }
    case 'exstamp': return drawExample(ctx, e);
    default: return undefined;
  }
}

function drawText(ctx, e) {
  ctx.save();
  if (e.blend) ctx.globalCompositeOperation = e.blend;
  ctx.translate(e.x, e.y);
  if (e.rot) ctx.rotate(deg(e.rot));
  text(ctx, e.s, 0, 0, { font: e.f, color: e.color, align: e.align, ls: e.ls, alpha: e.alpha });
  ctx.restore();
}

/** Cover-fit source rect of a drawable for a w x h box (never scales up: planners only ask for boxes <= the picture). */
function srcRect(im, w, h, fx = 0.5, fy = 0.5) {
  const s = Math.max(w / im.sw, h / im.sh);
  const sw = w / s;
  const sh = h / s;
  return [im.sx + (im.sw - sw) * fx, im.sy + (im.sh - sh) * fy, sw, sh];
}

/** A photo printed on paper, torn out by hand: soft shadow, white margin, warm print, lighter fibres on the edge. */
function drawCut(ctx, e, A) {
  const im = A?.image?.(e.key) ?? null;
  ctx.save();
  ctx.translate(e.cx, e.cy);
  ctx.rotate(deg(e.rot));
  ctx.translate(-e.bw / 2, -e.bh / 2);
  polyPath(ctx, e.poly);
  shadow(ctx, 'rgba(0,0,0,0.22)', 12, 8);
  ctx.fillStyle = CUT;
  ctx.fill();
  shadow(ctx, 'rgba(0,0,0,0.22)', 2, 1);
  ctx.fill();
  noShadow(ctx);
  ctx.save();
  polyPath(ctx, e.poly);
  ctx.clip();
  if (im && im.sw > 0 && im.sh > 0) {
    const [sx, sy, sw, sh] = srcRect(im, e.pw, e.ph, 0.5, e.fy ?? 0.5);
    ctx.drawImage(im.img, sx, sy, sw, sh, e.m, e.m, e.pw, e.ph);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#fff6ea'; // a touch warmer, like a print
    ctx.fillRect(e.m, e.m, e.pw, e.ph);
    ctx.globalCompositeOperation = 'source-over';
  } else {
    ctx.fillStyle = '#e4dfd4'; // picture not decoded: a quiet print, never a broken image
    ctx.fillRect(e.m, e.m, e.pw, e.ph);
  }
  polyPath(ctx, e.poly);
  ctx.strokeStyle = 'rgba(255,255,253,0.7)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

/** A small contact-sheet frame (<= 192 px wide), optionally numbered. */
function drawFrame(ctx, e, A) {
  const im = A?.image?.(e.key) ?? null;
  ctx.save();
  if (e.rot) {
    ctx.translate(e.x + e.w / 2, e.y + e.h / 2);
    ctx.rotate(deg(e.rot));
    ctx.translate(-(e.x + e.w / 2), -(e.y + e.h / 2));
  }
  if (e.border) {
    shadow(ctx, 'rgba(0,0,0,0.2)', 6, 3);
    ctx.fillStyle = CUT;
    ctx.fillRect(e.x - e.border, e.y - e.border, e.w + e.border * 2, e.h + e.border * 2);
    noShadow(ctx);
  }
  if (im && im.sw > 0 && im.sh > 0) {
    const [sx, sy, sw, sh] = srcRect(im, e.w, e.h);
    ctx.drawImage(im.img, sx, sy, sw, sh, e.x, e.y, e.w, e.h);
  } else {
    ctx.fillStyle = '#e4dfd4';
    ctx.fillRect(e.x, e.y, e.w, e.h);
  }
  if (e.label) {
    ctx.font = e.label.f;
    const tw = ctx.measureText(e.label.s).width;
    ctx.fillStyle = 'rgba(243,239,230,0.92)';
    ctx.fillRect(e.x, e.y, tw + 16, pxOf(e.label.f) + 8);
    text(ctx, e.label.s, e.x + 8, e.y + pxOf(e.label.f) * 0.98, { font: e.label.f, color: INKC.black });
  }
  ctx.restore();
}

/** Round sticker with a white rim and a soft shadow, words in the middle. */
function drawSticker(ctx, e) {
  ctx.save();
  ctx.translate(e.cx, e.cy);
  ctx.rotate(deg(e.rot));
  ctx.beginPath();
  ctx.arc(0, 0, e.r + 9, 0, Math.PI * 2);
  shadow(ctx, 'rgba(0,0,0,0.2)', 20, 10);
  ctx.fillStyle = CUT;
  ctx.fill();
  noShadow(ctx);
  ctx.beginPath();
  ctx.arc(0, 0, e.r, 0, Math.PI * 2);
  ctx.fillStyle = e.bg;
  ctx.fill();
  for (const l of e.lines) text(ctx, l.s, 0, l.y, { font: l.f, color: l.color, align: 'center' });
  ctx.restore();
}

/** Embossed label-maker tape (다이모): dark tape, raised letters. */
function drawDymo(ctx, e) {
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.rotate(deg(e.rot));
  roundRect(ctx, 0, 0, e.w, e.h, 8);
  shadow(ctx, 'rgba(0,0,0,0.28)', 14, 8);
  ctx.fillStyle = e.bg;
  ctx.fill();
  noShadow(ctx);
  text(ctx, e.s, e.tx, e.ty + 2, { font: e.f, color: 'rgba(0,0,0,0.35)', ls: e.ls });
  text(ctx, e.s, e.tx, e.ty - 1, { font: e.f, color: 'rgba(255,255,255,0.25)', ls: e.ls });
  text(ctx, e.s, e.tx, e.ty, { font: e.f, color: CUT, ls: e.ls });
  ctx.restore();
}

/** Attendance stamp: an inked ring with a few dry gaps (and the glyph when big enough). */
function drawStamp(ctx, e) {
  ctx.save();
  if (e.blend) ctx.globalCompositeOperation = e.blend;
  ctx.translate(e.cx, e.cy);
  ctx.rotate(deg(e.rot));
  ctx.globalAlpha = e.alpha;
  ctx.strokeStyle = e.color;
  ctx.lineWidth = e.lw;
  ctx.lineCap = 'round';
  for (let i = 0; i < e.arcs.length; i += 2) {
    ctx.beginPath();
    ctx.arc(0, 0, e.r, e.arcs[i], e.arcs[i + 1]);
    ctx.stroke();
  }
  if (e.glyph) text(ctx, e.glyph.s, 0, e.glyph.y, { font: e.glyph.f, color: e.color, align: 'center' });
  ctx.restore();
}

/** Dotted wedge of the 24-hour clock (dots big enough to survive DC's WebP). */
function drawWedge(ctx, e) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(e.cx, e.cy);
  ctx.arc(e.cx, e.cy, e.r, e.a0, e.a1);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = e.color;
  for (let y = e.cy - e.r; y <= e.cy + e.r; y += e.pitch) {
    const odd = Math.round((y - e.cy) / e.pitch) % 2 ? e.pitch / 2 : 0;
    for (let x = e.cx - e.r + odd; x <= e.cx + e.r; x += e.pitch) {
      ctx.beginPath();
      ctx.arc(x, y, e.dot, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** '예시' rubber stamp on every page of the example. */
function drawExample(ctx, e) {
  ctx.save();
  ctx.translate(e.cx, e.cy);
  ctx.rotate(deg(e.rot));
  ctx.globalAlpha = 0.9;
  roundRect(ctx, -84, -44, 168, 88, 14);
  ctx.strokeStyle = e.color;
  ctx.lineWidth = 6;
  ctx.stroke();
  text(ctx, '예시', 0, 20, { font: e.f, color: e.color, align: 'center', ls: 6 });
  ctx.restore();
}

/** Vertical extent of a text element (rotation about its anchor included). */
export function textExtent(e) {
  const fam = famOf(e.f);
  const px = pxOf(e.f);
  const top = INK[fam][0] * px;
  const bot = INK[fam][1] * px;
  const x0 = e.align === 'center' ? -e.w / 2 : e.align === 'right' ? -e.w : 0;
  const [a, b] = rotExtent(x0, -top, e.w, top + bot, e.rot ?? 0, 0, 0);
  return [e.y + a, e.y + b];
}
export function textExtentX(e) {
  const fam = famOf(e.f);
  const px = pxOf(e.f);
  const top = INK[fam][0] * px;
  const bot = INK[fam][1] * px;
  const x0 = e.align === 'center' ? -e.w / 2 : e.align === 'right' ? -e.w : 0;
  const [a, b] = rotExtentX(x0, -top, e.w, top + bot, e.rot ?? 0, 0, 0);
  return [e.x + a, e.x + b];
}

export { W };
