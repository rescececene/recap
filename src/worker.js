// Reads the Takeout files and computes stats for 2026 and for the whole record.
import { readTakeout, ReadError } from './takeout/read.js?v=20261202h';
import { loadCatalog } from './catalog.js?v=20261202h';
import { computeStats } from './stats.js?v=20261202h';

// 'cancel' (the fan pressed 그만두기): the page keeps this worker instead of killing it, so it stays loaded for the next file (and for
// airplane mode). It stops at the next progress tick while reading, or right after the stats, and says 'cancelled' once it is idle again.
let cancelled = false;
class Cancelled extends Error {}

self.onmessage = async (e) => {
  const m = e.data;
  if (m?.type === 'cancel') { cancelled = true; return; }
  if (m?.type !== 'read') return;
  cancelled = false;
  try {
    const cat = loadCatalog(m.catalog);
    let last = 0;
    const data = await readTakeout(m.files, (done, total) => {
      if (cancelled) throw new Cancelled('cancelled');
      const now = Date.now();
      if (done < total && now - last < 120) return;
      last = now;
      self.postMessage({ type: 'progress', done, total });
    });
    const opts = { today: m.today, events: m.events, eras: m.eras, story: m.story };
    if (cancelled) throw new Cancelled('cancelled');
    const all = computeStats(data, cat, { ...opts, period: 'all' });
    if (cancelled) throw new Cancelled('cancelled');
    const y2026 = computeStats(data, cat, { ...opts, period: '2026' });
    if (cancelled) throw new Cancelled('cancelled');
    self.postMessage({ type: 'done', all, y2026 });
  } catch (err) {
    if (err instanceof Cancelled) { self.postMessage({ type: 'cancelled' }); return; }
    self.postMessage({ type: 'error', code: err instanceof ReadError ? err.code : 'OTHER', message: String(err?.message || err) });
  }
};
self.postMessage({ type: 'ready' }); // all imports loaded: the page knows reading works without more downloads
