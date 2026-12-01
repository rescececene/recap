import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kst, jsonItems, htmlItems } from './fixtures/make.mjs';
import { createJsonItemParser, createHtmlItemParser, toActivity } from '../src/takeout/items.js';

const specs = [
  { kind: 'watch', t: kst(2026, 11, 30, 23, 42, 5), id: 'abcdefghijk', title: 'Hello & <World> \'x\' "y"', ch: 'Chan A', chId: 'UCaaaaaaaaaaaaaaaaaaaaaa' },
  { kind: 'watch', t: kst(2026, 1, 1, 0, 5, 0), id: 'ZZZZZZZZZZZ', title: '직캠 } { \ 끝', ch: 'Chan B', chId: 'UCbbbbbbbbbbbbbbbbbbbbbb', music: true },
  { kind: 'watch', t: kst(2026, 6, 1, 12, 0, 0), id: '12345678901', title: 'No channel link', ch: 'Plain' },
  { kind: 'search', t: kst(2026, 5, 5, 5, 5, 5), q: '리센느 직캠' },
  { kind: 'removed', t: kst(2026, 5, 6, 5, 5, 5) },
  { kind: 'ad', t: kst(2026, 5, 7, 5, 5, 5), id: 'adadadadad1', title: 'Ad', ch: 'Brand', chId: 'UCcccccccccccccccccccccc' },
];

const runJson = (text, n = Infinity) => {
  const out = []; const p = createJsonItemParser((o) => out.push(o));
  for (let i = 0; i < text.length; i += n) p.push(text.slice(i, i + n));
  p.end(); return out.map((o) => toActivity(o, 'json'));
};
const runHtml = (text, n = Infinity) => {
  const out = []; const p = createHtmlItemParser((o) => out.push(o));
  for (let i = 0; i < text.length; i += n) p.push(text.slice(i, i + n));
  p.end(); return out.map((o) => toActivity(o, 'html'));
};

test('json, html ko, html en all agree', () => {
  const j = runJson(jsonItems(specs));
  assert.equal(j.length, specs.length);
  assert.deepEqual(j[0], { kind: 'watch', t: specs[0].t, id: 'abcdefghijk', title: 'Hello & <World> \'x\' "y"', ch: 'Chan A', chId: 'UCaaaaaaaaaaaaaaaaaaaaaa', music: false });
  assert.equal(j[1].music, true);
  assert.equal(j[1].title, '직캠 } { \ 끝');
  assert.deepEqual(j[3], { kind: 'search', t: specs[3].t, q: '리센느 직캠' });
  assert.deepEqual(j[4], { skip: 'removed' });
  assert.deepEqual(j[5], { skip: 'ad' });
  assert.deepEqual(runHtml(htmlItems(specs, 'ko')), j);
  assert.deepEqual(runHtml(htmlItems(specs, 'en', { nnbsp: true })), j);
  assert.deepEqual(runHtml(htmlItems(specs, 'en')), j);
});

test('chunking does not matter', () => {
  const js = jsonItems(specs), ko = htmlItems(specs, 'ko');
  const jr = runJson(js), hr = runHtml(ko);
  for (const n of [1, 7, 1000]) {
    assert.deepEqual(runJson(js, n), jr);
    assert.deepEqual(runHtml(ko, n), hr);
  }
});

test('json scanner survives braces and escaped quotes in strings', () => {
  const out = [];
  const p = createJsonItemParser((o) => out.push(o));
  p.push('[{"title": "a } { \\" b"},\n {"x":[1,{"y":"]"}]}]');
  p.end();
  assert.deepEqual(out, [{ title: 'a } { " b' }, { x: [1, { y: ']' }] }]);
});

test('bad date skips', () => {
  assert.deepEqual(toActivity({ title: 'Watched x', titleUrl: 'https://www.youtube.com/watch?v=abcdefghijk', time: 'nope' }, 'json'), { skip: 'date' });
});

const real = [
  { kind: 'watch', t: kst(2026, 11, 21, 14, 18, 33), id: 'abcdefghijk', title: '영상', ch: '채널', chId: 'UCaaaaaaaaaaaaaaaaaaaaaa', product: 'RESCENE 리센느 굿즈 사진 지갑' },
  { kind: 'urlonly', t: kst(2026, 11, 29, 21, 26, 15), id: 'hYLSRw6Owdg' },
  { kind: 'urlonly', t: kst(2026, 10, 7, 23, 56, 52), id: 'hTzrA3TG6NM', product: 'RESCENE 리센느 굿즈 소형 카드 사진 지갑' },
  { kind: 'tool', t: kst(2026, 11, 14, 1, 59, 35) },
  { kind: 'post', t: kst(2026, 11, 29, 15, 12, 58), id: 'UgkxVKRKYiyL34lat6MHq6f7g2yo6bpMikUe', title: '글' },
];
test('real ko format: product lines, URL-only titles, tool/post rows', () => {
  const h = runHtml(htmlItems(real, 'ko'));
  assert.deepEqual(h[0], { kind: 'watch', t: real[0].t, id: 'abcdefghijk', title: '영상', ch: '채널', chId: 'UCaaaaaaaaaaaaaaaaaaaaaa', music: false });
  assert.deepEqual(h[1], { kind: 'watch', t: real[1].t, id: 'hYLSRw6Owdg', title: '', ch: null, chId: null, music: false });
  assert.deepEqual(h[2], { kind: 'watch', t: real[2].t, id: 'hTzrA3TG6NM', title: '', ch: null, chId: null, music: false });
  assert.deepEqual(h[3], { skip: 'other' });
  assert.deepEqual(h[4], { skip: 'other' });
  assert.deepEqual(runJson(jsonItems(real)), h);
});
test('product line is never taken as a channel name', () => {
  const [a] = runHtml(htmlItems([{ kind: 'watch', t: kst(2026, 1, 1), id: 'abcdefghijk', title: '제목', product: 'RESCENE 굿즈' }], 'ko'));
  assert.equal(a.ch, null);
});
