// Page controller: screens, worker, drawing, save/share, 도장깨기.
import { loadCatalog } from './src/catalog.js?v=20261202f';
import { composeImages } from './src/render/compose.js?v=20261202f';
import { loadAssets } from './src/render/assets.js?v=20261202f';
import { buildSections } from './src/render/sections.js?v=20261202f';

const VERSION = '20261202f';
const $ = (id) => document.getElementById(id);
const ERR = {
  NOT_TAKEOUT: '유튜브 기록 파일이 아니에요. 테이크아웃에서 받은 zip을 그대로 넣어 주세요.',
  NO_WATCH: "검색 기록만 들어 있어요. '시청 기록'이 든 파일이나 zip 전체를 넣어 주세요.",
  BAD_DATES: '날짜를 못 읽었어요. 테이크아웃에서 형식을 JSON으로 바꿔 다시 받아 주세요.',
  OTHER: '파일을 읽다가 멈췄어요. 다시 한 번 넣어 주세요.',
  DATA: '페이지 데이터를 못 불러왔어요. 새로고침해 주세요.',
};

const S = {
  catJson: null, cat: null, events: [], eras: [], story: [], assets: null,
  stats: { all: null, y2026: null }, period: '2026', example: false,
  cache: new Map(), url: null, urls: [], parts: [], bytes: null, renderId: 0, todoShown: 0, todoStats: null, todoKey: null, maxFrac: 0, busy: false, shown: { period: '2026' },
};
window.__recap = { lastStats: null, lastBytes: null, ready: null };

// ---- screens
function show(name, keepScroll) {
  for (const el of document.querySelectorAll('.screen')) el.hidden = el.id !== `s-${name}`;
  if (!keepScroll) window.scrollTo(0, 0);
}
document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => { rearm(); show(b.dataset.go); }));
$('go-guide').onclick = () => show('guide');
$('go-file').onclick = () => show('file');
$('go-file0').onclick = () => show('file');
$('cancel').onclick = () => { if (S.worker) { S.worker.terminate(); S.worker = null; } S.renderId++; rearm(); show('file'); };
$('expand').onclick = () => $('imgbox').classList.add('open');
$('again').onclick = () => { resetResult(); rearm(); show('file'); };

// ---- in-app browser banner
function inAppBanner() {
  const ua = navigator.userAgent;
  const kakao = /KAKAOTALK/i.test(ua);
  if (!(kakao || /NAVER\(inapp|NAVER/i.test(ua) || /Instagram/i.test(ua) || /FBAN|FBAV/.test(ua) || /\bLine\//i.test(ua) || /dcinside/i.test(ua))) return;
  const box = $('inapp');
  const url = location.href;
  const android = /Android/i.test(ua), ios = /iPhone|iPad|iPod/i.test(ua);
  box.innerHTML = '<b>앱 안 브라우저에서는 파일 넣기가 안 될 수 있어요</b>';
  const p = document.createElement('div');
  box.append(p);
  const mk = (text, fn, href) => {
    const a = document.createElement(href ? 'a' : 'button');
    a.className = 'btn'; a.textContent = text;
    if (href) a.href = href; else a.type = 'button';
    if (fn) a.onclick = fn;
    box.append(a);
  };
  if (kakao) {
    mk('기본 브라우저로 열기', null, 'kakaotalk://web/openExternal?url=' + encodeURIComponent(url));
  } else if (android) {
    const u = new URL(url);
    mk('Chrome으로 열기', null, `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;end`);
  } else {
    p.textContent = ios ? '오른쪽 위 ⋯ 를 누르고 \'Safari로 열기\'를 눌러 주세요.' : '다른 브라우저에서 열어 주세요.';
    mk('주소 복사', async (e) => {
      try { await navigator.clipboard.writeText(url); e.target.textContent = '복사했어요'; } catch { e.target.textContent = '길게 눌러 복사해 주세요'; }
    });
  }
  box.hidden = false;
}
inAppBanner();

// ---- data prefetch (same-origin static files only)
async function getJson(p) { const r = await fetch(`${p}?v=${VERSION}`); if (!r.ok) throw new Error(p); return r.json(); }
window.__recap.ready = (async () => {
  const [cat, events, eras, story] = await Promise.all([
    getJson('data/catalog.json'), getJson('data/events.json'), getJson('data/eras.json'), getJson('data/story.json'),
  ]);
  S.catJson = cat; S.cat = loadCatalog(cat); S.events = events; S.eras = eras; S.story = story;
  S.assets = await loadAssets('./');
  rearm(); // load the reader code now, so going offline later (or a bad signal) cannot break reading
})();
// Screen backgrounds and fonts: fetch them all now (same files for every visitor) so nothing is requested after a file is picked.
S.pics = [];
window.__recap.bgReady = window.__recap.ready.then(() => Promise.all([
  ...['hero', 'geoje', 'osaka', 'seoul'].map((n) => {
    const im = new Image(); S.pics.push(im);
    im.src = `img/bg_${n}.webp?v=${VERSION}`;
    return im.decode().catch(() => {});
  }),
  ...(S.cat?.sprite?.files ?? []).map((f) => { // 도장깨기 thumbnail sheets
    const im = new Image(); S.pics.push(im);
    im.src = `data/${f}?v=${VERSION}`;
    return im.decode().catch(() => {});
  }),
  ...[...document.fonts].map((f) => f.load().catch(() => {})),
])).catch(() => {}).then(() => { window.__recap.bgDone = true; });
window.__recap.ready.catch(() => {});

// ---- file -> worker
function spareWorker() {
  try {
    const w = new Worker('./src/worker.js?v=20261202f', { type: 'module' });
    w.onerror = () => { if (S.spare === w) S.spare = null; w.terminate(); };
    w.onmessage = (e) => { if (e.data?.type === 'ready' && S.spare === w) window.__recap.workerReady = true; };
    S.spare = w;
  } catch { S.spare = null; }
}
const rearm = () => { if (!S.spare) spareWorker(); };
// A worker that finished (or reported an error) is idle and stateless: keep it as the spare, so no download is needed for the next file.
function recycle(w) {
  if (S.spare) { w.terminate(); return; }
  w.onerror = () => { if (S.spare === w) S.spare = null; w.terminate(); };
  if (S.worker === w) S.worker = null;
  w.onmessage = null; S.spare = w; window.__recap.workerReady = true;
}
function takeWorker() {
  const w = S.spare;
  S.spare = null;
  window.__recap.workerReady = false;
  if (w) { w.onerror = null; return w; }
  return new Worker('./src/worker.js?v=20261202f', { type: 'module' });
}
const fileErr = (code) => { const e = $('file-err'); e.textContent = ERR[code] ?? ERR.OTHER; e.hidden = false; };
$('file-in').addEventListener('change', async (ev) => {
  const files = [...ev.target.files];
  ev.target.value = '';
  if (!files.length) return;
  $('file-err').hidden = true;
  try { await window.__recap.ready; } catch { fileErr('DATA'); return; }
  start(files);
});

const fmtEta = (s) => (s < 5 ? '곧 끝나요' : s < 60 ? `남은 시간 약 ${Math.round(s / 5) * 5}초` : `남은 시간 약 ${Math.ceil(s / 60)}분`);
let t0 = 0;
const STEPS = ['기록 읽는 중', '영상 찾는 중', '길 그리는 중', '마무리하는 중'];
function progress(frac, step) {
  frac = S.maxFrac = Math.max(S.maxFrac, frac);
  const pct = Math.min(100, Math.round(frac * 100));
  const k = frac < 0.3 ? 0 : frac < 0.5 ? 1 : frac < 0.9 ? 2 : 3;
  $('work-pct').textContent = pct;
  $('bar-i').style.width = `${pct}%`;
  $('route').setAttribute('aria-valuenow', pct);
  $('work-step').textContent = STEPS[k];
  $('work-n').textContent = `${k + 1} / 4`;
  document.querySelectorAll('#s-work .ln u').forEach((u, n) => { u.className = n < k ? 'd' : n === k ? 'c' : ''; });
  document.querySelectorAll('#s-work .lb span').forEach((u, n) => { u.className = n < k ? 'on' : n === k ? 'cur' : ''; });
  const el = (Date.now() - t0) / 1000;
  $('work-eta').textContent = frac > 0.04 && el > 1.5 ? fmtEta(el / frac - el) : '남은 시간 계산 중';
}

function start(files) {
  show('work'); t0 = Date.now(); S.maxFrac = 0; progress(0, '파일을 읽고 있어요');
  const w = takeWorker();
  S.worker = w;
  w.onmessage = async (e) => {
    const m = e.data;
    if (m.type === 'progress') progress(0.5 * (m.total ? m.done / m.total : 1));
    else if (m.type === 'error') { recycle(w); show('file'); fileErr(m.code); }
    else if (m.type === 'done') {
      recycle(w);
      S.example = false; S.cache.clear(); S.stats = { all: m.all, y2026: m.y2026 };
      S.period = '2026'; S.todoKey = null;
      syncToggle();
      progress(0.5, '그림을 그리고 있어요');
      try { await render(true); } catch { resetResult(); show('file'); fileErr('OTHER'); }
    }
  };
  w.onerror = () => { w.terminate(); rearm(); show('file'); fileErr('OTHER'); };
  w.postMessage({ type: 'read', files, today: Date.now(), catalog: S.catJson, events: S.events, eras: S.eras, story: S.story });
}

// ---- drawing
const seedOf = (st) => { let h = 7; for (const c of `${st.first?.id ?? ''}|${st.resceneCount}|${st.ytCount}`) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
function curStats() { return S.period === '2026' ? S.stats.y2026 : S.stats.all; }

function setBusy(on) {
  S.busy = on;
  document.querySelectorAll('.toggle button').forEach((b) => { b.disabled = on; });
  $('busy').hidden = !on;
}

// Draws the current period. initial: throws on failure (caller shows the file screen).
// Re-render: on failure the previous image stays and a short message shows.
async function render(initial) {
  const id = ++S.renderId;
  const st = curStats();
  const key = `${S.example ? 'ex' : 'me'}|${S.period}`;
  $('res-err').hidden = true;
  try {
    let res = S.cache.get(key);
    if (!res) {
      if (!initial) { setBusy(true); $('busy-t').textContent = '그리는 중'; }
      const sections = buildSections(st, S.assets, { seed: seedOf(st), hideOthers: false });
      res = await composeImages(sections, {
        onProgress: ({ done, total, attempt }) => {
          const f = done / total;
          if (initial) progress(0.5 + 0.5 * f, attempt ? '크기를 맞춰 다시 그리고 있어요' : '그림을 그리고 있어요');
          else $('busy-t').textContent = `그리는 중 ${Math.round(f * 100)}%`;
        },
      });
      S.cache.set(key, res);
    }
    if (id !== S.renderId) return;
    const parts = res.parts;
    S.parts = parts; S.bytes = parts[0].bytes;
    window.__recap.lastParts = parts.map((p) => p.bytes); window.__recap.lastBytes = parts[0].bytes; window.__recap.lastStats = st;
    for (const u of S.urls) URL.revokeObjectURL(u);
    S.urls = parts.map((p) => URL.createObjectURL(new Blob([p.bytes], { type: p.mime })));
    S.url = S.urls[0];
    $('out').src = S.url;
    const more = $('more');
    more.replaceChildren(...S.urls.slice(1).map((u, i) => { const im = new Image(); im.alt = `결산 그림 ${i + 2}`; im.src = u; return im; }));
    $('expand').querySelector('span').textContent = `긴 그림 ${parts.length}장`;
    $('hint').textContent = parts.length > 1
      ? `저장이 안 되면 그림을 하나씩 길게 눌러 저장하세요. 갤에 글 쓸 때 ${parts.length}장을 1번부터 순서대로 올리면 돼요. 디시는 세로 1만 6천 픽셀이 넘는 그림을 줄여 버려서 나눠 두었어요.`
      : '저장이 안 되면 그림을 길게 눌러 저장하세요. 갤에 글 쓸 때 이 그림 한 장만 올리면 돼요.';
    $('over').hidden = !res.overLimit;
    setBusy(false);
    S.shown = { period: S.period };
    $('ex-note').hidden = !S.example;
    $('res-lead').textContent = lead(st);
    $('res-wm').innerHTML = S.period === '2026' ? '리센느 <b>·</b> 2026' : '리센느 <b>·</b> 입덕부터';
    $('imgbox').classList.remove('open');
    const tk = `${S.example}|${S.period}`;
    if (S.todoKey !== tk) { S.todoKey = tk; renderTodo(st); }
    const canShare = !!(navigator.canShare && navigator.canShare({ files: files() }));
    $('share').hidden = !canShare;
    if ($('s-result').hidden) show('result', true), window.scrollTo(0, 0);
  } catch (err) {
    setBusy(false);
    if (initial) throw err;
    if (id !== S.renderId) return;
    S.period = S.shown.period;
    syncToggle();
    const e = $('res-err'); e.textContent = '그림을 못 그렸어요. 다시 눌러 주세요.'; e.hidden = false;
  }
}

function lead(st) {
  const who = S.period === '2026' ? '올해' : '입덕부터 지금까지';
  return st.resceneCount ? `${who} 리센느 영상을 ${st.resceneCount.toLocaleString('ko-KR')}번 봤어요.` : `${who} 본 리센느 영상이 아직 없어요.`;
}

function resetResult() {
  S.renderId++;
  for (const u of S.urls) URL.revokeObjectURL(u);
  S.urls = []; S.parts = []; S.url = null; S.bytes = null; S.cache.clear(); S.todoKey = null; setBusy(false);
  $('out').removeAttribute('src'); $('more').replaceChildren();
}

function syncToggle() {
  document.querySelectorAll('.toggle button').forEach((b) => { const on = b.dataset.period === S.period; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
}
document.querySelectorAll('.toggle button').forEach((b) => b.addEventListener('click', () => {
  if (S.busy || S.period === b.dataset.period) return;
  S.period = b.dataset.period; syncToggle(); render(false);
}));

// ---- save / share
const fname = (i, n, ext) => {
  const d = new Date();
  return `리센느결산_${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}${n > 1 ? `_${i + 1}` : ''}.${ext}`;
};
const files = () => S.parts.map((p, i) => new File([p.bytes], fname(i, S.parts.length, p.ext), { type: p.mime }));
async function save() {
  if (!S.urls.length) return;
  for (let i = 0; i < S.urls.length; i++) {
    const a = document.createElement('a');
    a.href = S.urls[i]; a.download = fname(i, S.urls.length, S.parts[i].ext); document.body.append(a); a.click(); a.remove();
    if (i < S.urls.length - 1) await new Promise((r) => setTimeout(r, 700)); // browsers drop rapid back-to-back downloads
  }
}
$('save').onclick = save;
$('share').onclick = async () => {
  if (!S.parts.length) return;
  try { await navigator.share({ files: files(), title: "'26년 너튜브 결산(리센느편)" }); } catch (e) { if (e?.name !== 'AbortError') save(); }
};

// ---- 도장깨기
const SP = 0.625;
function renderTodo(st) {
  const box = $('todo');
  S.todoStats = st.todo;
  if (!st.todo) { box.hidden = true; return; }
  box.hidden = false;
  $('todo-lead').textContent = `아직 안 본 공식 영상 ${st.todo.total.toLocaleString('ko-KR')}개`;
  $('todo-list').replaceChildren();
  S.todoShown = 0;
  moreTodo();
}
function moreTodo() {
  const items = S.todoStats?.items ?? [];
  const sp = S.cat.sprite;
  const ul = $('todo-list');
  for (const it of items.slice(S.todoShown, S.todoShown + 20)) {
    const v = S.cat.byId.get(it.id);
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = `https://www.youtube.com/watch?v=${it.id}`; a.target = '_blank'; a.rel = 'noopener';
    const th = document.createElement('span'); th.className = 'th';
    if (sp && v && Number.isInteger(v.slot)) {
      const idx = v.slot % sp.per, f = Math.floor(v.slot / sp.per);
      const tw = sp.w * SP, thh = sp.h * SP;
      th.style.backgroundImage = `url(data/${sp.files[f]}?v=${VERSION})`;
      th.style.backgroundSize = `${sp.cols * tw}px auto`;
      th.style.backgroundPosition = `-${(idx % sp.cols) * tw}px -${Math.floor(idx / sp.cols) * thh}px`;
    }
    const tt = document.createElement('span'); tt.className = 'tt';
    const nm = document.createElement('span'); nm.textContent = it.title; tt.append(nm);
    const sm = document.createElement('small'); sm.textContent = `조회수 ${(it.views ?? 0).toLocaleString('ko-KR')}회`;
    tt.append(sm);
    a.append(th, tt); li.append(a); ul.append(li);
  }
  S.todoShown = Math.min(items.length, S.todoShown + 20);
  $('todo-more').hidden = S.todoShown >= items.length;
}
$('todo-more').onclick = moreTodo;

// ---- example
$('go-example').onclick = async () => {
  let ex;
  try {
    await window.__recap.ready;
    ex = await getJson('data/example.json');
  } catch { resetResult(); show('file'); fileErr('DATA'); return; }
  try {
    S.example = true; S.cache.clear();
    S.stats = { all: { ...ex, period: 'all' }, y2026: { ...ex, period: '2026' } };
    S.period = '2026'; S.todoKey = null; syncToggle();
    show('work'); t0 = Date.now(); S.maxFrac = 0; progress(0.5, '예시를 그리고 있어요');
    await render(true);
  } catch { resetResult(); show('file'); fileErr('OTHER'); } // drawing failed: not a data-loading problem
};
