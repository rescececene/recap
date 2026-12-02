// Streaming PNG encoder: rows arrive strip by strip (RGBA from getImageData), leave as 8-bit RGB PNG.
// Each row gets the PNG filter with the smallest sum of |signed bytes| (the usual adaptive heuristic),
// and the filtered rows stream through fflate's Zlib, so the whole image never sits in memory uncompressed.
// bits < 8 rounds each channel to `bits` of precision: visually near-lossless at 7, and it removes the noisy
// low bits that make PNG large.
import { Zlib } from '../../vendor/fflate.js?v=20261202h';

const CRC = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC[n] = c;
}
function crc32(bytes, crc = -1) {
  for (let i = 0; i < bytes.length; i++) crc = CRC[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return crc;
}
const BATCH_ROWS = 32;

export class PngStreamEncoder {
  constructor(width, height, bits = 8, level = 6) {
    if (!(width > 0 && height > 0)) throw new Error('bad size');
    this.width = width; this.height = height;
    this.rowsDone = 0; this.finished = false;
    this.parts = []; this.n = 0;
    this._push(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]));
    const ih = new Uint8Array(13);
    const dv = new DataView(ih.buffer);
    dv.setUint32(0, width); dv.setUint32(4, height);
    ih[8] = 8; ih[9] = 2; // 8-bit truecolor RGB, deflate, adaptive filtering, no interlace
    this._chunk('IHDR', ih);
    this.z = new Zlib({ level });
    this.z.ondata = (d) => { if (d.length) this._chunk('IDAT', d.slice()); };
    const rb = width * 3;
    this.rb = rb;
    this.prev = new Uint8Array(rb); this.cur = new Uint8Array(rb);
    this.cand = [0, 1, 2, 3, 4].map((f) => { const a = new Uint8Array(rb + 1); a[0] = f; return a; });
    this.batch = new Uint8Array((rb + 1) * BATCH_ROWS); this.bn = 0;
    // bits < 8: round each channel to a multiple of 2^(8-bits) (low bits zero, so filtered rows keep zero low
    // bits too and deflate packs them much tighter). Off by at most 1 level at 7 bits, 3 at 6 bits.
    const b = Math.min(8, Math.max(1, bits | 0)), s = 8 - b;
    this.lut = new Uint8Array(256);
    for (let v = 0; v < 256; v++) this.lut[v] = s ? Math.min(256 - (1 << s), ((v + (1 << (s - 1))) >> s) << s) : v;
  }

  /** Bytes written so far (compressed; zlib may still hold a little). */
  get size() { return this.n; }

  _push(u8) { this.parts.push(u8); this.n += u8.length; }

  _chunk(type, data) {
    const head = new Uint8Array(8);
    new DataView(head.buffer).setUint32(0, data.length);
    for (let i = 0; i < 4; i++) head[4 + i] = type.charCodeAt(i);
    const crc = crc32(data, crc32(head.subarray(4)));
    const tail = new Uint8Array(4);
    new DataView(tail.buffer).setUint32(0, (crc ^ -1) >>> 0);
    this._push(head); this._push(data); this._push(tail);
  }

  _flush(final) {
    if (this.bn || final) this.z.push(this.batch.slice(0, this.bn), final);
    this.bn = 0;
  }

  addStrip(rgba, rows) {
    if (this.finished) throw new Error('finished');
    if (rows <= 0) return;
    if (this.rowsDone + rows > this.height) throw new Error('too many rows');
    const w = this.width, rb = this.rb, L = this.lut;
    const [c0, c1, c2, c3, c4] = this.cand;
    for (let r = 0; r < rows; r++) {
      const cur = this.cur, prev = this.prev;
      for (let x = 0, p = r * w * 4, q = 0; x < w; x++, p += 4, q += 3) {
        cur[q] = L[rgba[p]]; cur[q + 1] = L[rgba[p + 1]]; cur[q + 2] = L[rgba[p + 2]];
      }
      let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0;
      for (let i = 0; i < rb; i++) {
        const x = cur[i], a = i >= 3 ? cur[i - 3] : 0, b = prev[i], c = i >= 3 ? prev[i - 3] : 0;
        const pp = a + b - c;
        const pa = pp > a ? pp - a : a - pp, pb = pp > b ? pp - b : b - pp, pc = pp > c ? pp - c : c - pp;
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        const v1 = (x - a) & 255, v2 = (x - b) & 255, v3 = (x - ((a + b) >> 1)) & 255, v4 = (x - pr) & 255;
        c0[i + 1] = x; c1[i + 1] = v1; c2[i + 1] = v2; c3[i + 1] = v3; c4[i + 1] = v4;
        s0 += x < 128 ? x : 256 - x; s1 += v1 < 128 ? v1 : 256 - v1; s2 += v2 < 128 ? v2 : 256 - v2;
        s3 += v3 < 128 ? v3 : 256 - v3; s4 += v4 < 128 ? v4 : 256 - v4;
      }
      let best = c0, bs = s0;
      if (s1 < bs) { best = c1; bs = s1; }
      if (s2 < bs) { best = c2; bs = s2; }
      if (s3 < bs) { best = c3; bs = s3; }
      if (s4 < bs) { best = c4; bs = s4; }
      this.batch.set(best, this.bn); this.bn += rb + 1;
      if (this.bn >= this.batch.length) this._flush(false);
      this.prev = cur; this.cur = prev;
      this.rowsDone++;
    }
  }

  finish() {
    if (this.finished) throw new Error('finished');
    if (this.rowsDone !== this.height) throw new Error(`expected ${this.height} rows, got ${this.rowsDone}`);
    this.finished = true;
    this._flush(true);
    this._chunk('IEND', new Uint8Array(0));
    const out = new Uint8Array(this.n);
    let o = 0;
    for (const p of this.parts) { out.set(p, o); o += p.length; }
    this.parts = [];
    return out;
  }
}
