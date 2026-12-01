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
