// Streams Takeout zips / plain json / html in 1 MiB slices; never holds a whole file as one string.
import { Unzip, UnzipInflate } from '../../vendor/fflate.js?v=20261202d';
import { createJsonItemParser, createHtmlItemParser, toActivity } from './items.js?v=20261202d';

const SLICE = 1024 * 1024;

export class ReadError extends Error {
  constructor(code, message) { super(message || code); this.name = 'ReadError'; this.code = code; }
}

/** Decodes text chunks and routes to the JSON or HTML parser by first non-space char. */
function createTextSink(handle) {
  const dec = new TextDecoder('utf-8', { stream: true });
  let parser = null, fmt = null, started = false;
  const feed = (text) => {
    if (!parser) {
      if (!started) { text = text.replace(/^﻿/, ''); }
      const m = /\S/.exec(text);
      if (!m) return;
      started = true;
      fmt = text[m.index] === '[' ? 'json' : 'html';
      parser = (fmt === 'json' ? createJsonItemParser : createHtmlItemParser)((raw) => handle(raw, fmt));
    }
    parser.push(text);
  };
  return {
    push(u8) { feed(dec.decode(u8, { stream: true })); },
    end() { feed(dec.decode()); if (parser) parser.end(); },
  };
}

const wanted = (name) => /\.(json|html)$/i.test(name) && /youtube/i.test(name);

export async function readTakeout(inputs, onProgress) {
  const total = inputs.reduce((s, b) => s + b.size, 0);
  let done = 0;
  const report = () => { if (onProgress) onProgress(done, total); };
  const watches = new Map(), searches = new Map();
  const skipped = { ad: 0, removed: 0, date: 0, other: 0 };
  let items = 0;

  const handle = (raw, fmt) => {
    items++;
    const a = toActivity(raw, fmt);
    if (a.skip) { skipped[a.skip]++; return; }
    if (a.kind === 'watch') { const k = `${a.t}|${a.id}`; if (!watches.has(k)) watches.set(k, a); }
    else { const k = `${a.t}|${a.q}`; if (!searches.has(k)) searches.set(k, a); }
  };

  report();
  for (const blob of inputs) {
    const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
    const isZip = head[0] === 0x50 && head[1] === 0x4b;
    let unzip = null;
    let err = null;
    if (isZip) {
      unzip = new Unzip((file) => {
        if (!wanted(file.name)) return; // never started -> never inflated
        const sink = createTextSink(handle);
        file.ondata = (e, chunk, final) => {
          if (e) { err = err || e; return; }
          try { sink.push(chunk); if (final) sink.end(); } catch (x) { err = err || x; }
        };
        file.start();
      });
      unzip.register(UnzipInflate);
    }
    const sink = isZip ? null : createTextSink(handle);
    const base = done;
    for (let off = 0; off < blob.size; off += SLICE) {
      const u8 = new Uint8Array(await blob.slice(off, off + SLICE).arrayBuffer());
      const last = off + SLICE >= blob.size;
      if (isZip) unzip.push(u8, last); else sink.push(u8);
      if (err) throw new ReadError('NOT_TAKEOUT', String(err.message || err));
      done = base + Math.min(off + SLICE, blob.size);
      report();
    }
    if (sink) sink.end();
    done = base + blob.size;
  }
  report();

  const w = [...watches.values()].sort((a, b) => a.t - b.t);
  const s = [...searches.values()].sort((a, b) => a.t - b.t);
  if (items > 0 && skipped.date / items > 0.2) throw new ReadError('BAD_DATES', 'too many unreadable dates');
  if (!w.length && !s.length) throw new ReadError('NOT_TAKEOUT', 'no YouTube activity found');
  if (!w.length) throw new ReadError('NO_WATCH', 'search history only');
  return { watches: w, searches: s, skipped, items };
}
