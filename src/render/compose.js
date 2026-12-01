// Draws sections strip by strip on one reusable canvas and streams pixels into JpegStreamEncoder.
import { JpegStreamEncoder } from './jpeg.js?v=20261202e';

const defaultMakeCanvas = (w, h) => {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  return { ctx: canvas.getContext('2d', { willReadFrequently: true }) };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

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
