// Fake Google Takeout YouTube history builders (format verified against a real ko Takeout, Task 11a).
// Extra kinds: 'urlonly' (video gone: the link text is the URL, no channel), 'tool' (Shorts 제작 도구 사용함),
// 'post' (community post view). Any spec may carry `product` (the "클릭한 제품:" ad-click lines).
import { zipSync, strToU8 } from '../../vendor/fflate.js';

const KST_MS = 9 * 3600e3;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n) => String(n).padStart(2, '0');

/** ms UTC of the given KST wall time. */
export function kst(y, mo, d, h = 0, mi = 0, s = 0) {
  return Date.UTC(y, mo - 1, d, h, mi, s) - KST_MS;
}

const isMusic = (x) => x.music === true || x.music === 'music';
const watchUrl = (x) => `https://${isMusic(x) ? 'music' : 'www'}.youtube.com/watch?v=${x.id}`;
const searchUrl = (x) => `https://${isMusic(x) ? 'music' : 'www'}.youtube.com/results?search_query=${encodeURIComponent(x.q ?? '').replace(/%20/g, '+')}`;
const chanUrl = (x) => `https://www.youtube.com/channel/${x.chId}`;
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#39;').replace(/"/g, '&quot;');

export function jsonItems(specs) {
  const items = specs.map((x) => {
    const search = x.kind === 'search';
    const o = { header: isMusic(x) ? 'YouTube Music' : 'YouTube' };
    if (search) {
      o.title = `Searched for ${x.q ?? ''}`;
      o.titleUrl = searchUrl(x);
    } else if (x.kind === 'removed') {
      o.title = 'Watched a video that has been removed';
    } else if (x.kind === 'tool') {
      o.title = 'Used Shorts creation tools';
    } else if (x.kind === 'post') {
      o.title = `Viewed ${x.id}`;
      o.titleUrl = `https://www.youtube.com/post/${x.id}`;
    } else if (x.kind === 'urlonly') {
      o.title = `Watched ${watchUrl(x)}`;
      o.titleUrl = watchUrl(x);
    } else {
      o.title = `Watched ${x.title ?? ''}`;
      o.titleUrl = watchUrl(x);
      if (x.ch) {
        o.subtitles = [x.chId ? { name: x.ch, url: chanUrl(x) } : { name: x.ch }];
      }
    }
    o.time = new Date(x.t).toISOString();
    o.products = ['YouTube'];
    if (x.kind === 'ad') o.details = [{ name: 'From Google Ads' }];
    o.activityControls = [search ? 'YouTube search history' : 'YouTube watch history'];
    return o;
  });
  // Takeout escapes these characters inside strings (e.g. "=" for "=").
  return JSON.stringify(items, null, 2).replace(/[=&<>']/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

function dateText(t, lang, nnbsp) {
  const d = new Date(t + KST_MS);
  const Y = d.getUTCFullYear(), M = d.getUTCMonth(), D = d.getUTCDate();
  const H = d.getUTCHours(), mi = p2(d.getUTCMinutes()), s = p2(d.getUTCSeconds());
  const h12 = H % 12 === 0 ? 12 : H % 12;
  if (lang === 'ko') return `${Y}. ${M + 1}. ${D}. ${H < 12 ? '오전' : '오후'} ${h12}:${mi}:${s} KST`;
  return `${MONTHS[M]} ${D}, ${Y}, ${h12}:${mi}:${s}${nnbsp ? ' ' : ' '}${H < 12 ? 'AM' : 'PM'} KST`;
}

const T = {
  ko: { products: '제품:', details: '세부정보:', ad: 'Google 광고에서', removed: '삭제된 동영상을 시청했습니다.' },
  en: { products: 'Products:', details: 'Details:', ad: 'From Google Ads', removed: 'Watched a video that has been removed' },
};

function htmlItem(x, lang, nnbsp) {
  const tr = T[lang];
  const a = (href, text) => `<a href="${href}">${escHtml(text)}</a>`;
  let main;
  if (x.kind === 'search') {
    main = lang === 'ko' ? `${a(searchUrl(x), x.q ?? '')}&nbsp;을(를) 검색했습니다.` : `Searched for&nbsp;${a(searchUrl(x), x.q ?? '')}`;
  } else if (x.kind === 'removed') {
    main = tr.removed;
  } else if (x.kind === 'tool') {
    main = 'Shorts 제작 도구 사용함';
  } else if (x.kind === 'post') {
    main = `${a(`https://www.youtube.com/post/${x.id}`, x.title ?? x.id)} 목록을 확인함`;
  } else if (x.kind === 'urlonly') {
    main = lang === 'ko' ? `${a(watchUrl(x), watchUrl(x))} 을(를) 시청했습니다.` : `Watched&nbsp;${a(watchUrl(x), watchUrl(x))}`;
  } else {
    main = lang === 'ko' ? `${a(watchUrl(x), x.title ?? '')}&nbsp;을(를) 시청했습니다.` : `Watched&nbsp;${a(watchUrl(x), x.title ?? '')}`;
  }
  let cell = main + '<br>';
  if (x.ch && x.kind !== 'search' && x.kind !== 'removed' && x.kind !== 'urlonly' && x.kind !== 'tool') {
    cell += (x.chId ? a(chanUrl(x), x.ch) : escHtml(x.ch)) + '<br>';
  }
  if (x.product) cell += `${lang === 'ko' ? '클릭한 제품:' : 'Clicked product:'}<br>• ${escHtml(x.product)}<br>`;
  cell += dateText(x.t, lang, nnbsp);
  const header = isMusic(x) ? 'YouTube Music' : 'YouTube';
  let caption = `<b>${tr.products}</b><br>&emsp;YouTube<br>`;
  if (lang === 'ko') caption += '<b>이 활동이 기록된 이유</b><br>&emsp;다음 설정이 켜져 있었으므로 이 활동이 내 Google 계정에 저장되었습니다.&nbsp;YouTube 시청 기록.&nbsp;<a href="https://myaccount.google.com/activitycontrols">여기</a>에서 이 설정을 제어할 수 있습니다.';
  if (x.kind === 'ad') caption += `<b>${tr.details}</b><br>&emsp;${tr.ad}<br>`;
  return `<div class="outer-cell mdl-cell mdl-cell--12-col mdl-shadow--2dp"><div class="mdl-grid"><div class="header-cell mdl-cell mdl-cell--12-col"><p class="mdl-typography--title">${header}<br></p></div><div class="content-cell mdl-cell mdl-cell--6-col mdl-typography--body-1">${cell}</div><div class="content-cell mdl-cell mdl-cell--6-col mdl-typography--body-1 mdl-typography--text-right"></div><div class="content-cell mdl-cell mdl-cell--12-col mdl-typography--caption">${caption}</div></div></div>`;
}

export function htmlItems(specs, lang, opts = {}) {
  const body = specs.map((x) => htmlItem(x, lang, !!opts.nnbsp)).join('');
  return `<html><head><meta charset="utf-8"><title>${lang === 'ko' ? '내 활동' : 'My Activity'}</title></head><body><div class="mdl-grid">${body}</div></body></html>`;
}

export function zipOf(files) {
  const data = {};
  for (const [k, v] of Object.entries(files)) data[k] = typeof v === 'string' ? strToU8(v) : v;
  return zipSync(data);
}
