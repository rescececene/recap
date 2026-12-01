// Incremental Takeout item parsers (JSON array / HTML outer-cells) and normalisation.
import { parseTakeoutDate } from './dates.js?v=20261202g';

/** Emits each top-level array element (object) via JSON.parse; accepts arbitrary chunks. */
export function createJsonItemParser(onItem) {
  let depth = 0, inStr = false, esc = false, cur = null;
  return {
    push(text) {
      let from = 0;
      for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        if (inStr) {
          if (esc) esc = false;
          else if (c === 92) esc = true;
          else if (c === 34) inStr = false;
          continue;
        }
        if (c === 34) inStr = true;
        else if (c === 123 || c === 91) { // { [
          if (depth === 1 && c === 123) { cur = ''; from = i; }
          depth++;
        } else if (c === 125 || c === 93) { // } ]
          depth--;
          if (depth === 1 && c === 125 && cur !== null) {
            cur += text.slice(from, i + 1);
            const s = cur; cur = null;
            onItem(JSON.parse(s));
          }
        }
      }
      if (cur !== null) cur += text.slice(from);
    },
    end() { cur = null; },
  };
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', emsp: ' ', ensp: ' ', thinsp: ' ' };
export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(n); } catch { return m; }
    }
    const r = ENT[e.toLowerCase()];
    return r === undefined ? m : r;
  });
}
const stripTags = (h) => decodeEntities(h.replace(/<[^>]*>/g, ''));

const MARK = '<div class="outer-cell';

function parseCell(cell) {
  const hm = /<div class="header-cell[^"]*">([\s\S]*?)<\/div>/.exec(cell);
  const header = hm ? stripTags(hm[1]).trim() : '';
  const contents = [...cell.matchAll(/<div class="content-cell([^"]*)">([\s\S]*?)<\/div>/g)];
  const mainM = contents.find((m) => !/caption/.test(m[1])) || null;
  const capM = contents.find((m) => /caption/.test(m[1])) || null;
  const mainHtml = mainM ? mainM[2] : '';
  const links = [...mainHtml.matchAll(/<a\s[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)]
    .map((m) => ({ href: decodeEntities(m[1]), text: stripTags(m[2]) }));
  const lines = mainHtml.split(/<br\s*\/?>/i).map((x) => stripTags(x).trim()).filter(Boolean);
  let dateText = '';
  for (const ln of lines) if (parseTakeoutDate(ln) !== null) dateText = ln;
  return { header, links, dateText, caption: capM ? stripTags(capM[2].replace(/<br\s*\/?>/gi, '\n')) : '', lines };
}

/** Splits on outer-cell divs; accepts arbitrary chunks. */
export function createHtmlItemParser(onItem) {
  let buf = '';
  return {
    push(chunk) {
      buf += chunk;
      for (;;) {
        const i = buf.indexOf(MARK);
        if (i < 0) { buf = buf.slice(Math.max(0, buf.length - MARK.length + 1)); return; }
        const j = buf.indexOf(MARK, i + MARK.length);
        if (j < 0) { buf = buf.slice(i); return; }
        const cell = buf.slice(i, j);
        buf = buf.slice(j);
        onItem(parseCell(cell));
      }
    },
    end() {
      const i = buf.indexOf(MARK);
      const cell = i >= 0 ? buf.slice(i) : '';
      buf = '';
      if (cell) onItem(parseCell(cell));
    },
  };
}

const AD = /Google Ads|Google 광고/;
const WATCH = /[?&]v=([\w-]{11})/;
const SEARCH = /[?&]search_query=([^&#]*)/;
const CHAN = /\/channel\/([\w-]+)/;

function decodeQuery(s) {
  const t = s.replace(/\+/g, ' ');
  try { return decodeURIComponent(t); } catch { return t; }
}

/** A private copy of a short string. Regex captures, slice() and no-op replace() return substrings that share the decoded 1 MiB text
 * chunk they came from, so a kept title would keep the whole chunk (the entire HTML file, in the end) alive. (' ' + s).slice(1) flattens into a new buffer. */
const own = (s) => (s ? (` ${s}`).slice(1) : s);

export function toActivity(item, fmt) {
  let links, header, t, adText, titleText = '', lines = [], jsonCh = null;
  if (fmt === 'json') {
    header = item.header || '';
    adText = JSON.stringify(item.details || '') + (item.description || '');
    const subs = item.subtitles || [];
    links = [];
    if (item.titleUrl) links.push({ href: item.titleUrl, text: '' });
    if (subs[0]) jsonCh = { name: subs[0].name || '', url: subs[0].url || '' };
    titleText = String(item.title || '')
      .replace(/^Watched /, '').replace(/을\(를\) 시청했습니다\.$/, '').replace(/ 시청함$/, '').trim();
    t = item.time ? Date.parse(item.time) : NaN;
    if (Number.isNaN(t)) t = null;
  } else {
    header = item.header || '';
    adText = item.caption || '';
    links = item.links || [];
    lines = item.lines || [];
    t = item.dateText ? parseTakeoutDate(item.dateText) : null;
  }
  if (AD.test(adText)) return { skip: 'ad' };
  if (t === null) return { skip: 'date' };
  const music = /music/i.test(header) || (links[0] ? /music\.youtube\.com/.test(links[0].href) : false);

  const sIdx = links.findIndex((l) => SEARCH.test(l.href));
  const wIdx = links.findIndex((l) => /watch/.test(l.href) && WATCH.test(l.href));
  if (sIdx >= 0 && (wIdx < 0 || sIdx < wIdx)) {
    return { kind: 'search', t, q: own(decodeQuery(SEARCH.exec(links[sIdx].href)[1])) };
  }
  if (wIdx < 0) {
    // Real ko Takeout: deleted videos still carry a watch link (text = the URL), so 'removed' only
    // covers the old text-only wording; rows like "Shorts 제작 도구 사용함" are 'other'.
    const text = fmt === 'json' ? String(item.title || '') : lines.join(' ');
    if (links.length === 0 && /removed|삭제된/.test(text)) return { skip: 'removed' };
    return { skip: 'other' };
  }
  const id = WATCH.exec(links[wIdx].href)[1];
  let title, ch = null, chId = null;
  if (fmt === 'json') {
    title = titleText;
    if (jsonCh) { ch = jsonCh.name || null; const m = CHAN.exec(jsonCh.url); chId = m ? m[1] : null; }
  } else {
    title = links[wIdx].text;
    const cl = links.slice(wIdx + 1).find((l) => CHAN.test(l.href));
    if (cl) { ch = cl.text || null; chId = CHAN.exec(cl.href)[1]; }
    else {
      const di = lines.findIndex((x) => x === item.dateText);
      const prev = di > 0 ? lines[di - 1] : '';
      // "클릭한 제품:" / "• product" lines sit between the title and the date in real data: never a channel.
      if (prev && !prev.includes(title) && !/^[•·]|^(클릭한 제품|Clicked product)/.test(prev)) ch = prev;
    }
  }
  // A deleted/private video's link text is just its URL: no real title.
  if (/^https?:\/\//.test(title)) title = '';
  return { kind: 'watch', t, id: own(id), title: own(title), ch: own(ch), chId: own(chId), music };
}
