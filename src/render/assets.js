// Every file the recap image can use, downloaded the same way for every visitor (all map panels, all sprite sheets,
// all big and story thumbnails, all fonts) so nothing requested depends on the visitor's record.
// Images are kept as compressed Blobs and decoded only while a section that draws them is being drawn
// (Section.prepare / release, called by composeJpeg), so a phone never holds every panel decoded at once.
import { DEFAULT_PLACES } from './layout.js?v=20261202g';

export const FONT_FILES = [
  ['Sr', '400', 'vendor/fonts/sr-400.woff2'], ['Sr', '700', 'vendor/fonts/sr-700.woff2'], ['Sr', '800', 'vendor/fonts/sr-800.woff2'],
  ['Sr', '900', 'vendor/fonts/sr-900.woff2'], ['Ds', '400', 'vendor/fonts/ds-400.woff2'], ['Sn', '800', 'vendor/fonts/sn-800.woff2'],
];

const ok = (im) => !!im && (im.width ?? 0) > 0;

/**
 * Lookups for layout and drawing.
 * Eager form (tests): `places[].img`, `sprites`, `big`, `storyThumbs` hold ready images.
 * Lazy form (the page): `blobs = {maps: Map(placeKey -> Blob), sprites: Blob[], big: Map(id -> Blob), story: Map(id -> Blob)}`;
 * `acquire(keys)` decodes, `release(keys)` frees (ImageBitmap.close), `image(key)` answers only in between.
 * Image keys: 'map:<placeKey>', 'big:<id>', 'story:<id>', 'cell:<id>' (the video's 128x72 sprite cell).
 */
export function createAssets({ catalog, story = [], places = null, blobs = null, sprites = [], big = new Map(), storyThumbs = new Map(), measure }) {
  const vids = new Map((catalog?.videos ?? []).map((v) => [v.id, v]));
  const noFeature = new Set(catalog?.nofeat ?? []);
  const sp = catalog?.sprite ?? null;
  const lazy = !!blobs;
  const placeList = (places ?? DEFAULT_PLACES).map((p) => {
    const real = lazy ? !!blobs.maps?.get(p.key) : ok(p.img);
    return { ...p, img: lazy ? null : p.img ?? null, real };
  });
  const cellOf = (id) => {
    const v = vids.get(id);
    if (!v || !sp || !Number.isInteger(v.s)) return null;
    const k = v.s % sp.per;
    return { sheet: Math.floor(v.s / sp.per), sx: (k % sp.cols) * sp.w, sy: Math.floor(k / sp.cols) * sp.h, sw: sp.w, sh: sp.h };
  };
  const hasBig = (id) => (lazy ? !!blobs.big?.get(id) : ok(big.get(id)));
  const hasStory = (id) => (lazy ? !!blobs.story?.get(id) : ok(storyThumbs.get(id)));
  const hasCell = (id) => { const c = cellOf(id); return !!c && (lazy ? !!blobs.sprites?.[c.sheet] : ok(sprites[c.sheet])); };
  const full = (img) => (img ? { img, sx: 0, sy: 0, sw: img.width, sh: img.height } : null);

  function eagerImage(key) {
    const [kind, id] = splitKey(key);
    if (kind === 'map') return full(placeList.find((p) => p.key === id)?.img ?? null);
    if (kind === 'big') return ok(big.get(id)) ? full(big.get(id)) : null;
    if (kind === 'story') return ok(storyThumbs.get(id)) ? full(storyThumbs.get(id)) : null;
    if (kind === 'cell') { const c = cellOf(id); const sheet = c && sprites[c.sheet]; return ok(sheet) ? { img: sheet, sx: c.sx, sy: c.sy, sw: c.sw, sh: c.sh } : null; }
    return null;
  }

  const decoded = new Map(); // key -> {refs, d, p}
  async function decodeKey(key) {
    const [kind, id] = splitKey(key);
    if (kind === 'cell') {
      const c = cellOf(id);
      return c ? decodeBlob(blobs.sprites?.[c.sheet], c) : null;
    }
    const blob = kind === 'map' ? blobs.maps?.get(id) : kind === 'big' ? blobs.big?.get(id) : kind === 'story' ? blobs.story?.get(id) : null;
    return decodeBlob(blob, null);
  }

  return {
    places: placeList,
    story,
    measure,
    video(id) {
      const v = vids.get(id);
      return v ? { id, title: v.t, pub: v.p * 1000, dur: v.d, kind: v.k, official: v.c === 0 } : null;
    },
    canFeature: (id) => !!id && !noFeature.has(id),
    /** Which picture a video has: big (640x360) > story (480x270) > its sprite cell (128x72); null for non-featurable ids. */
    photo(id) {
      if (!id || noFeature.has(id)) return null;
      if (hasBig(id)) return { key: `big:${id}`, hi: true };
      if (hasStory(id)) return { key: `story:${id}`, hi: true };
      if (hasCell(id)) return { key: `cell:${id}`, hi: false };
      return null;
    },
    /** A drawable {img, sx, sy, sw, sh} for a key, or null (not decoded right now, or missing). */
    image(key) {
      if (!lazy) return eagerImage(key);
      return decoded.get(key)?.d ?? null;
    },
    async acquire(keys) {
      if (!lazy) return;
      await Promise.all(keys.map(async (key) => {
        let e = decoded.get(key);
        if (!e) {
          e = { refs: 0, d: null, p: null };
          decoded.set(key, e);
          e.p = decodeKey(key).then((d) => { e.d = d; }, () => { e.d = null; });
        }
        e.refs++;
        await e.p;
      }));
    },
    release(keys) {
      if (!lazy) return;
      for (const key of keys) {
        const e = decoded.get(key);
        if (!e || --e.refs > 0) continue;
        decoded.delete(key);
        freeDrawable(e.d);
      }
    },
    /** How many images are decoded right now (tests and the page's memory check). */
    decodedCount: () => [...decoded.values()].filter((e) => e.d).length,
    /** The downloaded sprite sheets (Blobs), so the page's 도장깨기 list can show them without a second download. */
    spriteBlobs: lazy ? blobs.sprites ?? [] : [],
  };
}

const splitKey = (key) => { const i = key.indexOf(':'); return [key.slice(0, i), key.slice(i + 1)]; };

/** Decode a Blob (optionally only a crop of it) into a drawable. createImageBitmap when there is one, <img> otherwise. */
async function decodeBlob(blob, crop) {
  if (!blob) return null;
  if (typeof createImageBitmap === 'function') {
    try {
      const img = crop ? await createImageBitmap(blob, crop.sx, crop.sy, crop.sw, crop.sh) : await createImageBitmap(blob);
      return { img, sx: 0, sy: 0, sw: img.width, sh: img.height };
    } catch { /* fall back to <img> */ }
  }
  if (typeof Image === 'undefined' || typeof URL === 'undefined') return null;
  const url = URL.createObjectURL(blob);
  const img = await new Promise((resolve) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = url;
  });
  if (!img) { URL.revokeObjectURL(url); return null; }
  return crop ? { img, sx: crop.sx, sy: crop.sy, sw: crop.sw, sh: crop.sh, url } : { img, sx: 0, sy: 0, sw: img.naturalWidth || img.width, sh: img.naturalHeight || img.height, url };
}
function freeDrawable(d) {
  if (!d) return;
  if (typeof d.img?.close === 'function') d.img.close();
  if (d.url) URL.revokeObjectURL(d.url);
}

const getJson = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
};
const getBlob = async (url) => {
  try { const r = await fetch(url); return r.ok ? await r.blob() : null; } catch { return null; }
};

/**
 * Download everything (the same files for everyone) and return Assets. base = the site root URL ('./' on the page).
 * data/maps/places.json switches the map from plain paper to the real panels just by being there.
 * onProgress?(done, total) for the page's progress bar.
 * catalog / story: the page already fetched them; pass them in so they are not downloaded twice.
 * version: appended as ?v= to every URL, so a release (tools/release.py) busts every cached file at once.
 */
export async function loadAssets(base = './', { onProgress, catalog: haveCatalog = null, story: haveStory = null, version = '' } = {}) {
  const root = new URL(base, typeof location !== 'undefined' ? location.href : 'http://localhost/');
  const u = (p) => { const h = new URL(p, root).href; return version ? `${h}?v=${version}` : h; };
  const [catalog, story, placesJson] = await Promise.all([
    haveCatalog ?? getJson(u('data/catalog.json')),
    haveStory ?? getJson(u('data/story.json')).catch(() => []),
    getJson(u('data/maps/places.json')).catch(() => null),
  ]);
  const placeList = Array.isArray(placesJson) && placesJson.length ? placesJson : null;
  const bigIds = catalog.videos.filter((v) => v.b).map((v) => v.id);
  const storyIds = [...new Set(story.flatMap((m) => [...(m.videos ?? []), ...(m.items ?? []).flatMap((x) => x.videos ?? [])].map((v) => v.id)))];
  let done = 0;
  let total = 0;
  const track = (p) => { total++; return p.then((x) => { done++; onProgress?.(done, total); return x; }); };

  const fontJobs = FONT_FILES.map(([family, weight, file]) => track((async () => {
    if (typeof FontFace === 'undefined') return null;
    try {
      const r = await fetch(u(file));
      if (!r.ok) return null;
      const face = new FontFace(family, await r.arrayBuffer(), { weight, style: 'normal' });
      await face.load();
      document.fonts.add(face);
      return face;
    } catch { return null; }
  })()));
  const mapJobs = (placeList ?? []).map((p) => track(getBlob(u(`data/${p.img}`))));
  const spriteJobs = (catalog.sprite?.files ?? []).map((f) => track(getBlob(u(`data/${f}`))));
  const bigJobs = bigIds.map((id) => track(getBlob(u(`data/thumbs/big/${id}.jpg`))));
  const storyJobs = storyIds.map((id) => track(getBlob(u(`data/thumbs/story/${id}.jpg`))));
  const [, maps, sprites, bigs, stories] = await Promise.all([
    Promise.all(fontJobs), Promise.all(mapJobs), Promise.all(spriteJobs), Promise.all(bigJobs), Promise.all(storyJobs),
  ]);
  const blobs = {
    maps: new Map((placeList ?? []).map((p, i) => [p.key, maps[i]]).filter(([, b]) => b)),
    sprites,
    big: new Map(bigIds.map((id, i) => [id, bigs[i]]).filter(([, b]) => b)),
    story: new Map(storyIds.map((id, i) => [id, stories[i]]).filter(([, b]) => b)),
  };
  return createAssets({ catalog, story, places: placeList, blobs, measure: makeMeasure() });
}

/** Text width with the loaded fonts (cached; same results as drawing on the strip canvas). */
export function makeMeasure() {
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(8, 8);
  const ctx = c.getContext('2d');
  const cache = new Map();
  return (f, t) => {
    const k = `${f}\u0000${t}`;
    let w = cache.get(k);
    if (w === undefined) { ctx.font = f; w = ctx.measureText(t).width; cache.set(k, w); }
    return w;
  };
}
