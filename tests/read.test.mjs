import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kst, jsonItems, htmlItems, zipOf } from './fixtures/make.mjs';
import { readTakeout, ReadError } from '../src/takeout/read.js';

const W = (i, extra = {}) => ({ kind: 'watch', t: kst(2026, 1, 1, 0, 0, 0) + i * 1000, id: String(i).padStart(11, 'v'), title: `영상 ${i}`, ch: 'Chan', chId: 'UCaaaaaaaaaaaaaaaaaaaaaa', ...extra });
const S = (i) => ({ kind: 'search', t: kst(2026, 2, 1) + i * 1000, q: `검색 ${i}` });
const specs = [W(0), W(1), W(2, { music: true }), S(0), S(1)];
const blob = (u) => new Blob([u]);
const zipBlob = (files) => blob(zipOf(files));
const P = 'Takeout/YouTube 및 YouTube Music/내역/';

test('zip ko html watch+search', async () => {
  const r = await readTakeout([zipBlob({ [P + '시청 기록.html']: htmlItems(specs, 'ko'), 'Takeout/other.txt': 'x' })]);
  assert.equal(r.watches.length, 3);
  assert.equal(r.searches.length, 2);
  assert.equal(r.watches[2].music, true);
  assert.ok(r.watches[0].t <= r.watches[1].t);
});
test('plain json input', async () => {
  const r = await readTakeout([new Blob([jsonItems(specs)], { type: 'application/json' })]);
  assert.equal(r.watches.length, 3); assert.equal(r.searches.length, 2);
});
test('plain html input', async () => {
  const r = await readTakeout([new Blob([htmlItems(specs, 'en')])]);
  assert.equal(r.watches.length, 3); assert.equal(r.searches.length, 2);
});
test('same zip twice -> no duplicates', async () => {
  const z = zipBlob({ [P + 'a.json']: jsonItems(specs) });
  const r = await readTakeout([z, z]);
  assert.equal(r.watches.length, 3); assert.equal(r.searches.length, 2);
});
test('zip without youtube path -> NOT_TAKEOUT', async () => {
  await assert.rejects(readTakeout([zipBlob({ 'Takeout/Maps/a.json': jsonItems(specs) })]), (e) => e instanceof ReadError && e.code === 'NOT_TAKEOUT');
});
test('search only -> NO_WATCH', async () => {
  await assert.rejects(readTakeout([new Blob([jsonItems([S(0), S(1)])])]), (e) => e.code === 'NO_WATCH');
});
test('30% bad dates -> BAD_DATES', async () => {
  const html = htmlItems(Array.from({ length: 10 }, (_, i) => W(i)), 'ko')
    .replace(/2026\. 1\. 1\. 오전 12:00:0[0-2] KST/g, '2026. 1. 1. 오전 12:00:00 XYZ');
  await assert.rejects(readTakeout([new Blob([html])]), (e) => e.code === 'BAD_DATES');
});
test('all dates bad -> BAD_DATES (not NOT_TAKEOUT)', async () => {
  const html = htmlItems(Array.from({ length: 5 }, (_, i) => W(i)), 'ko').replace(/\d{4}\. \d+\. \d+\. 오[전후] \d+:\d+:\d+ KST/g, '2026. 1. 1. 오전 12:00:00 XYZ');
  await assert.rejects(readTakeout([new Blob([html])]), (e) => e.code === 'BAD_DATES');
});
test('progress monotonic, last done === total', async () => {
  const z = zipBlob({ [P + 'a.html']: htmlItems(Array.from({ length: 3000 }, (_, i) => W(i)), 'ko') });
  const calls = [];
  await readTakeout([z, new Blob([jsonItems(specs)])], (d, t) => calls.push([d, t]));
  assert.ok(calls.length > 1);
  for (let i = 1; i < calls.length; i++) assert.ok(calls[i][0] >= calls[i - 1][0]);
  const last = calls.at(-1);
  assert.equal(last[0], last[1]);
  assert.equal(last[1], z.size + new Blob([jsonItems(specs)]).size);
});
test('5 MB mp4 skipped fast, result unchanged', async () => {
  const mp4 = new Uint8Array(5 * 1024 * 1024); for (let i = 0; i < mp4.length; i += 7) mp4[i] = (i * 31) & 255;
  const base = await readTakeout([zipBlob({ [P + 'a.json']: jsonItems(specs) })]);
  const t0 = Date.now();
  const r = await readTakeout([zipBlob({ [P + 'a.json']: jsonItems(specs), 'Takeout/YouTube/videos/a.mp4': mp4 })]);
  assert.ok(Date.now() - t0 < 1000);
  assert.deepEqual(r.watches, base.watches); assert.deepEqual(r.searches, base.searches);
});
test('perf: 200k-item ko html zip < 15 s', async () => {
  const n = 200000, parts = [];
  for (let k = 0; k < n; k += 10000) parts.push(htmlItems(Array.from({ length: 10000 }, (_, i) => W(k + i)), 'ko'));
  const html = parts.join('');
  const z = zipBlob({ [P + '시청 기록.html']: html });
  const t0 = Date.now();
  const r = await readTakeout([z]);
  const ms = Date.now() - t0;
  console.log('perf ms', ms, 'zip MB', (z.size / 1e6).toFixed(1));
  assert.equal(r.watches.length, n);
  assert.ok(ms < 15000, `took ${ms}`);
});
