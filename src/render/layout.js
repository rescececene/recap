// Where everything goes on the recap image (v4 'real map' design): which map panels, which labels and blocks,
// and at what height. Pure and deterministic: Stats + Assets (measure, places, story, video lookups) + seed in,
// a plan of positioned elements out (sections.js draws them). Nothing here reads the device clock.
import { lineFor, thatDayLine, songKo, num, fnv1a } from '../lines.js?v=20261202f';
import { chooseTitle } from '../title.js?v=20261202f';
import { W, font, baseline, textWidth, wrapText, wrapBalanced, ellipsize, routeXAt } from './draw.js?v=20261202f';

export const ATTRIBUTION = 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap';
export const DAY1000 = '2026-12-20';
export const SITE = 'rescececene.github.io/recap';

/**
 * Stand-in panels with the shape of data/maps/places.json (Task 9a), used when that file is missing:
 * same keys, dates, sizes and places; plain paper instead of a map; a simple road through the place.
 */
export const DEFAULT_PLACES = [
  { key: 'seoul', name: '서울 · 강북', from: '2024-03-26', to: '2025-09-30', w: 1000, h: 4700, place: { x: 380, y: 4050 }, route: [[500, 0], [500, 3000], [380, 4050], [500, 4700]] },
  { key: 'taipei', name: '타이베이', from: '2025-10-01', to: '2026-02-28', w: 1000, h: 4000, place: { x: 420, y: 430 }, route: [[500, 0], [420, 430], [500, 1400], [500, 4000]] },
  { key: 'geoje', name: '거제', from: '2026-03-01', to: '2026-06-30', w: 1000, h: 4000, place: { x: 430, y: 520 }, route: [[500, 0], [430, 520], [500, 1400], [500, 4000]] },
  { key: 'sangam', name: '서울 · 상암', from: '2026-07-01', to: '2026-10-02', w: 1000, h: 4000, place: { x: 400, y: 1050 }, route: [[500, 0], [400, 1050], [500, 1960], [500, 4000]] },
  { key: 'osaka', name: '오사카', from: '2026-10-03', to: '2026-10-25', w: 1000, h: 4000, place: { x: 500, y: 430 }, route: [[500, 0], [500, 4000]] },
  { key: 'gocheok', name: '서울 · 고척', from: '2026-10-26', to: '2026-12-20', w: 1000, h: 8110, place: { x: 140, y: 4060 }, route: [[500, 0], [500, 3120], [140, 4060], [500, 5160], [500, 8110]] },
];

/** The real place of each panel (texts from the approved v4 draft and data/story.json). */
export const VENUES = {
  seoul: { date: '2025-08-09', name: '성신여대 운정캠퍼스', sub: "대강당 · 첫 팬콘 'Project 326'", size: 54, ls: 2, fold: '첫 팬콘', foldAt: '서울' },
  taipei: { date: '2025-10-03', name: '타이베이', sub: 'MOONDOG · 첫 해외 팬콘', size: 84, ls: 14, fold: '타이베이' },
  geoje: { date: '2026-03-20', name: '거제', sub: '거제 야호', size: 92, ls: 26, fold: '거제 야호' },
  sangam: { date: '2026-07-25', name: 'MBC 상암', sub: '음악중심 · 첫 지상파 1위', size: 66, ls: 6, fold: '음중 1위', foldAt: '상암' },
  osaka: { date: '2026-10-04', name: '오사카', sub: '안원잘부', sub2: "'오사카에서 생긴 일'", size: 92, ls: 26, fold: '오사카' },
  gocheok: { date: '2026-11-07', name: '고척스카이돔', sub: 'KGMA', size: 66, ls: 6, fold: 'KGMA', foldAt: '고척' },
};
const COORD = {
  seoul: [127.0273277, 37.6314389], taipei: [121.5637, 25.0375], geoje: [128.6212633, 34.880481],
  sangam: [126.8905176, 37.5810603], osaka: [135.5014539, 34.6937569], gocheok: [126.8670731, 37.4981936],
};
const FROM_NAME = { seoul: '서울', taipei: '타이베이', geoje: '거제', sangam: '상암', osaka: '오사카', gocheok: '고척' };
const TO_NAME = { seoul: '서울 강북', taipei: '타이베이', geoje: '거제', sangam: '서울 상암', osaka: '오사카', gocheok: '서울 고척' };

// Short red handwriting next to each circled number, picked by seed. Plain gallery words, no claims beyond the record.
const SAYS = {
  start: ['여기서 시작', '첫 발', '출발 시각'],
  firstFancam: ['직캠 입문', '여기서 갈림', '첫 직캠'],
  firstSearch: ['직접 찾음', '검색 입문', '첫 검색'],
  ring: ['실화냐', '이게 맞냐', '또 봄'],
  peak: ['그날 폭주', '하루 최고', '이날 뭐임'],
  comeback: ['컴백 버프', '컴백 화력', '컴백 효과'],
  streak: ['개근', '안 빠짐', '매일 옴'],
  hiatus: ['어디 감', '잠수 탐', '실종 신고'],
  back: ['돌아옴', '복귀', '귀환'],
  binge: ['이게 맞냐', '논스톱', '안 끊김'],
  dawn: ['새벽반', '야행성', '올빼미'],
  member: ['최애 들킴', '빼박', '티 남'],
  fast: ['광속', '칼같음', '대기 탐'],
  slow: ['느긋함', '여유 만만', '천천히 옴'],
  ontime: ['정각 입장', '알람급', '시간 엄수'],
  live: ['실시간', '현장 출석'],
  completion: ['성실함 ㄷㄷ', '숙제 남음', '정주행 중'],
  song: ['수집가', '버전 수집', '또 이 노래'],
  lowest: ['찐이다', '발굴함', '어디서 찾음'],
  anniv: ['달력 봄', '기념일 챙김'],
  dayRepeat: ['하루에', '또 봄', '그날만'],
  now: ['성실함 ㄷㄷ', '아직 걷는 중', '현재 위치'],
  little: ['여기서 시작', '첫 발'],
  lapsed: ['올해는 이만큼', '올해 기록'],
  total: ['이게 맞냐', '실화냐', '많이도 봄'],
};

/* ---------- dates and words (KST) ---------- */
const DAY = 86400000;
const KST = 9 * 3600000;
const dn = (ymd) => Math.floor(Date.parse(`${ymd}T00:00:00Z`) / DAY);
const ds = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const addDays = (ymd, k) => ds(dn(ymd) + k);
const kd = (t) => ds(Math.floor((t + KST) / DAY));
const hm = (t) => { const d = new Date(t + KST); return [d.getUTCHours(), d.getUTCMinutes()]; };
const dot = (ymd) => ymd.replace(/-/g, '.');
const md = (ymd) => `${ymd.slice(5, 7)}.${ymd.slice(8, 10)}`;
const yy = (ymd) => `${ymd.slice(2, 4)}.${ymd.slice(5, 7)}.${ymd.slice(8, 10)}`;
const dateKo = (ymd) => `${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일`;
const partOfDay = (h) => (h < 5 ? '새벽' : h < 9 ? '아침' : h < 12 ? '오전' : h < 18 ? '오후' : h < 21 ? '저녁' : '밤');
const clock12 = (h, m) => `${h % 12 || 12}:${String(m).padStart(2, '0')}`;
const timeKo = (t) => { const [h, m] = hm(t); return `${partOfDay(h)} ${clock12(h, m)}`; };
const clockHM = (t) => { const [h, m] = hm(t); return clock12(h, m); };
const durKo = (sec) => {
  const s = Math.round(sec);
  if (s >= 3600) return `${Math.floor(s / 3600)}시간${Math.floor((s % 3600) / 60) ? ` ${Math.floor((s % 3600) / 60)}분` : ''}`;
  return s >= 60 ? `${Math.floor(s / 60)}분${s % 60 ? ` ${s % 60}초` : ''}` : `${s}초`;
};
const spanKo = (sec) => {
  const m = Math.max(1, Math.round(sec / 60));
  return m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}` : `${m}분`;
};
const dec = (x) => { const s = (Math.round(x * 10) / 10).toFixed(1); return s.endsWith('.0') ? s.slice(0, -2) : s; };
const pct = (x) => `${x > 0 && x < 0.01 ? (x * 100).toFixed(1) : Math.round(x * 100)}%`;
const N = (x) => num(x);
const two = (n) => String(n).padStart(2, '0');

/** A video title made short for a photo caption: brand prefix and 'Official' dropped, quotes straightened. */
export function shortTitle(title) {
  let t = String(title ?? '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  t = t.replace(/RESCENE\s*\(리센느\)\s*/gi, '').replace(/^\s*RESCENE\s+/i, '').replace(/\s*\|\s*$/, '');
  t = t.replace(/\bOfficial\s+(?=MV\b)/i, '');
  return t.replace(/\s{2,}/g, ' ').replace(/^[\s|·-]+|[\s|·-]+$/g, '').trim();
}
/** The song name in quotes inside a title ('Deja Vu'), or null. */
export const quoted = (title) => /'([^']{2,40})'/.exec(String(title ?? '').replace(/[‘’]/g, "'"))?.[1]?.trim() ?? null;
/** A story marker title as a map label: straight quotes, no trailing note in brackets. */
export function storyName(title) {
  return String(title ?? '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s*\([^)]*\)\s*$/, '').replace(/ · (?=')/g, ' ').trim();
}
/** Short name for the folded map (debut / comebacks / wins). */
function foldStoryName(m) {
  const t = storyName(m.title);
  if (m.kind === 'debut') return '데뷔';
  if (m.kind === 'comeback') {
    const q = quoted(t) ?? /\[([^\]]+)\]/.exec(t)?.[0];
    return q ? songKo(q) ?? q : t.split(' · ')[0];
  }
  return t.split(' · ')[0];
}

const haversineKm = (a, b) => {
  const r = (d) => (d * Math.PI) / 180;
  const h = Math.sin(r(b[1] - a[1]) / 2) ** 2 + Math.cos(r(a[1])) * Math.cos(r(b[1])) * Math.sin(r(b[0] - a[0]) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
};

/* ---------- the plan ---------- */
const PAD_TOP = 150;
const PAD_BOTTOM = 170;
const BAND_H = 280;
const GAP = 58;
const COL_MAX = 760;

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/**
 * The whole image as a list of section plans: {key, height, els[], meta}.
 * els are positioned drawing commands in section coordinates (see sections.js).
 */
export function planRecap(stats, assets, opts = {}) {
  const S = stats;
  const A = assets;
  const M = A.measure;
  const seed = (opts.seed ?? 0) >>> 0;
  const period = S.period === '2026' ? '2026' : 'all';
  const example = !!S.example;
  const entry = S.first ? (S.first.date ?? kd(S.first.t)) : null;
  const today = Number.isFinite(opts.today) ? kd(opts.today)
    : entry && S.daysSinceFirst ? ds(dn(entry) + S.daysSinceFirst - 1) : null;
  let w0 = entry ?? today ?? DAY1000;
  let w1 = today ?? DAY1000;
  if (period === '2026') { w0 = w0 > '2026-01-01' ? w0 : '2026-01-01'; w1 = w1 < '2026-12-31' ? w1 : '2026-12-31'; }
  const inWin = (d) => !!d && d >= w0 && d <= w1;
  const pick = (list, key) => list[fnv1a(`${seed}|say|${key}`) % list.length];
  const L = (card) => lineFor(card, S, seed);
  const fe = (id) => !!id && A.canFeature(id);
  const titleOf = (x) => (x ? A.video(x.id)?.title ?? x.title ?? '' : '');
  const env = { S, A, M, seed, period, example, entry, today, w0, w1, inWin, pick, L, fe, titleOf };

  const places = normalizePlaces(A.places?.length ? A.places : DEFAULT_PLACES);
  const storyIndex = new Map((A.story ?? []).map((m) => [`${m.date}|${m.title}`, m]));
  env.storyIndex = storyIndex;
  env.places = places;

  const sections = [];
  sections.push(planHead(env));
  const little = !!S.little || !entry;
  const stops = little ? littleStops(env) : buildStops(env);
  const panelPlans = little ? planLittlePanels(env, places, stops) : planPanels(env, places, stops);
  panelPlans.forEach((p, i) => {
    sections.push(p.section);
    const next = panelPlans[i + 1];
    if (next) sections.push(planTravel(env, p, next));
  });
  if (!little) sections.push(planFold(env, panelPlans));
  if (!little) sections.push(planTotals(env));
  if (!opts.hideOthers) sections.push(planOthers(env));
  sections.push(planTitle(env));
  sections.push(planLast(env));
  if (!little) sections.push(planLegend(env));
  sections.push(planFoot(env, panelPlans.some((p) => p.real)));
  for (const s of sections) s.height = Math.max(1, Math.ceil(s.height));
  return sections;
}

function normalizePlaces(list) {
  return list.map((p, i) => {
    const route = (p.route ?? []).map(([x, y]) => [Number(x), Number(y)]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)).sort((a, b) => a[1] - b[1]);
    return {
      key: p.key, name: p.name ?? p.key, from: p.from, to: p.to, w: p.w ?? W, h: p.h ?? 4000,
      place: p.place ?? { x: 500, y: 600 }, route: route.length >= 2 ? route : [[500, 0], [500, p.h ?? 4000]], real: !!(p.real ?? p.img), i,
    };
  }).map((p, i, all) => ({ ...p, start: p.from, end: all[i + 1] ? addDays(all[i + 1].from, -1) : '9999-12-31' }));
}
const panelOf = (places, d) => { let k = 0; for (let i = 0; i < places.length; i++) if (places[i].from <= d) k = i; return k; };

/* ---------- the fan's stops (tinted blocks on the road) ---------- */
function buildStops(env) {
  const { S, A, inWin, pick, L, fe, titleOf, entry, today } = env;
  const out = [];
  const add = (o) => out.push({ head: [], night: false, big: false, rank: 3, ...o, order: out.length });
  const walkFrom = entry && entry > env.w0 ? entry : env.w0;
  const clampD = (d) => (d < walkFrom ? walkFrom : d > (today ?? d) ? today : d);

  if (S.first && inWin(entry)) {
    const [h, m] = hm(S.first.t);
    add({ id: 'start', date: entry, head: ['출발'], dt: `${dot(entry)} · 기록에 남은 첫 리센느 영상`,
      num: { pre: partOfDay(h), text: clock12(h, m) }, q: L('entryPath') ?? L('first'), say: pick(SAYS.start, 'start'),
      photo: fe(S.first.id) ? { id: S.first.id, role: '첫 영상', title: titleOf(S.first) } : null, big: true,
      fold: { name: '첫 영상', sub: yy(entry) } });
  }
  const ff = S.firstFancam;
  if (ff && fe(ff.id) && entry) {
    const d = kd(ff.t);
    if (inWin(d) && ff.id !== S.first?.id) {
      const days = Math.max(0, dn(d) - dn(entry));
      add({ id: 'firstFancam', date: d, head: ['첫 직캠'], dt: `${dot(d)} · ${ff.member ? `${ff.member} 직캠` : '직캠'}`,
        num: days ? { text: N(days), unit: '일 만에' } : { text: '첫날' }, q: L('firstFancam'), say: pick(SAYS.firstFancam, 'firstFancam'),
        photo: { id: ff.id, role: '첫 직캠', title: titleOf(ff) }, fold: { name: '첫 직캠', sub: yy(d) } });
    }
  }
  const fsr = S.firstSearch;
  if (fsr && entry && inWin(kd(fsr.t))) {
    const d = kd(fsr.t);
    const days = dn(d) - dn(entry);
    add({ id: 'firstSearch', date: d, head: ['첫 검색'], dt: `${dot(d)} · '${ellipsizeChars(fsr.q, 12)}' 검색`,
      num: days > 0 ? { text: N(days), unit: '일 만에' } : { text: '첫날' }, q: L('firstSearch'), say: pick(SAYS.firstSearch, 'firstSearch'),
      fold: { name: '첫 검색', sub: yy(d) } });
  }
  const top = S.top3?.[0];
  if (top && top.count >= 3) {
    const v = A.video(top.id);
    const okF = fe(top.id);
    const pubD = v?.pub ? kd(v.pub) : null;
    let d = pubD ? clampD(pubD) : null;
    if (d && !inWin(d)) d = null;
    const song = okF ? quoted(titleOf(top)) : null;
    const dur = v?.dur > 0 ? v.dur : null;
    add({ id: 'ring', date: d, head: [song ? `'${song}'` : '같은 영상', '회전교차로'], dt: pubD && okF ? `${dot(pubD)}부터` : null,
      b: dur ? `${durKo(dur)}짜리로` : null, mid: dur ? spanKo(dur * top.count) : `${N(top.count)}번`, q: L('top3'), say: pick(SAYS.ring, 'ring'),
      photo: okF ? { id: top.id, role: `${N(top.count)}번 본 영상`, title: titleOf(top) } : null,
      gag: { type: 'ring', turns: Math.min(top.count, 80), label: N(top.count) },
      fold: { name: song ? `${songKo(song) ?? song} ${N(top.count)}번` : `같은 영상 ${N(top.count)}번`, sub: dur ? spanKo(dur * top.count) : '' } });
  }
  const bingeDate = S.binge ? kd(S.binge.start) : null;
  if (S.peak && inWin(S.peak.date) && S.peak.date !== bingeDate) {
    const rel = S.peak.release && fe(S.peak.release.id) ? S.peak.release : null;
    const rv = rel ? A.video(rel.id) : null;
    const rName = rel ? quoted(titleOf(rel)) : null;
    const sameDay = rv?.pub ? kd(rv.pub) === S.peak.date : true;
    add({ id: 'peak', date: S.peak.date, head: [`${dateKo(S.peak.date)} 덕질 피크`],
      dt: rel ? `${sameDay ? '그날' : '전날'} ${rName ? `'${rName}'` : '새 영상'} 나온 ${sameDay ? '날' : '다음 날'}` : dot(S.peak.date),
      num: { text: N(S.peak.count), unit: '개' }, q: L('peak'), say: pick(SAYS.peak, 'peak'),
      photo: rel ? { id: rel.id, role: '그날 나온 영상', title: titleOf(rel) } : null, fold: { name: '덕질 피크', sub: `하루 ${N(S.peak.count)}개` } });
  }
  const cb = S.comeback;
  if (cb && inWin(cb.date)) {
    const song = fe(cb.id) ? quoted(cb.title) : null;
    add({ id: 'comeback', date: cb.date, head: [song ? `'${song}' 컴백` : '컴백 주간'],
      dt: `컴백 전 2주 하루 ${dec(cb.before)}개 → 뒤 2주 ${dec(cb.after)}개`,
      num: cb.ratio != null ? { text: cb.ratio < 1 ? String(Number(cb.ratio.toFixed(2))) : dec(cb.ratio), unit: '배' } : { text: dec(cb.after), unit: '개' },
      q: L('comeback'), say: pick(SAYS.comeback, 'comeback'),
      fold: { name: `${song ? songKo(song) ?? song : ''} 컴백`.trim(), sub: cb.ratio != null ? `${dec(cb.ratio)}배` : `하루 ${dec(cb.after)}개` } });
  }
  if (S.streak && S.streak.days >= 7 && inWin(S.streak.from)) {
    const st = S.streak;
    add({ id: 'streak', date: st.from, head: ['연속 출석'], dt: `${dot(st.from)} ~ ${st.to.slice(0, 4) === st.from.slice(0, 4) ? md(st.to) : dot(st.to)}`,
      num: { text: N(st.days), unit: '일 연속' }, q: L('streak'), say: pick(SAYS.streak, 'streak'), fold: { name: '연속 출석', sub: `${N(st.days)}일` } });
  }
  const hi = S.hiatus;
  if (hi && inWin(hi.from)) {
    add({ id: 'hiatus', date: hi.from, head: ['휴덕 터널'], dt: `${dot(hi.from)} ~ ${md(addDays(hi.to, -1))}`,
      num: { text: N(hi.days), unit: '일' }, q: L('hiatus'), say: pick(SAYS.hiatus, 'hiatus'),
      gag: { type: 'tunnel', from: hi.from, to: hi.to, days: hi.days }, fold: { name: '휴덕', sub: `${N(hi.days)}일` } });
    if (inWin(hi.to)) {
      add({ id: 'back', date: hi.to, head: ['터널 나옴'], num: { text: md(hi.to) }, say: pick(SAYS.back, 'back'), exitsTunnel: true,
        photo: hi.back && fe(hi.back.id) ? { id: hi.back.id, role: '휴덕 끝낸 영상', title: titleOf(hi.back) } : null,
        fold: { name: '복귀', sub: yy(hi.to) } });
    }
  }
  const bg = S.binge;
  if (bg && inWin(bingeDate)) {
    const [h1] = hm(bg.start);
    const [h2] = hm(bg.end);
    const per = Math.max(1, Math.ceil(bg.count / 60));
    const cars = Math.ceil(bg.count / per);
    add({ id: 'binge', date: bingeDate, head: [`${dateKo(bingeDate)} 정체 구간`],
      dt: `${timeKo(bg.start)}부터 ${timeKo(bg.end)}까지 · 차 한 대 = 영상 ${per === 1 ? '하나' : `${per}개`}`,
      num: { text: N(bg.count), unit: '대' }, q: L('binge'), say: pick(SAYS.binge, 'binge'), night: !!S.dawn && (h1 >= 18 || h1 < 5 || h2 < 5),
      gag: { type: 'jam', cars }, fold: { name: `${N(bg.count)}개 연속`, sub: spanKo(bg.minutes * 60) } });
  }
  const dr = S.dayRepeat;
  if (dr && fe(dr.id) && inWin(dr.date) && dr.date !== bingeDate && dr.id !== top?.id) {
    add({ id: 'dayRepeat', date: dr.date, head: [`${dateKo(dr.date)} 하루 반복`], dt: '한 영상을 하루에', num: { text: N(dr.count), unit: '번' },
      q: L('dayRepeat'), say: pick(SAYS.dayRepeat, 'dayRepeat'), photo: { id: dr.id, role: `하루 ${N(dr.count)}번`, title: titleOf(dr) },
      fold: { name: '하루 반복', sub: `${N(dr.count)}번` } });
  }
  if (S.dawn) {
    const after = out.some((x) => x.id === 'binge') ? 'binge' : null;
    add({ id: 'dawn', date: null, after, head: ['새벽 구간'], dt: `자정부터 새벽 5시 전까지 · 전체의 ${pct(S.dawn.share)}`,
      num: { text: N(S.dawn.count), unit: '번' }, q: L('dawn'), say: pick(SAYS.dawn, 'dawn'), night: true, fold: { name: '새벽', sub: `${N(S.dawn.count)}번` } });
    const lt = S.dawn.latest;
    if (lt && fe(lt.id)) {
      const [h, m] = hm(lt.t);
      add({ id: 'late', date: null, after, head: [], dt: `${dot(kd(lt.t))} · 기록에서 가장 늦은 새벽`, num: { pre: '새벽', text: clock12(h, m) }, say: '가장 늦은 시각', night: true,
        photo: { id: lt.id, role: `새벽 ${clock12(h, m)}에 보던 영상`, title: titleOf(lt) }, gag: { type: 'glow' },
        fold: { name: '가장 늦은 시각', sub: `새벽 ${clock12(h, m)}` } });
    }
  }
  if (S.member?.name) {
    const n = S.member.counts[S.member.name];
    const fc = S.fancam && S.fancam.member === S.member.name && fe(S.fancam.id) ? S.fancam : null;
    add({ id: 'member', date: null, head: ['최애 전망대'], dt: `제목에 ${S.member.name} 이름이 나온 영상`, num: { text: N(n), unit: '회' },
      q: L('member'), say: pick(SAYS.member, 'member'), photo: fc ? { id: fc.id, role: '최애 영상', title: titleOf(fc) } : null,
      fold: { name: `최애 ${S.member.name}`, sub: `${N(n)}회` } });
  } else if (S.member) {
    const sum = Object.values(S.member.counts).reduce((a, b) => a + b, 0);
    add({ id: 'member', date: null, head: ['최애는 리센느 전체'], dt: '멤버 이름이 골고루 나옴', num: { text: N(sum), unit: '회' },
      q: L('memberAll'), say: pick(SAYS.member, 'member'), fold: { name: '최애 리센느', sub: `${N(sum)}회` } });
  }
  const b = S.fastest?.best;
  if (b && fe(b.id)) {
    const v = A.video(b.id);
    const pubT = v?.pub ?? null;
    const d = pubT != null ? kd(pubT) : null;
    const dd = d && inWin(d) ? d : null;
    if (b.lagMin < 60) {
      const lag = Math.max(1, b.lagMin);
      const wt = pubT != null ? pubT + b.lagMin * 60000 : null;
      const [h, m] = wt != null ? hm(wt) : [0, 0];
      add({ id: 'fast', date: dd, head: [], dt: pubT != null ? `${dot(d)} · ${timeKo(pubT)} 공개` : null, num: { text: N(lag), unit: '분 만에 통과' },
        q: L('fast'), say: pubT != null ? `${clockHM(pubT)} 공개 ${clockHM(wt)}` : pick(SAYS.fast, 'fast'),
        photo: { id: b.id, role: wt != null ? `${md(kd(wt))} ${clock12(h, m)}` : '제일 빨리 본 영상', title: titleOf(b) },
        fold: { name: `${N(lag)}분 컷`, sub: d ? yy(d) : '' } });
    } else {
      const hrs = Math.floor(b.lagMin / 60);
      add({ id: 'slow', date: dd, head: ['제일 빨리 본 게'], dt: pubT != null ? `${dot(d)} · ${timeKo(pubT)} 공개` : null,
        num: hrs < 24 ? { text: N(hrs), unit: '시간 뒤 도착' } : { text: N(Math.floor(hrs / 24)), unit: '일 뒤 도착' },
        q: L('slow'), say: pick(SAYS.slow, 'slow'), photo: { id: b.id, role: '제일 빨리 본 영상', title: titleOf(b) },
        fold: { name: '제일 빨리 본 것', sub: hrs < 24 ? `${N(hrs)}시간 뒤` : `${N(Math.floor(hrs / 24))}일 뒤` } });
    }
  }
  if (S.onTime?.total) {
    const { count, total } = S.onTime;
    add({ id: 'ontime', date: null, head: ['라방 정각 입장'], dt: '최초 공개 · 라방 시작 5분 안', num: { text: N(count), unit: `/ ${N(total)}` },
      dots: total <= 24 ? { on: count, total } : null, q: L('onTime'),
      say: count === total ? '개근' : total - count === 1 ? '개근 직전' : pick(SAYS.ontime, 'ontime'), fold: { name: '라방 정각', sub: `${N(count)} / ${N(total)}` } });
  } else if (S.live) {
    add({ id: 'live', date: null, head: ['라방 실시간 입장'], dt: `라방 ${N(S.live.watched)}개 봄`, num: { text: N(S.live.realtime), unit: '번' },
      q: L('live'), say: pick(SAYS.live, 'live'), fold: { name: '라방 실시간', sub: `${N(S.live.realtime)}번` } });
  }
  if (S.completion?.total && S.completion.seen > 0) {
    const c = S.completion;
    add({ id: 'completion', date: null, head: ['정주행'], dt: `공식 영상 ${N(c.total)}개 중`, num: { text: N(c.seen) }, q: L('completion'),
      say: pick(SAYS.completion, 'completion'), fold: { name: '정주행', sub: `${N(c.seen)}개` } });
  }
  if (S.song) {
    const sg = S.song;
    add({ id: 'song', date: null, head: ['최애 곡'], dt: sg.versions >= 2 ? `'${sg.name}' · 버전 ${N(sg.versions)}개` : `'${sg.name}'`,
      num: { text: N(sg.count), unit: '번' }, q: L('song'), say: pick(SAYS.song, 'song'), fold: { name: songKo(sg.name) ?? ellipsizeChars(sg.name, 7), sub: `${N(sg.count)}번` } });
  }
  if (S.lowest && fe(S.lowest.id)) {
    const lw = S.lowest;
    add({ id: 'lowest', date: null, head: ['찐 인증'], dt: '본 영상 중 조회수 제일 낮은 것 · 목록 만든 날 기준', num: { text: N(lw.views), unit: '회' },
      q: L('lowest'), say: pick(SAYS.lowest, 'lowest'), photo: { id: lw.id, role: `조회수 ${N(lw.views)}회`, title: titleOf(lw) },
      fold: { name: '찐 인증', sub: `${N(lw.views)}회` } });
  }
  if (S.anniv?.total) {
    const a = S.anniv;
    add({ id: 'anniv', date: null, head: ['기념일 출석'], dt: '멤버 생일 · 데뷔일', num: { text: N(a.attended), unit: `/ ${N(a.total)}` },
      dots: a.total <= 24 ? { on: a.attended, total: a.total } : null, q: L('anniv'), say: pick(SAYS.anniv, 'anniv'),
      fold: { name: '기념일 출석', sub: `${N(a.attended)} / ${N(a.total)}` } });
  }
  if (S.first && S.daysSinceFirst && today && inWin(today)) {
    add({ id: 'now', date: today, rank: 8, head: ['지금 여기'], dt: dot(today), num: { text: N(S.daysSinceFirst), unit: '일째' },
      q: L('first'), say: pick(SAYS.now, 'now'), big: true, fold: { name: '지금 여기', sub: `${N(S.daysSinceFirst)}일째` } });
  }
  return out;
}

function littleStops(env) {
  const { S, L, fe, titleOf, entry, pick } = env;
  const hidden = !entry && (S.resceneCount ?? 0) > 0; // watches exist, but none may be shown (so no start to name)
  return [{
    id: 'little', date: null, rank: 3, order: 0, night: false, big: true,
    head: [entry ? '출발' : hidden ? '출발 미상' : '아직 출발 전'],
    dt: entry ? `${dot(entry)} · 기록에 남은 첫 리센느 영상` : hidden ? '기록엔 있는데 그림엔 못 올림' : '기록에 리센느 영상이 아직 없음',
    num: { text: N(S.resceneCount ?? 0), unit: '개' }, q: L('little'), say: pick(S.lapsed ? SAYS.lapsed : SAYS.little, 'little'),
    photo: S.first && fe(S.first.id) ? { id: S.first.id, role: '첫 영상', title: titleOf(S.first) } : null,
    fold: { name: '출발', sub: entry ? yy(entry) : '' },
  }];
}
const ellipsizeChars = (s, n) => { const a = [...String(s ?? '').trim()]; return a.length > n ? `${a.slice(0, n - 1).join('')}…` : a.join(''); };

/* ---------- panels ---------- */
function planPanels(env, places, stops) {
  const { S, entry, w0, w1, period } = env;
  let shown = places.filter((p) => p.start <= w1 && p.end >= w0);
  if (!shown.length) shown = [places[places.length - 1]];
  const groups = new Map(shown.map((p) => [p.key, []]));
  const firstShown = shown[0];
  const entryPanel = entry && entry >= w0 ? places[panelOf(places, entry)] : null;
  // story markers (thatDay) and each panel's own place
  const thatDay = Array.isArray(S.thatDay) ? S.thatDay : [];
  for (const p of shown) {
    const items = groups.get(p.key);
    const V = VENUES[p.key];
    let venueTaken = false;
    if (V) items.push({ type: 'venue', date: V.date, rank: 2, order: 0, venue: V, marker: null });
    thatDay.forEach((d, i) => {
      if (!(d.date >= p.start && d.date <= p.end)) return;
      const m = env.storyIndex.get(`${d.date}|${d.title}`) ?? null;
      if (V && !venueTaken && d.date === V.date) { items[0].marker = { ...d, story: m }; venueTaken = true; return; }
      items.push({ type: 'story', date: d.date, rank: 2.1, order: i, d, story: m });
    });
    if (entryPanel && p.key === entryPanel.key && p === firstShown) {
      const debut = (env.A.story ?? []).find((m) => m.kind === 'debut');
      const from = period === 'all' && debut && debut.date >= p.start && debut.date < entry ? debut.date : (w0 > p.start ? w0 : p.start);
      if (period === 'all' && debut && debut.date >= p.start && debut.date < entry) items.push({ type: 'story', date: debut.date, rank: 1, order: 0, pre: true, d: null, story: debut });
      const days = dn(entry) - dn(from);
      if (days > 0) items.push({ type: 'unwalked', date: from, rank: 1.5, order: 0, days });
    }
  }
  // stops: dated by date, 'after binge' with the binge, the rest balanced over the panels
  const byId = new Map(stops.map((s) => [s.id, s]));
  const panelKeyOf = (d) => { const p = places[panelOf(places, d)]; return groups.has(p.key) ? p.key : d < firstShown.start ? firstShown.key : shown[shown.length - 1].key; };
  const undated = [];
  for (const st of stops) {
    if (st.after && byId.get(st.after)?.date) {
      const host = byId.get(st.after);
      groups.get(panelKeyOf(host.date)).push({ type: 'stop', date: host.date, rank: 3, order: host.order + 0.5 + st.order / 1000, stop: st });
    } else if (st.date) groups.get(panelKeyOf(st.date)).push({ type: 'stop', date: st.date, rank: st.rank ?? 3, order: st.order, stop: st });
    else undated.push(st);
  }
  const hi = S.hiatus;
  const tailInTunnel = (p) => { const tail = p.end < w1 ? p.end : w1; return !!hi && hi.from < tail && tail < hi.to; };
  const est = (it) => (it.type === 'stop' ? 560 + (it.stop.photo ? 470 : 0) + (it.stop.gag?.type === 'ring' ? 800 : 0) + (it.stop.gag?.type === 'jam' ? 700 : 0) : it.type === 'venue' ? 300 : 130);
  const load = new Map(shown.map((p) => [p.key, groups.get(p.key).reduce((a, it) => a + est(it), 0)]));
  const room = (p) => p.h - p.place.y - load.get(p.key) * 0.8;
  const cands = shown.filter((p) => !tailInTunnel(p));
  const pool = cands.length ? cands : [shown[shown.length - 1]];
  // the night pair (dawn + latest) stays together
  const units = [];
  for (const st of undated) {
    const last = units[units.length - 1];
    if (st.id === 'late' && last?.[0].id === 'dawn') last.push(st); else units.push([st]);
  }
  for (const unit of units) {
    let best = pool[pool.length - 1];
    for (const p of pool) if (room(p) > room(best)) best = p;
    for (const st of unit) {
      const items = groups.get(best.key);
      const cap = env.today ?? '9999';
      const lastDated = items.filter((x) => x.date && x.date <= cap).reduce((a, x) => (x.date > a ? x.date : a), best.start > w0 ? best.start : w0);
      items.push({ type: 'stop', date: lastDated, rank: 7, order: st.order, stop: st });
      load.set(best.key, load.get(best.key) + est({ type: 'stop', stop: st }));
    }
  }
  // number the stops in road order, then lay each panel out
  const sorted = shown.map((p) => ({ p, items: groups.get(p.key).sort(itemOrder) }));
  let n = 0;
  for (const { items } of sorted) for (const it of items) if (it.type === 'stop') it.n = ++n;
  const lastKey = shown[shown.length - 1].key;
  return sorted.map(({ p, items }) => {
    if (p.key === lastKey) items.push({ type: 'sign', date: '9999', rank: 9, order: 0 });
    return layoutPanel(env, p, items, { entryPanel: entryPanel?.key === p.key && p === firstShown });
  });
}
const itemOrder = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || a.rank - b.rank || a.order - b.order;

function planLittlePanels(env, places, stops) {
  const { entry } = env;
  const p = entry ? places[panelOf(places, entry)] : places[places.length - 1];
  const items = [];
  const V = VENUES[p.key];
  if (V) items.push({ type: 'venue', date: V.date, rank: 2, order: 0, venue: V, marker: null });
  items.push({ type: 'stop', date: entry ?? V?.date ?? p.from, rank: 3, order: 0, stop: stops[0], n: 1 });
  items.sort(itemOrder);
  if (p.key === places[places.length - 1].key) items.push({ type: 'sign', date: '9999', rank: 9, order: 0 });
  return [layoutPanel(env, p, items, { entryPanel: true, little: true })];
}

/**
 * Lay out one panel: stack items top to bottom, crop the map so the place label sits on the real place,
 * then mark night/tunnel spans and road styles.
 */
function layoutPanel(env, P0, items, o) {
  const venueIt = items.find((x) => x.type === 'venue');
  // When the blocks above (or below) the place need more height than the map has there, zoom the map in a little
  // around the place (at most 1.6x) instead of leaving bare paper.
  let P = P0;
  let fit = settle(env, P, items, venueIt);
  if (venueIt) {
    const s = Math.min(1.6, Math.max(1, (venueIt.anchor + 40) / P0.place.y, (fit.Hc - venueIt.anchor + 40) / Math.max(1, P0.h - P0.place.y)));
    if (s > 1.02) {
      P = { ...P0, scale: s, h: P0.h * s, place: { x: P0.place.x, y: P0.place.y * s }, route: P0.route.map(([x, y]) => [P0.place.x + (x - P0.place.x) * s, y * s]) };
      fit = settle(env, P, items, venueIt);
    }
  }
  return finishPanel(env, P0, P, items, o, venueIt, fit.cropTop, fit.Hc);
}

function settle(env, P, items, venueIt) {
  let cropTop = venueIt ? P.place.y - 400 : 0;
  let Hc = 0;
  for (let pass = 0; pass < 5; pass++) {
    const ct = cropTop;
    const rx = (y) => routeXAt(P.route, y + ct);
    let y = PAD_TOP;
    let prev = null;
    for (const it of items) {
      y += gapBefore(prev, it);
      it.top = y;
      buildItem(env, P, it, rx);
      y = it.top + it.h;
      prev = it;
    }
    Hc = y + PAD_BOTTOM;
    const next = venueIt ? P.place.y - venueIt.anchor : clamp(P.h * 0.15, 0, Math.max(0, P.h - Hc));
    if (Math.abs(next - cropTop) < 0.5) { cropTop = next; break; }
    cropTop = next;
  }
  // final pass with the settled crop (keeps every x consistent with the road actually drawn)
  {
    const ct = cropTop;
    const rx = (y) => routeXAt(P.route, y + ct);
    let y = PAD_TOP;
    let prev = null;
    for (const it of items) { y += gapBefore(prev, it); it.top = y; buildItem(env, P, it, rx); y = it.top + it.h; prev = it; }
    Hc = y + PAD_BOTTOM;
  }
  return { cropTop, Hc };
}

function finishPanel(env, P0, P, items, o, venueIt, cropTop, Hc) {
  const { S } = env;
  const rx = (y) => routeXAt(P.route, y + cropTop);
  const route = P.route.map(([x, y]) => [x, y - cropTop]);
  if (route[0][1] > -40) route.unshift([route[0][0], -60]);
  if (route[route.length - 1][1] < Hc + 40) route.push([route[route.length - 1][0], Hc + 60]);

  // spans: night (dawn blocks), tunnel (hiatus), unwalked (before the first watch), future (after today)
  const spans = [];
  const nightIts = items.filter((it) => it.type === 'stop' && it.stop.night);
  if (nightIts.length) spans.push({ type: 'night', y0: Math.max(0, nightIts[0].top - 70), y1: Math.min(Hc, nightIts[nightIts.length - 1].top + nightIts[nightIts.length - 1].h + 70) });
  const hi = S.hiatus;
  let tunnel = null;
  if (hi && items.some((it) => it.type === 'stop' && (it.stop.id === 'hiatus' || it.stop.id === 'back')) || (hi && hi.from < P.start && hi.to > P.end)) {
    const hIt = items.find((it) => it.type === 'stop' && it.stop.id === 'hiatus');
    const bIt = items.find((it) => it.type === 'stop' && it.stop.id === 'back');
    const y0 = hIt ? hIt.top + hIt.h + 36 : hi.from < P.start ? 0 : null;
    const y1 = bIt ? bIt.top - 40 : hi.to > P.end ? Hc : null;
    if (y0 != null && y1 != null && y1 - y0 > 80) {
      tunnel = { y0, y1, days: hi.days, exit: bIt ? `${md(addDays(hi.to, -1))} 출구 · 기록 없음` : null, top: y0 <= 0, bottom: y1 >= Hc };
      spans.push({ type: 'tunnel', ...tunnel });
    }
  }
  const startIt = items.find((it) => it.type === 'stop' && (it.stop.id === 'start' || it.stop.id === 'little'));
  if (o.entryPanel && startIt) spans.push({ type: 'unwalked', y0: -100, y1: startIt.markY });
  const nowIt = items.find((it) => it.type === 'stop' && (it.stop.id === 'now' || (o.little && it.stop.id === 'little')));
  const signIt = items.find((it) => it.type === 'sign');
  if (nowIt && signIt) spans.push({ type: 'future', y0: nowIt.markY, y1: Hc + 100 });

  // theme of each item: what it sits on
  const themeAt = (y) => (spans.find((s) => s.type === 'tunnel' && y >= s.y0 && y <= s.y1) ? 'tunnel'
    : spans.find((s) => s.type === 'night' && y >= s.y0 && y <= s.y1) ? 'night' : 'day');
  for (const it of items) it.theme = it.type === 'stop' && it.stop.night ? 'night' : themeAt(it.anchorAbs ?? it.top);

  const els = [];
  for (const it of items) for (const e of it.els) els.push({ ...e, th: e.th ?? it.theme });
  const real = !!P0.real;
  const gags = [];
  if (items.some((it) => it.stop?.gag?.type === 'ring')) gags.push('ring');
  if (items.some((it) => it.stop?.gag?.type === 'jam')) gags.push('jam');
  if (spans.some((s) => s.type === 'night')) gags.push('night');
  if (tunnel) gags.push('tunnel');
  if (signIt) gags.push('sign');
  const holes = items.filter((it) => it.ring).map((it) => it.ring);
  const topTheme = themeAt(30);
  const bottomTheme = themeAt(Hc - 30);
  return {
    key: P.key, real, P, cropTop, Hc, route, spans, items, rx,
    exitX: rx(Hc), entryX: rx(0),
    section: {
      key: `panel:${P.key}`, height: Hc,
      meta: { gags, place: P.key },
      panel: { imgKey: real ? `map:${P0.key}` : null, w: P0.w, h: P0.h, scale: P.scale ?? 1, ox: P0.place.x * (1 - (P.scale ?? 1)), cropTop, name: P.name, real, example: env.example, route, spans, holes, topTheme, bottomTheme },
      els,
      keys: [...new Set([...(real ? [`map:${P0.key}`] : []), ...els.filter((e) => e.t === 'photo').map((e) => e.key)])],
    },
  };
}

function gapBefore(prev, it) {
  if (!prev) return it.type === 'stop' && it.stop.exitsTunnel ? 180 : 0;
  let g = GAP;
  if (it.type === 'stop' || prev.type === 'stop') g = 74;
  if (it.type === 'stop' && it.stop.exitsTunnel) g += 150;
  if (prev.type === 'stop' && prev.stop.gag?.type === 'tunnel') g += 110;
  if (it.type === 'sign') g = 90;
  return g;
}

/* ---------- items ---------- */
function buildItem(env, P, it, rx) {
  it.els = [];
  if (it.type === 'story') return buildLabel(env, it, rx);
  if (it.type === 'venue') return buildVenue(env, P, it);
  if (it.type === 'unwalked') return buildUnwalked(env, it, rx);
  if (it.type === 'sign') return buildSign(env, it, rx);
  return buildStop(env, it, rx);
}

const F = {
  date: font('ds', 400, 34), name: font('sr', 700, 38), sub: font('sr', 400, 34), note: font('sr', 700, 30), kick: font('sn', 800, 30),
};

/** Story marker: dot on the road + date + name (+ place / school list) + '그날 나' note and kicker. Text only. */
function buildLabel(env, it, rx) {
  const M = env.M;
  const ay = it.top + 27;
  const ax = rx(ay);
  const right = ax <= 560;
  const x0 = right ? ax + 26 : ax - 26;
  const avail = right ? 960 - x0 : x0 - 40;
  const m = it.story;
  const name = storyName(it.d?.title ?? m?.title ?? '');
  const date = dot(it.date);
  const lines = [];
  const wD = M(F.date, date);
  const wN = textWidth(M, F.name, name, 1);
  if (wD + 14 + wN <= avail) lines.push({ h: 52, runs: [{ s: date, f: F.date, c: 'date' }, { gap: 14 }, { s: name, f: F.name, c: 'name', ls: 1 }] });
  else {
    lines.push({ h: 46, runs: [{ s: date, f: F.date, c: 'date' }] });
    for (const l of wrapText(M, F.name, name, avail, 2, 1)) lines.push({ h: 52, runs: [{ s: l, f: F.name, c: 'name', ls: 1 }] });
  }
  for (const s of subLinesOf(m, name)) {
    for (const l of wrapText(M, F.sub, s, avail, 3)) lines.push({ h: 44, runs: [{ s: l, f: F.sub, c: 'sub' }] });
  }
  if (it.d) {
    const { note, kicker } = thatDayLine(it.d, env.seed);
    const wNote = M(F.note, note);
    const wK = kicker ? M(F.kick, kicker) : 0;
    if (kicker && wNote + 16 + wK <= avail) lines.push({ h: 42, runs: [{ s: note, f: F.note, c: 'note' }, { gap: 16 }, { s: kicker, f: F.kick, c: 'kicker' }] });
    else {
      lines.push({ h: 42, runs: [{ s: ellipsize(M, F.note, note, avail), f: F.note, c: 'note' }] });
      if (kicker) lines.push({ h: 42, runs: [{ s: ellipsize(M, F.kick, kicker, avail), f: F.kick, c: 'kicker' }] });
    }
  }
  let y = it.top;
  for (const ln of lines) {
    const w = ln.runs.reduce((a, r) => a + (r.gap ?? textWidth(M, r.f, r.s, r.ls ?? 0)), 0);
    const lx = right ? x0 : x0 - w;
    it.els.push({ t: 'plate', x: lx - 12, y: y + 4, w: w + 24, h: ln.h - 4, z: 4, c: 'plate' });
    const big = ln.runs.find((r) => r.f === F.name) ?? ln.runs.find((r) => r.s) ;
    const fam = big.f === F.date ? 'ds' : big.f === F.kick ? 'sn' : 'sr';
    it.els.push({ t: 'runs', x: lx, y: y + baseline(fam, Number(/(\d+)px/.exec(big.f)[1]), ln.h), runs: ln.runs, z: 5 });
    y += ln.h;
  }
  it.els.push({ t: 'dot', x: ax, y: ay, z: 4.5 });
  it.h = y - it.top + 6;
  it.anchorAbs = ay;
}

function subLinesOf(m, name) {
  if (!m) return [];
  if (m.kind === 'festivals' || Array.isArray(m.items)) {
    const places = (Array.isArray(m.items) && m.items.length ? m.items.map((x) => x.place ?? x.title) : String(m.note ?? '').split(' · '))
      .map((s) => String(s ?? '').trim()).filter(Boolean);
    const uniq = [...new Set(places)];
    if (!uniq.length) return [];
    const shown = uniq.slice(0, 8);
    const rest = uniq.length - shown.length;
    return [`${shown.join(' · ')}${rest > 0 ? ` 외 ${rest}곳` : ''}`];
  }
  if (m.place && !name.includes(String(m.place))) return [String(m.place)];
  return [];
}

/** The panel's real place: ring on the exact spot + date, big name, description (+ '그날 나' note). */
function buildVenue(env, P, it) {
  const M = env.M;
  const V = it.venue;
  const ax = P.place.x;
  const right = ax <= 560;
  const lx = right ? ax + 44 : ax - 44;
  const avail = right ? 960 - lx : lx - 40;
  let size = V.size;
  let ls = V.ls;
  while (textWidth(M, font('sr', 800, size), V.name, ls) > avail && size > 48) { size -= 4; ls = Math.max(0, ls - 2); }
  const fName = font('sr', 800, size);
  const vName = ellipsize(M, fName, V.name, avail, ls);
  const above = Math.round(size * 0.72) + 16;
  const A = it.top + above + 44;
  const align = right ? 'left' : 'right';
  const els = it.els;
  const plateFor = (s, f, base, lsx = 0, asc = 0.95, desc = 0.3) => {
    const w = textWidth(M, f, s, lsx);
    const px = Number(/(\d+)px/.exec(f)[1]);
    els.push({ t: 'plate', x: (right ? lx : lx - w) - 12, y: base - px * asc - 2, w: w + 24, h: px * (asc + desc) + 6, z: 4, c: 'plate' });
  };
  const fDate = font('ds', 400, 36);
  const dateS = dot(V.date);
  plateFor(dateS, fDate, A - above, 1, 0.8);
  els.push({ t: 'text', s: dateS, x: lx, y: A - above, f: fDate, c: 'vdate', align, ls: 1, z: 5 });
  plateFor(vName, fName, A + 10, ls, 0.85, 0.25);
  els.push({ t: 'text', s: vName, x: right ? lx - 3 : lx + 3, y: A + 10, f: fName, c: 'name', align, ls, z: 5 });
  let by = A + 62;
  for (const s of [V.sub, V.sub2].filter(Boolean)) {
    const f = font('sr', 400, 34);
    const t = ellipsize(M, f, s, avail, 1);
    plateFor(t, f, by, 1);
    els.push({ t: 'text', s: t, x: lx, y: by, f, c: 'vsub', align, ls: 1, z: 5 });
    by += 48;
  }
  if (it.marker) {
    const { note, kicker } = thatDayLine(it.marker, env.seed);
    const parts = [{ s: note, f: F.note, c: 'note' }];
    const one = kicker && M(F.note, note) + 16 + M(F.kick, kicker) <= avail;
    if (one) parts.push({ gap: 16 }, { s: kicker, f: F.kick, c: 'kicker' });
    const w = parts.reduce((a, r) => a + (r.gap ?? M(r.f, r.s)), 0);
    els.push({ t: 'plate', x: (right ? lx : lx - w) - 12, y: by - 30, w: w + 24, h: 40, z: 4, c: 'plate' });
    els.push({ t: 'runs', x: right ? lx : lx - w, y: by, runs: parts, z: 5 });
    by += 44;
    if (kicker && !one) {
      const k = ellipsize(M, F.kick, kicker, avail);
      const kw = M(F.kick, k);
      els.push({ t: 'plate', x: (right ? lx : lx - kw) - 12, y: by - 30, w: kw + 24, h: 40, z: 4, c: 'plate' });
      els.push({ t: 'runs', x: right ? lx : lx - kw, y: by, runs: [{ s: k, f: F.kick, c: 'kicker' }], z: 5 });
      by += 44;
    }
  }
  els.push({ t: 'placeRing', x: ax, y: A, z: 4.5 });
  it.anchor = A; // content y of the ring: the crop is chosen so it sits on the real place
  it.anchorAbs = A;
  it.h = by - 48 + 24 - it.top;
}

/** '아직 안 걸은 길 · 99일' beside the dotted road before the first watch. */
function buildUnwalked(env, it, rx) {
  const y = it.top + 40;
  const ax = rx(y);
  const right = ax <= 560;
  const s = `아직 안 걸은 길 · ${N(it.days)}일`;
  const f = font('sr', 400, 34);
  const w = textWidth(env.M, f, s, 2);
  const x = right ? ax + 30 : ax - 30;
  it.els.push({ t: 'plate', x: (right ? x : x - w) - 12, y: y - 32, w: w + 24, h: 44, z: 4, c: 'plate' });
  it.els.push({ t: 'text', s, x, y, f, c: 'sub', align: right ? 'left' : 'right', ls: 2, z: 5 });
  it.h = 60;
  it.anchorAbs = y;
}

/** '1000일 교차로' road sign at the end of the last panel. */
function buildSign(env, it, rx) {
  const M = env.M;
  const today = env.today;
  const left = today ? dn(DAY1000) - dn(today) : null;
  const sub = left == null ? `${dot(DAY1000)}` : left > 0 ? `${dot(DAY1000)} · ${N(left)}일 남음 →` : left === 0 ? `${dot(DAY1000)} · 오늘 →` : `${dot(DAY1000)} · ${N(-left)}일 지남`;
  const boardY = it.top + 10;
  const ax = rx(boardY + 100);
  const fT = font('sr', 700, 54);
  const fS = font('ds', 400, 34);
  const wNeed = Math.max(textWidth(M, fT, '1000일 교차로', -1), M(fS, sub)) + 64;
  const w = Math.min(520, Math.max(440, Math.ceil(wNeed)));
  let x;
  let gantry = false;
  if (ax + 60 + w <= 980) x = ax + 60;
  else if (ax - 60 - w >= 20) x = ax - 60 - w;
  else { x = Math.round(ax - w / 2); gantry = true; }
  it.els.push({ t: 'sign', x, y: boardY, w, h: 200, title: '1000일 교차로', sub, gantry, z: 3.5 });
  it.h = 300;
  it.anchorAbs = boardY + 100;
}

/** A tinted block of the fan's own record: photo above, numbered circle on the road, text on the free side. */
function buildStop(env, it, rx) {
  const { M, A } = env;
  const st = it.stop;
  const els = it.els;
  const night = !!st.night;
  let y = it.top;
  const R = rngFor(env.seed, st.id);
  const sideRoom = (y0, y1) => {
    let mn = Infinity;
    let mx = -Infinity;
    for (let yy0 = y0; yy0 <= y1; yy0 += 40) { const x = rx(yy0); mn = Math.min(mn, x); mx = Math.max(mx, x); }
    return { mn, mx, left: mn - 50 - 44, right: 956 - (mx + 50) };
  };
  // text side: the roomier side of the road (ties alternate by stop number)
  const est = sideRoom(y, y + 900);
  const prefLeft = est.left > est.right + 20 ? true : est.right > est.left + 20 ? false : (it.n ?? 1) % 2 === 1;
  // photo
  if (st.photo) {
    const ph = A.photo(st.photo.id);
    if (ph) {
      const w = ph.hi ? 720 : 400;
      const h = Math.round((w * 9) / 16) + 20;
      const r = sideRoom(y, y + h);
      let x;
      if (ph.hi) x = r.left + 50 >= w ? 40 : r.right + 50 >= w ? 960 - w : Math.round((W - w) / 2);
      else x = prefLeft ? (r.left + 50 >= w ? 40 : Math.round((W - w) / 2)) : (r.right + 50 >= w ? 960 - w : Math.round((W - w) / 2));
      const cap = captionOf(M, st.photo, x, w);
      els.push({ t: 'photo', id: st.photo.id, key: ph.key, x, y, w, h, cap, z: 6 });
      y += h + 52;
    }
  }
  // roundabout (most-repeated video)
  if (st.gag?.type === 'ring') {
    const Rr = 340;
    const cy = y + Rr + 30;
    const cx = clamp(rx(cy), Rr + 40, W - Rr - 40);
    els.push({ t: 'disk', cx, cy, r: Rr + 30, z: 1.5 });
    els.push({ t: 'spiral', cx, cy, r0: Rr - 6, r1: 150, turns: st.gag.turns, label: st.gag.label, z: 3 });
    it.ring = { cx, cy, r: Rr };
    y = cy + Rr + 30 + 22;
  }
  // the band
  const bandTop = y;
  const markY = bandTop + 100;
  const r0 = sideRoom(bandTop, bandTop + 560);
  let left = prefLeft;
  let colX0 = left ? 44 : r0.mx + 50;
  let colX1 = left ? r0.mn - 50 : 956;
  if (colX1 - colX0 > COL_MAX) { if (left) colX1 = colX0 + COL_MAX; else colX0 = colX1 - COL_MAX; }
  const split = st.id === 'ring' && r0.left >= 330 && r0.right >= 330;
  let content;
  if (split) content = ringColumns(env, st, it, bandTop, r0, R);
  else {
    content = column(env, st, it, colX0, colX1, bandTop + 22, R, { limit: left ? r0.mn - 34 : 970 });
    // the road may bend into a long block: re-check over the real height
    const r1 = sideRoom(bandTop, bandTop + content.h + 40);
    const x1b = left ? Math.min(colX1, r1.mn - 50) : colX1;
    const x0b = left ? colX0 : Math.max(colX0, r1.mx + 50);
    if (x1b < colX1 - 1 || x0b > colX0 + 1) { colX0 = x0b; colX1 = x1b; content = column(env, st, it, colX0, colX1, bandTop + 22, R, { limit: left ? r1.mn - 34 : 970 }); }
  }
  const bandH = content.h + 22 + 34;
  const rb = sideRoom(bandTop, bandTop + bandH);
  const bandX0 = night && !split ? (left ? 0 : rb.mx + 40) : 0;
  const bandX1 = night && !split ? (left ? rb.mn - 40 : W) : W;
  els.push({ t: 'band', x0: bandX0, x1: bandX1, y0: bandTop, y1: bandTop + bandH, z: 1 });
  for (const e of content.els) els.push(e);
  const mx = rx(markY);
  if (st.gag?.type === 'glow') els.push({ t: 'glow', x: mx, y: markY, z: 3 });
  els.push({ t: 'mark', x: mx, y: markY, n: it.n ?? 1, big: !!st.big, z: 4.6 });
  it.markY = markY;
  it.anchorAbs = markY;
  let bottom = bandTop + bandH;
  if (st.gag?.type === 'jam') {
    const cars = [];
    for (let i = 0; i < st.gag.cars; i++) {
      const cy = bandTop + 150 + i * 24;
      cars.push([rx(cy) + (i % 2 ? 12 : -12), cy]);
    }
    els.push({ t: 'cars', cars, z: 3 });
    bottom = Math.max(bottom, bandTop + 150 + st.gag.cars * 24 + 30);
  }
  it.h = bottom - it.top;
}

function rngFor(seed, key) {
  let s = fnv1a(`${seed}|hand|${key}`);
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** Caption under a photo: role in red, then the short video title (never for a non-featurable id — callers check). */
function captionOf(M, photo, x, w) {
  const fB = font('sr', 700, 34);
  const fR = font('sr', 400, 34);
  const role = photo.role;
  const title = shortTitle(photo.title ?? '');
  const maxW = Math.min(Math.max(w - 44, 560), 960 - (x + 22)) - 28;
  const wRole = M(fB, role);
  const sep = ' · ';
  let rest = title ? `${sep}${title}` : '';
  if (rest && wRole + M(fR, rest) > maxW) rest = wRole + M(fR, `${sep}…`) < maxW ? ellipsize(M, fR, rest, maxW - wRole) : '';
  const runs = [{ s: role, f: fB, c: 'capRole' }];
  if (rest) runs.push({ s: rest, f: fR, c: 'capText' });
  const tw = wRole + (rest ? M(fR, rest) : 0);
  return { runs, w: tw + 28 };
}

/**
 * Single text column of a block: kicker, head, date line, the big number (circled, with a red note and arrow),
 * extra line, punch line, dots.
 */
function column(env, st, it, x0, x1, top, R, { limit }) {
  const M = env.M;
  const w = Math.max(120, x1 - x0);
  const els = [];
  let y = top;
  y = kickLine(els, it, x0, y);
  for (const h of st.head) {
    for (const l of wrapText(M, font('sr', 700, 56), h, w, 2, -1.5)) {
      els.push({ t: 'text', s: l, x: x0, y: y + 6 + baseline('sr', 56, 68), f: font('sr', 700, 56), c: 'head', ls: -1.5, z: 7 });
      y += 68;
    }
    y += 6;
  }
  if (st.dt) {
    for (const l of wrapText(M, font('ds', 400, 34), st.dt, w, 3)) {
      els.push({ t: 'text', s: l, x: x0, y: y + 4 + baseline('ds', 34, 48), f: font('ds', 400, 34), c: 'dt', z: 7 });
      y += 48;
    }
    y += 4;
  }
  if (st.num) y = numRow(env, els, st, x0, w, y + 14, R, limit, it);
  if (st.b) {
    els.push({ t: 'text', s: st.b, x: x0, y: y + 12 + baseline('sr', 38, 56), f: font('sr', 400, 38), c: 'body', z: 7 });
    y += 68;
  }
  if (st.q) y = qLines(env, els, st.q, x0, w, y + 12);
  if (st.dots) y = dotsRow(els, st.dots, x0, w, y + 16);
  return { els, h: y - top };
}

function kickLine(els, it, x0, y) {
  const n = two(it.n ?? 1);
  els.push({ t: 'rule', x1: x0, y1: y + 26, x2: x0 + 44, y2: y + 26, c: 'acc', w: 3, z: 7 });
  els.push({ t: 'runs', x: x0 + 58, y: y + baseline('sr', 34, 48), runs: [{ s: '내 기록 ', f: font('sr', 700, 34), c: 'kickText', ls: 3 }, { s: n, f: font('ds', 400, 34), c: 'kickText', ls: 3 }], z: 7 });
  return y + 48;
}

function qLines(env, els, q, x0, w, y) {
  const f = font('sn', 800, 40);
  for (const l of wrapBalanced(env.M, f, q, w, 4, -1.2)) {
    els.push({ t: 'text', s: l, x: x0, y: y + baseline('sn', 40, 56), f, c: 'q', ls: -1.2, z: 7 });
    y += 56;
  }
  return y;
}

function dotsRow(els, d, x0, w, y) {
  const step = Math.max(2, Math.min(48, Math.floor((w - 40) / Math.max(1, d.total - 1))));
  const r = Math.max(2, Math.min(16, Math.floor(step / 2) - 2));
  for (let i = 0; i < d.total; i++) els.push({ t: 'odot', x: x0 + 18 + i * step, y: y + 22, r, on: i < d.on, z: 7 });
  return y + 44;
}

/** pre + big numeral + unit on one baseline, a hand-drawn ring around it, and the red note with an arrow. */
function numRow(env, els, st, x0, w, top, R, limit, it) {
  const M = env.M;
  const fPre = font('sr', 700, 40);
  const { pre, text: big, unit } = st.num;
  const wPre = pre ? M(fPre, pre) + 16 : 0;
  const wUnit = unit ? 14 + M(fPre, unit) : 0;
  let px = 168;
  const lsN = (p) => (-5 * p) / 168;
  while (px > 84 && wPre + textWidth(M, font('ds', 400, px), big, lsN(px)) + wUnit > w) px -= 12;
  const fN = font('ds', 400, px);
  const wNum = textWidth(M, fN, big, lsN(px));
  const lh = Math.round((px * 150) / 168);
  const base = top + baseline('ds', px, lh);
  let x = x0;
  if (pre) { els.push({ t: 'text', s: pre, x, y: base, f: fPre, c: 'unit', z: 7 }); x += wPre; }
  els.push({ t: 'text', s: big, x, y: base, f: fN, c: 'num', ls: lsN(px), z: 7 });
  x += wNum;
  if (unit) els.push({ t: 'text', s: unit, x: x + 14, y: base, f: fPre, c: 'unit', z: 7 });
  const spanW = wPre + wNum + wUnit;
  const cx = x0 + spanW / 2;
  const cy = base - 0.3505 * px + px * 0.02;
  const rxx = spanW / 2 + 22 + px * 0.03;
  const ry = Math.max(px * 0.47, px * 0.4 + 22);
  let y = top + lh;
  const ringS = { t: 'hring', cx, cy, rx: rxx, ry, z: 8 };
  els.push(ringS);
  y = placeSay(env, els, st.say, { cx, cy, rx: rxx, ry }, x0, w, y, limit, R, ringS);
  return y;
}

/** Red handwriting to the right of the ring when it fits, else under it; arrow back to the ring. */
function placeSay(env, els, say, ring, x0, w, y, limit, R, ringS) {
  ringS.seed = Math.floor(R() * 4294967296);
  if (!say) return y;
  const M = env.M;
  const fS = font('sn', 800, 38);
  const sw = textWidth(M, fS, say, -1);
  const { cx, cy, rx, ry } = ring;
  const right = Math.min(x0 + w, 960);
  const sx = cx + rx + 86;
  if (sx + sw <= Math.min(limit, 960)) {
    els.push({ t: 'say', s: say, x: sx, y: cy - 24 + baseline('sn', 38, 48), z: 8 });
    els.push({ t: 'arrow', x1: sx - 12, y1: cy + 2, x2: cx + rx + 14, y2: cy + 10, seed: Math.floor(R() * 4294967296), z: 8 });
    return y;
  }
  // under the ring: a little right of its left edge, pulled back so it ends inside the column; wraps, then cuts
  let bx = Math.max(x0 + 70, cx - rx + 120);
  if (bx + sw > right) bx = Math.max(x0 + 70, right - sw);
  const lines = wrapText(M, fS, say, Math.max(60, right - bx), 2, -1);
  const by = cy + ry + 34;
  lines.forEach((l, i) => els.push({ t: 'say', s: l, x: bx, y: by + i * 46 + baseline('sn', 38, 48), z: 8 }));
  els.push({ t: 'arrow', x1: bx - 14, y1: by + 28, x2: bx - 66, y2: cy + ry + 8, seed: Math.floor(R() * 4294967296), z: 8 });
  return Math.max(y, by + 48 + (lines.length - 1) * 46 + 6);
}

/** The roundabout block in two columns around a straight road (v4 '02'). */
function ringColumns(env, st, it, bandTop, r0, R) {
  const M = env.M;
  const els = [];
  const lx0 = 56;
  const lx1 = r0.mn - 50;
  let y = bandTop + 22;
  y = kickLine(els, it, lx0, y);
  for (const h of st.head) {
    for (const l of wrapText(M, font('sr', 700, 56), h, lx1 - lx0, 2, -1.5)) {
      els.push({ t: 'text', s: l, x: lx0, y: y + 6 + baseline('sr', 56, 68), f: font('sr', 700, 56), c: 'head', ls: -1.5, z: 7 });
      y += 68;
    }
  }
  if (st.dt) { els.push({ t: 'text', s: st.dt, x: lx0, y: y + 4 + baseline('ds', 34, 48), f: font('ds', 400, 34), c: 'dt', z: 7 }); y += 52; }
  const leftH = y - bandTop;
  const rx0 = r0.mx + 70;
  const rw = 970 - rx0;
  let yr = bandTop + 28;
  if (st.b) { els.push({ t: 'text', s: st.b, x: rx0, y: yr + baseline('sr', 38, 56), f: font('sr', 400, 38), c: 'body', z: 7 }); yr += 56; }
  const fMid = font('sn', 800, 64);
  let midF = fMid;
  let pxMid = 64;
  while (pxMid > 44 && textWidth(M, midF, st.mid, -2) > rw - 40) { pxMid -= 4; midF = font('sn', 800, pxMid); }
  const midW = textWidth(M, midF, st.mid, -2);
  const base = yr + baseline('sn', pxMid, pxMid * 1.19);
  els.push({ t: 'text', s: st.mid, x: rx0, y: base, f: midF, c: 'mid', ls: -2, z: 7 });
  const cx = rx0 + midW / 2;
  const cy = base - ((0.798 - 0.202) / 2) * pxMid;
  const rx = midW / 2 + 22 + pxMid * 0.03;
  const ry = Math.max(pxMid * 0.47, pxMid * 0.4 + 22);
  yr += Math.round(pxMid * 1.19);
  const ringS = { t: 'hring', cx, cy, rx, ry, z: 8 };
  els.push(ringS);
  yr = placeSay(env, els, st.say, { cx, cy, rx, ry }, rx0, rw, yr, 0, R, ringS);
  if (st.q) yr = qLines(env, els, st.q, rx0, rw, yr + 12);
  const rightH = yr - bandTop;
  return { els, h: Math.max(leftH, rightH) - 22 };
}

/* ---------- travel band between two places ---------- */
function planTravel(env, a, b) {
  const xa = a.exitX;
  const xb = b.entryX;
  const ca = COORD[a.key];
  const cb = COORD[b.key];
  const km = ca && cb ? Math.round(haversineKm(ca, cb) / 10) * 10 : null;
  const from = FROM_NAME[a.key] ?? String(a.P.name).split(' · ').pop();
  const to = TO_NAME[b.key] ?? String(b.P.name).replace(' · ', ' ');
  const xm = (xa + xb) / 2;
  const M = env.M;
  const fL = font('sr', 700, 40);
  const fR = font('ds', 400, 36);
  const ls = `${from} → ${to}`;
  const rs = km ? `직선 약 ${N(km)}km` : '';
  const els = [
    { t: 'travel', xa, xb, h: BAND_H, z: 1 },
    { t: 'circle', x: xm, y: BAND_H / 2, r: 9, fill: 'paper', stroke: 'acc', sw: 4, z: 2 },
  ];
  const wl = M(fL, ls);
  const wr = rs ? M(fR, rs) : 0;
  if (xm - 40 - wl >= 40 && xm + 40 + wr <= 960) {
    els.push({ t: 'text', s: ls, x: xm - 40, y: BAND_H / 2 + 14, f: fL, c: 'head', align: 'right', z: 3 });
    if (rs) els.push({ t: 'text', s: rs, x: xm + 40, y: BAND_H / 2 + 13, f: fR, c: 'dt', z: 3 });
  } else {
    const right = xm < 500;
    const x = right ? xm + 40 : xm - 40;
    els.push({ t: 'text', s: ls, x, y: BAND_H / 2 - 8, f: fL, c: 'head', align: right ? 'left' : 'right', z: 3 });
    if (rs) els.push({ t: 'text', s: rs, x, y: BAND_H / 2 + 44, f: fR, c: 'dt', align: right ? 'left' : 'right', z: 3 });
  }
  return { key: `band:${a.key}-${b.key}`, height: BAND_H, els, meta: { km } };
}

/* ---------- head ---------- */
function planHead(env) {
  const { S, M, period, example, entry, today } = env;
  const els = [];
  const bx = 40;
  const by = 56;
  const bw = 920;
  const cx = bx + 44;
  let y = by + 40;
  const title = period === '2026' ? '26년 너튜브 결산 · 리센느편' : '너튜브 결산 · 리센느편 · 입덕부터';
  if (example) {
    els.push({ t: 'text', s: '예시 그림 · 실제 기록 아님', x: cx, y: y + baseline('sr', 34, 48), f: font('sr', 400, 34), c: 'ink2', z: 5 });
  } else {
    const ttl = chooseTitle(S);
    els.push({ t: 'text', s: ellipsize(M, font('sr', 700, 38), ttl, bw - 88), x: cx, y: y + baseline('sr', 38, 48), f: font('sr', 700, 38), c: 'acc', z: 5 });
  }
  y += 48 + 26;
  const rowTop = y;
  if (period === '2026') {
    const f26 = font('ds', 400, 330);
    const w26 = textWidth(M, f26, '26', -10);
    els.push({ t: 'text', s: '26', x: cx, y: rowTop + 22 + baseline('ds', 330, 250), f: f26, c: 'acc', ls: -10, z: 5 });
    const rx0 = cx + w26 + 22;
    els.push({ t: 'text', s: '년 너튜브', x: rx0, y: rowTop + baseline('sr', 92, 104), f: font('sr', 700, 92), c: 'ink', ls: -4, z: 5 });
    els.push({ t: 'text', s: '결산', x: rx0, y: rowTop + 104 + baseline('sr', 176, 180), f: font('sr', 900, 176), c: 'ink', ls: -8, z: 5 });
  } else {
    const fBig = font('sr', 900, 118);
    const wl = Math.max(textWidth(M, fBig, '입덕', -6), textWidth(M, fBig, '부터', -6));
    els.push({ t: 'text', s: '입덕', x: cx, y: rowTop + 20 + baseline('sr', 118, 126), f: fBig, c: 'acc', ls: -6, z: 5 });
    els.push({ t: 'text', s: '부터', x: cx, y: rowTop + 20 + 126 + baseline('sr', 118, 126), f: fBig, c: 'acc', ls: -6, z: 5 });
    const rx0 = cx + wl + 30;
    els.push({ t: 'text', s: '너튜브', x: rx0, y: rowTop + baseline('sr', 92, 104), f: font('sr', 700, 92), c: 'ink', ls: -4, z: 5 });
    els.push({ t: 'text', s: '결산', x: rx0, y: rowTop + 104 + baseline('sr', 176, 180), f: font('sr', 900, 176), c: 'ink', ls: -8, z: 5 });
  }
  y = rowTop + 272 + 40;
  // ed row: [리센느편] + walked days
  const fEd = font('sr', 700, 52);
  const edW = textWidth(M, fEd, '리센느편', 2) + 52;
  els.push({ t: 'box', x: cx, y, w: edW, h: 80, fill: 'ink', z: 4 });
  els.push({ t: 'text', s: '리센느편', x: cx + 26, y: y + 6 + baseline('sr', 52, 64), f: fEd, c: 'paper', ls: 2, z: 5 });
  let walked = null;
  if (entry && today) {
    const from = period === '2026' && entry < '2026-01-01' ? '2026-01-01' : entry;
    walked = Math.max(1, dn(today) - dn(from) + 1);
  }
  const edText = walked ? `${N(walked)}일 걸은 길 지도` : '아직 출발 전 지도';
  els.push({ t: 'text', s: edText, x: cx + edW + 24, y: y + 12 + baseline('sr', 38, 56), f: font('sr', 400, 38), c: 'ink', z: 5 });
  y += 80 + 22;
  const real = (env.A.places ?? []).some((p) => p.real ?? p.img);
  els.push({ t: 'text', s: real ? '아래로 내리면 앞으로 감 · 지도는 전부 진짜' : '아래로 내리면 앞으로 감', x: cx, y: y + baseline('sr', 38, 56), f: font('sr', 400, 38), c: 'ink2', z: 5 });
  y += 56 + 28;
  els.push({ t: 'rule', x1: cx, y1: y, x2: bx + bw - 44, y2: y, c: 'ink', w: 1, z: 4 });
  y += 28;
  els.push({ t: 'numDot', x: cx + 30, y: y + 30, n: 1, z: 5 });
  const fKey = font('sr', 700, 34);
  const k1 = '내 기록 (사진은 여기만)';
  els.push({ t: 'text', s: k1, x: cx + 74, y: y + 6 + baseline('sr', 34, 48), f: fKey, c: 'ink', z: 5 });
  const k2x = cx + 74 + M(fKey, k1) + 50;
  els.push({ t: 'circle', x: k2x + 9, y: y + 30, r: 9, fill: 'ink', z: 5 });
  els.push({ t: 'text', s: '모두의 명소', x: k2x + 32, y: y + 6 + baseline('sr', 34, 48), f: fKey, c: 'ink', z: 5 });
  y += 60 + 40;
  els.unshift({ t: 'box', x: bx, y: by, w: bw, h: y - by, fill: 'street', stroke: 'ink', sw: 1.5, z: 1 });
  if (example) els.push({ t: 'exampleStamp', cx: 860, cy: by + 120, z: 9 });
  return { key: 'head', height: y + 74, els, meta: { title } };
}

/* ---------- folded map: the whole road at a glance ---------- */
function planFold(env, panels) {
  const { M } = env;
  const entries = [];
  for (const p of panels) {
    for (const it of p.items) {
      if (it.type === 'stop') entries.push({ name: it.stop.fold.name, sub: it.stop.fold.sub, n: it.n, pre: false });
      else if (it.type === 'venue') entries.push({ name: it.venue.fold, sub: `${it.venue.foldAt ? `${it.venue.foldAt} ` : ''}${yy(it.venue.date)}`, n: 0, pre: env.entry && it.venue.date < env.entry });
      else if (it.type === 'story') {
        const kind = it.story?.kind ?? it.d?.kind;
        if (it.pre || kind === 'debut' || kind === 'comeback' || kind === 'win') {
          entries.push({ name: foldStoryName(it.story ?? { title: it.d.title, kind }), sub: yy(it.date), n: 0, pre: !!it.pre, prio: kind === 'win' ? 2 : 1 });
        }
      }
    }
  }
  // keep every stop; drop wins, then comebacks, when the fold gets too long
  const MAX = 36;
  let list = entries;
  for (const prio of [2, 1]) if (list.length > MAX) list = list.filter((e) => e.n || e.prio !== prio || e.pre);
  if (list.length > MAX) list = list.filter((e) => e.n || e.pre);
  const els = [];
  const top0 = 120;
  const px0 = 48;
  const px1 = 952;
  let y = top0 + 56;
  els.push({ t: 'kick', s: '아래로 걸어온 길을 접어 보면', x: px0 + 48, y, c: 'ink2', z: 5 });
  y += 48;
  els.push({ t: 'text', s: '지나온 길 전체', x: px0 + 48, y: y + 8 + baseline('sr', 56, 72), f: font('sr', 700, 56), c: 'ink', ls: -1.5, z: 5 });
  y += 80 + 32;
  const NC = 3;
  const cols = [190, 452, 714].map((x) => x + 48);
  const gap = 200;
  const rows = Math.max(1, Math.ceil(list.length / NC));
  const xl = 112 + 48;
  const xr = 792 + 48;
  const pts = [];
  const top = y + 70;
  const path = [];
  for (let r = 0; r < rows; r++) {
    const yy0 = top + r * gap;
    const rev = r % 2 === 1;
    const xs = rev ? [...cols].reverse() : cols;
    for (let c = 0; c < NC; c++) { const i = r * NC + c; if (i < list.length) pts.push({ x: xs[c], y: yy0, e: list[i] }); }
    if (r === 0) path.push(['M', cols[0], yy0]);
    if (r < rows - 1) { const xb = rev ? xl : xr; path.push(['L', xb, yy0], ['A', gap / 2, rev ? 0 : 1, xb, yy0 + gap]); }
    else if (pts.length) path.push(['L', pts[pts.length - 1].x, yy0]);
  }
  if (pts.length) {
    els.push({ t: 'foldPath', path, z: 2 });
    if (pts.length > 1 && pts[0].e.pre) els.push({ t: 'foldDots', x1: pts[0].x, y1: pts[0].y, x2: pts[1].x, y2: pts[1].y, z: 2.5 });
    const lastP = pts[pts.length - 1];
    els.push({ t: 'foldArrow', x: lastP.x, y: lastP.y, x2: 880, z: 2.5 });
  }
  const fName = (mine) => font('sr', mine ? 700 : 400, 34);
  for (const p of pts) {
    const mine = p.e.n > 0;
    if (mine) els.push({ t: 'numDotHalo', x: p.x, y: p.y, n: p.e.n, z: 4 });
    else els.push({ t: 'circle', x: p.x, y: p.y, r: 10, fill: 'ink', stroke: 'paper', sw: 4, z: 4 });
    els.push({ t: 'text', s: ellipsize(M, fName(mine), p.e.name, 250), x: p.x, y: p.y + 74, f: fName(mine), c: mine ? 'acc' : 'ink', align: 'center', halo: 'paper', z: 5 });
    if (p.e.sub) els.push({ t: 'text', s: ellipsize(M, font('ds', 400, 34), p.e.sub, 250), x: p.x, y: p.y + 116, f: font('ds', 400, 34), c: 'ink2', align: 'center', halo: 'paper', z: 5 });
  }
  y = top + (rows - 1) * gap + 140 + 20;
  const left = env.today ? dn(DAY1000) - dn(env.today) : null;
  els.push({ t: 'text', s: '길은 지도 밖으로 이어짐', x: px0 + 48, y: y + baseline('sr', 34, 48), f: font('sr', 400, 34), c: 'ink2', z: 5 });
  y += 48;
  const tail = left == null ? '' : left > 0 ? `, ${N(left)}일 남음` : left === 0 ? ', 오늘이 그날' : `, ${N(-left)}일 지남`;
  els.push({ t: 'runs', x: px0 + 48, y: y + baseline('sr', 34, 48), runs: [{ s: `데뷔 1000일 · ${dot(DAY1000)}`, f: font('ds', 400, 34), c: 'ink' }, { s: tail, f: font('sr', 400, 34), c: 'ink2' }], z: 5 });
  y += 48 + 48;
  els.unshift({ t: 'plate2', x: px0, y: top0, w: px1 - px0, h: y - top0, z: 1 });
  return { key: 'fold', height: y + 10, els, meta: { entries: list.length } };
}

/* ---------- totals ---------- */
function planTotals(env) {
  const { S, M, pick, entry, period } = env;
  const rows = [];
  // daysSinceFirst counts from the very first watch; the 2026 view's head counts from Jan 1: say which one this is
  if (S.daysSinceFirst) rows.push({ a: period === '2026' && entry && entry < '2026-01-01' ? '입덕부터 걸은 날' : '걸은 날', v: N(S.daysSinceFirst), small: '일' });
  rows.push({ a: '본 리센느 영상', v: N(S.resceneCount ?? 0), small: '회', ring: true });
  if (S.completion?.total) rows.push({ a: '공식 영상 정주행', v: `${N(S.completion.seen)} / ${N(S.completion.total)}`, small: `남은 ${N(S.completion.total - S.completion.seen)}` });
  if (S.dawn) rows.push({ a: '새벽에 본 것', v: N(S.dawn.count), small: `번 · ${pct(S.dawn.share)}` });
  if (S.member?.name) rows.push({ a: '최애', v: S.member.name, small: `${N(S.member.counts[S.member.name])}회`, word: true });
  if (S.onTime?.total) rows.push({ a: '라방 정각 입장', v: `${N(S.onTime.count)} / ${N(S.onTime.total)}` });
  if (S.ytCount > 0) rows.push({ a: '리센느 비율', v: pct(S.share ?? 0), small: `유튜브 ${N(S.ytCount)}개 중` });
  if (S.streak) rows.push({ a: '연속 출석', v: N(S.streak.days), small: '일' });
  if (S.music) rows.push({ a: '유튜브 뮤직', v: N(S.music.plays), small: '번 재생' });
  if (S.search) rows.push({ a: '직접 검색', v: N(S.search.count), small: '번' });
  const els = [];
  const x0 = 72;
  const x1 = 928;
  let y = 120;
  els.push({ t: 'kick', s: '합계', x: x0, y, c: 'ink2', z: 5 });
  y += 48;
  els.push({ t: 'text', s: '이 지도에 적힌 것', x: x0, y: y + 8 + baseline('sr', 56, 72), f: font('sr', 700, 56), c: 'ink', ls: -1.5, z: 5 });
  y += 80 + 40;
  els.push({ t: 'rule', x1: x0, y1: y, x2: x1, y2: y, c: 'ink', w: 1.5, z: 4 });
  const R = rngFor(env.seed, 'totals');
  for (const r of rows) {
    const fA = font('sr', 400, 38);
    const fV = r.word ? font('sr', 700, 48) : font('ds', 400, 64);
    const fSm = font('sr', 400, 34);
    const base = y + 20 + baseline(r.word ? 'sr' : 'ds', r.word ? 48 : 64, 64);
    els.push({ t: 'text', s: r.a, x: x0, y: y + 24 + baseline('sr', 38, 56), f: fA, c: 'ink', z: 5 });
    const wSm = r.small ? M(fSm, r.small) : 0;
    const smX = x1 - wSm;
    if (r.small) els.push({ t: 'text', s: r.small, x: smX, y: base, f: fSm, c: 'ink2', z: 5 });
    const vx1 = r.small ? smX - 12 : x1;
    const wv = textWidth(M, fV, r.v, -1);
    els.push({ t: 'text', s: r.v, x: vx1, y: base, f: fV, c: 'acc', align: 'right', ls: -1, z: 5 });
    if (r.ring) {
      const spanW = wv + (r.small ? 12 + wSm : 0);
      const cx = vx1 - wv + spanW / 2;
      const cy = base - 0.3505 * 64 + 1;
      const rx = spanW / 2 + 22 + 2;
      const ry = Math.max(64 * 0.47, 64 * 0.4 + 22);
      els.push({ t: 'hring', cx, cy, rx, ry, seed: Math.floor(R() * 4294967296), z: 8 });
      const say = pick(SAYS.total, 'total');
      const sw = M(font('sn', 800, 38), say);
      const sx = cx - rx - 86 - sw;
      if (sx > x0 + M(fA, r.a) + 20) {
        els.push({ t: 'say', s: say, x: sx, y: cy - 24 + baseline('sn', 38, 48), z: 8 });
        els.push({ t: 'arrow', x1: sx + sw + 12, y1: cy + 2, x2: cx - rx - 14, y2: cy + 8, seed: Math.floor(R() * 4294967296), z: 8 });
      }
    }
    y += 101;
    els.push({ t: 'rule', x1: x0, y1: y, x2: x1, y2: y, c: 'rule', w: 1, z: 4 });
  }
  return { key: 'totals', height: y + 40, els, meta: { rows: rows.length } };
}

/* ---------- 바람 지수: other channels by name only ---------- */
function planOthers(env) {
  const { S, M, L } = env;
  const o = S.others ?? null;
  const named = (o?.top ?? []).filter((x) => x.ch);
  const q = o ? L('others') : null;
  const els = [];
  const x0 = 72;
  const x1 = 928;
  let y = 110;
  els.push({ t: 'kick', s: '바람 지수', x: x0, y, c: 'acc', z: 5 });
  y += 48;
  els.push({ t: 'text', s: '리센느 말고 본 채널', x: x0, y: y + 8 + baseline('sr', 56, 72), f: font('sr', 700, 56), c: 'ink', ls: -1.5, z: 5 });
  y += 80 + 30;
  els.push({ t: 'rule', x1: x0, y1: y, x2: x1, y2: y, c: 'ink', w: 1.5, z: 4 });
  const fA = font('sr', 400, 38);
  const fV = font('ds', 400, 64);
  const fSm = font('sr', 400, 34);
  for (const r of named) {
    const base = y + 20 + baseline('ds', 64, 64);
    const v = N(r.count);
    const wSm = M(fSm, '번');
    const wv = textWidth(M, fV, v, -1);
    els.push({ t: 'text', s: ellipsize(M, fA, r.ch, x1 - x0 - wv - wSm - 60), x: x0, y: y + 24 + baseline('sr', 38, 56), f: fA, c: 'ink', z: 5 });
    els.push({ t: 'text', s: '번', x: x1 - wSm, y: base, f: fSm, c: 'ink2', z: 5 });
    els.push({ t: 'text', s: v, x: x1 - wSm - 12, y: base, f: fV, c: 'ink', align: 'right', ls: -1, z: 5 });
    y += 101;
    els.push({ t: 'rule', x1: x0, y1: y, x2: x1, y2: y, c: 'rule', w: 1, z: 4 });
  }
  y += 24;
  if (o?.ratio != null) {
    const s = o.ratio >= 0.1 || o.ratio === 0 ? `리센느 1번 볼 때 딴 영상 ${dec(o.ratio)}번` : `리센느 ${N(1 / o.ratio)}번 볼 때 딴 영상 1번`;
    els.push({ t: 'text', s, x: x0, y: y + baseline('sr', 38, 56), f: font('sr', 400, 38), c: 'ink2', z: 5 });
    y += 56 + 8;
  }
  // nothing to name: the other videos have no channel name in the record, or there are no other videos at all
  const line = q ?? (named.length && o.total ? `딴 영상 ${N(o.total)}개 리센느는 0개 ㅋㅋ 바람 인정`
    : o?.total ? `딴 영상 ${N(o.total)}개는 채널 이름이 기록에 없음 ㅋㅋ 증거 불충분` : '딴 채널 기록 0 리센느 외길 인증');
  const f = font('sn', 800, 40);
  for (const l of wrapBalanced(M, f, line, x1 - x0, 3, -1.2)) { els.push({ t: 'text', s: l, x: x0, y: y + baseline('sn', 40, 56), f, c: 'q', ls: -1.2, z: 5 }); y += 56; }
  return { key: 'others', height: y + 40, els, meta: { fallback: !q } };
}

/* ---------- 칭호 + 입덕 기수 ---------- */
function planTitle(env) {
  const { S, M, L } = env;
  const els = [];
  const top = 128;
  let y = top + 88;
  els.push({ t: 'kick', s: '칭호', x: 72, y, c: 'kickInk', z: 5 });
  y += 48 + 28;
  const ttl = chooseTitle(S);
  const hasStamp = !!S.daysSinceFirst;
  const widths = (n) => (i) => (hasStamp && i === 0 ? 1000 - 72 - 52 - 230 - 30 - 72 : 1000 - 144);
  let px = 122;
  let lines = null;
  for (const p of [122, 116, 110, 104, 98, 92]) {
    const l = wrapVar(M, font('sr', 800, p), ttl, widths(p), -7 * (p / 122));
    if (l.length <= 2) { px = p; lines = l; break; }
  }
  if (!lines) {
    for (px = 122; ; px -= 14) {
      lines = wrapVar(M, font('sr', 800, px), ttl, widths(px), -7 * (px / 122));
      if (lines.length <= 3 || px <= 72) break;
    }
  }
  const lh = Math.round(px * 1.15);
  for (const l of lines) {
    els.push({ t: 'text', s: l, x: 72, y: y + baseline('sr', px, lh), f: font('sr', 800, px), c: 'titleText', ls: -7 * (px / 122), z: 5 });
    y += lh;
  }
  if (hasStamp) els.push({ t: 'stamp', cx: 1000 - 52 - 115, cy: top + 52 + 115, size: 208, big: N(S.daysSinceFirst), small: '일째', z: 6 });
  if (S.entryEra) {
    y += 44;
    const fK = font('sr', 700, 34);
    const fE = font('sr', 800, 48);
    const kw = M(fK, '입덕 기수');
    const ew = textWidth(M, fE, S.entryEra.label, 1);
    const bw = 28 + kw + 24 + Math.min(ew, 856 - 28 - kw - 24 - 28) + 28;
    els.push({ t: 'badge', x: 72, y, w: bw, h: 84, z: 5 });
    els.push({ t: 'text', s: '입덕 기수', x: 72 + 28, y: y + 54, f: fK, c: 'accN', z: 6 });
    els.push({ t: 'text', s: ellipsize(M, fE, S.entryEra.label, 856 - 28 - kw - 24 - 28, 1), x: 72 + 28 + kw + 24, y: y + 59, f: fE, c: 'titleText', ls: 1, z: 6 });
    y += 84;
    const era = L('era');
    if (era) {
      y += 26;
      const f = font('sn', 800, 38);
      for (const l of wrapBalanced(M, f, era, 856, 2, -1)) { els.push({ t: 'text', s: l, x: 72, y: y + baseline('sn', 38, 54), f, c: 'titleText', ls: -1, z: 6 }); y += 54; }
    }
  }
  y += 96;
  els.unshift({ t: 'box', x: 0, y: top, w: W, h: y - top, fill: 'ink', z: 1 });
  return { key: 'title', height: y, els, meta: { title: ttl } };
}

/** Wrap with a different width per line (the first title line stops before the stamp). */
function wrapVar(M, f, s, widthOf, ls) {
  const words = [];
  for (const w of String(s).split(/\s+/).filter(Boolean)) {
    if ([...w].length === 1 && words.length) words[words.length - 1] += ` ${w}`; else words.push(w);
  }
  const lines = [];
  let cur = '';
  for (const w of words) {
    const cand = cur ? `${cur} ${w}` : w;
    if (textWidth(M, f, cand, ls) <= widthOf(lines.length)) cur = cand;
    else { if (cur) lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

/* ---------- closing line, legend, foot ---------- */
function planLast(env) {
  const { M, L } = env;
  const q = L('outro') ?? '';
  const f = font('sn', 800, 46);
  const els = [];
  let y = 96;
  for (const l of wrapBalanced(M, f, q, 856, 3, -1.5)) { els.push({ t: 'text', s: l, x: 500, y: y + baseline('sn', 46, 64), f, c: 'q', align: 'center', ls: -1.5, z: 5 }); y += 64; }
  return { key: 'last', height: y + 24, els, meta: {} };
}

function planLegend() {
  const els = [];
  const x0 = 72;
  let y = 96;
  els.push({ t: 'rule', x1: x0, y1: y, x2: 928, y2: y, c: 'ink', w: 1.5, z: 4 });
  y += 40;
  const items = [['mine', '내 기록'], ['dot', '모두의 명소'], ['place', '실제 장소'], ['road', '내가 걸은 길'], ['dots', '기록 없는 길'], ['far', '먼 길']];
  items.forEach(([k, s], i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = x0 + col * 444;
    const yy0 = y + row * 80;
    els.push({ t: 'legendIcon', k, x: x + 32, y: yy0 + 28, z: 4 });
    els.push({ t: 'text', s, x: x + 84, y: yy0 + 4 + baseline('sr', 34, 48), f: font('sr', 400, 34), c: 'ink', z: 5 });
  });
  y += 3 * 80;
  return { key: 'legend', height: y + 10, els, meta: {} };
}

function planFoot(env, real) {
  const els = [];
  let y = 96;
  const title = env.period === '2026' ? '26년 너튜브 결산 · 리센느편' : '너튜브 결산 · 리센느편 · 입덕부터';
  const line = (s, f, c, lh) => { els.push({ t: 'text', s, x: 500, y: y + baseline('sr', Number(/(\d+)px/.exec(f)[1]), lh), f, c, align: 'center', z: 5 }); y += lh; };
  line(title, font('sr', 400, 34), 'ink2', 48);
  if (env.example) line('예시 그림 · 실제 기록 아님', font('sr', 400, 34), 'acc', 48);
  line(SITE, font('sr', 400, 34), 'ink2', 48);
  if (real) line(`지도 ${ATTRIBUTION}`, font('sr', 400, 19), 'ink2', 40);
  return { key: 'foot', height: y + 88, els, meta: {} };
}
