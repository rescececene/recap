// Safari before 16.4 cannot parse a regex lookbehind, and Array.prototype.at needs 15.4: one such token in a module
// that the page or the worker imports stops the whole module graph from loading on an iPhone 6s/7/SE or any iOS < 16.4.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : /\.m?js$/.test(e.name) ? [path.join(dir, e.name)] : []));
const files = [path.join(root, 'app.js'), ...walk(path.join(root, 'src'))];
const TOO_NEW = /\(\?<[=!]|\.at\(|\.findLast(Index)?\(|Object\.hasOwn\(|structuredClone\(|\.toSorted\(|\.toReversed\(/;

test('shipped JS has no lookbehind, .at(), findLast, Object.hasOwn, structuredClone, toSorted (Safari 15 must load it)', () => {
  assert.ok(files.length > 15, `found ${files.length} files`);
  const bad = [];
  for (const f of files) {
    fs.readFileSync(f, 'utf8').split(/\r?\n/).forEach((line, i) => {
      if (TOO_NEW.test(line)) bad.push(`${path.relative(root, f)}:${i + 1}: ${line.trim().slice(0, 100)}`);
    });
  }
  assert.deepEqual(bad, []);
});

test('the page markup has no em dash (copy rule; the landing screen once had one)', () => {
  assert.ok(!fs.readFileSync(path.join(root, 'index.html'), 'utf8').includes('—'));
});
