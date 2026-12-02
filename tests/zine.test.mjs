// The recap image as a riso zine (docs/superpowers/specs/2026-12-02-zine-redesign.md): pages, grounds, fit, photos, copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSections } from '../src/render/sections.js';
import { createAssets } from '../src/render/assets.js';
import { planZine, notebookItems, NOTEBOOK_MAX, assignGrounds, fractionOf } from '../src/render/zine/pages.js';
import { shortTitle, clean } from '../src/render/zine/topics.js';
import { wrapText } from '../src/render/draw.js';
import { seedOf, lineFor } from '../src/lines.js';
import { loadCatalog } from '../src/catalog.js';
import { computeStats } from '../src/stats.js';
import { kst } from './fixtures/make.mjs';
import { fullStats, littleStats, y2026Stats, zeroStats } from './fixtures/recap_stats.mjs';

const readJson = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const story = readJson('../data/story.json');
const catalogJson = readJson('../data/catalog.json');
const eras = readJson('../data/eras.json');
const events = readJson('../data/events.json');
const example = readJson('../data/example.json');

/* ---------- mock canvas ---------- */
const HANGUL_WIDE = /[ᄀ-ᇿ　-〿㄰-㆏가-힣぀-ヿ一-鿿]/;
const pxOf = (font) => Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? NaN);
/** Deterministic stand-in for ctx.measureText: Hangul/CJK 1em, space 0.3em, everything else 0.56em. */
function measure(font, text) {
  const px = pxOf(font);
  let w = 0;
  for (const ch of String(text)) w += HANGUL_WIDE.test(ch) ? px : ch === ' ' ? px * 0.3 : px * 0.56;
  return w;
}

function mockCtx({ transform = null, canvasHeight = null } = {}) {
  const calls = [];
  const texts = [];
  const images = [];
  const state = { font: '10px sans-serif', fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, globalAlpha: 1, canvas: canvasHeight ? { height: canvasHeight } : null };
  const methods = {
    measureText: (t) => ({ width: measure(state.font, t) }),
    fillText: (t, x, y) => { texts.push({ op: 'fill', t: String(t), font: state.font, x, y }); calls.push(['fillText', String(t), state.font, +x.toFixed(2), +y.toFixed(2)]); },
    strokeText: (t, x, y) => { texts.push({ op: 'stroke', t: String(t), font: state.font, x, y }); calls.push(['strokeText', String(t), +x.toFixed(2), +y.toFixed(2)]); },
    drawImage: (img, ...a) => {
      if (img == null) throw new Error('drawImage with a null image');
      images.push({ img, a });
      calls.push(['drawImage', img.id ?? '?', ...a.map((v) => +Number(v).toFixed(2))]);
    },
    getTransform: () => transform,
  };
  const ctx = new Proxy(state, {
    get(t, k) {
      if (k in methods) return methods[k];
      if (k in t) return t[k];
      return (...args) => { calls.push([String(k), ...args.map((v) => (typeof v === 'number' ? +v.toFixed(2) : Array.isArray(v) ? v.join(',') : typeof v === 'object' ? '{}' : v))]); };
    },
    set(t, k, v) { t[k] = v; calls.push(['set', String(k), typeof v === 'number' ? +v.toFixed(3) : String(v)]); return true; },
  });
  return { ctx, calls, texts, images };
}

/* ---------- assets ---------- */
const img = (id, w, h) => ({ id, width: w, height: h });
function makeAssets({ photos = true, noFeature = [], bigs = true } = {}) {
  const big = new Map();
  const storyThumbs = new Map();
  if (photos && bigs) {
    for (const v of catalogJson.videos) if (v.b) big.set(v.id, img(`big:${v.id}`, 640, 360));
    for (const m of story) for (const v of m.videos ?? []) storyThumbs.set(v.id, img(`story:${v.id}`, 480, 270));
  }
  const sprites = photos ? catalogJson.sprite.files.map((f, i) => img(`sprite:${i}`, 2560, 1440)) : [];
  const cat = { ...catalogJson, nofeat: [...(catalogJson.nofeat ?? []), ...noFeature] };
  return createAssets({ catalog: cat, story, sprites, big, storyThumbs, measure });
}

/* ---------- helpers ---------- */
const BAD = ['undefined', 'NaN', 'null', '{', '}'];
const drawAll = (sections) => sections.map((s) => { const m = mockCtx(); s.draw(m.ctx); return { key: s.key, ...m }; });
const allTexts = (drawn) => drawn.flatMap((d) => d.texts.map((x) => ({ ...x, key: d.key })));
/** Filled strings joined without separators (letter-spaced text is drawn one character at a time). */
const joined = (drawn) => allTexts(drawn).filter((x) => x.op === 'fill').map((x) => x.t).join('');
const build = (stats, assets, o = {}) => buildSections(stats, assets, { seed: seedOf(stats), ...o });
const plan = (stats, assets, o = {}) => planZine(stats, assets, { seed: seedOf(stats), ...o });

const A = makeAssets();
const FIX = {
  full: () => fullStats(story),
  little: () => littleStats(story),
  y2026: () => y2026Stats(story),
  zero: () => zeroStats(),
  example26: () => ({ ...example, period: '2026' }),
  exampleAll: () => ({ ...example, period: 'all' }),
};

for (const [name, make] of Object.entries(FIX)) {
  test(`${name}: pages have positive integer heights, unique keys, and draw the same twice`, () => {
    const s1 = build(make(), A);
    const s2 = build(make(), A);
    assert.ok(s1.length >= 3, 'cover, something and the end');
    for (const s of s1) {
      assert.ok(Number.isInteger(s.height) && s.height > 0, `${s.key} height ${s.height}`);
      assert.ok(s.height <= 4000, `${s.key}: one page stays a page (${s.height})`);
      assert.equal(typeof s.draw, 'function');
    }
    assert.deepEqual(s1.map((s) => [s.key, s.height]), s2.map((s) => [s.key, s.height]));
    assert.equal(new Set(s1.map((s) => s.key)).size, s1.length, 'unique keys');
    assert.equal(s1[0].key, 'cover');
    assert.equal(s1[s1.length - 1].key, 'end');
    const d1 = drawAll(s1);
    const d2 = drawAll(s2);
    assert.deepEqual(d1.map((d) => d.calls), d2.map((d) => d.calls), 'same drawing calls');
  });

  test(`${name}: every element stays inside the 1000 px page; every text fits its box (measured)`, () => {
    for (const p of plan(make(), A)) {
      for (const e of p.els) {
        if (e.xr) assert.ok(e.xr[0] >= -1 && e.xr[1] <= 1001, `${p.key} ${e.t} ${e.s ?? ''} x ${e.xr.map(Math.round)}`);
        if (e.t === 'text') {
          assert.ok(e.maxW > 0, `${p.key}: text without a box "${e.s}"`);
          assert.ok(measure(e.f, e.s) + (e.ls ? e.ls * ([...e.s].length - 1) : 0) <= e.maxW + 0.5, `${p.key}: "${e.s}" ${measure(e.f, e.s)} > ${e.maxW}`);
        }
        for (const t of e.texts ?? []) assert.ok(t.w <= t.maxW + 0.5, `${p.key} ${e.t}: "${t.s}" ${t.w} > ${t.maxW}`);
        assert.ok(e.y0 <= e.y1, `${p.key} ${e.t} extent`);
      }
    }
  });

  test(`${name}: drawn strings never contain undefined/NaN/null/braces, em dashes or emoji`, () => {
    const texts = allTexts(drawAll(build(make(), A)));
    assert.ok(texts.length > 10);
    for (const { t, key } of texts) {
      for (const b of BAD) assert.ok(!t.includes(b), `${key}: '${b}' in "${t}"`);
      assert.ok(!/[—–]/.test(t), `${key}: dash in "${t}"`);
      assert.ok(!/\p{Extended_Pictographic}/u.test(t), `${key}: emoji in "${t}"`);
    }
  });

  test(`${name}: type sizes (captions >= 34 px, small notes >= 28 px, handwriting and marker notes >= 56 px)`, () => {
    for (const { t, font, key } of allTexts(drawAll(build(make(), A)))) {
      const px = pxOf(font);
      if (/\bPen\b|\bDokdo\b/.test(font)) assert.ok(px >= 56, `${key}: hand ${px}px "${t}"`);
      else if (/\bGowun\b/.test(font)) assert.ok(px >= 28, `${key}: ${px}px "${t}"`);
      else assert.ok(px >= 28, `${key}: ${px}px "${t}"`);
    }
    // body captions (anything but frame numbers and clock hours) are >= 34 px
    for (const p of plan(make(), A)) {
      for (const e of p.els) if (e.t === 'text' && /\bGowun\b/.test(e.f) && !/^\d+시$/.test(e.s)) assert.ok(pxOf(e.f) >= 34, `${p.key}: ${pxOf(e.f)}px "${e.s}"`);
    }
  });

  test(`${name}: no small coloured letters on an ink ground`, () => {
    const ok = ['#f3efe6', '#1c1b1a'];
    for (const p of plan(make(), A)) {
      if (p.bg === 'paper') continue;
      for (const e of p.els) if (e.t === 'text' && pxOf(e.f) < 56) assert.ok(ok.includes(e.color) || /^rgba/.test(e.color), `${p.key} (${p.bg}): ${pxOf(e.f)}px "${e.s}" in ${e.color}`);
    }
  });

  test(`${name}: grounds never repeat on two pages in a row; save/restore balanced`, () => {
    const pages = plan(make(), A);
    for (let i = 1; i < pages.length; i++) assert.notEqual(pages[i].bg, pages[i - 1].bg, `${pages[i - 1].key} / ${pages[i].key}`);
    assert.equal(pages[0].bg, 'paper');
    assert.equal(pages[pages.length - 1].bg, 'black');
    for (const d of drawAll(build(make(), A))) {
      assert.equal(d.calls.filter((c) => c[0] === 'save').length, d.calls.filter((c) => c[0] === 'restore').length, d.key);
    }
  });

  test(`${name}: no picture -> no drawImage at all (typographic pages)`, () => {
    const drawn = drawAll(build(make(), makeAssets({ photos: false })));
    assert.equal(drawn.flatMap((d) => d.images).length, 0);
  });
}

/* ---------- collisions: oriented boxes of letters, photos, stickers, labels (separating axis test) ---------- */
const INKB = { bhs: [0.77, 0.03], pen: [0.72, 0.14], dokdo: [0.62, 0.24], gowun: [0.86, 0.08] };
const famOfF = (f) => (/\bBhs\b/.test(f) ? 'bhs' : /\bPen\b/.test(f) ? 'pen' : /\bDokdo\b/.test(f) ? 'dokdo' : 'gowun');
function rectPts(ax, ay, x0, y0, w, h, deg) {
  const t = (deg * Math.PI) / 180;
  return [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]].map(([x, y]) => [ax + x * Math.cos(t) - y * Math.sin(t), ay + x * Math.sin(t) + y * Math.cos(t)]);
}
function boxesOf(e) {
  const px = pxOf(e.f ?? '0px');
  switch (e.t) {
    case 'text': {
      const [a, b] = INKB[famOfF(e.f)];
      const x0 = e.align === 'center' ? -e.w / 2 : e.align === 'right' ? -e.w : 0;
      return [rectPts(e.x, e.y, x0, -a * px, e.w, (a + b) * px, e.rot ?? 0)];
    }
    case 'cut': return [rectPts(e.cx, e.cy, -e.bw / 2, -e.bh / 2, e.bw, e.bh, e.rot)];
    case 'frame': return [rectPts(e.x + e.w / 2, e.y + e.h / 2, -e.w / 2 - e.border, -e.h / 2 - e.border, e.w + 2 * e.border, e.h + 2 * e.border, e.rot ?? 0)];
    case 'sticker': return [rectPts(e.cx, e.cy, -e.r, -e.r, 2 * e.r, 2 * e.r, 0)];
    case 'dymo': return [rectPts(e.x, e.y, 0, 0, e.w, e.h, e.rot)];
    case 'label': return [rectPts(e.x + e.w / 2, e.y + e.h / 2, -e.w / 2, -e.h / 2, e.w, e.h, e.rot)];
    case 'exstamp': return [rectPts(e.cx, e.cy, -84, -44, 168, 88, e.rot)];
    default: return [];
  }
}
function overlap(A, B, tol = 3) {
  for (const poly of [A, B]) {
    for (let i = 0; i < 4; i++) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[(i + 1) % 4];
      const nx = y1 - y2;
      const ny = x2 - x1;
      const L = Math.hypot(nx, ny) || 1;
      const pr = (P) => P.map(([x, y]) => (x * nx + y * ny) / L);
      const a = pr(A);
      const b = pr(B);
      if (Math.max(...a) - tol <= Math.min(...b) || Math.max(...b) - tol <= Math.min(...a)) return false;
    }
  }
  return true;
}
for (const [name, make] of Object.entries(FIX)) {
  test(`${name}: nothing collides (letters, photos, stickers, labels, the 예시 stamp)`, () => {
    for (const p of plan(make(), A)) {
      const items = p.els.filter((e) => ['text', 'cut', 'frame', 'sticker', 'dymo', 'label', 'exstamp'].includes(e.t)).map((e) => ({ e, b: boxesOf(e)[0] }));
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i];
          const b = items[j];
          if (a.e.t !== 'text' && b.e.t !== 'text' && !(a.e.t === 'exstamp' || b.e.t === 'exstamp')) continue; // pictures may overlap pictures (collage)
          assert.ok(!overlap(a.b, b.b), `${p.key}: ${a.e.t} "${a.e.s ?? a.e.key ?? ''}" collides with ${b.e.t} "${b.e.s ?? b.e.key ?? ''}"`);
        }
      }
    }
  });
}

test('photos are never drawn larger than the picture; sprite cells only in small frames', () => {
  for (const s of [fullStats(story), y2026Stats(story), { ...example, period: '2026' }]) {
    for (const assets of [A, makeAssets({ bigs: false })]) {
      const drawn = drawAll(build(s, assets));
      const ims = drawn.flatMap((d) => d.images);
      assert.ok(ims.length > 0);
      for (const { img: im, a } of ims) {
        const [, , sw, sh, , , dw, dh] = a;
        if (im.id.startsWith('sprite:')) assert.ok(dw <= 192.01 && sw <= 128.01, `cell drawn ${dw} wide`);
        else assert.ok(dw <= sw + 0.01 && dh <= sh + 0.01, `${im.id}: ${sw}x${sh} -> ${dw}x${dh}`);
      }
    }
  }
});

test('with photos the top video, the first video and sprite-only videos are drawn', () => {
  const ids = drawAll(build(fullStats(story), A)).flatMap((d) => d.images.map((x) => x.img.id));
  assert.ok(ids.includes('big:ZbO9PBdFRdc'), 'top video photo');
  assert.ok(ids.includes('big:zpSejlkSXLA'), 'first video photo');
  const only = drawAll(build(fullStats(story), makeAssets({ bigs: false }))).flatMap((d) => d.images.map((x) => x.img.id));
  assert.ok(only.some((x) => x.startsWith('sprite:')), 'sprite cells');
});

test('cover title per period; the 2026 cover says 26년, the other 입덕부터', () => {
  const cover = (s) => build(s, A).find((x) => x.key === 'cover');
  assert.equal(cover(fullStats(story)).meta.title, '너튜브 결산 · 리센느편 · 입덕부터');
  assert.equal(cover(y2026Stats(story)).meta.title, '26년 너튜브 결산 · 리센느편');
  const t26 = joined(drawAll([cover(y2026Stats(story))]));
  for (const w of ['26년', '너튜브', '결산', '리센느편']) assert.ok(t26.includes(w), w);
  const tAll = joined(drawAll([cover(fullStats(story))]));
  for (const w of ['입덕부터', '너튜브', '결산', '리센느편']) assert.ok(tAll.includes(w), w);
});

test('the 바람 지수 page is always there (fallback line without channels); hideOthers removes it', () => {
  const keys = (s, o) => build(s, A, o).map((x) => x.key);
  assert.ok(keys(fullStats(story), { hideOthers: false }).includes('others'));
  assert.ok(!keys(fullStats(story), { hideOthers: true }).includes('others'));
  for (const others of [null, { top: [{ ch: null, chId: 'UCx', count: 5 }], total: 5, ratio: 0.002 }]) {
    const sec = build(fullStats(story, { others }), A).find((x) => x.key === 'others');
    assert.ok(sec, 'page shown');
    assert.equal(sec.meta.fallback, true);
    const t = joined(drawAll([sec]));
    assert.ok(t.includes('바람 지수'));
    assert.ok(others ? t.includes('기록에 없음') && t.includes('리센느 500번 볼 때') : t.includes('딴 채널 기록 0'), t);
    for (const b of ['—', '탈덕', '여정', '특별한']) assert.ok(!t.includes(b));
  }
  const texts = allTexts(drawAll(build(fullStats(story), A, { hideOthers: true }))).map((x) => x.t).join('\n');
  assert.doesNotMatch(texts, /고양이 채널/);
});

test('the 바람 지수 page names channels only', () => {
  const sec = build(fullStats(story), A).find((x) => x.key === 'others');
  const texts = allTexts(drawAll([sec])).map((x) => x.t).join('\n');
  assert.match(texts, /고양이 채널/);
  assert.match(texts, /요리하는 집/);
});

test('바람 지수 (M3): no RESCENE watches but named channels never says the names are missing', () => {
  const others = { top: [{ ch: '고양이 채널', chId: 'UCcat', count: 90 }], total: 120, ratio: null };
  const sec = build(zeroStats({ others }), A).find((x) => x.key === 'others');
  const t = joined(drawAll([sec]));
  assert.ok(t.includes('리센느는 0개'), t);
  assert.ok(!t.includes('기록에 없음'), t);
});

test('no 바로 anywhere in the drawn copy without proof', () => {
  for (const s of [fullStats(story), y2026Stats(story), littleStats(story)]) {
    for (const t of allTexts(drawAll(build(s, A))).map((x) => x.t)) assert.ok(!t.includes('바로'), t);
  }
});

test('no road or map words in the copy around the lines (the map design is gone)', () => {
  const ROAD = /회전교차로|정체 구간|터널|전망대|통과|도착|지도|걸은|출발|교차로|명소/;
  for (const s of [fullStats(story), y2026Stats(story), littleStats(story), zeroStats(), { ...example, period: '2026' }]) {
    const seed = seedOf(s);
    const bank = new Set(['first', 'entryPath', 'total', 'top3', 'peak', 'comeback', 'streak', 'hiatus', 'binge', 'dayRepeat', 'dawn', 'member', 'memberAll',
      'fast', 'slow', 'onTime', 'live', 'completion', 'song', 'lowest', 'anniv', 'others', 'era', 'outro', 'little', 'firstFancam', 'firstSearch', 'shareHigh', 'shareLow']
      .map((k) => lineFor(k, s, seed)).filter(Boolean));
    const texts = allTexts(drawAll(build(s, A))).map((x) => x.t).filter((t) => ![...bank].some((l) => clean(l).includes(t)));
    for (const t of texts) assert.doesNotMatch(t, ROAD, t);
  }
});

test('labels are Korean: no English words in the copy the image adds itself', () => {
  for (const s of [fullStats(story), y2026Stats(story), { ...example, period: '2026' }]) {
    const seed = seedOf(s);
    const data = [];
    for (const x of [...(s.top3 ?? []), s.first, s.fancam, s.lowest, s.peak?.release, s.dawn?.latest, s.fastest?.best, s.dayRepeat, s.hiatus?.back, s.firstFancam]) if (x?.title) data.push(shortTitle(A.video(x.id)?.title ?? x.title));
    for (const c of s.others?.top ?? []) if (c.ch) data.push(clean(c.ch));
    for (const d of s.thatDay ?? []) data.push(clean(d.title));
    if (s.song) data.push(s.song.name);
    if (s.comeback?.title) data.push(clean(s.comeback.title));
    data.push('rescececene.github.io/recap', s.entryEra?.label ?? '');
    const texts = allTexts(drawAll(build(s, A))).map((x) => x.t);
    for (const t of texts) {
      if (!/[A-Za-z]{2,}/.test(t)) continue;
      assert.ok(data.some((d) => d.includes(t) || t.includes(d) || t.split(/[\s'·]+/).every((w) => !/[A-Za-z]/.test(w) || d.includes(w.replace(/…$/, '')))), `English label "${t}"`);
    }
    void seed;
  }
});

test('culling: a strip transform draws only what crosses the strip', () => {
  const secs = build(fullStats(story), A);
  const sec = secs.reduce((a, b) => (b.height > a.height ? b : a));
  const full = mockCtx();
  sec.draw(full.ctx);
  const strip = mockCtx({ transform: { f: -700, d: 1 }, canvasHeight: 300 });
  sec.draw(strip.ctx);
  assert.ok(strip.calls.length < full.calls.length * 0.7, `${strip.calls.length} vs ${full.calls.length}`);
  for (const x of strip.texts.filter((tx) => Math.abs(tx.y) > 300)) assert.ok(false, `${x.t} at ${x.y}`);
});

test('lazy assets: photos decode in prepare, free in release; the composer frees everything', async () => {
  const closed = [];
  const prev = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async (blob, sx, sy, sw, sh) => ({ id: blob.name + (sw ? `@${sx},${sy}` : ''), width: sw ?? blob.w, height: sh ?? blob.h, close() { closed.push(this.id); } });
  try {
    const blob = (name, w, h) => ({ name, w, h, size: 1 });
    const blobs = {
      sprites: catalogJson.sprite.files.map((f, i) => blob(`sprite:${i}`, 2560, 1440)),
      big: new Map(catalogJson.videos.filter((v) => v.b).map((v) => [v.id, blob(`big:${v.id}`, 640, 360)])),
      story: new Map(),
    };
    const L = createAssets({ catalog: catalogJson, story, blobs, measure });
    const secs = build(fullStats(story), L);
    const withPics = secs.filter((x) => x.prepare);
    assert.ok(withPics.length >= 3, 'pages with photos prepare them');
    const cover = secs.find((x) => x.key === 'cover');
    assert.equal(L.image('big:ZbO9PBdFRdc'), null, 'nothing decoded before prepare');
    await cover.prepare();
    assert.ok(L.image('big:ZbO9PBdFRdc'), 'decoded');
    const m = mockCtx();
    cover.draw(m.ctx);
    assert.ok(m.images.some((x) => x.img.id === 'big:ZbO9PBdFRdc'));
    cover.release();
    assert.equal(L.image('big:ZbO9PBdFRdc'), null);
    assert.ok(closed.includes('big:ZbO9PBdFRdc'), 'bitmap closed');
    assert.equal(L.decodedCount(), 0);
    const { composeImages } = await import('../src/render/compose.js');
    let maxLive = 0;
    const wrapped = secs.map((x) => (x.prepare ? { ...x, prepare: async () => { await x.prepare(); maxLive = Math.max(maxLive, L.decodedCount()); } } : x));
    const fake = () => {
      const c = mockCtx();
      return { ctx: new Proxy(c.ctx, { get: (t, k) => (k === 'getImageData' ? (x, y, w, rows) => ({ data: new Uint8ClampedArray(w * rows * 4) }) : t[k]) }) };
    };
    const r = await composeImages(wrapped, { width: 1000, stripHeight: 2048, makeCanvas: fake, ladder: [{ format: 'png', bits: 6 }] });
    assert.ok(r.height > 10000);
    assert.equal(L.decodedCount(), 0, 'all freed');
    assert.ok(maxLive <= 8, `pictures decoded at once: ${maxLive}`);
  } finally {
    globalThis.createImageBitmap = prev;
  }
});

test('little and zero records give a short image with the little line', () => {
  const full = build(fullStats(story), A).reduce((a, s) => a + s.height, 0);
  for (const s of [littleStats(story), zeroStats()]) {
    const secs = build(s, A);
    assert.deepEqual(secs.map((x) => x.key), ['cover', 'p:little', 'others', 'end']);
    const h = secs.reduce((a, x) => a + x.height, 0);
    assert.ok(h < full / 3, `short (${h} vs ${full})`);
    const texts = joined(drawAll(secs));
    const line = lineFor('little', s, seedOf(s));
    for (const part of line.split(' ').filter((w) => w.length > 1)) assert.ok(texts.includes(part), `little line part "${part}"`);
  }
});

test('little path (M4): a lapsed fan is not called a newcomer; hidden-only watches do not claim "no videos yet"', () => {
  const texts = (s) => allTexts(drawAll(build(s, A))).map((x) => x.t).join('\n');
  const lapsed = texts(littleStats(story, { period: '2026', lapsed: true, resceneCount: 3 }));
  assert.ok(!/찍먹|입갤|뉴비|여기서 시작|첫 발/.test(lapsed), lapsed);
  assert.ok(/올해는 이만큼|올해 기록/.test(lapsed), 'neutral kicker');
  const hidden = texts(zeroStats({ resceneCount: 12, little: false }));
  assert.ok(hidden.includes('기록엔 있는데 그림엔 못 올림'), hidden);
  assert.ok(!hidden.includes('아직 없음'), hidden);
});

test('the 2026 view and the whole-record view differ where they should', () => {
  const k26 = build(y2026Stats(story), A).map((x) => x.key);
  const kAll = build(fullStats(story), A).map((x) => x.key);
  assert.ok(kAll.includes('p:start') && !k26.includes('p:start'), 'the first video (2024) is only in the whole-record view');
  const t26 = joined(drawAll(build(y2026Stats(story), A).filter((x) => x.key === 'end')));
  assert.ok(t26.includes('올해의 칭호'));
  const tAll = joined(drawAll(build(fullStats(story), A).filter((x) => x.key === 'end')));
  assert.ok(tAll.includes('지금까지 칭호'));
});

test('그날 나는: text only, capped, big days and watched days first, the rest counted', () => {
  const many = fullStats(story);
  assert.ok(many.thatDay.length > NOTEBOOK_MAX);
  const { items, rest } = notebookItems(many.thatDay);
  assert.equal(items.length, NOTEBOOK_MAX);
  assert.equal(rest, many.thatDay.length - NOTEBOOK_MAX);
  for (let i = 1; i < items.length; i++) assert.ok(items[i - 1].date <= items[i].date, 'date order');
  const watched = many.thatDay.filter((d) => d.sawVideo).length;
  assert.ok(items.filter((d) => d.sawVideo).length >= Math.min(watched, NOTEBOOK_MAX), 'watched days first');
  const sec = build(many, A).find((x) => x.key === 'notebook');
  const d = drawAll([sec])[0];
  assert.equal(d.images.length, 0, 'no pictures');
  const t = d.texts.map((x) => x.t);
  assert.ok(t.includes(`외 ${rest}개 더 있음`), t.join('|'));
  const plain = items.find((x) => !x.sawVideo);
  if (plain) assert.ok(t.includes(`그날 나 ${plain.count}개`));
  assert.ok(sec.height < 2400, `notebook height ${sec.height}`);
  // a record without story days has no notebook
  assert.ok(!build(fullStats(story, { thatDay: [] }), A).some((x) => x.key === 'notebook'));
});

test('big counts scale instead of growing the page (tally, stamps, frames, cells, dots)', () => {
  const huge = fullStats(story, {
    peak: { date: '2026-11-03', count: 9000, release: null },
    streak: { days: 900, from: '2024-07-03', to: '2026-12-18' },
    top3: [{ id: 'ZbO9PBdFRdc', title: "RESCENE (리센느) 'Deja Vu' Official MV", count: 2500 }],
    completion: { seen: 4000, total: 9000, homework: null },
    onTime: { count: 140, total: 300 },
    binge: { start: kst(2026, 11, 8, 19, 17), end: kst(2026, 11, 9, 2, 38), count: 5000, minutes: 900 },
    song: { name: 'Deja Vu', count: 3000, versions: 400 },
    hiatus: { days: 400, from: '2025-01-03', to: '2026-02-07', back: null },
    dawn: { count: 99999, share: 0.6, latest: null },
  });
  const pages = plan(huge, A);
  for (const p of pages) assert.ok(p.height <= 3000, `${p.key} ${p.height}`);
  const total = pages.reduce((a, p) => a + p.height, 0);
  assert.ok(total < 45000, `total ${total}`);
  const notes = pages.flatMap((p) => p.els.filter((e) => e.t === 'text').map((e) => e.s)).join('|');
  assert.match(notes, /막대 하나 = \d+개/);
  assert.match(notes, /도장 하나 = 7일/);
  assert.match(notes, /한 칸 = 영상 \d+개/);
  assert.match(notes, /점 하나 = \d+개/);
  const ring = pages.find((p) => p.key === 'p:ring');
  assert.ok(ring.els.filter((e) => e.t === 'frame').length <= 20, 'frames capped');
  assert.ok(notes.includes('2,500번째'), 'the record frame is labelled');
});

test('example: a 예시 stamp on every page', () => {
  for (const period of ['2026', 'all']) {
    const pages = plan({ ...example, period }, A);
    for (const p of pages) assert.ok(p.els.some((e) => e.t === 'exstamp'), `${period} ${p.key}`);
  }
  for (const p of plan(fullStats(story, { example: false }), A)) assert.ok(!p.els.some((e) => e.t === 'exstamp'), p.key);
});

test('never a title or thumbnail of a non-featurable id', () => {
  const assets = makeAssets({ noFeature: ['ZbO9PBdFRdc'] });
  const drawn = drawAll(build(fullStats(story), assets));
  assert.ok(!drawn.flatMap((d) => d.images).some((x) => x.img.id.endsWith('ZbO9PBdFRdc')));
  const t = joined(drawn);
  assert.ok(!t.includes("'Deja Vu' MV"));
});

test('every lineFor line of the shown topics is drawn', () => {
  const s = fullStats(story);
  const texts = joined(drawAll(build(s, A)));
  for (const card of ['top3', 'completion', 'hiatus', 'dawn', 'member', 'fast', 'live', 'outro', 'era', 'others', 'total', 'streak', 'peak']) {
    const line = lineFor(card, s, seedOf(s));
    for (const w of clean(line).split(' ').filter((x) => x.length > 1)) assert.ok(texts.includes(w), `${card}: "${w}" of "${line}"`);
  }
});

test('the end page never prints its closing words twice (whatever line the seed picks)', () => {
  for (let seed = 0; seed < 60; seed++) {
    const end = planZine(fullStats(story), A, { seed }).find((p) => p.key === 'end');
    const t = end.els.filter((e) => e.t === 'text').map((e) => e.s).join(' ');
    assert.ok((t.match(/올릴 용기/g) ?? []).length === 1, `seed ${seed}: ${t}`);
  }
});

test('grounds: fixed pages keep theirs, no colour twice in a row, preferences honoured when free', () => {
  const specs = assignGrounds([{ fixed: 'paper' }, { pref: 'blue' }, {}, { pref: 'yellow' }, {}, { fixed: 'black' }, { pref: 'pink' }, {}, { fixed: 'blue' }, { fixed: 'black' }]);
  const bgs = specs.map((x) => x.bg);
  for (let i = 1; i < bgs.length; i++) assert.notEqual(bgs[i], bgs[i - 1], bgs.join(','));
  assert.equal(bgs[0], 'paper'); assert.equal(bgs[5], 'black'); assert.equal(bgs[8], 'blue'); assert.equal(bgs[9], 'black');
  assert.equal(bgs[1], 'blue'); assert.equal(bgs[3], 'yellow'); assert.equal(bgs[6], 'pink');
});

test('share as people say it: 3개 보면 1개, tenths otherwise, 1 in N when rare', () => {
  assert.deepEqual(fractionOf(0.35), [1, 3]);
  assert.deepEqual(fractionOf(0.69), [2, 3]);
  assert.deepEqual(fractionOf(0.5), [1, 2]);
  assert.deepEqual(fractionOf(0.556), [6, 10]);
  assert.deepEqual(fractionOf(0.04), [1, 25]);
  assert.deepEqual(fractionOf(0.97), [10, 10]);
  assert.equal(fractionOf(0), null);
});

test('a title that is nothing but emoji and hashtags leaves no hole in the page', () => {
  const odd = '🎉💜 #shorts #리센느';
  assert.equal(shortTitle(odd), '');
  const s = fullStats(story, { first: { ...fullStats(story).first, title: odd }, lowest: { ...fullStats(story).lowest, title: odd } });
  const assets = makeAssets();
  const real = assets.video;
  assets.video = (id) => { const v = real(id); return v ? { ...v, title: odd } : v; };
  for (const p of plan(s, assets)) {
    assert.ok(Number.isFinite(p.height) && p.height > 300, `${p.key} ${p.height}`);
    for (const e of p.els) assert.ok(Number.isFinite(e.y0) && Number.isFinite(e.y1), `${p.key} ${e.t}`);
  }
});

test('titles on the image lose emoji, hashtags, brand prefix and long dashes', () => {
  assert.equal(shortTitle("RESCENE (리센느) 'With' Official MV"), "'With' MV");
  assert.equal(shortTitle('볼링장 미나미 🎳💙'), '볼링장 미나미');
  assert.equal(shortTitle('메이 초딩 시절 ㅋㅋㅋ #리센느 #메이 #shorts'), '메이 초딩 시절 ㅋㅋㅋ');
  assert.equal(clean('A — B'), 'A - B');
});

test('wrapText: long titles with emoji and Japanese wrap to <= 3 lines ending in …', () => {
  const long = `${'リセンヌ 🎉 RESCENE 리센느 아주 긴 제목 '.repeat(8)}끝`;
  const lines = wrapText(measure, '400 34px Gowun', long, 600, 3);
  assert.ok(lines.length <= 3);
  assert.ok(lines[lines.length - 1].endsWith('…'));
  for (const l of lines) assert.ok(measure('400 34px Gowun', l) <= 600 + 0.01, l);
  assert.deepEqual(wrapText(measure, '400 34px Gowun', '짧은 제목', 600, 3), ['짧은 제목']);
});

test('real computeStats output renders cleanly (both periods)', () => {
  const cat = loadCatalog(catalogJson);
  const r = (id, t) => ({ t, id, title: cat.byId.get(id)?.title ?? `RESCENE ${id}`, ch: 'RESCENE', chId: cat.channelId, music: false });
  const w = [];
  for (let i = 0; i < 40; i++) w.push(r('ZbO9PBdFRdc', kst(2025, 7, 3 + (i % 20), 22, i)));
  for (let i = 0; i < 30; i++) w.push(r('pey3E47eSc8', kst(2026, 11, 3, 19, 0) + i * 9 * 60e3));
  w.push(r('zpSejlkSXLA', kst(2025, 3, 1, 23, 48)));
  for (let i = 0; i < 12; i++) w.push({ t: kst(2026, 6, 1 + i, 12), id: `X${i}xxxxxxxxx`.slice(0, 11), title: '고양이 영상', ch: '고양이 채널', chId: 'UCcat', music: false });
  w.sort((a, b) => a.t - b.t);
  const data = { watches: w, searches: [{ t: kst(2025, 3, 2), q: '리센느' }], skipped: { ad: 0, removed: 0, date: 0, other: 0 }, items: w.length };
  for (const period of ['all', '2026']) {
    const s = computeStats(data, cat, { period, today: kst(2026, 12, 1, 12), events, eras, story });
    const drawn = drawAll(build(s, A));
    for (const { t, key } of allTexts(drawn)) for (const b of BAD) assert.ok(!t.includes(b), `${period} ${key}: '${b}' in "${t}"`);
  }
});

test('no 정각 입장 page: a premiere watched live leaves no history entry, so only 라방 실시간 입장 (with a note) is shown', () => {
  const pages = plan(fullStats(story), A);
  assert.ok(!pages.some((p) => p.key === 'p:ontime'), 'no ontime page');
  const live = pages.find((p) => p.key === 'p:live');
  assert.ok(live, 'live page');
  const t = live.els.filter((e) => e.t === 'text').map((e) => e.s).join(' ');
  assert.match(t, /기록에 안 남아/);
  const mix = pages.find((p) => p.els.some((e) => e.t === 'text' && e.s === '숫자 모음'));
  const mt = mix.els.filter((e) => e.t === 'text').map((e) => e.s).join(' ');
  assert.ok(mt.includes('라방 실시간 입장') && !mt.includes('정각'), mt);
});
