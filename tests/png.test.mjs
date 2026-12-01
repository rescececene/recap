import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync, crc32 } from 'node:zlib';
import { PngStreamEncoder } from '../src/render/png.js';
import { planParts, composeImages, MAX_PART } from '../src/render/compose.js';

// Minimal PNG reader for 8-bit RGB: checks chunk CRCs, inflates IDAT, undoes the row filters.
function readPng(buf) {
  const b = Buffer.from(buf);
  assert.deepEqual([...b.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'signature');
  let o = 8, w = 0, h = 0;
  const idat = [];
  const types = [];
  while (o < b.length) {
    const len = b.readUInt32BE(o), type = b.toString('latin1', o + 4, o + 8);
    const data = b.subarray(o + 8, o + 8 + len);
    assert.equal(b.readUInt32BE(o + 8 + len), crc32(b.subarray(o + 4, o + 8 + len)), `crc ${type}`);
    types.push(type);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); assert.equal(data[8], 8); assert.equal(data[9], 2); }
    if (type === 'IDAT') idat.push(data);
    o += 12 + len;
  }
  assert.equal(types[0], 'IHDR'); assert.equal(types.at(-1), 'IEND');
  const raw = inflateSync(Buffer.concat(idat));
  const rb = w * 3, px = new Uint8Array(rb * h);
  assert.equal(raw.length, (rb + 1) * h, 'raw size');
  for (let y = 0; y < h; y++) {
    const f = raw[y * (rb + 1)], src = raw.subarray(y * (rb + 1) + 1, (y + 1) * (rb + 1));
    for (let i = 0; i < rb; i++) {
      const a = i >= 3 ? px[y * rb + i - 3] : 0, up = y ? px[(y - 1) * rb + i] : 0, c = i >= 3 && y ? px[(y - 1) * rb + i - 3] : 0;
      let p = 0;
      if (f === 1) p = a; else if (f === 2) p = up; else if (f === 3) p = (a + up) >> 1;
      else if (f === 4) { const q = a + up - c, pa = Math.abs(q - a), pb = Math.abs(q - up), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      px[y * rb + i] = (src[i] + p) & 255;
    }
  }
  return { w, h, px };
}

function image(w, h) {
  const d = new Uint8ClampedArray(w * h * 4);
  let s = 12345;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    s = (s * 1103515245 + 12345) >>> 0;
    const i = (y * w + x) * 4;
    d[i] = (x * 7 + y * 3) & 255; d[i + 1] = (s >>> 16) & 255; d[i + 2] = y < h / 2 ? 200 : (x * y) & 255; d[i + 3] = 255;
  }
  return d;
}

test('png: lossless round trip over uneven strips', () => {
  const w = 37, h = 29, rgba = image(w, h);
  const enc = new PngStreamEncoder(w, h);
  for (const [y, rows] of [[0, 8], [8, 8], [16, 13]]) enc.addStrip(rgba.subarray(y * w * 4, (y + rows) * w * 4), rows);
  const r = readPng(enc.finish());
  assert.equal(r.w, w); assert.equal(r.h, h);
  for (let i = 0, q = 0; i < w * h * 4; i += 4, q += 3) {
    assert.equal(r.px[q], rgba[i]); assert.equal(r.px[q + 1], rgba[i + 1]); assert.equal(r.px[q + 2], rgba[i + 2]);
  }
});

test('png: 7 and 6 bits round each channel (error ≤ 1 / ≤ 3) and shrink a photo-like image', () => {
  const w = 96, h = 96;
  const rgba = new Uint8ClampedArray(w * h * 4);
  let s = 7;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // smooth gradient + a little sensor-like noise
    s = (s * 1103515245 + 12345) >>> 0;
    const n = ((s >>> 16) % 7) - 3, i = (y * w + x) * 4;
    rgba[i] = x * 2 + n; rgba[i + 1] = y * 2 + n; rgba[i + 2] = 120 + ((x + y) >> 1) + n; rgba[i + 3] = 255;
  }
  const enc = (bits) => { const e = new PngStreamEncoder(w, h, bits); e.addStrip(rgba, h); return e.finish(); };
  const b8 = enc(8), b7 = enc(7), b6 = enc(6);
  assert.ok(b7.length < b8.length && b6.length < b7.length, `${b6.length} < ${b7.length} < ${b8.length}`);
  for (const [bits, buf, maxErr] of [[7, b7, 1], [6, b6, 3]]) {
    const r = readPng(buf);
    for (let i = 0, q = 0; i < w * h * 4; i += 4, q += 3) {
      for (let k = 0; k < 3; k++) {
        const v = rgba[i + k], o = r.px[q + k];
        assert.equal(o % (1 << (8 - bits)), 0, `${bits} bits: low bits must be zero`);
        assert.ok(Math.abs(o - v) <= maxErr, `${bits} bits: ${v} -> ${o}`);
      }
    }
  }
});

test('png: wrong row count and double finish throw', () => {
  const enc = new PngStreamEncoder(4, 4);
  enc.addStrip(new Uint8ClampedArray(4 * 2 * 4), 2);
  assert.throws(() => enc.finish(), /expected 4 rows/);
  assert.throws(() => enc.addStrip(new Uint8ClampedArray(4 * 3 * 4), 3), /too many rows/);
});

test('planParts: short image is one part; long ones cut at section edges near even shares, none over the cap', () => {
  assert.deepEqual(planParts([300, 500]), [[0, 800]]);
  assert.deepEqual(planParts([5000, 7000, 6000, 9000], 16000), [[0, 12000], [12000, 27000]]);
  assert.deepEqual(planParts([40000], 16000), [[0, 16000], [16000, 32000], [32000, 40000]]);
  const hs = Array.from({ length: 60 }, (_, i) => 300 + ((i * 7919) % 1700));
  const parts = planParts(hs, MAX_PART);
  const total = hs.reduce((a, b) => a + b, 0);
  assert.equal(parts[0][0], 0); assert.equal(parts.at(-1)[1], total);
  const edges = new Set(); let acc = 0; for (const h of hs) { acc += h; edges.add(acc); }
  for (let i = 0; i < parts.length; i++) {
    assert.ok(parts[i][1] - parts[i][0] <= MAX_PART, `part ${i} too tall`);
    if (i) assert.equal(parts[i][0], parts[i - 1][1]);
    if (i < parts.length - 1) assert.ok(edges.has(parts[i][1]), `cut ${parts[i][1]} is not a section edge`);
  }
});

test('composeImages: parts are PNG, cover the whole height, each within maxPart', async () => {
  const W = 40;
  const canvas = () => ({
    ctx: {
      fillRect() {}, save() {}, restore() {}, translate() {},
      getImageData(x, y, ww, rows) { return { data: image(ww, rows), width: ww, height: rows }; },
    },
  });
  const ev = [];
  const sec = (name, height) => ({ height, async prepare() { ev.push(`prep ${name}`); }, release() { ev.push(`rel ${name}`); }, draw() {} });
  const res = await composeImages([sec('a', 300), sec('b', 500), sec('c', 301)], { width: W, stripHeight: 128, maxPart: 512, makeCanvas: canvas });
  assert.equal(res.height, 1101);
  assert.equal(res.parts.reduce((s, p) => s + p.height, 0), 1101);
  for (const p of res.parts) {
    assert.ok(p.height <= 512);
    assert.equal(p.format, 'png'); assert.equal(p.mime, 'image/png'); assert.equal(p.ext, 'png'); assert.equal(p.bits, 8);
    const r = readPng(p.bytes);
    assert.equal(r.w, W); assert.equal(r.h, p.height);
  }
  // every prepare is released
  assert.equal(ev.filter((e) => e.startsWith('prep')).length, ev.filter((e) => e.startsWith('rel')).length);
});
