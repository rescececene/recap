// Audits a real Takeout zip against the whole pipeline. Output holds personal data -> private/real_audit.txt only.
//   node tools/real_check.mjs <zip> [out.txt]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readTakeout } from '../src/takeout/read.js';
import { parseTakeoutDate } from '../src/takeout/dates.js';
import { loadCatalog } from '../src/catalog.js';
import { isRescene, isResceneMusic, membersIn } from '../src/classify.js';
import { computeStats, inferUserChannels, inferredMembers } from '../src/stats.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const zip = process.argv[2];
if (!zip) { console.error('usage: node tools/real_check.mjs <zip> [out]'); process.exit(1); }
const out = process.argv[3] ?? resolve(root, 'private', 'real_audit.txt');
mkdirSync(dirname(out), { recursive: true });
const J = (f) => JSON.parse(readFileSync(resolve(root, 'data', f), 'utf8'));
const cat = loadCatalog(J('catalog.json'));
const opts = { events: J('events.json'), eras: J('eras.json'), story: J('story.json'), today: Date.now() };

const L = [];
const P = (s = '') => L.push(s);
const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n);

const t0 = performance.now();
const data = await readTakeout([new Blob([readFileSync(zip)])]);
const parseMs = performance.now() - t0;
const rss = process.memoryUsage().rss / 1048576;

P('== COUNTS');
P(`items ${data.items}  watches ${data.watches.length}  searches ${data.searches.length}`);
P(`skipped ${JSON.stringify(data.skipped)}`);
const music = data.watches.filter((w) => w.music);
P(`music watches ${music.length}  youtube watches ${data.watches.length - music.length}`);
P(`watches without channel ${data.watches.filter((w) => !w.chId).length}  title looks like URL ${data.watches.filter((w) => /^https?:\/\//.test(w.title)).length}`);
P(`parse+read ${parseMs.toFixed(0)} ms  rss after ${rss.toFixed(0)} MB`);
P(`range ${new Date(data.watches[0].t + 9 * 3600e3).toISOString()} .. ${new Date(data.watches.at(-1).t + 9 * 3600e3).toISOString()} (KST)`);

const stats = {};
for (const period of ['2026', 'all']) {
  stats[period] = computeStats(data, cat, { ...opts, period });
  P(); P(`== STATS ${period}`);
  P(JSON.stringify(stats[period], null, 2));
  const bad = [];
  JSON.stringify(stats[period], (k, v) => { if (v === undefined || (typeof v === 'number' && !Number.isFinite(v))) bad.push(k); return v; });
  const walk = (o, p) => { if (o === undefined || (typeof o === 'number' && Number.isNaN(o))) bad.push(p); else if (o && typeof o === 'object') for (const k of Object.keys(o)) walk(o[k], `${p}.${k}`); };
  walk(stats[period], period);
  P(`NaN/undefined/Infinity in ${period}: ${bad.length ? bad.join(', ') : 'none'}`);
}

const yt = data.watches.filter((w) => !w.music);
const userCh = inferUserChannels(yt, cat);
const inferredW = yt.filter((w) => !isRescene(w, cat) && userCh.has(w.chId || w.ch || null) && inferredMembers(w.title).length === 1);
const inferredSet = new Set(inferredW);
const R = yt.filter((w) => isRescene(w, cat) || inferredSet.has(w));
const Rset = new Set(R);
P(); P(`== INFERRED (Ruling R): ${userCh.size} user channels, ${inferredW.length} watches, ${new Set(inferredW.map((w) => w.title)).size} distinct titles (count x title [id] channel)`);
const inf = new Map();
for (const w of inferredW) { const k = `${w.title}\t${w.id}\t${w.ch ?? ''}`; inf.set(k, (inf.get(k) ?? 0) + 1); }
for (const [k, n] of top(inf, 1e9)) { const [t, id, ch] = k.split('\t'); P(`${n} x ${t} [${id}] ${ch}`); }

P(); P(`== RESCENE-classified (youtube) ${R.length} watches, distinct titles below (count x title [id] channel)`);
const byTitle = new Map();
for (const w of R) { const k = `${w.title}\t${w.id}\t${w.ch ?? ''}`; byTitle.set(k, (byTitle.get(k) ?? 0) + 1); }
for (const [k, n] of top(byTitle, 1e9)) { const [t, id, ch] = k.split('\t'); P(`${n} x ${t} [${id}] ${ch}`); }

P(); P('== NOT classified but title has a member name (count x title [id] channel)');
const nc = new Map();
for (const w of yt) if (!Rset.has(w) && membersIn(w.title).length) { const k = `${w.title}\t${w.id}\t${w.ch ?? ''}`; nc.set(k, (nc.get(k) ?? 0) + 1); }
for (const [k, n] of top(nc, 1e9)) { const [t, id, ch] = k.split('\t'); P(`${n} x ${t} [${id}] ${ch}`); }

P(); P('== top 20 channels among RESCENE watches');
const rc = new Map(); for (const w of R) rc.set(w.ch ?? '(none)', (rc.get(w.ch ?? '(none)') ?? 0) + 1);
for (const [c, n] of top(rc, 20)) P(`${n}  ${c}`);
P(); P('== top 10 non-RESCENE channels (youtube)');
const oc = new Map(); for (const w of yt) if (!Rset.has(w)) oc.set(w.ch ?? '(none)', (oc.get(w.ch ?? '(none)') ?? 0) + 1);
for (const [c, n] of top(oc, 10)) P(`${n}  ${c}`);

P(); P('== music: RESCENE-classified plays / channels with "RESCENE" or Topic');
const rm = music.filter((w) => isResceneMusic(w, cat));
P(`resceneMusic ${rm.length}`);
const mc = new Map(); for (const w of music) if (/rescene|리센느/i.test(`${w.ch} ${w.title}`)) mc.set(`${w.chId} ${w.ch}`, (mc.get(`${w.chId} ${w.ch}`) ?? 0) + 1);
for (const [c, n] of top(mc, 20)) P(`${n}  ${c}`);
P(`catalog topicIds: ${[...cat.topicIds].join(',') || '(none)'}`);

P(); P('== unparsed date strings (re-scan of raw HTML cells for lines the parser cannot read)');
const un = new Map();
{
  const { createHtmlItemParser } = await import('../src/takeout/items.js');
  const { Unzip, UnzipInflate } = await import('../vendor/fflate.js');
  const buf = readFileSync(zip);
  const p = createHtmlItemParser((c) => { if (!c.dateText && c.lines.length) { const k = c.lines.at(-1).slice(0, 80); un.set(k, (un.get(k) ?? 0) + 1); } });
  const u = new Unzip((f) => { if (!/시청 기록\.html$|watch-history\.html$/i.test(f.name)) return; const d = new TextDecoder('utf-8', { stream: true }); f.ondata = (e, ch, fin) => { p.push(d.decode(ch, { stream: !fin })); if (fin) p.end(); }; f.start(); });
  u.register(UnzipInflate); u.push(new Uint8Array(buf), true);
}
P(`cells without a parseable date line: ${[...un.values()].reduce((a, b) => a + b, 0)}`);
for (const [k, n] of top(un, 20)) P(`${n}  ${k}`);
void parseTakeoutDate;

writeFileSync(out, L.join('\n') + '\n', 'utf8');
writeFileSync(resolve(dirname(out), 'real_stats.json'), JSON.stringify({ stats, resceneCount: R.length }), 'utf8');
console.log(`wrote ${out}`);
