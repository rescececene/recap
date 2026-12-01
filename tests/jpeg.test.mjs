import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JpegStreamEncoder } from '../src/render/jpeg.js';
import { composeJpeg } from '../src/render/compose.js';

const dir = mkdtempSync(join(tmpdir(), 'jpg-'));
function check(bytes, w, h, rgb, tol) {
  const f = join(dir, `t${Math.random().toString(36).slice(2)}.jpg`);
  writeFileSync(f, bytes);
  const args = ['-3', '-X', 'utf8', 'tools/jpeg_check.py', f, String(w), String(h)];
  if (rgb) args.push(...rgb.map(String), String(tol));
  return spawnSync('py', args, { encoding: 'utf8' });
}
function noise(w, h) {
  const a = new Uint8Array(w * h * 4); let s = 12345;
  for (let i = 0; i < a.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; a[i] = i % 4 === 3 ? 255 : (s >> 8) & 255; }
  return a;
}
function encodeStrips(px, w, h, step, q = 80) {
  const e = new JpegStreamEncoder(w, h, q);
  for (let y = 0; y < h; y += step) {
    const rows = Math.min(step, h - y);
    e.addStrip(px.subarray(y * w * 4, (y + rows) * w * 4), rows);
  }
  return e.finish();
}

test('solid red 64x48 q90 decodes with mean (255,0,0)+-6', () => {
  const px = new Uint8Array(64 * 48 * 4);
  for (let i = 0; i < px.length; i += 4) { px[i] = 255; px[i + 3] = 255; }
  const r = check(encodeStrips(px, 64, 48, 48, 90), 64, 48, [255, 0, 0], 6);
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('noise 320x200: strips of 8/16/40/200 are byte-identical to one strip', () => {
  const px = noise(320, 200);
  const ref = encodeStrips(px, 320, 200, 200);
  for (const s of [8, 16, 40]) assert.deepEqual(encodeStrips(px, 320, 200, s), ref, `strip ${s}`);
  assert.equal(check(ref, 320, 200).status, 0);
});

test('height 205 (last strip 5 rows) decodes 320x205', () => {
  const px = noise(320, 205);
  const b = encodeStrips(px, 320, 205, 40);
  const r = check(b, 320, 205);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(encodeStrips(px, 320, 205, 205), b);
});

function fakeCanvas(log) {
  return (w, h) => {
    const ctx = {
      fillStyle: '', fillRect() {}, save() {}, restore() {},
      translate(x, y) { log.translates.push(y); },
      getImageData(x, y, ww, rows) {
        const d = new Uint8ClampedArray(ww * rows * 4).fill(255);
        return { data: d, width: ww, height: rows };
      },
    };
    log.size = [w, h];
    return { ctx };
  };
}

test('composeJpeg: height = sum, sections drawn at correct offsets', async () => {
  const log = { translates: [] }; const drawn = [];
  const mk = (name, height) => ({ height, draw() { drawn.push(name); } });
  const secs = [mk('a', 300), mk('b', 500), mk('c', 301)];
  const r = await composeJpeg(secs, { width: 64, stripHeight: 256, makeCanvas: fakeCanvas(log) });
  assert.equal(r.height, 1101);
  assert.equal(r.overLimit, false);
  assert.equal(r.quality, 100); // best quality first when it fits
  // strips tops: 0,256,512,768,1024. a[0,300) b[300,800) c[800,1101)
  assert.deepEqual(log.translates, [0, -256, 44, -212, -468, 32, -224]);
  const r2 = check(r.bytes, 64, 1101);
  assert.equal(r2.status, 0, r2.stdout + r2.stderr);
  assert.deepEqual(drawn.length, log.translates.length);
});

test('composeJpeg: prepare before the first strip of a section, release after its last, at most the crossing ones live', async () => {
  const log = { translates: [] };
  const ev = [];
  let live = 0;
  let maxLive = 0;
  const mk = (name, height) => ({
    height,
    async prepare() { await new Promise((r) => setTimeout(r, 1)); live++; maxLive = Math.max(maxLive, live); ev.push(`prep ${name}`); },
    release() { live--; ev.push(`rel ${name}`); },
    draw() { ev.push(`draw ${name}`); },
  });
  // strips (256): [0,256) [256,512) [512,768) [768,1024) [1024,1101). a[0,300) b[300,800) c[800,1101)
  const secs = [mk('a', 300), mk('b', 500), mk('c', 301)];
  const r = await composeJpeg(secs, { width: 64, stripHeight: 256, makeCanvas: fakeCanvas(log) });
  assert.equal(r.height, 1101);
  assert.deepEqual(ev, [
    'prep a', 'draw a',
    'prep b', 'draw a', 'draw b', 'rel a',
    'draw b',
    'prep c', 'draw b', 'draw c', 'rel b',
    'draw c', 'rel c',
  ]);
  assert.equal(live, 0);
  assert.equal(maxLive, 2);
  // a retry at a lower quality prepares again; every prepare is released
  const ev2 = [];
  const noisy = () => (w, h) => ({ ctx: { fillRect() {}, save() {}, restore() {}, translate() {}, getImageData(x, y, ww, rows) { return { data: noise(ww, rows), width: ww, height: rows }; } } });
  const one = { height: 100, async prepare() { ev2.push('prep'); }, release() { ev2.push('rel'); }, draw() {} };
  const r2 = await composeJpeg([one], { width: 100, maxBytes: 10, qualities: [90, 50], makeCanvas: noisy() });
  assert.equal(r2.quality, 50);
  assert.deepEqual(ev2, ['prep', 'rel', 'prep', 'rel']);
  // a throwing draw still releases what was prepared
  const ev3 = [];
  const bad = { height: 100, async prepare() { ev3.push('prep'); }, release() { ev3.push('rel'); }, draw() { throw new Error('boom'); } };
  await assert.rejects(composeJpeg([bad], { width: 64, makeCanvas: fakeCanvas({ translates: [] }) }));
  assert.deepEqual(ev3, ['prep', 'rel']);
});

test('composeJpeg: a quality that clearly cannot fit is given up after a third of the rows', async () => {
  const noisy = (w, h) => ({ ctx: { fillRect() {}, save() {}, restore() {}, translate() {}, getImageData(x, y, ww, rows) { return { data: noise(ww, rows), width: ww, height: rows }; } } });
  const ev = [];
  const sec = { height: 2048, async prepare() { ev.push('prep'); }, release() { ev.push('rel'); }, draw() {} };
  const seen = new Map(); // attempt -> furthest row reached
  const r = await composeJpeg([sec], {
    width: 128, stripHeight: 128, maxBytes: 60000, qualities: [100, 30],
    makeCanvas: noisy, onProgress: ({ attempt, done }) => seen.set(attempt, Math.max(seen.get(attempt) ?? 0, done)),
  });
  assert.equal(r.quality, 30);
  assert.ok(seen.get(0) < 2048 && seen.get(0) >= 2048 / 3, `q100 stopped at ${seen.get(0)}`);
  assert.equal(seen.get(1), 2048); // the last quality always finishes
  assert.deepEqual(ev, ['prep', 'rel', 'prep', 'rel']);
  const c = check(r.bytes, 128, 2048);
  assert.equal(c.status, 0, c.stdout + c.stderr);
});

test('composeJpeg: maxBytes 2000 -> quality 55, overLimit true', async () => {
  const mk = () => (w, h) => ({
    ctx: {
      fillRect() {}, save() {}, restore() {}, translate() {},
      getImageData(x, y, ww, rows) {
        const d = noise(ww, rows); return { data: d, width: ww, height: rows };
      },
    },
  });
  const r = await composeJpeg([{ height: 200, draw() {} }], { width: 200, maxBytes: 2000, makeCanvas: mk() });
  assert.equal(r.quality, 55);
  assert.equal(r.overLimit, true);
});

test('perf: 1000x20000 encodes < 20 s', () => {
  const w = 1000, h = 20000, step = 1000;
  const px = new Uint8Array(w * step * 4);
  for (let y = 0; y < step; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    px[i] = (x * 255 / w) | 0; px[i + 1] = (y * 7) & 255; px[i + 2] = ((x ^ y) & 255); px[i + 3] = 255;
    if (((x >> 4) + (y >> 4)) % 5 === 0) { px[i] = 255 - px[i]; }
  }
  const t = Date.now();
  const e = new JpegStreamEncoder(w, h, 85);
  for (let y = 0; y < h; y += step) e.addStrip(px, step);
  const b = e.finish();
  const ms = Date.now() - t;
  console.log(`perf: ${ms} ms, ${b.length} bytes`);
  assert.ok(ms < 20000);
});
