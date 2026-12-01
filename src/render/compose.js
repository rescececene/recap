// Draws sections strip by strip on one reusable canvas and streams pixels into JpegStreamEncoder.
import { JpegStreamEncoder } from './jpeg.js?v=20261201b';

const defaultMakeCanvas = (w, h) => {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  return { ctx: canvas.getContext('2d', { willReadFrequently: true }) };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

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
  for (let qi = 0; qi < qualities.length; qi++) {
    const quality = qualities[qi];
    const enc = new JpegStreamEncoder(width, total, quality);
    for (let top = 0; top < total; top += sh) {
      const rows = Math.min(sh, total - top);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, sh);
      for (let i = 0; i < sections.length; i++) {
        const s = sections[i];
        if (tops[i] + s.height <= top || tops[i] >= top + rows) continue;
        ctx.save();
        ctx.translate(0, tops[i] - top);
        s.draw(ctx);
        ctx.restore();
      }
      enc.addStrip(ctx.getImageData(0, 0, width, rows).data, rows);
      if (onProgress) onProgress({ quality, attempt: qi, done: top + rows, total });
      await tick();
    }
    const bytes = enc.finish();
    result = { bytes, height: total, quality, overLimit: bytes.length > maxBytes };
    if (!result.overLimit) break;
  }
  return result;
}
