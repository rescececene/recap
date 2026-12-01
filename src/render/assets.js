// Every file the recap image can use, loaded the same way for every visitor (all map panels, all sprite sheets,
// all big and story thumbnails, all fonts) so nothing requested depends on the visitor's record.
import { DEFAULT_PLACES } from './layout.js?v=20261202c';

export const FONT_FILES = [
  ['Sr', '400', 'vendor/fonts/sr-400.woff2'], ['Sr', '700', 'vendor/fonts/sr-700.woff2'], ['Sr', '800', 'vendor/fonts/sr-800.woff2'],
  ['Sr', '900', 'vendor/fonts/sr-900.woff2'], ['Ds', '400', 'vendor/fonts/ds-400.woff2'], ['Sn', '800', 'vendor/fonts/sn-800.woff2'],
];

/**
 * Lookups for the drawing code from already-loaded data (pure: tests pass fake images and a fake measure).
 * catalog = data/catalog.json as JSON; story = data/story.json; places = places.json entries with `img` set to an
 * image or null; big / storyThumbs = Map(id -> image); sprites = images in catalog.sprite.files order.
 */
export function createAssets({ catalog, story = [], places = null, realMaps = false, sprites = [], big = new Map(), storyThumbs = new Map(), measure }) {
  const vids = new Map((catalog?.videos ?? []).map((v) => [v.id, v]));
  const noFeature = new Set(catalog?.nofeat ?? []);
  const sp = catalog?.sprite ?? null;
  const ok = (im) => !!im && (im.width ?? 0) > 0;
  return {
    places: places ?? DEFAULT_PLACES.map((p) => ({ ...p, img: null })),
    story,
    realMaps: !!realMaps,
    measure,
    video(id) {
      const v = vids.get(id);
      return v ? { id, title: v.t, pub: v.p * 1000, dur: v.d, kind: v.k, official: v.c === 0 } : null;
    },
    canFeature: (id) => !!id && !noFeature.has(id),
    /** Best picture of a video: big (640x360) > story (480x270) > its sprite cell (128x72); null for non-featurable ids. */
    photo(id) {
      if (!id || noFeature.has(id)) return null;
      const b = big.get(id);
      if (ok(b)) return { img: b, sx: 0, sy: 0, sw: b.width, sh: b.height, hi: true };
      const s = storyThumbs.get(id);
      if (ok(s)) return { img: s, sx: 0, sy: 0, sw: s.width, sh: s.height, hi: true };
      const v = vids.get(id);
      if (v && sp && Number.isInteger(v.s)) {
        const sheet = sprites[Math.floor(v.s / sp.per)];
        const k = v.s % sp.per;
        if (ok(sheet)) return { img: sheet, sx: (k % sp.cols) * sp.w, sy: Math.floor(k / sp.cols) * sp.h, sw: sp.w, sh: sp.h, hi: false };
      }
      return null;
    },
  };
}

const loadImage = (url) => new Promise((resolve) => {
  const im = new Image();
  im.decoding = 'async';
  im.onload = () => resolve(im);
  im.onerror = () => resolve(null);
  im.src = url;
});
const getJson = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
};

/**
 * Load everything (same files for everyone) and return Assets. base = the site root URL ('./' on the page).
 * data/maps/places.json switches the map from plain paper to the real panels just by being there.
 * onProgress?(done, total) for the page's progress bar.
 */
export async function loadAssets(base = './', { onProgress } = {}) {
  const root = new URL(base, typeof location !== 'undefined' ? location.href : 'http://localhost/');
  const u = (p) => new URL(p, root).href;
  const [catalog, story, placesJson] = await Promise.all([
    getJson(u('data/catalog.json')),
    getJson(u('data/story.json')).catch(() => []),
    getJson(u('data/maps/places.json')).catch(() => null),
  ]);
  const jobs = [];
  let done = 0;
  const track = (p) => p.then((x) => { done++; onProgress?.(done, jobs.length); return x; });
  // fonts
  const fontJobs = FONT_FILES.map(([family, weight, file]) => track((async () => {
    if (typeof FontFace === 'undefined') return null;
    const face = new FontFace(family, `url("${u(file)}")`, { weight, style: 'normal', display: 'block' });
    try { await face.load(); document.fonts.add(face); return face; } catch { return null; }
  })()));
  jobs.push(...fontJobs);
  // map panels
  const placeList = Array.isArray(placesJson) && placesJson.length ? placesJson : null;
  const mapJobs = (placeList ?? []).map((p) => track(loadImage(u(`data/${p.img}`))));
  jobs.push(...mapJobs);
  // sprite sheets, big thumbs, story thumbs (whole sets)
  const spriteJobs = (catalog.sprite?.files ?? []).map((f) => track(loadImage(u(`data/${f}`))));
  jobs.push(...spriteJobs);
  const bigIds = catalog.videos.filter((v) => v.b).map((v) => v.id);
  const bigJobs = bigIds.map((id) => track(loadImage(u(`data/thumbs/big/${id}.jpg`))));
  jobs.push(...bigJobs);
  const storyIds = [...new Set(story.flatMap((m) => [...(m.videos ?? []), ...(m.items ?? []).flatMap((x) => x.videos ?? [])].map((v) => v.id)))];
  const storyJobs = storyIds.map((id) => track(loadImage(u(`data/thumbs/story/${id}.jpg`))));
  jobs.push(...storyJobs);

  const [, maps, sprites, bigs, stories] = await Promise.all([
    Promise.all(fontJobs), Promise.all(mapJobs), Promise.all(spriteJobs), Promise.all(bigJobs), Promise.all(storyJobs),
  ]);
  const places = placeList ? placeList.map((p, i) => ({ ...p, img: maps[i] })) : null;
  const big = new Map(bigIds.map((id, i) => [id, bigs[i]]).filter(([, im]) => im));
  const storyThumbs = new Map(storyIds.map((id, i) => [id, stories[i]]).filter(([, im]) => im));
  return createAssets({ catalog, story, places, realMaps: !!placeList, sprites, big, storyThumbs, measure: makeMeasure() });
}

/** Text width with the loaded fonts (cached; same results as drawing on the strip canvas). */
export function makeMeasure() {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(8, 8) : document.createElement('canvas');
  const ctx = c.getContext('2d');
  const cache = new Map();
  return (f, t) => {
    const k = `${f}\u0000${t}`;
    let w = cache.get(k);
    if (w === undefined) { ctx.font = f; w = ctx.measureText(t).width; cache.set(k, w); }
    return w;
  };
}
