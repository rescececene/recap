// buildSections(stats, assets, {seed, hideOthers}) -> Section[] for composeJpeg (Task 8).
// layout.js decides where everything goes; this file only draws those positioned elements with draw.js,
// skipping whatever lies outside the strip being drawn.
import { seedOf } from '../lines.js?v=20261202d';
import { planRecap, ATTRIBUTION } from './layout.js?v=20261202d';
import {
  W, C, font, baseline, text, textWidth, roundRect, fillRect, line, circle, rng, handRing, handArrow,
  routePath, strokeRoute, numMark, numDot, landmarkDot, placeRing, plate, car, spiral, stamp, visibleRange,
} from './draw.js?v=20261202d';

const DAY = {
  plate: C.mapbg, date: C.ink2, name: C.ink, sub: C.ink2, note: C.acc, kicker: C.black, vdate: C.acc, vsub: C.sub,
  head: C.ink, dt: C.ink2, body: C.ink, unit: C.ink, num: C.acc, q: C.black, mid: C.black, kickText: C.acc,
  band: C.tint, bandLine: C.acc, say: C.acc, ring: C.acc, odotOn: C.acc, odotOff: C.ink,
};
const NIGHT = {
  ...DAY, plate: C.nb, date: '#C9D0CC', name: C.night, sub: C.nightSub, note: C.accN, kicker: C.white, vdate: C.accN, vsub: C.nightSub,
  head: C.night, dt: C.nightSub, body: C.night, unit: C.night, num: C.accN, q: C.white, mid: C.white, kickText: C.accN,
  band: C.tintN, bandLine: C.accN, say: C.accN, ring: C.accN, odotOn: C.accN, odotOff: C.night,
};
const TUNNEL = { ...NIGHT, plate: C.tun };
const THEMES = { day: DAY, night: NIGHT, tunnel: TUNNEL };
const col = (c, th = 'day') => THEMES[th]?.[c] ?? C[c] ?? c;
const pxOfFont = (f) => Number(/(\d+(?:\.\d+)?)px/.exec(f)?.[1] ?? 34);

/**
 * The recap image as strips-ready sections. opts: {seed (default seedOf(stats)), hideOthers, today (ms, optional)}.
 * Same stats + seed + assets -> same sections and the same drawing.
 * Sections that draw images (map panels, photos) carry prepare()/release(): composeJpeg decodes their images just
 * before their first strip and frees them after their last one.
 */
export function buildSections(stats, assets, opts = {}) {
  const seed = opts.seed ?? seedOf(stats);
  const plans = planRecap(stats, assets, { ...opts, seed });
  return plans.map((p) => {
    const sec = { key: p.key, height: p.height, meta: p.meta ?? {}, draw: (ctx) => drawPlan(ctx, p, assets) };
    const keys = p.keys ?? [];
    if (keys.length && typeof assets.acquire === 'function') {
      sec.prepare = () => assets.acquire(keys);
      sec.release = () => assets.release(keys);
    }
    return sec;
  });
}

function drawPlan(ctx, p, A) {
  const [v0, v1] = visibleRange(ctx, p.height);
  ctx.save();
  // nothing a section draws (road ends, hand rings) may spill into its neighbours
  ctx.beginPath();
  ctx.rect(0, 0, W, p.height);
  ctx.clip();
  fillRect(ctx, 0, Math.max(0, v0), W, Math.min(p.height, v1) - Math.max(0, v0), C.paper);
  if (p.panel) drawPanelBase(ctx, p, v0, v1, A);
  const els = p.els.map((e, i) => ({ e, i })).sort((a, b) => (a.e.z ?? 5) - (b.e.z ?? 5) || a.i - b.i);
  let routeDone = !p.panel;
  for (const { e } of els) {
    if (!routeDone && (e.z ?? 5) >= 2) { drawRoute(ctx, p.panel, v0, v1); routeDone = true; }
    const ext = extentOf(e);
    if (ext && (ext[1] < v0 || ext[0] > v1)) continue;
    drawEl(ctx, e, A);
  }
  if (!routeDone) drawRoute(ctx, p.panel, v0, v1);
  if (p.panel) drawPanelTop(ctx, p, v0, v1);
  ctx.restore();
}

/* ---------- panels: map, night and tunnel overlays, road ---------- */
function drawPanelBase(ctx, p, v0, v1, A) {
  const P = p.panel;
  const H = p.height;
  const y0 = Math.max(0, v0);
  const y1 = Math.min(H, v1);
  fillRect(ctx, 0, y0, W, y1 - y0, C.mapbg);
  const map = P.imgKey ? A.image(P.imgKey) : null;
  if (map) {
    // whole source rows only, so neighbouring strips meet without seams when the map is zoomed
    const s = P.scale ?? 1;
    const sy0 = Math.max(0, Math.floor((P.cropTop + y0) / s));
    const sy1 = Math.min(P.h, Math.ceil((P.cropTop + y1) / s));
    if (sy1 > sy0) {
      const dy0 = Math.round(sy0 * s - P.cropTop);
      const dy1 = Math.round(sy1 * s - P.cropTop);
      const dx0 = Math.round(P.ox ?? 0);
      const dx1 = Math.round((P.ox ?? 0) + P.w * s);
      ctx.drawImage(map.img, map.sx, map.sy + sy0, map.sw, sy1 - sy0, dx0, dy0, dx1 - dx0, dy1 - dy0);
    }
  }
  for (const s of P.spans) {
    const a = Math.max(y0, s.y0);
    const b = Math.min(y1, s.y1);
    if (b <= a) continue;
    if (s.type === 'night') nightOverlay(ctx, a, b - a, !!map);
    if (s.type === 'tunnel') fillRect(ctx, 0, a, W, b - a, C.tun, map ? 0.86 : 1);
  }
  for (const s of P.spans) if (s.type === 'tunnel' && s.y1 >= y0 - 130 && s.y0 <= y1 + 130) drawTunnelMarks(ctx, s, P);
}

/** Day map -> night map: invert, drop the colour, tint blue-grey, darken. */
function nightOverlay(ctx, y, h, real) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, y, W, h);
  ctx.clip();
  if (real) {
    ctx.globalCompositeOperation = 'difference';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, y, W, h);
    ctx.globalCompositeOperation = 'saturation';
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, y, W, h);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#93A9B8';
    ctx.fillRect(0, y, W, h);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = C.nb;
    ctx.fillRect(0, y, W, h);
  } else {
    ctx.fillStyle = C.nb;
    ctx.fillRect(0, y, W, h);
  }
  ctx.restore();
}

function drawTunnelMarks(ctx, s, P) {
  const h = s.y1 - s.y0;
  if (h >= 700) {
    const px = Math.min(560, Math.round(h * 0.55));
    text(ctx, String(s.days), W / 2, s.y0 + h / 2 + px * 0.36, { font: font('ds', 400, px), color: '#1B2725', align: 'center', ls: -px / 28 });
  }
  const xAt = (y) => routeXFor(P.route, y);
  if (!s.top) portal(ctx, xAt(s.y0), s.y0, 1);
  if (!s.bottom) portal(ctx, xAt(s.y1), s.y1, -1);
  if (s.exit) {
    const f = font('sr', 400, 34);
    const m = (ff, t) => { ctx.font = ff; return ctx.measureText(t).width; };
    const w = textWidth(m, f, s.exit, 4);
    const y = s.y1 - 78;
    ctx.save();
    ctx.fillStyle = '#131B1A';
    ctx.fillRect(W / 2 - w / 2 - 22, y - 38, w + 44, 54);
    ctx.restore();
    text(ctx, s.exit, W / 2, y, { font: f, color: C.tunText, align: 'center', ls: 4 });
  }
}
function portal(ctx, x, y, dir) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, 100, dir > 0 ? 0 : Math.PI, dir > 0 ? Math.PI : Math.PI * 2, false);
  ctx.strokeStyle = C.tunText;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}
function routeXFor(route, y) {
  for (let i = 1; i < route.length; i++) {
    const [x0, y0] = route[i - 1];
    const [x1, y1] = route[i];
    if (y >= y0 && y <= y1) return y1 === y0 ? x0 : x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
  }
  return y < route[0][1] ? route[0][0] : route[route.length - 1][0];
}

const ROAD = {
  walk: { color: C.acc, case: C.paper },
  night: { color: C.accN, case: C.nb },
  unwalked: { dots: true, color: C.ink, case: C.paper },
  future: { dots: true, color: C.ink, case: C.paper },
  tunnel: { dots: true, color: '#6C7A76', case: C.tun, width: 6 },
};
const PRIORITY = ['tunnel', 'future', 'unwalked', 'night'];

function drawRoute(ctx, P, v0, v1) {
  // only the stretch of road near the strip (plus one point beyond each end, so the curve is the same)
  let i0 = 0;
  let i1 = P.route.length - 1;
  while (i0 < i1 && P.route[i0 + 1][1] < v0 - 60) i0++;
  while (i1 > i0 && P.route[i1 - 1][1] > v1 + 60) i1--;
  const pts = P.route.slice(Math.max(0, i0 - 1), Math.min(P.route.length, i1 + 2));
  const cuts = [-1e5, 1e5];
  for (const s of P.spans) cuts.push(s.y0, s.y1);
  const ys = [...new Set(cuts)].sort((a, b) => a - b);
  for (let i = 1; i < ys.length; i++) {
    const a = ys[i - 1];
    const b = ys[i];
    if (b <= a || b < v0 - 30 || a > v1 + 30) continue;
    const mid = (a + b) / 2;
    const type = PRIORITY.find((t) => P.spans.some((s) => s.type === t && mid >= s.y0 && mid <= s.y1)) ?? 'walk';
    ctx.save();
    ctx.beginPath();
    ctx.rect(-50, a, W + 100, b - a);
    ctx.clip();
    if (P.holes.length) {
      ctx.beginPath();
      ctx.rect(-50, a - 1, W + 100, b - a + 2);
      for (const h of P.holes) { ctx.moveTo(h.cx + h.r, h.cy); ctx.arc(h.cx, h.cy, h.r, 0, Math.PI * 2); }
      ctx.clip('evenodd');
    }
    strokeRoute(ctx, pts, ROAD[type]);
    ctx.restore();
  }
}

function drawPanelTop(ctx, p, v0, v1) {
  const P = p.panel;
  const H = p.height;
  const dark = P.topTheme !== 'day';
  const f = font('sr', 700, 36);
  const m = (ff, t) => { ctx.font = ff; return ctx.measureText(t).width; };
  if (v0 < 140) {
    const w = textWidth(m, f, P.name, 4);
    fillRect(ctx, 24, 24, w + 44, 60, dark ? C.night : C.ink);
    text(ctx, P.name, 46, 24 + baseline('sr', 36, 52) + 2, { font: f, color: dark ? C.tun : C.paper, ls: 4 });
  }
  if (P.real && v1 > H - 80) {
    const fa = font('sr', 400, 19);
    const wa = m(fa, ATTRIBUTION);
    const darkB = P.bottomTheme !== 'day';
    fillRect(ctx, W - 14 - wa - 18, H - 40 - 22, wa + 18, 32, darkB ? 'rgba(16,23,22,0.8)' : 'rgba(242,239,231,0.86)');
    text(ctx, ATTRIBUTION, W - 14 - 9, H - 40, { font: fa, color: darkB ? C.nightSub : C.ink2, align: 'right' });
  }
  if (P.example && v0 < 160) exampleStamp(ctx, 880, 92);
  ctx.save();
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);
  ctx.restore();
}

function exampleStamp(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-8 * Math.PI) / 180);
  ctx.globalAlpha = 0.92;
  roundRect(ctx, -78, -40, 156, 80, 12);
  ctx.fillStyle = 'rgba(242,239,231,0.9)';
  ctx.fill();
  ctx.strokeStyle = C.acc;
  ctx.lineWidth = 4;
  ctx.stroke();
  text(ctx, '예시', 0, 17, { font: font('sr', 800, 48), color: C.acc, align: 'center', ls: 6 });
  ctx.restore();
}

/* ---------- elements ---------- */
function extentOf(e) {
  switch (e.t) {
    case 'text': { const px = pxOfFont(e.f); return [e.y - px * 1.3, e.y + px * 0.5]; }
    case 'runs': { const px = Math.max(...e.runs.filter((r) => r.f).map((r) => pxOfFont(r.f))); return [e.y - px * 1.3, e.y + px * 0.5]; }
    case 'plate': case 'box': return [e.y - 2, e.y + e.h + 2];
    case 'band': return [e.y0 - 2, e.y1 + 2];
    case 'photo': return [e.y - 4, e.y + e.h + 40];
    case 'disk': return [e.cy - e.r - 4, e.cy + e.r + 4];
    case 'spiral': return [e.cy - e.r0 - 12, e.cy + e.r0 + 12];
    case 'glow': return [e.y - 175, e.y + 175];
    case 'cars': return [Math.min(...e.cars.map((c) => c[1])) - 30, Math.max(...e.cars.map((c) => c[1])) + 30];
    case 'sign': return [e.y - 4, e.y + e.h + 100];
    case 'hring': return [e.cy - e.ry * 1.4 - 10, e.cy + e.ry * 1.4 + 10];
    case 'arrow': return [Math.min(e.y1, e.y2) - 50, Math.max(e.y1, e.y2) + 50];
    case 'say': return [e.y - 60, e.y + 30];
    case 'rule': return [Math.min(e.y1, e.y2) - 4, Math.max(e.y1, e.y2) + 4];
    case 'mark': case 'dot': case 'placeRing': case 'circle': case 'numDot': case 'numDotHalo': case 'odot': case 'legendIcon': return [e.y - 50, e.y + 50];
    case 'kick': return [e.y - 4, e.y + 52];
    case 'stamp': return [e.cy - e.size, e.cy + e.size];
    case 'badge': return [e.y - 4, e.y + e.h + 4];
    default: return null;
  }
}

function runsDraw(ctx, e, th, halo) {
  let x = e.x;
  for (const r of e.runs) {
    if (r.gap) { x += r.gap; continue; }
    x += text(ctx, r.s, x, e.y, { font: r.f, color: col(r.c, th), ls: r.ls ?? 0, halo: halo ? col('plate', th) : null, haloW: 8 });
  }
}

function drawEl(ctx, e, A) {
  const th = e.th ?? 'day';
  switch (e.t) {
    case 'plate': plate(ctx, e.x, e.y, e.w, e.h, col(e.c ?? 'plate', th), 0.8); break;
    case 'runs': runsDraw(ctx, e, th, (e.z ?? 5) === 5 && !!e.th); break;
    case 'text': text(ctx, e.s, e.x, e.y, { font: e.f, color: col(e.c, th), align: e.align, ls: e.ls ?? 0, halo: e.halo ? col(e.halo, th) : (e.z === 5 && e.th && e.c !== 'q' ? col('plate', th) : null), haloW: 8 }); break;
    case 'dot': landmarkDot(ctx, e.x, e.y, th !== 'day'); break;
    case 'placeRing': placeRing(ctx, e.x, e.y, th !== 'day'); break;
    case 'mark': numMark(ctx, e.x, e.y, e.n, { night: th === 'night', big: e.big }); break;
    case 'band': {
      fillRect(ctx, e.x0, e.y0, e.x1 - e.x0, e.y1 - e.y0, col('band', th), 0.95);
      line(ctx, e.x0, e.y0, e.x1, e.y0, col('bandLine', th), 2);
      line(ctx, e.x0, e.y1, e.x1, e.y1, col('bandLine', th), 2);
      break;
    }
    case 'photo': drawPhoto(ctx, e, A.image(e.key)); break;
    case 'disk': {
      ctx.save();
      circle(ctx, e.cx, e.cy, e.r);
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = C.paper;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'spiral': {
      spiral(ctx, e.cx, e.cy, e.r0, e.r1, e.turns, C.acc, 1.6);
      line(ctx, e.cx, e.cy + e.r1, e.cx, e.cy + e.r0 + 6, C.acc, 9);
      circle(ctx, e.cx, e.cy, e.r1 - 4, C.paper, C.acc, 2);
      const m = (ff, t) => { ctx.font = ff; return ctx.measureText(t).width; };
      let px = 150;
      while (px > 60 && textWidth(m, font('ds', 400, px), e.label, -4) > (e.r1 - 4) * 2 - 50) px -= 10;
      text(ctx, e.label, e.cx, e.cy + 40 * (px / 150), { font: font('ds', 400, px), color: C.acc, align: 'center', ls: -4 });
      text(ctx, '바퀴', e.cx, e.cy + 96, { font: font('sr', 700, 38), color: C.ink, align: 'center' });
      break;
    }
    case 'cars': for (const [x, y] of e.cars) car(ctx, x, y); break;
    case 'glow': {
      for (const [r, a] of [[170, 0.05], [130, 0.08], [95, 0.12], [64, 0.18], [38, 0.3]]) {
        ctx.save();
        ctx.globalAlpha = a;
        circle(ctx, e.x, e.y, r, C.lit);
        ctx.restore();
      }
      break;
    }
    case 'sign': drawSign(ctx, e); break;
    case 'hring': handRing(ctx, e.cx, e.cy, e.rx, e.ry, rng(e.seed ?? 1), col('ring', th), 6); break;
    case 'arrow': handArrow(ctx, e.x1, e.y1, e.x2, e.y2, rng(e.seed ?? 1), col('say', th), 5); break;
    case 'say': {
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate((-2 * Math.PI) / 180);
      text(ctx, e.s, 0, 0, { font: font('sn', 800, 38), color: col('say', th), ls: -1 });
      ctx.restore();
      break;
    }
    case 'rule': line(ctx, e.x1, e.y1, e.x2, e.y2, col(e.c, th), e.w ?? 1, e.dash); break;
    case 'odot': if (e.on) circle(ctx, e.x, e.y, e.r, col('odotOn', th)); else circle(ctx, e.x, e.y, e.r - 1, null, col('odotOff', th), 2); break;
    case 'travel': {
      ctx.save();
      routePath(ctx, [[e.xa, 8], [e.xb, e.h - 8]]);
      ctx.strokeStyle = C.acc;
      ctx.lineWidth = 4;
      ctx.setLineDash([14, 12]);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'circle': circle(ctx, e.x, e.y, e.r, e.fill ? col(e.fill, th) : null, e.stroke ? col(e.stroke, th) : null, e.sw); break;
    case 'box': {
      fillRect(ctx, e.x, e.y, e.w, e.h, col(e.fill, th));
      if (e.stroke) { ctx.save(); ctx.strokeStyle = col(e.stroke, th); ctx.lineWidth = e.sw ?? 1; ctx.strokeRect(e.x, e.y, e.w, e.h); ctx.restore(); }
      break;
    }
    case 'numDot': numDot(ctx, e.x, e.y, e.n); break;
    case 'numDotHalo': circle(ctx, e.x, e.y, 31, C.paper); numDot(ctx, e.x, e.y, e.n); break;
    case 'kick': {
      line(ctx, e.x, e.y + 26, e.x + 44, e.y + 26, col(e.c, th), 3);
      text(ctx, e.s, e.x + 58, e.y + baseline('sr', 34, 48), { font: font('sr', 700, 34), color: col(e.c, th), ls: 3 });
      break;
    }
    case 'foldPath': drawFoldPath(ctx, e.path); break;
    case 'foldDots': {
      line(ctx, e.x1, e.y1, e.x2, e.y2, C.paper, 11);
      ctx.save();
      ctx.lineCap = 'round';
      line(ctx, e.x1, e.y1, e.x2, e.y2, C.ink, 4, [0, 12]);
      ctx.restore();
      break;
    }
    case 'foldArrow': {
      ctx.save();
      ctx.lineCap = 'round';
      line(ctx, e.x, e.y, e.x2, e.y, C.ink, 4, [0, 12]);
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(e.x2 - 14, e.y - 12);
      ctx.lineTo(e.x2, e.y);
      ctx.lineTo(e.x2 - 14, e.y + 12);
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'plate2': {
      fillRect(ctx, e.x, e.y, e.w, e.h, C.paper);
      ctx.save();
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(e.x, e.y, e.w, e.h);
      ctx.lineWidth = 1;
      ctx.strokeRect(e.x + 10, e.y + 10, e.w - 20, e.h - 20);
      ctx.restore();
      break;
    }
    case 'stamp': stamp(ctx, e.cx, e.cy, e.size, e.big, e.small, { rot: 6, color: C.acc, ink: C.paper }); break;
    case 'badge': {
      ctx.save();
      roundRect(ctx, e.x, e.y, e.w, e.h, 14);
      ctx.strokeStyle = C.titleText;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'legendIcon': drawLegendIcon(ctx, e.k, e.x, e.y); break;
    case 'exampleStamp': exampleStamp(ctx, e.cx, e.cy); break;
    default: break;
  }
}

function drawPhoto(ctx, e, ph) {
  ctx.save();
  ctx.fillStyle = 'rgba(30,58,51,0.14)';
  ctx.fillRect(e.x, e.y + 12, e.w, e.h);
  ctx.fillStyle = C.white;
  ctx.fillRect(e.x, e.y, e.w, e.h);
  const iw = e.w - 20;
  const ih = e.h - 20;
  if (ph && ph.sw > 0 && ph.sh > 0) {
    const s = Math.max(iw / ph.sw, ih / ph.sh);
    const sw = iw / s;
    const sh = ih / s;
    ctx.drawImage(ph.img, ph.sx + (ph.sw - sw) / 2, ph.sy + (ph.sh - sh) / 2, sw, sh, e.x + 10, e.y + 10, iw, ih);
  } else {
    ctx.fillStyle = C.mapbg; // picture not decoded: a quiet paper box, never a broken image
    ctx.fillRect(e.x + 10, e.y + 10, iw, ih);
  }
  ctx.restore();
  const cx = e.x + 22;
  const cy = e.y + e.h - 28;
  ctx.save();
  ctx.fillStyle = C.street;
  ctx.fillRect(cx, cy, e.cap.w, 48);
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 1;
  ctx.strokeRect(cx + 0.5, cy + 0.5, e.cap.w - 1, 47);
  ctx.restore();
  let x = cx + 14;
  for (const r of e.cap.runs) x += text(ctx, r.s, x, cy + 2 + baseline('sr', 34, 44), { font: r.f, color: r.c === 'capRole' ? C.acc : C.ink });
}

function drawSign(ctx, e) {
  const postY = e.y + e.h;
  const posts = e.gantry ? [e.x + 30, e.x + e.w - 30] : [e.x + e.w * 0.24, e.x + e.w * 0.84];
  for (const px of posts) line(ctx, px, postY, px, postY + 84, C.ink, 5);
  fillRect(ctx, e.x, e.y, e.w, e.h, C.ink);
  ctx.save();
  ctx.strokeStyle = C.paper;
  ctx.lineWidth = 2;
  ctx.strokeRect(e.x + 12, e.y + 12, e.w - 24, e.h - 24);
  ctx.restore();
  text(ctx, e.title, e.x + 40, e.y + 92, { font: font('sr', 700, 54), color: C.paper, ls: -1 });
  text(ctx, e.sub, e.x + 40, e.y + 158, { font: font('ds', 400, 34), color: '#D8DDD7' });
}

function drawFoldPath(ctx, path) {
  ctx.save();
  ctx.beginPath();
  let x = 0;
  let y = 0;
  for (const c of path) {
    if (c[0] === 'M') { [, x, y] = c; ctx.moveTo(x, y); }
    else if (c[0] === 'L') { [, x, y] = c; ctx.lineTo(x, y); }
    else if (c[0] === 'A') {
      const [, r, sweep, x2, y2] = c;
      ctx.arc(x, (y + y2) / 2, r, -Math.PI / 2, Math.PI / 2, sweep === 0);
      x = x2;
      y = y2;
    }
  }
  ctx.strokeStyle = C.acc;
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawLegendIcon(ctx, k, x, y) {
  if (k === 'mine') numDot(ctx, x, y, 1);
  else if (k === 'dot') circle(ctx, x, y, 10, C.ink);
  else if (k === 'place') circle(ctx, x, y, 15, C.paper, C.ink, 7);
  else if (k === 'road') { ctx.save(); ctx.lineCap = 'round'; line(ctx, x - 28, y, x + 28, y, C.acc, 9); ctx.restore(); }
  else if (k === 'dots') { ctx.save(); ctx.lineCap = 'round'; line(ctx, x - 26, y, x + 28, y, C.ink, 6, [0, 14]); ctx.restore(); }
  else if (k === 'far') line(ctx, x - 28, y, x + 28, y, C.acc, 4, [14, 12]);
}
