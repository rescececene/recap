import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSections } from '../src/render/sections.js';
import { createAssets } from '../src/render/assets.js';
import { DEFAULT_PLACES } from '../src/render/layout.js';
import { wrapText } from '../src/render/draw.js';
import { seedOf, lineFor, thatDayLine } from '../src/lines.js';
import { loadCatalog } from '../src/catalog.js';
import { computeStats } from '../src/stats.js';
import { kst } from './fixtures/make.mjs';
import { fullStats, littleStats, y2026Stats, zeroStats } from './fixtures/recap_stats.mjs';

const readJson = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const story = readJson('../data/story.json');
const catalogJson = readJson('../data/catalog.json');
const eras = readJson('../data/eras.json');
const events = readJson('../data/events.json');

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

function mockCtx() {
  const calls = [];
  const texts = [];
  const images = [];
  const state = { font: '10px sans-serif', fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, globalAlpha: 1, canvas: null };
  const methods = {
    measureText: (t) => ({ width: measure(state.font, t) }),
    fillText: (t, x, y) => { texts.push({ op: 'fill', t: String(t), font: state.font, x, y }); calls.push(['fillText', String(t), state.font, +x.toFixed(2), +y.toFixed(2)]); },
    strokeText: (t, x, y) => { texts.push({ op: 'stroke', t: String(t), font: state.font, x, y }); calls.push(['strokeText', String(t), +x.toFixed(2), +y.toFixed(2)]); },
    drawImage: (img, ...a) => {
      if (img == null) throw new Error('drawImage with a null image');
      images.push({ img, a });
      calls.push(['drawImage', img.id ?? '?', ...a.map((v) => +Number(v).toFixed(2))]);
    },
    getTransform: () => null,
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
function makeAssets({ photos = true, maps = false, noFeature = [] } = {}) {
  const big = new Map();
  const storyThumbs = new Map();
  if (photos) {
    for (const v of catalogJson.videos) if (v.b) big.set(v.id, img(`big:${v.id}`, 640, 360));
    for (const m of story) for (const v of m.videos ?? []) storyThumbs.set(v.id, img(`story:${v.id}`, 480, 270));
  }
  const places = DEFAULT_PLACES.map((p) => ({ ...p, img: maps ? img(`map:${p.key}`, p.w, p.h) : null }));
  const sprites = photos ? catalogJson.sprite.files.map((f, i) => img(`sprite:${i}`, 2560, 1440)) : [];
  const cat = { ...catalogJson, nofeat: [...(catalogJson.nofeat ?? []), ...noFeature] };
  return createAssets({ catalog: cat, story, places, realMaps: maps, sprites, big, storyThumbs, measure });
}

/* ---------- helpers ---------- */
const BAD = ['undefined', 'NaN', 'null', '{', '}'];
function drawAll(sections) {
  const out = sections.map((s) => { const m = mockCtx(); s.draw(m.ctx); return { key: s.key, ...m }; });
  return out;
}
const allTexts = (drawn) => drawn.flatMap((d) => d.texts.map((x) => ({ ...x, key: d.key })));
/** Filled strings joined without separators (letter-spaced text is drawn one character at a time). */
const joined = (drawn) => allTexts(drawn).filter((x) => x.op === 'fill').map((x) => x.t).join('');
const gagsOf = (sections) => sections.flatMap((s) => s.meta?.gags ?? []);
const build = (stats, assets, o = {}) => buildSections(stats, assets, { seed: seedOf(stats), ...o });

const A = makeAssets();
const FIX = {
  full: () => fullStats(story),
  little: () => littleStats(story),
  y2026: () => y2026Stats(story),
  zero: () => zeroStats(),
};

for (const [name, make] of Object.entries(FIX)) {
  test(`${name}: section heights are positive integers and deterministic`, () => {
    const s1 = build(make(), A);
    const s2 = build(make(), A);
    assert.ok(s1.length >= 3, 'at least header, something and the foot');
    for (const s of s1) {
      assert.ok(Number.isInteger(s.height) && s.height > 0, `${s.key} height ${s.height}`);
      assert.equal(typeof s.draw, 'function');
    }
    assert.deepEqual(s1.map((s) => [s.key, s.height]), s2.map((s) => [s.key, s.height]));
    const total = s1.reduce((a, s) => a + s.height, 0);
    assert.ok(total < 60000, `total height ${total} fits a JPEG`);
    assert.equal(new Set(s1.map((s) => s.key)).size, s1.length, 'unique keys');
    const d1 = drawAll(s1);
    const d2 = drawAll(s2);
    assert.deepEqual(d1.map((d) => d.calls), d2.map((d) => d.calls), 'same drawing calls');
  });

  test(`${name}: drawn strings never contain undefined/NaN/null/braces`, () => {
    const drawn = drawAll(build(make(), A));
    const texts = allTexts(drawn);
    assert.ok(texts.length > 10);
    for (const { t, key } of texts) for (const b of BAD) assert.ok(!t.includes(b), `${key}: '${b}' in "${t}"`);
  });

  test(`${name}: font sizes (text >= 34px, map labels of 그날의 나 >= 24px, attribution >= 18px)`, () => {
    const s = make();
    const kickers = new Set((s.thatDay ?? []).map((d) => thatDayLine(d, seedOf(s)).kicker));
    for (const assets of [A, makeAssets({ maps: true })]) {
      const texts = allTexts(drawAll(build(make(), assets)));
      for (const { t, font, key } of texts) {
        const px = pxOf(font);
        const min = /OpenStreetMap/.test(t) ? 18 : /^(그날 나|그날 봄|바로 봄)/.test(t) || kickers.has(t) ? 24 : 34;
        assert.ok(px >= min, `${key}: ${px}px < ${min}px for "${t}"`);
      }
    }
  });

  test(`${name}: save/restore balanced in every section`, () => {
    for (const d of drawAll(build(make(), A))) {
      const saves = d.calls.filter((c) => c[0] === 'save').length;
      const restores = d.calls.filter((c) => c[0] === 'restore').length;
      assert.equal(saves, restores, d.key);
    }
  });

  test(`${name}: no drawImage with a null image (no photos, placeholder maps)`, () => {
    const drawn = drawAll(build(make(), makeAssets({ photos: false, maps: false })));
    assert.equal(drawn.flatMap((d) => d.images).length, 0);
  });
}

test('with photos and real map panels every drawImage gets an image; maps and thumbs are drawn', () => {
  const drawn = drawAll(build(fullStats(story), makeAssets({ photos: true, maps: true })));
  const ids = drawn.flatMap((d) => d.images.map((x) => x.img.id));
  assert.ok(ids.some((x) => x.startsWith('map:')), 'map panels');
  assert.ok(ids.includes('big:ZbO9PBdFRdc'), 'top video photo');
  assert.ok(ids.includes('big:zpSejlkSXLA'), 'first video photo');
  assert.ok(ids.some((x) => x.startsWith('sprite:')), 'sprite-only photo');
  const texts = allTexts(drawn).map((x) => x.t).join('\n');
  assert.match(texts, /OpenStreetMap/, 'attribution with real maps');
});

test('placeholder maps: no map attribution', () => {
  const texts = allTexts(drawAll(build(fullStats(story), A))).map((x) => x.t).join('\n');
  assert.doesNotMatch(texts, /OpenStreetMap/);
});

test('header title per period', () => {
  const head = (s) => build(s, A).find((x) => x.key === 'head');
  assert.equal(head(fullStats(story)).meta.title, '너튜브 결산 · 리센느편 · 입덕부터');
  assert.equal(head(y2026Stats(story)).meta.title, '26년 너튜브 결산 · 리센느편');
  const t26 = joined(drawAll([head(y2026Stats(story))]));
  for (const w of ['26', '년 너튜브', '결산', '리센느편']) assert.ok(t26.includes(w), w);
  const tAll = joined(drawAll([head(fullStats(story))]));
  for (const w of ['입덕', '부터', '너튜브', '결산', '리센느편']) assert.ok(tAll.includes(w), w);
});

test('gags only when their data exists', () => {
  const full = gagsOf(build(fullStats(story), A));
  for (const g of ['ring', 'tunnel', 'jam', 'night', 'sign']) assert.ok(full.includes(g), `full has ${g}`);
  assert.ok(!gagsOf(build(fullStats(story, { top3: null }), A)).includes('ring'));
  assert.ok(!gagsOf(build(fullStats(story, { hiatus: null }), A)).includes('tunnel'));
  assert.ok(!gagsOf(build(fullStats(story, { binge: null }), A)).includes('jam'));
  assert.ok(!gagsOf(build(fullStats(story, { dawn: null }), A)).includes('night'));
  assert.ok(gagsOf(build(fullStats(story, { binge: null }), A)).includes('night'), 'night palette without a binge');
  const little = gagsOf(build(littleStats(story), A));
  for (const g of ['ring', 'tunnel', 'jam', 'night']) assert.ok(!little.includes(g), `little has no ${g}`);
});

test('hideOthers removes the 바람 지수 block', () => {
  const keys = (s, o) => build(s, A, o).map((x) => x.key);
  assert.ok(keys(fullStats(story), { hideOthers: false }).includes('others'));
  assert.ok(!keys(fullStats(story), { hideOthers: true }).includes('others'));
  assert.ok(!keys(fullStats(story, { others: null }), {}).includes('others'));
  const texts = allTexts(drawAll(build(fullStats(story), A, { hideOthers: true }))).map((x) => x.t).join('\n');
  assert.doesNotMatch(texts, /고양이 채널/);
});

test('the 바람 지수 block shows channel names only', () => {
  const sec = build(fullStats(story), A).find((x) => x.key === 'others');
  const texts = allTexts(drawAll([sec])).map((x) => x.t).join('\n');
  assert.match(texts, /고양이 채널/);
  assert.match(texts, /요리하는 집/);
});

test('little and zero records give a short image with the little line', () => {
  const full = build(fullStats(story), A).reduce((a, s) => a + s.height, 0);
  for (const s of [littleStats(story), zeroStats()]) {
    const secs = build(s, A);
    const h = secs.reduce((a, x) => a + x.height, 0);
    assert.ok(h < full / 2, `short (${h} vs ${full})`);
    const texts = joined(drawAll(secs));
    const line = lineFor('little', s, seedOf(s));
    for (const part of line.split(' ').filter((w) => w.length > 1)) assert.ok(texts.includes(part), `little line part "${part}"`);
  }
});

test('period 2026 skips panels that end before 2026', () => {
  const keys = build(y2026Stats(story), A).map((x) => x.key);
  assert.ok(!keys.includes('panel:seoul'));
  assert.ok(keys.includes('panel:gocheok'));
  const all = build(fullStats(story), A).map((x) => x.key);
  assert.ok(all.includes('panel:seoul'));
  assert.ok(all.includes('band:seoul-taipei'));
});

test('story markers appear as text labels with the 그날의 나 note', () => {
  const s = fullStats(story);
  const texts = allTexts(drawAll(build(s, A))).map((x) => x.t);
  const withVideo = s.thatDay.find((x) => x.sawVideo);
  const plain = s.thatDay.find((x) => !x.sawVideo && x.count > 0);
  assert.ok(texts.some((t) => t === `그날 나: ${plain.count}개`));
  assert.ok(texts.some((t) => t === thatDayLine(withVideo, seedOf(s)).note), 'note with the time the marker video was watched');
  assert.ok(texts.some((t) => t === '그날 나: 0개'), 'a marker inside the hiatus');
  assert.ok(!texts.some((t) => t.startsWith('바로 봄')), 'never 바로 without proof');
});

test('never a title or thumbnail of a non-featurable id', () => {
  const assets = makeAssets({ photos: true, maps: true, noFeature: ['ZbO9PBdFRdc'] });
  const drawn = drawAll(build(fullStats(story), assets));
  assert.ok(!drawn.flatMap((d) => d.images).some((x) => x.img.id.endsWith('ZbO9PBdFRdc')));
  // the story marker "싱글 2집 'Deja Vu'" is curated text and may stay; the video's own title and caption may not
  const t = joined(drawn);
  assert.ok(!t.includes("'Deja Vu' MV") && !t.includes("'Deja Vu'회전교차로") && !t.includes('47번 본 영상'));
});

test('every lineFor line of the shown stops is drawn', () => {
  const s = fullStats(story);
  const texts = joined(drawAll(build(s, A)));
  for (const card of ['top3', 'completion', 'hiatus', 'binge', 'dawn', 'member', 'fast', 'onTime', 'outro']) {
    const line = lineFor(card, s, seedOf(s));
    for (const w of line.split(' ').filter((x) => x.length > 1)) assert.ok(texts.includes(w), `${card}: "${w}" of "${line}"`);
  }
});

test('wrapText: long titles with emoji and Japanese wrap to <= 3 lines ending in …', () => {
  const long = `${'リセンヌ 🎉 RESCENE 리센느 아주 긴 제목 '.repeat(8)}끝`;
  assert.ok([...long].length >= 200);
  const lines = wrapText(measure, '400 34px Sr', long, 600, 3);
  assert.ok(lines.length <= 3);
  assert.ok(lines.at(-1).endsWith('…'));
  for (const l of lines) assert.ok(measure('400 34px Sr', l) <= 600 + 0.01, l);
  assert.deepEqual(wrapText(measure, '400 34px Sr', '짧은 제목', 600, 3), ['짧은 제목']);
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
