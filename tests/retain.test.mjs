// Memory regression (final review I1): a kept title / channel must not pin the decoded text chunk it was cut from.
// Regex captures and slice() return substrings that share their parent string, so without a private copy every stored
// watch would keep its whole 1 MiB chunk alive: the entire HTML Takeout (two bytes per character) stays in the worker
// until the stats are done, which kills the tab on a 2-3 GB iPhone. The heap after parsing must scale with the items, not the file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import v8 from 'node:v8';
import vm from 'node:vm';
import { kst, htmlItems } from './fixtures/make.mjs';
import { createHtmlItemParser, toActivity } from '../src/takeout/items.js';

v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc');
const heap = () => { gc(); gc(); return process.memoryUsage().heapUsed; };

test('HTML parsing: kept strings do not retain the decoded file', () => {
  const N = 6000;
  const PAD = '이 활동이 기록된 이유 다음 설정이 켜져 있었으므로 '.repeat(120); // ~3,000 Korean characters of caption per item: parsed, never kept
  const spec = (i) => ({ kind: 'watch', t: kst(2026, 3, 1 + (i % 28), 12, i % 60, i % 60), id: `v${String(i).padStart(10, '0')}`, title: `리센느 영상 ${i} 직캠`, ch: `채널 ${i % 50}`, chId: `UC${String(i % 50).padStart(22, '0')}` });
  const cell = (i) => htmlItems([spec(i)], 'ko').replace(/^.*?(<div class="outer-cell)/s, '$1').replace(/<\/div><\/body><\/html>$/, '').replace('</div></div></div>', `${PAD}</div></div></div>`);
  const kept = [];
  const parser = createHtmlItemParser((c) => { const a = toActivity(c, 'html'); if (a.kind === 'watch') kept.push(a); });
  const before = heap();
  let fileChars = 0;
  let chunk = '';
  for (let i = 0; i < N; i++) {
    chunk += cell(i);
    if (chunk.length >= 1 << 20) { fileChars += chunk.length; parser.push(chunk); chunk = ''; }
  }
  fileChars += chunk.length; parser.push(chunk); parser.end();
  assert.equal(kept.length, N);
  assert.equal(kept[5].title, '리센느 영상 5 직캠');
  const retained = heap() - before;
  const fileBytes = fileChars * 2; // two-byte strings
  assert.ok(fileBytes > 30e6, `test file too small to mean anything: ${fileBytes}`);
  assert.ok(retained < fileBytes * 0.25, `kept ${(retained / 1e6).toFixed(1)} MB of ${(fileBytes / 1e6).toFixed(0)} MB decoded text: strings still share their chunk`);
  assert.ok(kept.length === N); // keep `kept` alive until after the measurement
});
