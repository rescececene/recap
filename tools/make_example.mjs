// Builds data/example.json: stats of a made-up viewer (example:true). Run: node tools/make_example.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { loadCatalog } from '../src/catalog.js';
import { computeStats } from '../src/stats.js';
import { kst } from '../tests/fixtures/make.mjs';

const rd = (p) => JSON.parse(readFileSync(new URL(`../data/${p}`, import.meta.url), 'utf8'));
const cat = loadCatalog(rd('catalog.json'));
const pool = cat.videos.filter((v) => v.official && v.kind !== 'short').sort((a, b) => b.views - a.views);
let seed = 12345;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const watches = [];
const start = kst(2025, 8, 20, 22), end = kst(2026, 11, 28, 23);
for (let i = 0; i < 900; i++) {
  const v = pool[Math.floor(Math.pow(rnd(), 2) * Math.min(pool.length, 160))];
  const t = start + Math.floor(rnd() * (end - start));
  watches.push({ t, id: v.id, title: v.title, ch: 'RESCENE', chId: cat.chans[0], music: false });
}
// other channels: made-up, plausible names (the 바람 지수 block prints them), skewed so one clearly leads
const OTHER = ['게임 방송', '고양이 영상 모음', '요리 채널', '여행 브이로그', '뉴스 요약'];
for (let i = 0; i < 700; i++) {
  const k = Math.floor(Math.pow(rnd(), 1.8) * OTHER.length);
  watches.push({ t: start + Math.floor(rnd() * (end - start)), id: `x${i % 60}`, title: 'misc', ch: OTHER[k], chId: `UCx${k}`, music: false });
}
const data = { watches, searches: [], skipped: { ad: 0, removed: 0, date: 0, other: 0 }, items: watches.length };
const s = computeStats(data, cat, { period: '2026', today: kst(2026, 12, 1, 12), events: rd('events.json'), eras: rd('eras.json'), story: rd('story.json') });
if (s.todo) s.todo.items = s.todo.items.slice(0, 60); // total stays; the page shows the first 20 + more
s.example = true;
writeFileSync(new URL('../data/example.json', import.meta.url), JSON.stringify(s));
console.log('example', s.resceneCount, s.todo?.total, s.entryEra);
