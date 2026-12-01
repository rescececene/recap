// Reads the Takeout files and computes stats for 2026 and for the whole record.
import { readTakeout, ReadError } from './takeout/read.js?v=20261202e';
import { loadCatalog } from './catalog.js?v=20261202e';
import { computeStats } from './stats.js?v=20261202e';

self.onmessage = async (e) => {
  const m = e.data;
  if (m?.type !== 'read') return;
  try {
    const cat = loadCatalog(m.catalog);
    let last = 0;
    const data = await readTakeout(m.files, (done, total) => {
      const now = Date.now();
      if (done < total && now - last < 120) return;
      last = now;
      self.postMessage({ type: 'progress', done, total });
    });
    const opts = { today: m.today, events: m.events, eras: m.eras, story: m.story };
    const all = computeStats(data, cat, { ...opts, period: 'all' });
    const y2026 = computeStats(data, cat, { ...opts, period: '2026' });
    self.postMessage({ type: 'done', all, y2026 });
  } catch (err) {
    self.postMessage({ type: 'error', code: err instanceof ReadError ? err.code : 'OTHER', message: String(err?.message || err) });
  }
};
self.postMessage({ type: 'ready' }); // all imports loaded: the page knows reading works without more downloads
