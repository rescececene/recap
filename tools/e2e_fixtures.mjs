// Writes the e2e fixtures into a directory. Usage: node tools/e2e_fixtures.mjs <outDir> [bigCount=300000]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadCatalog } from '../src/catalog.js';
import { kst, htmlItems, jsonItems, zipOf } from '../tests/fixtures/make.mjs';

const out = process.argv[2];
const big = Number(process.argv[3] ?? 300000);
mkdirSync(out, { recursive: true });
const cat = loadCatalog(JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8')));
const pool = cat.videos.filter((v) => v.official && v.kind !== 'short').sort((a, b) => b.views - a.views).slice(0, 30);
const PATH = 'Takeout/YouTube 및 YouTube Music/history/';

const specs = [];
for (let i = 0; i < 60; i++) {
  const v = pool[i % 12];
  specs.push({ kind: 'watch', id: v.id, title: v.title, ch: 'RESCENE', chId: cat.chans[0], t: kst(2026, 1 + (i % 11), 1 + (i % 27), 12 + (i % 10), i) });
}
for (let i = 0; i < 10; i++) specs.push({ kind: 'watch', id: `zz${i}`, title: 'misc', ch: 'x', chId: 'UCx', t: kst(2026, 3, 1 + i, 9) });
writeFileSync(join(out, 'ok.zip'), zipOf({ [PATH + '시청 기록.html']: htmlItems(specs, 'ko') }));
writeFileSync(join(out, 'not_takeout.json'), '{"a":1}');
const searches = [0, 1, 2].map((i) => ({ kind: 'search', q: `q${i}`, t: kst(2026, 3, 1 + i, 9) }));
writeFileSync(join(out, 'no_watch.json'), jsonItems(searches));

// Many items, built in chunks of 1000 so only the final entry is one big string.
const parts = [];
const chunk = 1000;
for (let n = 0; n < big; n += chunk) {
  const rows = [];
  for (let k = 0; k < Math.min(chunk, big - n); k++) {
    const i = n + k, v = pool[i % pool.length];
    rows.push({ kind: 'watch', id: i % 3 ? v.id : `big${i}`, title: v.title, ch: 'RESCENE', chId: cat.chans[0], t: kst(2026, 1, 1, 0, 0, 0) + i * 90000 });
  }
  const h = htmlItems(rows, 'ko');
  parts.push(h.slice(h.indexOf('<div class="mdl-grid">') + 22, h.lastIndexOf('</div></body>')));
}
const html = `<html><head><meta charset="utf-8"><title>내 활동</title></head><body><div class="mdl-grid">${parts.join('')}</div></body></html>`;
writeFileSync(join(out, 'big.zip'), zipOf({ [PATH + '시청 기록.html']: html }));
console.log('fixtures ok');
