// Draws sections strip by strip on one reusable canvas and streams pixels into JpegStreamEncoder.
import { JpegStreamEncoder } from './jpeg.js?v=20261202c';

const defaultMakeCanvas = (w, h) => {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  return { ctx: canvas.getContext('2d', { willReadFrequently: true }) };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

/**
 * Sections may carry optional hooks: `prepare()` (async, e.g. decode the images the section draws) runs before
 * the first strip that touches the section, and `release()` right after its last strip, so only the sections
 * crossing the current strip hold decoded images (at most about two map panels at a time).
 */
export async function composeJpeg(sections, opts = {}) {
  const {
    width = 1000, maxBytes = 20447232, qualities = [92, 85, 78, 70, 62, 55],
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
      }
      releaseAll();
      const bytes = enc.finish();
      result = { bytes, height: total, quality, overLimit: bytes.length > maxBytes };
      if (!result.overLimit) break;
    }
  } finally {
    releaseAll();
  }
  return result;
}
