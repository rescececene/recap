// Writes a fake Takeout zip for smoke checks. Usage: node tools/make_fixture_zip.mjs <out.zip>
import { readFileSync, writeFileSync } from 'node:fs';
import { loadCatalog } from '../src/catalog.js';
import { kst, jsonItems, zipOf } from '../tests/fixtures/make.mjs';

const cat = loadCatalog(JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8')));
const pool = cat.videos.filter((v) => v.official && v.kind !== 'short').sort((a, b) => b.views - a.views).slice(0, 30);
const specs = [];
for (let i = 0; i < 40; i++) {
  const v = pool[i % 12];
  specs.push({ kind: 'watch', id: v.id, title: v.title, ch: 'RESCENE', chId: cat.chans[0], t: kst(2026, 1 + (i % 11), 1 + (i % 27), 12 + (i % 10), i) });
}
for (let i = 0; i < 10; i++) specs.push({ kind: 'watch', id: `zz${i}`, title: 'misc', ch: 'x', chId: 'UCx', t: kst(2026, 3, 1 + i, 9) });
writeFileSync(process.argv[2], zipOf({ 'Takeout/YouTube 및 YouTube Music/history/watch-history.json': jsonItems(specs) }));
