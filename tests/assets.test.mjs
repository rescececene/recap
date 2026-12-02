// loadAssets (final review M6): every URL carries ?v=VERSION, nothing is downloaded twice, and the data the page already has is not fetched again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadAssets, FONT_FILES } from '../src/render/assets.js';

const catalog = JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8'));
const story = JSON.parse(readFileSync(new URL('../data/story.json', import.meta.url), 'utf8'));

test('loadAssets: one request per file, all versioned, catalog/story handed over are not fetched', async () => {
  const urls = [];
  const saved = { fetch: globalThis.fetch, FontFace: globalThis.FontFace, document: globalThis.document };
  globalThis.fetch = async (u) => {
    urls.push(String(u));
    return { ok: true, blob: async () => new Blob(['x']), arrayBuffer: async () => new ArrayBuffer(4), json: async () => ({}) };
  };
  globalThis.FontFace = class { constructor(f, d, o) { Object.assign(this, { f, o }); } async load() { return this; } };
  globalThis.document = { fonts: { add() {} }, createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 1 }) }) }) };
  try {
    const A = await loadAssets('http://localhost/site/', { catalog, story, version: 'V9' });
    assert.ok(urls.length > 50, `fetched ${urls.length} files`);
    for (const u of urls) assert.ok(u.endsWith('?v=V9'), `unversioned: ${u}`);
    assert.equal(new Set(urls).size, urls.length, 'a file was requested twice');
    assert.ok(!urls.some((u) => /\/data\/(catalog|story)\.json/.test(u)), 'catalog/story fetched again');
    assert.equal(urls.filter((u) => u.includes('/vendor/fonts/')).length, FONT_FILES.length);
    assert.deepEqual(FONT_FILES.map(([f]) => f), ['Bhs', 'Pen', 'Dokdo', 'Gowun'], 'the collage fonts');
    assert.ok(!urls.some((u) => /\/data\/maps\//.test(u)), 'the map panels are not downloaded any more');
    assert.ok(!urls.some((u) => /\/(sr|ds|sn)-\d+\.woff2/.test(u)), 'the map fonts are not downloaded any more');
    assert.equal(A.spriteBlobs.length, catalog.sprite.files.length, 'the sprite sheets are kept for the 도장깨기 list');
    // without the handed-over data it fetches them itself, still versioned
    urls.length = 0;
    await loadAssets('http://localhost/site/', { version: 'V9' }).catch(() => {});
    assert.ok(urls.some((u) => u.includes('/data/catalog.json?v=V9')));
  } finally {
    Object.assign(globalThis, saved);
    if (saved.document === undefined) delete globalThis.document;
    if (saved.FontFace === undefined) delete globalThis.FontFace;
  }
});
