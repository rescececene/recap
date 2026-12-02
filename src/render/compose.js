// Draws sections strip by strip on one reusable canvas and streams pixels into an encoder (JPEG or PNG).
import { JpegStreamEncoder } from './jpeg.js?v=20261202h';
import { PngStreamEncoder } from './png.js?v=20261202h';

const defaultMakeCanvas = (w, h) => {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  return { ctx: canvas.getContext('2d', { willReadFrequently: true }) };
};
const tick = () => new Promise((r) => setTimeout(r, 0));
/** Thrown by composeImages when its AbortSignal fires: checked between strips, so a cancelled drawing stops within one strip. */
const abortError = () => Object.assign(new Error('drawing cancelled'), { name: 'AbortError' });

/** Best quality first: the image keeps the highest quality that still fits the size limit (user: "20MB까지 최대한 고화질"). */
export const QUALITIES = [100, 98, 96, 94, 92, 88, 85, 78, 70, 62, 55];
/** Give up a quality early once this share of rows is encoded and the projected size is clearly over the limit. */
const PROBE_SHARE = 1 / 3;
const PROBE_MARGIN = 1.2;

/**
 * Sections may carry optional hooks: `prepare()` (async, e.g. decode the images the section draws) runs before
 * the first strip that touches the section, and `release()` right after its last strip, so only the sections
 * crossing the current strip hold decoded images (at most about two map panels at a time).
 */
export async function composeJpeg(sections, opts = {}) {
  const {
    width = 1000, maxBytes = 20447232, qualities = QUALITIES,
    stripHeight = 1024, onProgress, makeCanvas = defaultMakeCanvas,
  } = opts;
  const sh = Math.max(8, stripHeight - (stripHeight % 8)); // keep strips MCU-aligned
  let total = 0;
  const tops = sections.map((s) => { const t = total; total += s.height; return t; });
  const { ctx } = makeCanvas(width, sh);
  let result = null;
  const live = new Set(); // indexes of prepared sections
  const releaseAll = () => { for (const i of live) sections[i].release?.(); live.clear(); };
  try {
    for (let qi = 0; qi < qualities.length; qi++) {
      const quality = qualities[qi];
      const enc = new JpegStreamEncoder(width, total, quality);
      const last = qi === qualities.length - 1;
      let gaveUp = false;
      for (let top = 0; top < total; top += sh) {
        const rows = Math.min(sh, total - top);
        const hit = [];
        for (let i = 0; i < sections.length; i++) {
          if (tops[i] + sections[i].height <= top || tops[i] >= top + rows) continue;
          hit.push(i);
          if (!live.has(i)) {
            live.add(i);
            if (sections[i].prepare) await sections[i].prepare();
          }
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, sh);
        for (const i of hit) {
          ctx.save();
          ctx.translate(0, tops[i] - top);
          sections[i].draw(ctx);
          ctx.restore();
        }
        enc.addStrip(ctx.getImageData(0, 0, width, rows).data, rows);
        for (const i of [...live]) {
          if (tops[i] + sections[i].height <= top + rows) { live.delete(i); sections[i].release?.(); }
        }
        if (onProgress) onProgress({ quality, attempt: qi, done: top + rows, total });
        await tick();
        const done = top + rows;
        if (!last && done < total && done >= total * PROBE_SHARE && (enc.size / done) * total > maxBytes * PROBE_MARGIN) {
          gaveUp = true; // clearly too big at this quality: try the next one without finishing this pass
          break;
        }
      }
      releaseAll();
      if (gaveUp) continue;
      const bytes = enc.finish();
      result = { bytes, height: total, quality, overLimit: bytes.length > maxBytes };
      if (!result.overLimit) break;
    }
  } finally {
    releaseAll();
  }
  return result;
}

/**
 * DC re-encodes uploads as WebP, whose sides stop at 16,383 px, so a taller image gets shrunk on the gallery
 * (narrow and blurry). The result is cut into parts no taller than this, each saved as its own file.
 */
export const MAX_PART = 16000;
/** Each part: lossless PNG first, then PNG with 7 / 6 bits per channel, then the best JPEG that fits. */
export const LADDER = [
  { format: 'png', bits: 8 }, { format: 'png', bits: 7 }, { format: 'png', bits: 6 },
  ...QUALITIES.map((q) => ({ format: 'jpeg', quality: q })),
];
const MIME = { png: 'image/png', jpeg: 'image/jpeg' };
const EXT = { png: 'png', jpeg: 'jpg' };

/** Cuts [0, sum(heights)) into parts ≤ maxPart tall, at section edges as close to even shares as possible. */
export function planParts(heights, maxPart = MAX_PART) {
  const total = heights.reduce((a, b) => a + b, 0);
  if (total <= maxPart) return [[0, total]];
  const edges = [];
  let acc = 0;
  for (const h of heights) { acc += h; if (acc > 0 && acc < total) edges.push(acc); }
  for (let n = Math.ceil(total / maxPart); n <= 64; n++) {
    const parts = [];
    let start = 0;
    for (let k = 1; k < n && start < total; k++) {
      const target = (total * k) / n;
      let best = null;
      for (const e of edges) {
        if (e <= start || e - start > maxPart) continue;
        if (best === null || Math.abs(e - target) < Math.abs(best - target)) best = e;
      }
      if (best === null) best = Math.min(start + maxPart, total); // no edge in reach: cut inside a section
      parts.push([start, best]);
      start = best;
    }
    if (start >= total) return parts;
    if (total - start <= maxPart) { parts.push([start, total]); return parts; }
  }
  const parts = [];
  for (let s = 0; s < total; s += maxPart) parts.push([s, Math.min(total, s + maxPart)]);
  return parts;
}

/**
 * Like composeJpeg, but returns `{ parts: [{ bytes, height, format, mime, ext, quality, bits, overLimit }],
 * width, height, overLimit }`: one file per part (see MAX_PART), each the best step of `ladder` under maxBytes.
 * opts.signal (AbortSignal): when it fires, the drawing stops before the next strip and the promise rejects with an AbortError
 * (decoded images are released on the way out). Nothing is returned for an aborted run, so nothing stale can be cached.
 */
export async function composeImages(sections, opts = {}) {
  const {
    width = 1000, maxBytes = 20447232, ladder = LADDER, maxPart = MAX_PART,
    stripHeight = 1024, onProgress, makeCanvas = defaultMakeCanvas, signal = null,
  } = opts;
  const sh = Math.max(8, stripHeight - (stripHeight % 8));
  let total = 0;
  const tops = sections.map((s) => { const t = total; total += s.height; return t; });
  const ranges = planParts(sections.map((s) => s.height), maxPart);
  const { ctx } = makeCanvas(width, sh);
  const live = new Set();
  const releaseAll = () => { for (const i of live) sections[i].release?.(); live.clear(); };
  const parts = [];
  try {
    for (let pi = 0; pi < ranges.length; pi++) {
      const [y0, y1] = ranges[pi];
      const ph = y1 - y0;
      let out = null;
      for (let li = 0; li < ladder.length; li++) {
        const step = ladder[li];
        const last = li === ladder.length - 1;
        const enc = step.format === 'png' ? new PngStreamEncoder(width, ph, step.bits) : new JpegStreamEncoder(width, ph, step.quality);
        let gaveUp = false;
        for (let top = y0; top < y1; top += sh) {
          if (signal?.aborted) throw abortError();
          const rows = Math.min(sh, y1 - top);
          const hit = [];
          for (let i = 0; i < sections.length; i++) {
            if (tops[i] + sections[i].height <= top || tops[i] >= top + rows) continue;
            hit.push(i);
            if (!live.has(i)) {
              live.add(i);
              if (sections[i].prepare) await sections[i].prepare();
            }
          }
          if (signal?.aborted) throw abortError();
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, sh);
          for (const i of hit) {
            ctx.save();
            ctx.translate(0, tops[i] - top);
            sections[i].draw(ctx);
            ctx.restore();
          }
          enc.addStrip(ctx.getImageData(0, 0, width, rows).data, rows);
          for (const i of [...live]) {
            if (tops[i] + sections[i].height <= top + rows) { live.delete(i); sections[i].release?.(); }
          }
          if (onProgress) onProgress({ part: pi, parts: ranges.length, format: step.format, attempt: li, done: top + rows, total });
          await tick();
          if (signal?.aborted) throw abortError();
          const done = top + rows - y0;
          if (!last && done < ph && done >= ph * PROBE_SHARE && (enc.size / done) * ph > maxBytes * PROBE_MARGIN) {
            gaveUp = true;
            break;
          }
        }
        releaseAll();
        if (gaveUp) continue;
        const bytes = enc.finish();
        out = {
          bytes, height: ph, format: step.format, mime: MIME[step.format], ext: EXT[step.format],
          quality: step.quality ?? null, bits: step.bits ?? null, overLimit: bytes.length > maxBytes,
        };
        if (!out.overLimit) break;
      }
      parts.push(out);
    }
  } finally {
    releaseAll();
  }
  return { parts, width, height: total, overLimit: parts.some((p) => p.overLimit) };
}
