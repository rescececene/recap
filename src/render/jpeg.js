// Streaming baseline JPEG encoder (JFIF, 4:4:4, Annex K tables, IJG-style quality scaling).
// Core (zigzag/Huffman tables, AAN forward DCT, RGB->YCbCr fixed-point table, category coding)
// is ported from the jpeg-js encoder (Adobe Systems 2008 / Andreas Ritter 2009 / Eugene Ware),
// see vendor/NOTICE.md. Rewritten so the bit writer and DC predictors persist across addStrip().

const ZIGZAG = [
  0, 1, 5, 6, 14, 15, 27, 28, 2, 4, 7, 13, 16, 26, 29, 42,
  3, 8, 12, 17, 25, 30, 41, 43, 9, 11, 18, 24, 31, 40, 44, 53,
  10, 19, 23, 32, 39, 45, 52, 54, 20, 22, 33, 38, 46, 51, 55, 60,
  21, 34, 37, 47, 50, 56, 59, 61, 35, 36, 48, 49, 57, 58, 62, 63,
];
const DC_L_N = [0, 0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const DC_L_V = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const AC_L_N = [0, 0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d];
const AC_L_V = [
  0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07,
  0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0,
  0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28,
  0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49,
  0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69,
  0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
  0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7,
  0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5,
  0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2,
  0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
  0xf9, 0xfa,
];
const DC_C_N = [0, 0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0];
const DC_C_V = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const AC_C_N = [0, 0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77];
const AC_C_V = [
  0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71,
  0x13, 0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91, 0xa1, 0xb1, 0xc1, 0x09, 0x23, 0x33, 0x52, 0xf0,
  0x15, 0x62, 0x72, 0xd1, 0x0a, 0x16, 0x24, 0x34, 0xe1, 0x25, 0xf1, 0x17, 0x18, 0x19, 0x1a, 0x26,
  0x27, 0x28, 0x29, 0x2a, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48,
  0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68,
  0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87,
  0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5,
  0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3,
  0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda,
  0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
  0xf9, 0xfa,
];
const YQT = [
  16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55,
  14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92,
  49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
];
const UVQT = [
  17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99,
  24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
];
const AASF = [1.0, 1.387039845, 1.306562965, 1.175875602, 1.0, 0.785694958, 0.541196100, 0.275899379];

function huff(nr, vals) {
  const code = new Int32Array(256), len = new Int32Array(256);
  let c = 0, pos = 0;
  for (let k = 1; k <= 16; k++) {
    for (let j = 1; j <= nr[k]; j++) { code[vals[pos]] = c; len[vals[pos]] = k; pos++; c++; }
    c *= 2;
  }
  return { code, len };
}
const HT = {
  ydc: huff(DC_L_N, DC_L_V), yac: huff(AC_L_N, AC_L_V),
  cdc: huff(DC_C_N, DC_C_V), cac: huff(AC_C_N, AC_C_V),
};

// category / bit pattern for values -32767..32767 (index v+32767)
const CAT = new Uint8Array(65535), BITS = new Int32Array(65535);
(() => {
  let lo = 1, up = 2;
  for (let cat = 1; cat <= 15; cat++) {
    for (let n = lo; n < up; n++) { CAT[32767 + n] = cat; BITS[32767 + n] = n; }
    for (let n = -(up - 1); n <= -lo; n++) { CAT[32767 + n] = cat; BITS[32767 + n] = up - 1 + n; }
    lo <<= 1; up <<= 1;
  }
})();

// RGB -> YCbCr fixed-point table (jpeg-js)
const RGB_YUV = new Int32Array(2048);
for (let i = 0; i < 256; i++) {
  RGB_YUV[i] = 19595 * i;
  RGB_YUV[i + 256] = 38470 * i;
  RGB_YUV[i + 512] = 7471 * i + 0x8000;
  RGB_YUV[i + 768] = -11059 * i;
  RGB_YUV[i + 1024] = -21709 * i;
  RGB_YUV[i + 1280] = 32768 * i + 0x807fff;
  RGB_YUV[i + 1536] = -27439 * i;
  RGB_YUV[i + 1792] = -5329 * i;
}

export class JpegStreamEncoder {
  constructor(width, height, quality) {
    if (!(width > 0 && height > 0)) throw new Error('bad size');
    this.width = width; this.height = height;
    let q = Math.round(quality) || 50;
    q = Math.min(100, Math.max(1, q));
    const sf = q < 50 ? Math.floor(5000 / q) : Math.floor(200 - q * 2);
    this.fY = new Float64Array(64); this.fC = new Float64Array(64);
    const YT = new Int32Array(64), CT = new Int32Array(64); // DQT order (jpeg-js indexing)
    for (let i = 0; i < 64; i++) {
      YT[ZIGZAG[i]] = Math.min(255, Math.max(1, Math.floor((YQT[i] * sf + 50) / 100)));
      CT[ZIGZAG[i]] = Math.min(255, Math.max(1, Math.floor((UVQT[i] * sf + 50) / 100)));
    }
    let k = 0;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      this.fY[k] = 1 / (YT[ZIGZAG[k]] * AASF[r] * AASF[c] * 8);
      this.fC[k] = 1 / (CT[ZIGZAG[k]] * AASF[r] * AASF[c] * 8);
      k++;
    }
    this.buf = new Uint8Array(1 << 20); this.n = 0;
    this.bits = 0; this.nbits = 0; // persistent bit writer
    this.dcY = 0; this.dcU = 0; this.dcV = 0; // persistent DC predictors
    this.rowsDone = 0; this.sawPartial = false; this.finished = false;
    this.blk = [new Float64Array(64), new Float64Array(64), new Float64Array(64)];
    this.out = new Int32Array(64); this.du = new Int32Array(64);
    this._header(YT, CT);
  }

  _ensure(extra) {
    if (this.n + extra <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.n + extra) size *= 2;
    const nb = new Uint8Array(size); nb.set(this.buf.subarray(0, this.n)); this.buf = nb;
  }
  _b(v) { this._ensure(1); this.buf[this.n++] = v; }
  _w(v) { this._b((v >> 8) & 255); this._b(v & 255); }

  _header(YT, CT) {
    this._w(0xffd8);
    this._w(0xffe0); this._w(16);
    for (const c of [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0]) this._b(c);
    this._w(1); this._w(1); this._b(0); this._b(0);
    this._w(0xffdb); this._w(132); this._b(0);
    for (let i = 0; i < 64; i++) this._b(YT[i]);
    this._b(1);
    for (let i = 0; i < 64; i++) this._b(CT[i]);
    this._w(0xffc0); this._w(17); this._b(8); this._w(this.height); this._w(this.width);
    this._b(3);
    this._b(1); this._b(0x11); this._b(0);
    this._b(2); this._b(0x11); this._b(1);
    this._b(3); this._b(0x11); this._b(1);
    this._w(0xffc4); this._w(0x01a2);
    this._b(0x00); for (let i = 1; i <= 16; i++) this._b(DC_L_N[i]); for (const v of DC_L_V) this._b(v);
    this._b(0x10); for (let i = 1; i <= 16; i++) this._b(AC_L_N[i]); for (const v of AC_L_V) this._b(v);
    this._b(0x01); for (let i = 1; i <= 16; i++) this._b(DC_C_N[i]); for (const v of DC_C_V) this._b(v);
    this._b(0x11); for (let i = 1; i <= 16; i++) this._b(AC_C_N[i]); for (const v of AC_C_V) this._b(v);
    this._w(0xffda); this._w(12); this._b(3);
    this._b(1); this._b(0); this._b(2); this._b(0x11); this._b(3); this._b(0x11);
    this._b(0); this._b(0x3f); this._b(0);
  }

  _put(code, len) {
    this.bits = (this.bits << len) | code;
    this.nbits += len;
    while (this.nbits >= 8) {
      const byte = (this.bits >> (this.nbits - 8)) & 255;
      this._ensure(2);
      this.buf[this.n++] = byte;
      if (byte === 255) this.buf[this.n++] = 0;
      this.nbits -= 8;
    }
    this.bits &= (1 << this.nbits) - 1;
  }

  _dct(d) {
    let o = 0;
    for (let i = 0; i < 8; i++, o += 8) {
      const t0 = d[o] + d[o + 7], t7 = d[o] - d[o + 7], t1 = d[o + 1] + d[o + 6], t6 = d[o + 1] - d[o + 6];
      const t2 = d[o + 2] + d[o + 5], t5 = d[o + 2] - d[o + 5], t3 = d[o + 3] + d[o + 4], t4 = d[o + 3] - d[o + 4];
      let t10 = t0 + t3; const t13 = t0 - t3; let t11 = t1 + t2; let t12 = t1 - t2;
      d[o] = t10 + t11; d[o + 4] = t10 - t11;
      const z1 = (t12 + t13) * 0.707106781;
      d[o + 2] = t13 + z1; d[o + 6] = t13 - z1;
      t10 = t4 + t5; t11 = t5 + t6; t12 = t6 + t7;
      const z5 = (t10 - t12) * 0.382683433, z2 = 0.5411961 * t10 + z5, z4 = 1.306562965 * t12 + z5, z3 = t11 * 0.707106781;
      const z11 = t7 + z3, z13 = t7 - z3;
      d[o + 5] = z13 + z2; d[o + 3] = z13 - z2; d[o + 1] = z11 + z4; d[o + 7] = z11 - z4;
    }
    for (let i = 0; i < 8; i++) {
      const t0 = d[i] + d[i + 56], t7 = d[i] - d[i + 56], t1 = d[i + 8] + d[i + 48], t6 = d[i + 8] - d[i + 48];
      const t2 = d[i + 16] + d[i + 40], t5 = d[i + 16] - d[i + 40], t3 = d[i + 24] + d[i + 32], t4 = d[i + 24] - d[i + 32];
      let t10 = t0 + t3; const t13 = t0 - t3; let t11 = t1 + t2; let t12 = t1 - t2;
      d[i] = t10 + t11; d[i + 32] = t10 - t11;
      const z1 = (t12 + t13) * 0.707106781;
      d[i + 16] = t13 + z1; d[i + 48] = t13 - z1;
      t10 = t4 + t5; t11 = t5 + t6; t12 = t6 + t7;
      const z5 = (t10 - t12) * 0.382683433, z2 = 0.5411961 * t10 + z5, z4 = 1.306562965 * t12 + z5, z3 = t11 * 0.707106781;
      const z11 = t7 + z3, z13 = t7 - z3;
      d[i + 40] = z13 + z2; d[i + 24] = z13 - z2; d[i + 8] = z11 + z4; d[i + 56] = z11 - z4;
    }
  }

  _block(cdu, fdtbl, dc, dct, act) {
    this._dct(cdu);
    const out = this.out, du = this.du;
    for (let i = 0; i < 64; i++) {
      const v = cdu[i] * fdtbl[i];
      out[i] = v > 0 ? (v + 0.5) | 0 : (v - 0.5) | 0;
    }
    for (let j = 0; j < 64; j++) du[ZIGZAG[j]] = out[j];
    const diff = du[0] - dc;
    if (diff === 0) this._put(dct.code[0], dct.len[0]);
    else {
      const p = 32767 + diff, cat = CAT[p];
      this._put(dct.code[cat], dct.len[cat]);
      this._put(BITS[p], cat);
    }
    let end = 63;
    while (end > 0 && du[end] === 0) end--;
    if (end === 0) { this._put(act.code[0], act.len[0]); return du[0]; }
    let i = 1;
    while (i <= end) {
      const start = i;
      while (du[i] === 0 && i <= end) i++;
      let nz = i - start;
      if (nz >= 16) {
        const l = nz >> 4;
        for (let m = 0; m < l; m++) this._put(act.code[0xf0], act.len[0xf0]);
        nz &= 15;
      }
      const p = 32767 + du[i], s = (nz << 4) + CAT[p];
      this._put(act.code[s], act.len[s]);
      this._put(BITS[p], CAT[p]);
      i++;
    }
    if (end !== 63) this._put(act.code[0], act.len[0]);
    return du[0];
  }

  /** Bytes written so far (header + finished blocks). */
  get size() { return this.n; }

  addStrip(rgba, rows) {
    if (this.finished) throw new Error('finished');
    if (this.sawPartial) throw new Error('only the last strip may have rows % 8 != 0');
    if (rows <= 0) return;
    if (this.rowsDone + rows > this.height) throw new Error('too many rows');
    if (rows % 8 !== 0) this.sawPartial = true;
    const w = this.width, stride = w * 4, T = RGB_YUV;
    const [Y, U, V] = this.blk;
    for (let y0 = 0; y0 < rows; y0 += 8) {
      for (let x0 = 0; x0 < w; x0 += 8) {
        for (let r = 0; r < 8; r++) {
          const yy = Math.min(y0 + r, rows - 1);
          for (let c = 0; c < 8; c++) {
            const xx = Math.min(x0 + c, w - 1);
            const p = yy * stride + xx * 4;
            const R = rgba[p], G = rgba[p + 1], B = rgba[p + 2], pos = r * 8 + c;
            Y[pos] = ((T[R] + T[G + 256] + T[B + 512]) >> 16) - 128;
            U[pos] = ((T[R + 768] + T[G + 1024] + T[B + 1280]) >> 16) - 128;
            V[pos] = ((T[R + 1280] + T[G + 1536] + T[B + 1792]) >> 16) - 128;
          }
        }
        this.dcY = this._block(Y, this.fY, this.dcY, HT.ydc, HT.yac);
        this.dcU = this._block(U, this.fC, this.dcU, HT.cdc, HT.cac);
        this.dcV = this._block(V, this.fC, this.dcV, HT.cdc, HT.cac);
      }
    }
    this.rowsDone += rows;
  }

  finish() {
    if (this.finished) throw new Error('finished');
    if (this.rowsDone !== this.height) throw new Error(`expected ${this.height} rows, got ${this.rowsDone}`);
    this.finished = true;
    if (this.nbits > 0) this._put((1 << (8 - this.nbits)) - 1, 8 - this.nbits);
    this._w(0xffd9);
    return this.buf.slice(0, this.n);
  }
}
