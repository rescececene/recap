// buildSections(stats, assets, {seed, hideOthers}) -> Section[] for the strip composer (compose.js).
// zine/pages.js plans every page of the collage; this file turns each page into a section that draws its ground and
// the elements crossing the strip being drawn.
import { seedOf } from '../lines.js?v=20261202g';
import { W, visibleRange } from './draw.js?v=20261202g';
import { planZine } from './zine/pages.js?v=20261202g';
import { drawEl, groundStyle } from './zine/kit.js?v=20261202g';

/**
 * The recap image as strips-ready sections, one per page. opts: {seed (default seedOf(stats)), hideOthers, today (ms, optional)}.
 * Same stats + seed + assets -> same sections and the same drawing.
 * Pages with photos carry prepare()/release(): the composer decodes their pictures just before their first strip
 * and frees them after their last one.
 */
export function buildSections(stats, assets, opts = {}) {
  const seed = opts.seed ?? seedOf(stats);
  const pages = planZine(stats, assets, { ...opts, seed });
  return pages.map((p) => {
    const sec = { key: p.key, height: p.height, meta: p.meta, draw: (ctx) => drawPage(ctx, p, assets) };
    if (p.keys.length && typeof assets.acquire === 'function') {
      sec.prepare = () => assets.acquire(p.keys);
      sec.release = () => assets.release(p.keys);
    }
    return sec;
  });
}

function drawPage(ctx, p, A) {
  const [v0, v1] = visibleRange(ctx, p.height);
  const y0 = Math.max(0, Math.floor(v0));
  const y1 = Math.min(p.height, Math.ceil(v1));
  ctx.save();
  // nothing a page draws (shadows, tape, rotated letters) may spill onto its neighbours
  ctx.beginPath();
  ctx.rect(0, 0, W, p.height);
  ctx.clip();
  ctx.fillStyle = groundStyle(ctx, p.bg);
  ctx.fillRect(0, y0, W, Math.max(0, y1 - y0));
  for (const e of p.els) {
    if (e.y1 < v0 || e.y0 > v1) continue;
    drawEl(ctx, e, A);
  }
  ctx.restore();
}
