// Cancelled drawings (final review M5): composeImages stops between strips and rejects, never returns a result a caller could cache.
import test from 'node:test';
import assert from 'node:assert/strict';
import { composeImages } from '../src/render/compose.js';

const canvas = () => ({
  ctx: {
    fillRect() {}, save() {}, restore() {}, translate() {},
    getImageData(x, y, w, rows) { return { data: new Uint8ClampedArray(w * rows * 4).fill(255), width: w, height: rows }; },
  },
});
const mk = () => {
  const ev = [];
  const sec = (name, height) => ({ height, async prepare() { ev.push(`prep ${name}`); }, release() { ev.push(`rel ${name}`); }, draw() { ev.push(`draw ${name}`); } });
  return { ev, sections: [sec('a', 300), sec('b', 500), sec('c', 301)] };
};

test('composeImages: an abort stops before the next strip, releases what it decoded, and rejects with AbortError', async () => {
  const { ev, sections } = mk();
  const ac = new AbortController();
  let strips = 0;
  const p = composeImages(sections, { width: 16, stripHeight: 128, maxPart: 512, makeCanvas: canvas, signal: ac.signal, onProgress: () => { if (++strips === 2) ac.abort(); } });
  await assert.rejects(p, (e) => e.name === 'AbortError');
  assert.equal(strips, 2, 'no strip is drawn after the abort');
  assert.equal(ev.filter((e) => e.startsWith('prep')).length, ev.filter((e) => e.startsWith('rel')).length, 'every prepared section is released');
});

test('composeImages: already aborted draws nothing; an unaborted signal changes nothing', async () => {
  const a = mk();
  const ac = new AbortController(); ac.abort();
  await assert.rejects(composeImages(a.sections, { width: 16, makeCanvas: canvas, signal: ac.signal }), (e) => e.name === 'AbortError');
  assert.equal(a.ev.filter((e) => e.startsWith('draw')).length, 0);
  const b = mk();
  const res = await composeImages(b.sections, { width: 16, stripHeight: 128, maxPart: 512, makeCanvas: canvas, signal: new AbortController().signal });
  assert.equal(res.height, 1101);
});
