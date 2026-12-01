// Every one-liner on the recap image, and how each card picks one.
// Voice (user-approved 12-01): a gallery comment on a friend's record, calibrated on real 컨갤/리센느갤 text.
// Every line goes all the way to one side:
//   까 = 돌려까기     roast the fan's own record hard
//   칭 = 낯부끄 칭찬  praise it so grandly it is embarrassing
// Tease only the fan: never the members, the group, other fans or other channels. Facts only from Stats.
// Lines stay <= 32 characters after filling (one line at >= 34px on a 1000px image).
import { dateStr, dayNum } from './kst.js?v=20261202g';

const T = (min, block) => {
  const rows = block.split('\n').map((s) => s.trim()).filter(Boolean);
  return { min, lines: rows.map((r) => r.slice(2)), modes: rows.map((r) => r[0]) };
};

/* ---------- formatting (Korean, KST) ---------- */
export const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const dec = (x) => {
  const s = (Math.round(x * 10) / 10).toFixed(1);
  return s.endsWith('.0') ? s.slice(0, -2) : s;
};
const ratioKo = (x) => (x < 1 ? String(Number(x.toFixed(2))) : dec(x));
const dur = (min) => (min < 60 ? `${min}분` : `${Math.floor(min / 60)}시간${min % 60 ? ` ${min % 60}분` : ''}`);
const dateKo = (ymd) => `${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일`;
const clockKo = (hhmm) => hhmm.replace(/^0(?=\d)/, '');
const clip = (s, n) => {
  const a = [...String(s).trim()];
  return a.length > n ? `${a.slice(0, n - 1).join('')}…` : a.join('');
};
/** KST hour → '새벽 4시', '밤 11시' … */
export const hourKo = (h) => (h === 0 ? '밤 12시' : h < 5 ? `새벽 ${h}시` : h < 9 ? `아침 ${h}시` : h < 12 ? `오전 ${h}시`
  : h === 12 ? '낮 12시' : h < 18 ? `오후 ${h - 12}시` : h < 21 ? `저녁 ${h - 12}시` : `밤 ${h - 12}시`);
/** Days since the first watch → '40일차' / '3년차' (the 3rd year starts on day 730). */
export const tenure = (d) => (d == null ? null : d < 365 ? `${d}일차` : `${Math.floor(d / 365) + 1}년차`);

// Song names as the gallery writes them (데자뷰 47 : 데자뷔 1 in the collected posts). 'UhUh' stays English.
const SONGS = {
  YoYo: '요요', 'LOVE ATTACK': '러브어택', 'New World': '뉴월드', Pinball: '핀볼', 'ピンボール (Pinball)': '핀볼', 'Glow Up': '글로우업',
  'Deja Vu': '데자뷰', 'Heart Drop': '하트드롭', Bloom: '블룸', Runaway: '런어웨이', With: '위드', 'Pretty Girl': '프리티걸',
};
const SONG_LC = new Map(Object.entries(SONGS).map(([k, v]) => [k.toLowerCase(), v]));
export const songKo = (name) => (name ? SONG_LC.get(String(name).trim().toLowerCase()) ?? null : null);
const SHOWS = { 'M COUNTDOWN': '엠카', 음악중심: '음중', 인기가요: '인가', 뮤직뱅크: '뮤뱅', 쇼챔피언: '쇼챔', 더쇼: '더쇼' };
const ENTRY = ['other', 'short', 'stage', 'mv', 'fancam', 'live', 'content'];

/* ---------- seeds ---------- */
export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(str)) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
/** Same record + same period → same seed → same lines. */
export const seedOf = (s) => fnv1a([s.period, s.first?.t ?? '', s.resceneCount ?? 0, (s.top3 ?? []).map((x) => x.id).join(',')].join('|'));

/* ---------- picking ---------- */
export const fill = (line, vars = {}) => line.replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k])));

const holes = (line) => [...line.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
function tierOf(key, value) {
  const tiers = LINES[key];
  if (!tiers) throw new Error(`unknown card: ${key}`);
  let tier = tiers[0];
  for (const t of tiers) if (t.min <= value) tier = t;
  return tier;
}

/** tier = last with min <= value; line = lines[seed % n]; {name} placeholders filled from vars. */
export function pickLine(key, value, seed, vars = {}) {
  const tier = tierOf(key, value);
  return fill(tier.lines[(seed >>> 0) % tier.lines.length], vars);
}

/** Like pickLine, but a line that needs a value the card left out (null) is never chosen. */
function pickUsable(key, value, seed, vars) {
  const tier = tierOf(key, value);
  const ok = tier.lines.filter((l) => holes(l).every((k) => vars[k] != null));
  const pool = ok.length ? ok : tier.lines;
  return fill(pool[(seed >>> 0) % pool.length], vars);
}

/**
 * Card → {value (tier number), vars (display strings)} from Stats, or null when the card has no data.
 * The renderer decides which cards to draw; these only say what a line for that card would need.
 */
export const CARDS = {
  first: (s) => (s.first && s.daysSinceFirst ? { value: s.daysSinceFirst, vars: { d: num(s.daysSinceFirst), date: dateKo(s.first.date ?? dateStr(s.first.t)) } } : null),
  total: (s) => (s.resceneCount > 0 ? { value: s.resceneCount, vars: { n: num(s.resceneCount) } } : null),
  top3: (s) => (s.top3?.length ? { value: s.top3[0].count, vars: { n: num(s.top3[0].count) } } : null),
  fancam: (s) => (s.fancam ? { value: s.fancam.count, vars: { n: num(s.fancam.count), who: s.fancam.member ? `${s.fancam.member} 직캠` : '이 직캠' } } : null),
  member: (s) => (s.member?.name ? { value: s.member.counts[s.member.name], vars: { name: s.member.name, n: num(s.member.counts[s.member.name]) } } : null),
  memberAll: (s) => {
    if (!s.member || s.member.name) return null;
    const sum = Object.values(s.member.counts).reduce((a, b) => a + b, 0);
    return { value: sum, vars: { n: num(sum) } };
  },
  trend: (s) => {
    const t = s.memberTrend;
    if (!t || t.length < 2) return null;
    let sw = 0;
    for (let i = 1; i < t.length; i++) if (t[i].name !== t[i - 1].name) sw++;
    return { value: sw, vars: { a: t[0].name, b: t[t.length - 1].name, n: num(sw) } };
  },
  dawn: (s) => (s.dawn ? {
    value: Math.round(s.dawn.share * 100),
    vars: { n: num(s.dawn.count), p: pct(s.dawn.share), at: s.dawn.latest?.clock ? `새벽 ${clockKo(s.dawn.latest.clock)}` : '새벽' },
  } : null),
  peak: (s) => (s.peak ? { value: s.peak.count, vars: { n: num(s.peak.count), date: dateKo(s.peak.date) } } : null),
  comeback: (s) => (s.comeback ? {
    value: s.comeback.ratio ?? 99,
    vars: { r: s.comeback.ratio == null ? null : ratioKo(s.comeback.ratio), b: dec(s.comeback.before), a: dec(s.comeback.after) },
  } : null),
  fast: (s) => {
    const b = s.fastest?.best;
    return b && b.lagMin < 60 ? { value: b.lagMin, vars: { m: `${Math.max(1, b.lagMin)}분`, n: num(s.fastest.within1h) } } : null;
  },
  slow: (s) => {
    const b = s.fastest?.best;
    if (!b || b.lagMin < 60) return null;
    const h = Math.floor(b.lagMin / 60);
    return { value: h, vars: { m: h < 24 ? `${h}시간` : `${num(Math.floor(h / 24))}일` } };
  },
  live: (s) => (s.live ? { value: s.live.realtime, vars: { n: num(s.live.realtime), w: num(s.live.watched) } } : null),
  search: (s) => (s.search ? { value: s.search.count, vars: { n: num(s.search.count), q: clip(s.search.top, 8) } } : null),
  streak: (s) => (s.streak ? { value: s.streak.days, vars: { d: num(s.streak.days) } } : null),
  shareLow: (s) => (s.resceneCount > 0 && s.ytCount > 0 && s.share < 0.5 ? {
    value: Math.round(s.share * 100),
    vars: { p: pct(s.share), rest: s.share < 0.01 ? `${(100 - s.share * 100).toFixed(1)}%` : `${100 - Math.round(s.share * 100)}%` },
  } : null),
  // 100 only when every YouTube watch was RESCENE; 99.6% stays in the 95 tier as '99%'
  shareHigh: (s) => {
    if (!(s.ytCount > 0 && s.share >= 0.5)) return null;
    const v = s.share >= 1 ? 100 : Math.min(99, Math.round(s.share * 100));
    return { value: v, vars: { p: `${v}%` } };
  },
  music: (s) => (s.music ? { value: s.music.plays, vars: { n: num(s.music.plays) } } : null),
  year: (s) => (s.yearVideo ? { value: s.yearVideo.count, vars: { n: num(s.yearVideo.count) } } : null),
  little: (s) => (s.little && !s.lapsed ? { value: s.resceneCount, vars: { n: num(s.resceneCount) } } : null),
  outro: (s) => ({ value: s.resceneCount ?? 0, vars: { n: num(s.resceneCount ?? 0) } }),
  entryPath: (s) => (s.entryPath ? { value: Math.max(0, ENTRY.indexOf(s.entryPath)), vars: {} } : null),
  firstFancam: (s) => {
    if (!s.firstFancam) return null;
    const d = s.first ? Math.max(0, dayNum(s.firstFancam.t) - dayNum(s.first.t)) : 0;
    return { value: d, vars: { d: num(d), who: s.firstFancam.member ? `${s.firstFancam.member} 직캠` : '직캠' } };
  },
  firstSearch: (s) => {
    if (!s.firstSearch) return null;
    const d = s.first ? Math.max(0, dayNum(s.firstSearch.t) - dayNum(s.first.t)) : 0;
    return { value: d, vars: { q: clip(s.firstSearch.q, 8), d: num(d) } };
  },
  hours: (s) => (s.peakHour == null ? null : { value: s.peakHour, vars: { h: hourKo(s.peakHour) } }),
  weekday: (s) => (s.weekday ? { value: s.weekday.day, vars: { wd: `${s.weekday.label}요일`, n: num(s.weekday.count) } } : null),
  binge: (s) => (s.binge ? {
    value: s.binge.count,
    vars: { n: num(s.binge.count), t: dur(Math.max(1, s.binge.minutes)), date: dateKo(dateStr(s.binge.start)) },
  } : null),
  hiatus: (s) => (s.hiatus ? { value: s.hiatus.days, vars: { d: num(s.hiatus.days) } } : null),
  onlyDays: (s) => (s.onlyDays > 0 ? { value: s.onlyDays, vars: { n: num(s.onlyDays) } } : null),
  dayRepeat: (s) => (s.dayRepeat ? { value: s.dayRepeat.count, vars: { n: num(s.dayRepeat.count), date: dateKo(s.dayRepeat.date) } } : null),
  pair: (s) => (s.pair ? { value: s.pair.count, vars: { a: s.pair.a, b: s.pair.b, n: num(s.pair.count) } } : null),
  song: (s) => (s.song ? {
    value: s.song.count,
    // {v} lines ('버전 N개 수집') only make sense with a few versions; below 3 those lines are skipped
    vars: { song: songKo(s.song.name) ?? `'${clip(s.song.name, 6)}'`, n: num(s.song.count), v: s.song.versions >= 3 ? num(s.song.versions) : null },
  } : null),
  shows: (s) => {
    if (!s.shows?.length) return null;
    const total = s.shows.reduce((a, x) => a + x.count, 0);
    return { value: total, vars: { show: SHOWS[s.shows[0].show] ?? clip(s.shows[0].show, 4), n: num(s.shows[0].count), t: num(total) } };
  },
  completion: (s) => {
    const c = s.completion;
    if (!c || !c.total) return null;
    const left = c.total - c.seen;
    return {
      value: left === 0 ? 100 : Math.min(99, Math.floor((c.seen / c.total) * 100)),
      vars: { seen: num(c.seen), total: num(c.total), left: num(left), p: left === 0 ? '100%' : `${Math.min(99, Math.round((c.seen / c.total) * 100))}%` },
    };
  },
  onTime: (s) => {
    const o = s.onTime;
    if (!o || !o.total) return null;
    return { value: o.count === 0 ? 0 : Math.max(1, Math.round((o.count / o.total) * 100)), vars: { n: num(o.count), m: num(o.total) } };
  },
  lowest: (s) => (s.lowest ? { value: s.lowest.views, vars: { v: num(s.lowest.views) } } : null),
  backfill: (s) => (s.backfill > 0 ? { value: s.backfill, vars: { n: num(s.backfill) } } : null),
  anniv: (s) => {
    const a = s.anniv;
    if (!a || !a.total) return null;
    const value = a.attended === a.total ? 100 : a.attended === 0 ? 0 : Math.max(1, Math.min(99, Math.floor((a.attended / a.total) * 100)));
    return { value, vars: { n: num(a.attended), m: num(a.total), miss: num(a.total - a.attended) } };
  },
  others: (s) => {
    const o = s.others;
    const top = o?.top?.find((x) => x.ch);
    if (!o || o.ratio == null || !top) return null;
    return { value: o.ratio, vars: { ch: clip(top.ch, 8), n: num(top.count), t: num(o.total), x: dec(o.ratio) } };
  },
  era: (s) => (s.entryEra ? { value: ERA_GROUP[s.entryEra.key] ?? 5, vars: { label: s.entryEra.label } } : null),
};

// 36. 입덕 기수: data/eras.json keys → line group (0 데뷔 전 … 5 newest; eras added later count as newest)
const ERA_GROUP = { predebut: 0, debut: 1, loveattack: 1, glowup: 2, dejavu: 2, nayeonsu: 2, bloom: 3, anwon: 3, geoje: 3, reverse: 4, firstwin: 4, with: 5 };

// 37. 그날의 나: one story marker on the map → which group of kickers fits that day
const BIG_DAYS = new Set(['comeback', 'win', 'debut', 'award', 'milestone', 'concert']);
// '바로' (right away) only with proof: lagMin = minutes from the marker video's upload to the fan's watch (optional in Stats).
const fastProof = (d) => d.lagMin != null && d.lagMin <= 60;
function thatDayGroup(d) {
  if (d.sawVideo && d.sawAt) return fastProof(d) ? 5 : 4; // saw that marker's own video that day (5: within an hour of upload)
  if (d.count === 0) return 0; // nothing that day
  if (d.kind === 'birthday') return 2;
  if (d.count >= 10 && BIG_DAYS.has(d.kind)) return 3;
  return 1;
}
/**
 * Map label for one thatDay item: note + a gallery-voice kicker, each <= 20 characters.
 * note: '그날 나: 14개', or '그날 봄 22:04' when that marker's video was watched that day,
 * or '바로 봄 22:04' only when item.lagMin <= 60 proves it (Ruling Q: never claim 바로 without proof).
 */
export function thatDayLine(d, seed) {
  const at = d.sawAt ? clockKo(d.sawAt) : null;
  const note = d.sawVideo && at ? `${fastProof(d) ? '바로' : '그날'} 봄 ${at}` : `그날 나: ${num(d.count)}개`;
  const kicker = pickUsable('thatDay', thatDayGroup(d), fnv1a(`${seed >>> 0}|thatDay|${d.date}`), { n: num(d.count), at });
  return { note, kicker };
}
function pct(x) {
  return `${x > 0 && x < 0.01 ? (x * 100).toFixed(1) : Math.round(x * 100)}%`;
}

/**
 * The line for one card from real Stats (per-card seed so cards don't all pick the same slot), or null.
 * 'thatDay' is per map marker: pass the stats.thatDay item as `item` (same kicker as thatDayLine).
 */
export function lineFor(key, stats, seed, item) {
  if (key === 'thatDay') return item ? thatDayLine(item, seed).kicker : null;
  const a = CARDS[key]?.(stats);
  if (!a) return null;
  return pickUsable(key, a.value, fnv1a(`${seed >>> 0}|${key}`), a.vars);
}

/** Longest realistic values per card — the bank is tested against these (and the dump uses its own). */
export const SAMPLE_VARS = {
  first: { d: '1,000', date: '12월 31일' },
  total: { n: '12,345' },
  top3: { n: '999' },
  fancam: { n: '999', who: '미나미 직캠' },
  member: { name: '미나미', n: '9,999' },
  memberAll: { n: '9,999' },
  trend: { a: '미나미', b: '미나미', n: '12' },
  dawn: { n: '9,999', p: '100%', at: '새벽 0:59' },
  peak: { n: '999', date: '12월 31일' },
  comeback: { r: '12.5', b: '12.5', a: '99.9' },
  fast: { m: '59분', n: '999' },
  slow: { m: '999일' },
  live: { n: '999', w: '999' },
  search: { n: '9,999', q: '가나다라마바사…' },
  streak: { d: '999' },
  shareLow: { p: '0.4%', rest: '99.6%' },
  shareHigh: { p: '100%' },
  music: { n: '12,345' },
  year: { n: '999' },
  little: { n: '4' },
  outro: { n: '12,345' },
  entryPath: {},
  firstFancam: { d: '999', who: '미나미 직캠' },
  firstSearch: { q: '가나다라마바사…', d: '999' },
  hours: { h: '오전 11시' },
  weekday: { wd: '수요일', n: '9,999' },
  binge: { n: '999', t: '23시간 59분', date: '12월 31일' },
  hiatus: { d: '999' },
  onlyDays: { n: '999' },
  dayRepeat: { n: '999', date: '12월 31일' },
  pair: { a: '미나미', b: '제나', n: '9,999' },
  song: { song: "'가나다라마…'", n: '9,999', v: '999' },
  shows: { show: '쇼챔', n: '999', t: '9,999' },
  completion: { seen: '1,870', total: '1,870', left: '1,870', p: '100%' },
  onTime: { n: '999', m: '999' },
  lowest: { v: '9,999,999' },
  backfill: { n: '1,870' },
  anniv: { n: '99', m: '99', miss: '99' },
  others: { ch: '가나다라마바사…', n: '9,999', t: '99,999', x: '999' },
  era: { label: 'LOVE ATTACK 기수' },
  thatDay: { n: '1,234', at: '23:59' },
};
// Where the tier bounds a value's size, test each tier with its own longest value.
const SAMPLE_TIERS = {
  lowest: [{ v: '99' }, { v: '999' }, { v: '9,999' }, { v: '99,999' }, { v: '9,999,999' }],
  era: [{ label: '데뷔 전 기수' }, { label: 'LOVE ATTACK 기수' }, { label: 'Glow Up 기수' }, { label: '거제 야호 기수' }, { label: '첫 1위 기수' }, { label: '새로 생긴 시기 기수' }],
};
export const sampleFor = (key, tierIndex) => ({ ...SAMPLE_VARS[key], ...(SAMPLE_TIERS[key]?.[tierIndex] ?? {}) });

/* =====================================================================
   THE BANK. Card order follows the spec (1–17, then 18–35).
   Each tier: 5 lines, '까 …' (돌려까기) or '칭 …' (낯부끄 칭찬).
   ===================================================================== */
export const LINES = {
  // 1. 입덕 추정일 — value: days since the first RESCENE video in the record. {d} days, {date} that day
  first: [
    T(0, `
      까 {d}일차 뉴비 주제에 결산부터 뽑음 ㅋㅋ
      칭 {d}일 만에 결산 입갤 될성부른 리마인
      까 {d}일 됐다고 결산 뽑는 거 보소
      칭 {d}일차가 이 정도면 1년 뒤엔 고인물 확정
      칭 {date} 첫 리센느 기념 국경일 지정 ㄱㄱ
    `),
    T(100, `
      까 {d}일째면 이제 빠져나가긴 글렀음
      칭 {d}일 버틴 덕력 이제 어엿한 리마인
      까 {d}일 요약하면 리센느 봄 끝 ㅋㅋ
      칭 {d}일째 한 우물만 팜 이 집념 표창감
      까 {d}일차면 뉴비 소리 듣기엔 양심 없음
    `),
    T(365, `
      칭 {d}일째 돌잔치 열어 드려야 함
      까 {d}일째인데 안 질리는 게 제일 신기함
      칭 리센느 {d}일차 리마인 호적 등재 완료
      까 {d}일이면 고인물 냄새 솔솔 남 ㅋㅋ
      칭 {d}일 리센느 외길 인생 존경합니다
    `),
    T(730, `
      칭 {d}일째 리센느 역사 산증인 등판 ㄷㄷ
      까 {d}일째면 고인물 중에 고인물 화석 직전
      칭 이분 {d}일째임 다들 예의 갖추셈
      까 {d}일 덕질을 한 장으로 요약당함 ㅋㅋ
      칭 {date}부터 {d}일 이건 위인전에 실려야 함
    `),
  ],

  // 2. 총 횟수 — value: RESCENE watches. {n}
  total: [
    T(0, `
      까 리센느 {n}번 아직 무료 체험판 단계
      칭 {n}번이 끝이 아님 이건 전설의 1화임
      까 {n}번 보고 결산 뽑음 시작이 반이긴 함 ㅋㅋ
      칭 {n}번으로 시작 앞날이 창창함
      까 {n}번이면 리센느 쪽에선 지나가던 행인
    `),
    T(100, `
      까 리센느 {n}번 라이트한 척하기엔 늦었음
      칭 {n}번 리센느 시청료 꼬박꼬박 납부 중
      까 {n}번 보고 아직 입덕 부정 중이면 양심 없음
      칭 {n}번이면 모범 리마인 상장감
      까 {n}번이면 이제 빼도 박도 못 함 ㅋㅋ
    `),
    T(500, `
      칭 리센느 {n}번 이 정도면 채널 관리자급
      까 {n}번 봤으면 리센느 쪽 사람 빼박
      칭 {n}번 시청 리센느 조회수 책임지는 분 등장
      까 {n}번 보고 라이트팬이라 하면 그건 사기 ㅋㅋ
      칭 {n}번 본 사람한테 개추 박고 가셈
    `),
    T(2000, `
      칭 {n}번 ㄷㄷ 리센느 조회수 공로자
      까 {n}번이면 리센느 채널에 전입신고 하셈
      칭 {n}번 시청 동상 세워 드려야 함
      까 {n}번 보는 동안 딴 건 뭐 봤는지 궁금함 ㅋㅋ
      칭 {n}번이면 1황 맞음 이견 없음
    `),
    T(5000, `
      칭 리센느 {n}번 이건 국보로 지정해야 됨
      까 {n}번 ㅋㅋ 이 정도면 리센느 채널 지박령
      칭 {n}번 시청 기네스 말고 우주 기록으로 가야 함
      까 {n}번 본 거 갤에 올리면 다들 무서워할 듯
      칭 {n}번 본 분 등장 다들 일어나서 박수
    `),
  ],

  // 3. 무한 반복 1위 — value: plays of the most-repeated video. {n}
  top3: [
    T(0, `
      까 제일 많이 본 게 {n}번 다회차는 아직 무리
      칭 한 영상 {n}번 이 절제력 존경함
      까 최다 반복 {n}번 ㅋㅋ 반복 버튼 고장 남?
      칭 {n}번 돌려봄 아껴 보는 미식가 스타일
      까 {n}번 돌려본 게 1위 회차 부족 심각함
    `),
    T(5, `
      칭 같은 영상 {n}번 이 집중력 상 줘야 함
      까 {n}번 돌려봤으면 다음 장면 이미 외웠을 듯
      칭 {n}회차 달성 다회차 장인 등장
      까 {n}번 본 거 다 들킴 기록은 거짓말 안 함 ㅋㅋ
      칭 {n}번 돌려본 정성 리센느 본사에 전달함
    `),
    T(15, `
      까 {n}번 돌려봄 재생 버튼 닳겠다 ㅋㅋ
      칭 같은 영상 {n}번 회차 명인 칭호 드림
      까 {n}번이나 봤으면 이제 눈 감고도 재생됨
      칭 {n}회차 이분 앞에서 다회차 자랑 금지
      까 {n}번 봤는데 아직 볼 게 남았냐고
    `),
    T(30, `
      칭 같은 영상 {n}번 ㄷㄷ 기네스 측에 연락 드렸습니다
      까 {n}번이면 이제 그 영상이 님을 무서워함
      칭 {n}회차 시청 다회차 명예 훈장 수여
      까 {n}번 돌려본 거 실화냐 정신 차리셈 ㅋㅋ
      칭 같은 걸 {n}번 이 끈기면 뭘 해도 성공함
    `),
    T(60, `
      칭 같은 영상 {n}번 이건 문화재로 보호해야 함
      까 {n}번 ㅋㅋ 그 영상 조회수 그래프에 님만 보임
      칭 {n}회차 다회차계의 1황 등극
      까 {n}번 본 영상 또 틀면 유튜브가 말릴 듯
      까 같은 거 {n}번 혹시 반복 재생 켜 두고 잊음?
    `),
  ],

  // 4. 최애 직캠 — value: plays of the top fancam. {n}, {who} '미나미 직캠' | '이 직캠'
  fancam: [
    T(0, `
      까 {who} {n}번 맛보기만 하고 감
      칭 {who} {n}번 고르는 감은 좋음
      까 직캠 1위가 {n}번 ㅋㅋ 아직 입문 단계
      칭 {who} {n}번 시작부터 보는 눈이 다름
      까 {who} {n}번 보고 직캠 좀 안다 하면 곤란함
    `),
    T(5, `
      칭 {who} {n}번 감별사 자격 있음
      까 {who} {n}번 이제 동선까지 외웠을 듯 ㅋㅋ
      칭 {who} {n}번 직캠계 우수 시청자 선정
      까 {who} {n}번 이건 빼박 증거임
      칭 {who} {n}번 소믈리에 자격 취득
    `),
    T(15, `
      칭 {who} {n}번 직캠계 고트 등판
      까 {who} {n}번 카메라 흔들리는 데까지 외움 ㅋㅋ
      칭 {who} {n}번 이분 직캠 박물관 관장임
      까 {who}만 {n}번 편식 심함
      까 {who} {n}번 화질 깨질 때까지 본 듯
    `),
    T(40, `
      칭 {who} {n}번 ㄷㄷ 직캠계 살아 있는 전설
      까 {who} {n}번 프레임 단위로 외웠을 듯 ㅋㅋ
      칭 {who} {n}번 이 집념 노벨상 감
      까 {who} {n}번 솔직히 좀 무서움
      칭 {who} {n}번 명예의 전당 헌액
    `),
  ],

  // 5. 최애 멤버 — value: mentions of the top member. {name}, {n}
  member: [
    T(0, `
      까 최애 {name} {n}회 아직 탐색전
      칭 {name} {n}회 최애 고르는 안목 고급짐
      까 {name} {n}회로 최애 확정은 아직 이르다 ㅋㅋ
      칭 {name}단 신입 {n}회 입갤 환영합니다
      까 {name} {n}회 티 안 내려다 실패
    `),
    T(30, `
      칭 {name} {n}회 {name}단 우수 회원 인증
      까 {name} 이름만 {n}번 최애 들킴 ㅋㅋ
      칭 {name} {n}회 이 정성 {name}단 표창감
      까 {name} {n}회 최애 숨길 생각 1도 없음
      칭 {name} {n}회 이 정도면 공식 {name}단
    `),
    T(100, `
      칭 {name} {n}회 {name}단 간부급
      까 {name} {n}회 다른 멤버 영상은 언제 봄 ㅋㅋ
      칭 {name} {n}회 {name}단 종신 회원 등록
      까 {name} {n}회 이건 변명 불가
      칭 {name} 이름 {n}번 {name} 연구소장 취임
    `),
    T(300, `
      칭 {name} {n}회 {name}단 명예 회장으로 추대함
      칭 {name} {n}회 ㄷㄷ {name}학 박사 학위 수여
      까 {name} {n}회 유튜브가 {name} 전용 앱 됨 ㅋㅋ
      까 {name} {n}회 이쯤 되면 무섭다 진짜
      칭 {name} {n}회 {name}단 1황 등극
    `),
  ],

  // 5'. 최애는 리센느 전체 (no clear top member) — value: all member mentions. {n}
  memberAll: [
    T(0, `
      까 멤버 이름 {n}번밖에 안 나옴 최애 고르기 전
      칭 최애 미정 다섯 명 다 품는 큰 그릇
      까 최애 아직 못 고름 우유부단 인증 ㅋㅋ
      칭 올팬 선언 리센느 전체가 최애
      까 {n}번 중에 최애 0명 ㅋㅋ 줏대 실종
    `),
    T(20, `
      칭 멤버 이름 {n}번 골고루 올팬의 정석
      까 {n}번 봤는데 최애가 없음 다 좋은 거 다 앎 ㅋㅋ
      칭 다섯 명 골고루 {n}번 평화주의자 인증
      까 최애 물어보면 다 좋다고 할 타입
      칭 올팬 {n}번 리센느 전체를 품은 분
    `),
    T(100, `
      칭 멤버 이름 {n}번 다 골고루 ㄷㄷ 올팬계 원로
      까 {n}번 봐도 최애 미정 이건 일부러임 ㅋㅋ
      칭 리센느 전체 사랑 {n}번 올팬 끝판왕
      까 다섯 명 다 좋다는 거 빼박 증거 나옴
      칭 {n}번 골고루 이 공평함 판사 해도 됨
    `),
  ],

  // 6. 최애 변화 — value: how many times the monthly top member changed. {a} first, {b} latest, {n}
  trend: [
    T(0, `
      칭 {a} 말고는 안 보임 한결같음의 아이콘
      까 달마다 1위 {a} 다른 멤버도 기회 좀 줘라 ㅋㅋ
      칭 최애 {a} 고정 이 지조 동상감
      까 최애 {a}에서 한 번도 안 흔들림 고집 인정
      칭 흔들림 없이 {a} 의리 국가대표
    `),
    T(1, `
      까 {a}에서 {b}로 갈아탐 ㅋㅋ 다 봤음
      까 {a} 보다가 {b}한테 넘어감 기록 남음
      칭 {a}에서 {b}로 리센느 안에서 환승 성공
      까 {a}단에서 {b}단으로 이적 이적료 냄?
      칭 {b}로 갈아탄 결단력 리스펙
    `),
    T(2, `
      까 시즌 {n}번째 최애 바뀌는 중 ㅋㅋ
      칭 최애 {n}번 교체 리센느 골고루 사랑하는 분
      까 {n}번 갈아탄 기록 박제됨 변심 사유 제출
      칭 최애 {n}번 이동 리센느 멤버 투어 중
      까 달마다 최애 바뀜 시즌제 덕질
    `),
  ],

  // 7. 새벽 (00:00–04:59 KST) — value: dawn share in %. {n} dawn watches, {p} share, {at} '새벽 4:12' (latest) | '새벽'
  dawn: [
    T(0, `
      까 새벽 리센느 {p} 새벽반 지각생
      칭 {at}에도 리센느 드물어서 더 귀함
      까 새벽 비율 {p} 새벽 감성은 아직 없음 ㅋㅋ
      칭 새벽 {n}번 밤에도 출석 도장 찍는 분
      까 새벽 {n}번 새벽반 출석부에 이름만 있음
    `),
    T(5, `
      칭 새벽에 {n}번 새벽반 성실 회원
      까 {at}에 리센느 이 시간에 뭐 하는 중이었냐 ㅋㅋ
      까 새벽 {p} 슬슬 밤에 절여지는 중
      칭 새벽 {n}번 밤에도 리센느 지킴
      까 {at} 기록 남음 알리바이 실패
    `),
    T(15, `
      칭 새벽 {n}번 새벽반 반장 자격 충분
      까 새벽 {p} 해 지면 리센느 켜는 타입 ㅋㅋ
      칭 {at}에도 출석 이 성실함 표창감
      까 새벽 {n}번 밤마다 리센느 야간 순찰
      칭 새벽 감성 {p} 리센느 야간 수호대
    `),
    T(30, `
      까 {at}에 리센느 ㅋㅋ 부지런하다고 해야 되나
      칭 새벽에만 {n}번 이 시대 마지막 충신
      까 새벽 {p} 해 떠 있을 땐 뭐 함
      칭 새벽 {n}번 리센느 야간 경비 대장
      까 전체의 {p}가 새벽 낮이 더 어색할 듯 ㅋㅋ
    `),
    T(50, `
      칭 새벽이 {p} 리센느 새벽의 지배자
      까 절반 넘게 새벽에 봄 야행성 확정 ㅋㅋ
      칭 새벽 {n}번 밤을 리센느로 채움 존경
      까 새벽 {p} 낮에 리센느 보는 게 더 희귀함
      까 {at}에도 리센느 새벽이 본업임?
    `),
  ],

  // 8. 덕질 피크 — value: RESCENE watches on the busiest day. {n}, {date}
  peak: [
    T(0, `
      까 제일 많이 본 날이 {n}개 피크가 소박함
      칭 {date} 하루 {n}개 그날은 리센느 데이
      까 하루 최고가 {n}개 몰아 보기는 아직 무리 ㅋㅋ
      칭 {date}에 {n}개 아껴 보는 미덕 존경함
      까 {date} {n}개가 최고 기록 경신 시급
    `),
    T(10, `
      칭 {date} 하루 {n}개 그날 주인공은 님
      까 {date}에 {n}개 무슨 일 있었는지 다 앎 ㅋㅋ
      칭 하루 {n}개 이날이 덕질 하이라이트
      까 {date} {n}개 이날 기록 박제 들어갑니다
      까 하루에 {n}개 몰아 봄 참을성 0
    `),
    T(25, `
      칭 {date} 하루 {n}개 그날 리센느 조회수 님이 올림
      까 {date} {n}개 그날 유튜브 앱 혹사당함 ㅋㅋ
      칭 하루 {n}개 이 화력 레전드
      까 {date} {n}개 그날 폰 뜨거웠을 듯
      까 하루 {n}개 절제력 어디 감
    `),
    T(50, `
      칭 {date} 하루 {n}개 ㄷㄷ 이날 기념비 세워야 함
      까 하루에 {n}개 그날 24시간이 모자랐을 듯 ㅋㅋ
      칭 {date} {n}개 이 기록 깰 사람 없음
      까 {date} {n}개 그날 손가락 무사함?
      칭 하루 {n}개 이날을 님의 날로 지정함
    `),
  ],

  // 9. 컴백 집중도 — value: after/before per-day ratio (no "before" → 99). {r} ratio, {b} before/day, {a} after/day.
  // The top tier (>= 5, or nothing before) never uses {r}.
  comeback: [
    T(0, `
      까 컴백했는데 오히려 덜 봄 {r}배 실화냐 ㅋㅋ
      까 컴백 뒤 하루 {a}개 컴백 전이 더 열심
      칭 컴백 전부터 하루 {b}개 예습을 미리 끝냄
      까 컴백 주간에 숨 고르기 타이밍 무엇
      칭 컴백에 안 휩쓸리는 지조 철학이 있는 분
    `),
    T(1, `
      까 컴백 뒤 {r}배 텐션이 너무 차분함 ㅋㅋ
      칭 컴백 앞뒤로 꾸준 평정심 만렙
      까 하루 {b}개에서 {a}개 컴백인데 이게 다임?
      칭 컴백인데 {r}배 냉정함 유지 프로의 자세
      까 컴백 효과 {r}배 남들 다 뛸 때 걷는 중
    `),
    T(2, `
      칭 컴백 뒤 {r}배 컴백 맞춤형 인간
      까 컴백하니까 {r}배 컴백 때만 불타는 타입 ㅋㅋ
      칭 하루 {b}개에서 {a}개 컴백 버프 제대로 받음
      까 컴백 뒤 하루 {a}개 평소엔 얼마나 쉰 거임
      칭 컴백 {r}배 화력 총공 안 해도 혼자 총공
    `),
    T(5, `
      칭 하루 {b}개 보다가 컴백 뒤 {a}개 ㄷㄷ 폭발
      까 컴백하자마자 하루 {a}개 그동안 참은 거 티 남 ㅋㅋ
      칭 컴백 뒤 하루 {a}개 컴백 특수 1등 공신
      까 하루 {b}개 보던 사람 맞음? 컴백 앞에선 딴사람
      칭 컴백 뒤 하루 {a}개 이 반응 리센느가 알아야 함
    `),
  ],

  // 10. 칼같이 달려옴 — value: minutes from upload to the fastest first watch (< 60). {m} '2분', {n} watched within an hour
  fast: [
    T(0, `
      칭 공개 {m} 만에 재생 이건 거의 예지력
      까 공개 {m} 컷 알림 오기 전부터 대기 탔지? ㅋㅋ
      칭 {m} 만에 출석 리센느 1열 지정석 주인
      까 공개 {m} 만에 봄 새로고침 몇 번 했냐
      칭 공개 {m} 컷 이분 반응 속도 인류 최고
    `),
    T(2, `
      칭 공개 {m} 컷 ㄷㄷ 업로드 버튼이랑 같이 누른 수준
      까 공개 {m} 만에 재생 알림 뜨자마자 눌렀네 ㅋㅋ
      칭 {m} 만에 달려옴 광속 리마인 인증
      까 공개 {m} 폰 들고 대기한 거 빼박
      칭 공개 1시간 안에 본 게 {n}개 출석 체크 달인
    `),
    T(5, `
      칭 공개 {m} 만에 재생 이 정도면 준광속
      까 공개 {m} 빠른 듯 안 빠른 듯 애매함 ㅋㅋ
      칭 1시간 안에 {n}개 알림 설정 모범생
      까 {m} 걸림 알림 보고 고민 좀 했지?
      칭 공개 {m} 만에 출석 이 성실함 상 줘야 함
    `),
    T(20, `
      까 제일 빠른 게 공개 {m} 뒤 알림 꺼 둠? ㅋㅋ
      칭 그래도 {m} 안에 옴 1시간 컷은 지킴
      까 공개 {m} 뒤 등장 여유가 넘침
      칭 1시간 안에 {n}개 마감 지키는 프로
      까 {m} 걸려서 도착 지각은 아닌데 아슬아슬
    `),
  ],

  // 10'. 늦게 옴 (fastest first watch >= 1 hour after upload) — value: hours. {m} '3시간' | '2일'
  slow: [
    T(0, `
      까 제일 빨리 본 게 공개 {m} 뒤 느긋하네 ㅋㅋ
      칭 공개 {m} 뒤에 옴 여유 있는 리마인 멋짐
      까 {m} 늦게 도착 알림 설정은 장식임?
      칭 {m} 숙성시켜 보는 미식가 스타일
      까 최단 기록 {m} 칼같이랑은 거리가 멂
    `),
    T(6, `
      까 제일 빨라도 공개 {m} 뒤 알림 꺼 둔 거 빼박 ㅋㅋ
      칭 공개 {m} 뒤 등장 급할 거 없는 대인배
      까 최단이 {m} 알림 대신 소문 듣고 옴?
      칭 {m} 묵혀 보는 숙성파 와인 같은 분
      까 공개 {m} 뒤 그 사이 조회수 다 올라감
    `),
    T(24, `
      까 제일 빠른 게 공개 {m} 뒤 변명 들어 봄
      칭 {m} 뒤에 봐도 본 게 어디임 의리파 등극
      까 공개 {m} 뒤 도착 택배보다 느림 ㅋㅋ
      칭 {m} 묵혔다 보는 여유 리센느계 신선
      까 최단 기록이 {m} 칼같이는 다음 생에
    `),
    T(168, `
      까 제일 빨리 본 게 공개 {m} 뒤 너 팬 맞냐 ㅋㅋ
      칭 {m} 뒤에라도 찾아옴 늦어도 오는 게 찐
      까 공개 {m} 뒤 역주행 전문 등판
      칭 {m} 지나서 보는 고고학자 스타일
      까 최단 {m} 알림이 우편으로 옴?
    `),
  ],

  // 11. 라방 출석 — value: watches during the live itself. {n} realtime, {w} lives watched (any time)
  live: [
    T(0, `
      까 라방 {w}개 다 다시보기 실시간은 무서움? ㅋㅋ
      칭 다시보기로 라방 {w}개 챙김 성실한 복습파
      까 실시간 입장 0번 라방은 항상 지각
      칭 라방 {w}개 정주행 다시보기의 신
      까 라방 {w}개 다 끝나고 봄 채팅창 구경도 못 함
    `),
    T(1, `
      칭 라방 실시간 {n}번 귀한 출석 도장
      까 라방 실시간 {n}번 다시보기 체질 ㅋㅋ
      칭 라방 실시간 입장 {n}번 현장감 아는 분
      까 실시간 {n}번 라방 출석률 반성하셈
      칭 실시간 {n}번 라방 현장 출석 확인 완료
    `),
    T(3, `
      칭 라방 실시간 {n}번 개근상 후보
      까 실시간 {n}번 라방 알림 소리에 반응하는 몸 ㅋㅋ
      칭 실시간 입장 {n}번 라방 지박령 인증
      까 라방 실시간 {n}번 공지 뜨면 대기 탐
      칭 실시간 {n}번 라방 귀빈석 고정
    `),
    T(10, `
      칭 실시간 {n}번 ㄷㄷ 라방 상주 인원 1호
      까 실시간 {n}번 라방 켜지면 님이 먼저 와 있을 듯 ㅋㅋ
      칭 실시간 입장 {n}번 라방계 터줏대감
      까 실시간 {n}번 라방 없는 날엔 뭐 함
      칭 실시간 {n}번 이 정도면 라방 공동 진행자
    `),
  ],

  // 12. 직접 검색 — value: RESCENE searches. {n}, {q} top query. Never says where the rest came from.
  search: [
    T(0, `
      까 리센느 검색 {n}번 검색창은 아직 낯가림
      칭 검색 {n}번 필요할 때만 찾는 효율파
      까 제일 많이 친 검색어 '{q}' 기록 남음 ㅋㅋ
      칭 '{q}' 검색 키워드 선정 훌륭함
      까 검색 {n}번 리센느 찾는 법은 아는 듯
    `),
    T(5, `
      칭 리센느 검색 {n}번 검색창 단골 손님
      까 '{q}' 검색 기록 박제 ㅋㅋ
      칭 검색 {n}번 리센느 찾아다니는 성실함
      까 검색창에 '{q}' 이거 갤에 올려도 됨?
      칭 리센느 검색 {n}번 검색창 장인
    `),
    T(20, `
      칭 리센느 검색 {n}번 검색창 상주 인원
      까 '{q}' 1위 검색 기록이 고백임 ㅋㅋ
      칭 검색 {n}번 리센느 검색량 일등공신
      까 검색 {n}번 북마크라는 기능이 있음
      칭 '{q}' 검색어 센스 박수 받아야 함
    `),
    T(100, `
      칭 리센느 검색 {n}번 ㄷㄷ 검색창 원주민
      까 검색 {n}번 리센느 이름 아직도 못 외움? ㅋㅋ
      칭 검색 {n}번 이분 덕분에 리센느 검색량 올라감
      까 '{q}' 검색만 몇 번이냐 집착 들킴
      까 검색 {n}번 키보드가 리센느 자동 완성함
    `),
  ],

  // 13. 연속 출석 — value: longest run of days with RESCENE. {d}
  streak: [
    T(0, `
      까 최장 연속 {d}일 작심삼일 리마인 ㅋㅋ
      칭 {d}일 연속 출석 시작이 반임
      까 연속 {d}일이 최고 출석 체크 이벤트 탈락
      칭 {d}일 연속 짧고 굵은 스타일
      까 {d}일 하고 끊김 개근상은 남 얘기
    `),
    T(7, `
      칭 {d}일 연속 출석 리센느 개근상 후보
      까 {d}일 연속 한 달은 못 채움 ㅋㅋ
      칭 {d}일 동안 하루도 안 빠짐 성실 그 자체
      까 연속 {d}일 하루 빠지면 큰일 나는 줄
      칭 {d}일 개근 리센느 출석부 우등생
    `),
    T(30, `
      칭 {d}일 연속 리센느 개근상 확정
      까 {d}일 하루도 안 빼먹음 쉬는 날이 없네 ㅋㅋ
      칭 {d}일 연속 출석 이 끈기 동네방네 소문내야 함
      까 {d}일 연속 리센느 없는 날은 상상 불가
      칭 {d}일 개근 출석 도장 다 찍은 분
    `),
    T(100, `
      칭 {d}일 연속 출석 ㄷㄷ 개근계의 전설
      까 {d}일 동안 하루도 안 쉼 무섭다 진짜 ㅋㅋ
      칭 {d}일 개근 리센느 출석부 그 자체
      까 {d}일 연속 이 정도면 숨 쉬듯이 리센느
      칭 {d}일 연속 개근상 말고 공로상 드려야 함
    `),
  ],

  // 14. 리센느 비율이 낮을 때 (< 50%) — value: share in %. {p} RESCENE share, {rest} the rest
  shareLow: [
    T(0, `
      까 리센느 비율 {p} 나머지 {rest}는 뭐 본 거냐 ㅋㅋ
      칭 {p}라도 리센느 그 {p}가 제일 값짐
      까 유튜브의 {p}만 리센느 리센느는 부캐
      칭 {p}의 기적 희소성 미쳤음
      까 리센느 {p} 이 결산 뽑은 게 제일 웃김
    `),
    T(3, `
      까 리센느 {p} 나머지 {rest}가 본진 같은데 ㅋㅋ
      칭 {p}지만 알짜만 골라 봄 엑기스파
      까 유튜브에서 리센느는 {p} 아직 서브 채널 취급
      칭 리센느 {p} 적게 봐도 진하게 봄
      까 {rest}는 딴 거 리센느 비중 늘리셈
    `),
    T(10, `
      칭 유튜브의 {p}가 리센느 확실한 단골
      까 리센느 {p} 애매하게 발 걸친 비율 ㅋㅋ
      칭 {p}면 유튜브 열 번 중 한두 번은 리센느
      까 나머지 {rest} 딴 데 한눈 엄청 팜
      칭 리센느 {p} 다른 거 보다가도 꼭 돌아옴
    `),
    T(25, `
      칭 리센느 {p} 반쯤은 리센느 사람 인정
      까 리센느 {p} 반도 안 되는데 결산은 뽑음 ㅋㅋ
      칭 리센느 {p} 이 정도면 확실한 주력 채널
      까 {rest}는 딴 거 아직 양다리 진행 중
      칭 리센느 {p} 꽉 찬 비율 알차다 알차
    `),
  ],

  // 14'. 리센느 비율이 높을 때 (>= 50%) — value: share in %. {p}
  shareHigh: [
    T(0, `
      칭 유튜브 {p}가 리센느 절반 접수 완료
      까 리센느 {p} 유튜브를 리센느 전용 앱으로 쓰네 ㅋㅋ
      칭 {p}가 리센느 이 정도면 본진 확정
      까 리센느 {p} 나머지는 잠깐 한눈판 거
      칭 유튜브 {p}를 리센느로 채움 정성 인정
    `),
    T(70, `
      칭 유튜브 {p}가 리센느 이 기기는 리센느 전용
      까 리센느 {p} 유튜브 프리미엄 리센느 요금제 씀? ㅋㅋ
      칭 리센느 {p} 유튜브에 리센느 지점 냄
      까 리센느 {p} 딴 영상은 실수로 누른 듯
      칭 유튜브 {p} 리센느 이 계정이 곧 공식 채널
    `),
    T(85, `
      칭 리센느 {p} 유튜브 계정 명의 변경 ㄱㄱ
      까 리센느 {p} 딴 영상은 손가락 미끄러진 거임? ㅋㅋ
      칭 {p}가 리센느 순도 측정 불가
      까 리센느 {p} 유튜브가 님 취향 포기함
      칭 유튜브 {p} 리센느 고농축 시청자
    `),
    T(95, `
      칭 리센느 {p} ㄷㄷ 유튜브를 리센느로 개조함
      까 리센느 {p} 나머지 몇 개는 뭔지 해명 ㄱㄱ
      칭 {p} 리센느 이건 리센느 원액
      까 리센느 {p} 유튜브 말고 리센느튜브 씀 ㅋㅋ
      칭 유튜브 {p}가 리센느 이 계정은 리센느 박물관
    `),
    T(100, `
      칭 유튜브 {p} 리센느 순도 백퍼 인증
      까 리센느 {p} ㅋㅋ 유튜브 앱 이름 바꿔야 함
      칭 {p} 리센느 이 계정 국보 지정
      까 리센느 {p} 다른 영상은 존재를 모름
      칭 리센느 {p} ㄷㄷ 유튜브 계정 하나를 통째로 바침
    `),
  ],

  // 15. 유튜브 뮤직 — value: RESCENE plays in YouTube Music. {n}
  music: [
    T(0, `
      까 뮤직에서 리센느 {n}번 스밍은 아직 찍먹 ㅋㅋ
      칭 유튜브 뮤직 {n}번 귀로도 리센느 챙김
      까 뮤직 {n}번 노래는 다른 데서 듣나 봄
      칭 {n}번 재생 아껴 듣는 미식가
      까 뮤직 재생 {n}번 스밍 총공은 남 얘기
    `),
    T(30, `
      칭 유튜브 뮤직 {n}번 성실 스밍 인증
      까 {n}번 재생 귀가 리센느로 절여짐 ㅋㅋ
      칭 리센느 노래 {n}번 귀 호강 인정
      까 뮤직 {n}번 플레이리스트 리센느로 도배했을 듯
      칭 {n}번 들음 리센느 노래 감별사
    `),
    T(200, `
      칭 유튜브 뮤직 {n}번 스밍 고수 등판
      까 {n}번 재생 가사 다 외웠으면 손 ㅋㅋ
      칭 리센느 노래 {n}번 귀에 리센느 문신함
      까 뮤직 {n}번 다른 가수 노래는 들어 봄?
      칭 {n}번 재생 리센느 음원 지킴이
    `),
    T(1000, `
      칭 유튜브 뮤직 {n}번 ㄷㄷ 스밍계 1황
      까 {n}번 ㅋㅋ 유튜브 뮤직이 리센느 라디오 됨
      칭 리센느 노래 {n}번 이 귀 보험 들어야 함
      까 {n}번 돌림 재생 버튼한테 사과하셈
      칭 뮤직 {n}번 스밍 총공 혼자 다 함
    `),
  ],

  // 16. 올해의 영상 (2026) — value: plays of the year's top video. {n}
  year: [
    T(0, `
      까 올해 1위가 {n}번 올해는 쉬엄쉬엄 ㅋㅋ
      칭 올해의 영상 {n}번 고르고 골라 봄
      까 {n}번으로 올해의 영상 등극 경쟁이 약했음
      칭 올해 {n}번 돌려본 그 영상 보는 눈 있음
      까 올해 최다가 {n}번 내년엔 분발하셈
    `),
    T(5, `
      칭 올해의 영상 {n}번 2026 대표작 선정
      까 올해 그 영상만 {n}번 취향 확고함 ㅋㅋ
      칭 {n}번 본 올해의 영상 시상식 열어야 함
      까 올해 {n}번 돌림 연말 결산에 딱 걸림
      칭 올해 {n}번 이 영상 님이 키움
    `),
    T(20, `
      칭 올해의 영상 {n}번 대상 수상 확정
      까 올해 {n}번 일 년 내내 이것만 본 듯 ㅋㅋ
      칭 {n}번 돌린 올해의 영상 연말 시상식 주인공
      까 올해 {n}번 그 영상 이제 질릴 때 됐음
      칭 {n}번 돌림 올해 덕질 최우수상
    `),
    T(50, `
      칭 올해의 영상 {n}번 ㄷㄷ 대상에 공로상까지
      까 올해 {n}번 2026년은 이 영상으로 요약 끝 ㅋㅋ
      칭 {n}번 올해 이 영상 조회수 님이 다 올림
      까 올해 같은 거 {n}번 내년에도 이럴 거 다 앎
      칭 올해 {n}번 연말 시상식 단독 수상
    `),
  ],

  // 리센느가 거의 없을 때 (< 5) — value: RESCENE watches. {n}
  little: [
    T(0, `
      까 리센느 0개 결산 왜 뽑았는지 해명 ㄱㄱ ㅋㅋ
      칭 아직 0개 지금부터 쓰는 게 전설의 1페이지
      까 리센느 기록 0 일단 영상 하나 틀고 오셈
      칭 0개에서 시작하는 리마인 입문 대환영
      까 결산할 게 없음 이 결산 제일 짧은 버전
    `),
    T(1, `
      칭 리센느 딱 1개 그 1개가 역사의 시작
      까 리센느 1개 결산이 한 줄로 끝남 ㅋㅋ
      칭 1개로 결산 뽑은 용기 대담함 국가대표
      까 딱 1개 보고 결산 스포부터 보는 타입
      칭 첫 1개 미래의 고인물 등장 예고
    `),
    T(2, `
      칭 리센느 {n}개로 결산 뽑은 패기 떡잎부터 다름
      까 리센느 {n}개 아직 찍먹 단계 ㅋㅋ
      칭 {n}개 이제 막 입갤함 환영
      까 {n}개 보고 결산 뽑음 예고편 수준
      칭 리센느 {n}개 원석 발견 이제 캐기만 하면 됨
    `),
  ],

  // 17. 마무리 — value: RESCENE watches. {n}
  outro: [
    T(0, `
      까 결산 끝 짧고 굵게 끝남 ㅋㅋ
      칭 이 정도면 내년 결산 두꺼워질 상
      까 {n}번이 다임? 다음 결산 땐 분발 좀
      칭 {n}번의 기록 갤에 박제하고 가셈
      까 다 봤으면 인증 ㄱㄱ 짧아서 금방 올림
    `),
    T(100, `
      칭 {n}번 덕질 결산 끝 이분께 박수 세 번
      까 결산 보고 거울치료 당했으면 인증 ㄱㄱ
      칭 이 결산 갤에 올리면 개추 각 ㄷㄷ
      까 {n}번 정산 끝 ㅋㅋ 생각보다 많이 봤지?
      칭 {n}번 덕질 한 장 요약 가보로 남기셈
    `),
    T(1000, `
      칭 이 기록 갤에 올릴 용기 ㅇㅈ 다음 타자 나와라
      칭 {n}번 결산 끝 다들 경례
      까 {n}번 ㅋㅋ 결산 길이부터 정상 아님
      칭 이 결산 액자에 걸어 두셈
      칭 {n}번 이 기록 이기는 사람 나와 보셈
    `),
  ],

  // 18. 입덕 경로 — value: kind of the first RESCENE video: 0 그 밖, 1 쇼츠, 2 음방, 3 뮤비, 4 직캠, 5 라방, 6 자컨
  entryPath: [
    T(0, `
      까 첫 영상이 공식도 아님 입덕 루트가 독특함 ㅋㅋ
      칭 남들 안 가는 길로 입덕 개척자 인증
      까 첫 영상부터 비공식 루트 시작이 수상함
      칭 샛길로 들어온 리마인 길 잘 찾는 분
      까 입덕 경로 기타 설명하기 애매한 그런 거
    `),
    T(1, `
      까 쇼츠 하나에 낚여서 여기까지 옴 ㅋㅋ
      칭 쇼츠 한 편으로 입덕 짧고 굵은 운명
      까 첫 리센느가 쇼츠 손가락 넘기다 걸림
      칭 쇼츠 하나로 입덕 효율 끝판왕
      까 쇼츠로 들어와서 정착함 쇼츠의 순기능
    `),
    T(2, `
      칭 음방 무대 보고 입덕 본업에 치인 정석파
      까 첫 영상이 음방 무대 하나에 넘어감 ㅋㅋ
      칭 무대로 입덕한 분 보는 눈 확실함
      까 음방 보다가 입덕 채널 돌리다 걸림
      칭 본업 보고 입덕 리마인 교과서 루트
    `),
    T(3, `
      까 첫 영상이 뮤비 ㅋㅋ 남들 다 가는 길로 옴
      칭 뮤비로 입덕 정석 중의 정석
      까 뮤비 한 편에 넘어감 생각보다 쉬운 사람
      칭 뮤비 보고 입덕 리센느 공식 루트 인증
      까 뮤비 틀었다가 못 빠져나옴
    `),
    T(4, `
      칭 직캠으로 입덕 시작부터 고수 루트
      까 첫 영상이 직캠 입문부터 매운맛 ㅋㅋ
      칭 직캠 입덕 한 명한테 제대로 꽂힌 분
      까 직캠부터 본 사람 뮤비는 나중에 봄?
      칭 직캠 보고 들어온 리마인 입구부터 고급
    `),
    T(5, `
      칭 라방으로 입덕 시작부터 코어함
      까 첫 영상이 라방 수다에 넘어간 타입 ㅋㅋ
      칭 라방 보고 입덕 날것의 매력 아는 분
      까 라방으로 입덕 순서 완전 거꾸로 감
      칭 라방 입덕 시작부터 찐 루트
    `),
    T(6, `
      칭 자컨으로 입덕 예능감에 치인 분
      까 첫 영상이 자컨 웃다가 입덕함 ㅋㅋ
      칭 자컨 입덕 리센느 매력 제대로 아는 분
      까 자컨 하나 보러 왔다가 눌러앉음
      칭 공식 채널 자컨으로 입덕 성골 루트
    `),
  ],

  // 19. 첫 직캠 — value: days from the first RESCENE video to the first fancam. {d}, {who} '미나미 직캠' | '직캠'
  firstFancam: [
    T(0, `
      칭 첫날부터 {who} 정복 속도 미쳤음
      까 리센느 첫날 {who}까지 급하다 급해 ㅋㅋ
      칭 첫날에 {who}까지 하루 만에 심화반
      까 첫날부터 직캠 순서 같은 건 안 지킴
      칭 입덕 당일 {who} 결단력 탑티어
    `),
    T(1, `
      칭 {d}일 만에 {who} 입문 고속 승진
      까 {d}일 만에 {who} 참을성 없는 거 인증 ㅋㅋ
      칭 {d}일 만에 직캠 세계 입장 재능 있음
      까 {d}일 만에 {who} 들어감 버티기 실패
      칭 입덕 {d}일 차에 {who} 진도 빠른 우등생
    `),
    T(30, `
      까 {d}일 걸려서 {who} 입문 신중하네 ㅋㅋ
      칭 {d}일 숙성 후 {who} 기본기부터 다진 분
      까 {who} 찾기까지 {d}일 길 좀 헤맴
      칭 {d}일 만에 {who} 개봉 아껴 둔 보물 꺼냄
      까 직캠 입문까지 {d}일 직캠 세계는 늦게 알았네
    `),
    T(180, `
      까 {d}일 만에 첫 직캠 존재를 이제 알았냐 ㅋㅋ
      칭 {d}일 기다려 {who} 인내심 도인
      까 직캠까지 {d}일 느림의 미학
      칭 {d}일 만에 {who} 늦게 배운 직캠이 무서움
      까 {d}일 지나서 {who} 후식으로 남겨 둠?
    `),
  ],

  // 20. 첫 검색 — value: days from the first RESCENE video to the first RESCENE search (0 = same day or before). {q}, {d}
  firstSearch: [
    T(0, `
      까 첫 검색어 '{q}' 그때부터 이미 늦음 ㅋㅋ
      칭 첫 검색 '{q}' 역사적인 첫 타자
      까 '{q}' 검색으로 시작 그날 인생 꼬임
      칭 '{q}' 검색한 그 손가락 금손 인정
      까 첫 검색어 '{q}' 박제 이제 못 지움
    `),
    T(1, `
      까 {d}일 뒤 '{q}' 검색 궁금증 못 참음
      칭 {d}일 만에 '{q}' 검색 탐구 정신 인정
      까 '{q}' 첫 검색 이때 이미 빠진 거임
      칭 첫 검색 '{q}' 리마인 서막
      까 {d}일 참다가 검색창 엶
    `),
    T(30, `
      까 {d}일 만에 첫 검색 검색창 늦게 발견함 ㅋㅋ
      칭 {d}일 숙고 끝에 '{q}' 검색 신중파
      까 첫 검색 '{q}' 이거 찾으려고 {d}일 걸림
      칭 '{q}' 첫 검색 늦게 시작해도 제대로 함
      까 '{q}' 검색 기록 이제 와서 숨길 수 없음
    `),
    T(180, `
      까 {d}일 만에 첫 검색 검색창 처음 써 봄? ㅋㅋ
      칭 검색 없이 {d}일 버틴 내공 도사급
      까 '{q}' 첫 검색까지 {d}일 느긋함 끝판왕
      칭 {d}일 만에 '{q}' 검색 묵직한 첫 발
      까 {d}일 지나서야 '{q}' 이제야 이름 확인함?
    `),
  ],

  // 21. 24시간 — value: the KST hour with the most RESCENE. {h} '밤 11시'
  hours: [
    T(0, `
      까 제일 많이 본 시각 {h} 해 뜨기 전이 본진 ㅋㅋ
      칭 {h}가 피크 리센느 야간 당번
      까 {h} 최다 이 시간대 리센느 독점
      칭 {h} 리센느 감성 장인
      까 피크가 {h} 이 시간대 정상 아님
    `),
    T(5, `
      칭 {h}에 제일 많이 봄 아침형 인간 인증
      까 {h} 리센느 하루를 리센느로 시작함 ㅋㅋ
      칭 {h}가 피크 리센느로 모닝 루틴 완성
      까 {h}부터 리센느 부지런 떠네
      칭 {h} 리센느 건강한 덕질의 표본
    `),
    T(12, `
      까 제일 많이 본 시각 {h} 대낮부터 리센느 ㅋㅋ
      칭 {h} 피크 한낮의 리센느 수호자
      까 {h}에 리센느 해 떠 있는데 벌써 이럼
      칭 {h}가 피크 리센느로 한낮 충전
      까 {h} 최다 리센느 보느라 해 지는 줄 모름
    `),
    T(18, `
      칭 {h}가 피크 리센느 정식 코스 요리
      까 {h} 피크 리센느 시간 따로 정해 둔 듯 ㅋㅋ
      칭 {h} 최다 리센느 프라임 타임 장악
      까 {h}만 되면 리센느 켜는 거 다 앎
      칭 {h}에 리센느 저녁 메뉴는 리센느
    `),
    T(21, `
      까 제일 많이 본 시각 {h} 밤마다 리센느 야식 ㅋㅋ
      칭 {h} 피크 리센느 야간 정주행 전문가
      까 {h} 최다 밤마다 같은 자리 같은 리센느
      칭 {h}의 리센느 야간 감성 아는 분
      까 {h} 리센느 내일은 내일의 리센느가 있음
    `),
  ],

  // 22. 요일 — value: weekday with the most RESCENE (0 일 · 1–4 월~목 · 5 금 · 6 토). {wd} '금요일', {n}
  weekday: [
    T(0, `
      칭 일요일에 제일 많이 봄 리센느로 주말 마무리
      까 일요일 최다 주말에 몰아 보는 벼락치기파 ㅋㅋ
      칭 {wd} 리센느 {n}번 휴일을 리센느에 바침
      까 일요일만 되면 리센느 주말 일정 이거 하나
      칭 {wd} 리센느 {n}번 휴일 덕질 대표 선수
    `),
    T(1, `
      까 {wd}에 제일 많이 봄 평일에 더 열심임 ㅋㅋ
      칭 {wd} 리센느 {n}번 평일을 버티는 힘
      까 하필 {wd} 평일에 리센느 폭주
      칭 {wd} {n}번 주말 안 기다리는 찐 리마인
      까 {wd}이 1위 이 요일 무슨 날임?
    `),
    T(5, `
      칭 금요일 리센느 {n}번 불금은 리센느랑
      까 금요일 최다 불금 계획 리센느 하나 ㅋㅋ
      칭 {wd}에 제일 많이 봄 주말 맞이 리센느 충전
      까 금요일만 되면 리센느 불금 정의 새로 씀
      칭 {wd} {n}번 리센느 불금 홍보대사
    `),
    T(6, `
      칭 토요일 리센느 {n}번 주말 전세 냄
      까 토요일 최다 주말 시간표 리센느로 꽉 참 ㅋㅋ
      칭 {wd} {n}번 주말 덕질의 정석
      까 토요일만 되면 리센느 폭주 주말에만 불탐
      칭 {wd}에 제일 많이 봄 리센느 주말 특집 단독 시청
    `),
  ],

  // 23. 몰아 보기 — value: videos in the longest run with gaps <= 30 min. {n}, {t} '7시간 21분', {date} its start day
  binge: [
    T(0, `
      까 {n}개 연속 몰아 보기는 아직 수련 중 ㅋㅋ
      칭 {t} 동안 {n}개 짧고 굵게 몰아 봄
      까 최장 연속 {n}개 정주행 체력 부족
      칭 {n}개 연달아 몰아 보기 유망주
      까 {n}개 보고 멈춤 자제력 아까움
    `),
    T(10, `
      칭 {t} 동안 {n}개 연속 몰아 보기 장인
      까 {n}개 연속 한 번 틀면 못 멈추는 타입 ㅋㅋ
      칭 {date} {n}개 연속 그날 정주행 레전드
      까 {t} 순삭 리센느 보면 시간 개념 없음
      까 {n}개 연달아 봄 중간에 물은 마심?
    `),
    T(20, `
      칭 {t} 동안 {n}개 이 체력 보통 아님
      까 {n}개 연속 한 번 앉으면 안 일어남 ㅋㅋ
      칭 {date} {n}개 연속 이날 기념일로 지정
      까 {t} 동안 리센느만 그 시간 어디 갔냐
      칭 연속 {n}개 몰아 보기계 왕좌 등극
    `),
    T(40, `
      칭 {t} 동안 {n}개 이 체력 국대 뽑아야 됨
      까 {n}개 연속 ㅋㅋ '계속 시청하시겠습니까' 몇 번 누름
      칭 {date} {n}개 연속 ㄷㄷ 이건 기록 보관소행
      까 {t} 논스톱 쉬는 시간 개념 없음
      칭 연속 {n}개 몰아 보기 세계 챔피언
    `),
  ],

  // 24. 휴덕 — value: longest gap in days between RESCENE days. {d}
  hiatus: [
    T(0, `
      까 {d}일 잠수 ㅋㅋ 그동안 어디서 뭐 했는지 해명 ㄱㄱ
      칭 {d}일 쉬고 돌아옴 결국 리센느로 귀환
      까 {d}일 휴덕 휴가 끝나자마자 복귀
      칭 {d}일 공백 뒤 컴백 님 컴백도 리센느급
      까 {d}일 버티다 못 참음 휴덕 실패 ㅋㅋ
    `),
    T(30, `
      까 {d}일 잠수 실종 신고 들어갈 뻔 ㅋㅋ
      칭 {d}일 만에 귀환 돌아온 탕아 환영
      까 {d}일 동안 리센느 없이 어떻게 버텼냐
      칭 {d}일 쉬고도 돌아온 의리 리스펙
      까 {d}일 공백 그 사이 놓친 거 숙제로 남음
    `),
    T(90, `
      까 {d}일 잠수 리센느 갤에선 이미 실종자 ㅋㅋ
      칭 {d}일 만에 돌아옴 결국 돌아오는 곳은 리센느
      까 {d}일 휴덕 돌아와 보니 숙제 산더미
      칭 {d}일 뒤 귀환 리센느 레이더는 안 꺼졌음
      까 {d}일 만에 복귀 이번엔 얼마나 버티나 봄
    `),
    T(180, `
      까 {d}일 잠수 거의 다른 사람이 돌아옴 ㅋㅋ
      칭 {d}일 만에 귀환 ㄷㄷ 리센느 사랑 유통기한 없음
      까 {d}일 공백 돌아와서 놀란 거 다 앎
      칭 {d}일 지나도 돌아옴 회귀 본능 미쳤음
      까 휴덕 {d}일 반년 넘게 어디 있었냐
    `),
  ],

  // 25. 리센느만 본 날 — value: days with >= 3 YouTube watches, all RESCENE. {n}
  onlyDays: [
    T(0, `
      칭 리센느만 본 날 {n}일 그날은 순도 백퍼
      까 {n}일만 리센느 순정 나머지 날은 딴짓 ㅋㅋ
      칭 유튜브를 리센느로만 채운 날 {n}일
      까 리센느 순도 백퍼인 날 {n}일 생각보다 적음
      칭 리센느 외 금지인 날 {n}일 철저함 인정
    `),
    T(5, `
      칭 리센느만 본 날 {n}일 리센느 식단 관리
      까 {n}일은 리센느만 딴 영상은 투명 처리 ㅋㅋ
      칭 리센느 온리 데이 {n}일 지조 있는 분
      까 {n}일은 다른 영상 줄 서서 대기
      칭 유튜브가 리센느 전용이던 날 {n}일 순정파
    `),
    T(20, `
      칭 리센느만 본 날 {n}일 리센느 순정 고수
      까 {n}일이나 리센느만 유튜브가 걱정함 ㅋㅋ
      칭 리센느 온리 {n}일 이 지조 비석 세워야 함
      까 딴 영상 0개인 날 {n}일 이건 편식 수준 아님
      칭 리센느만 본 날이 {n}일 리센느 순도 측정기 고장
    `),
    T(60, `
      칭 리센느만 본 날 {n}일 ㄷㄷ 리센느 외길 명인
      까 딴 영상 하나도 없는 날 {n}일 ㅋㅋ 외골수 인증
      칭 순정 {n}일 이분 앞에서 지조 얘기 금지
      까 리센느만 본 날 {n}일 딴 영상 보는 법 까먹음
      칭 리센느 온리 {n}일 이 기록 영구 보존
    `),
  ],

  // 26. 하루 최다 반복 — value: plays of one video within one day. {n}, {date}
  dayRepeat: [
    T(0, `
      까 하루에 같은 거 {n}번 그날 뭐가 그렇게 좋았냐 ㅋㅋ
      칭 {date} 같은 영상 {n}번 그날의 최애 영상
      까 하루 {n}번 반복 다회차 입문 과정
      칭 하루에 {n}번 마음에 들면 끝까지 파는 분
      까 {date}에 같은 거 {n}번 다 기록됨
    `),
    T(5, `
      칭 {date} 하루 {n}번 그날 그 영상 전세 냄
      까 같은 영상 하루 {n}번 그날 반복 버튼 혹사 ㅋㅋ
      칭 하루 {n}번 반복 집중력 금메달
      까 {date} {n}번 돌림 그날 다른 영상은 출입 금지
      칭 하루에 같은 거 {n}번 이 정성 사진으로 박제
    `),
    T(10, `
      칭 {date} 하루 {n}번 그날 그 영상 개인 상영관
      까 하루에 같은 거 {n}번 이 정도면 무서움 ㅋㅋ
      칭 같은 영상 하루 {n}번 반복 재생계 고트
      까 {date} {n}번 그날 그 영상 닳아 없어질 뻔
      칭 하루 {n}번 하루를 영상 하나에 바친 분
    `),
    T(20, `
      칭 {date} 하루 {n}번 ㄷㄷ 이건 국가기록원행
      까 하루 {n}번 그날 그 영상이 님 피해 다님 ㅋㅋ
      칭 같은 영상 하루 {n}번 반복의 신 강림
      까 {date} {n}번 그날 유튜브가 걱정 메일 보낼 뻔
      칭 하루 {n}번 이 집중력 연구 대상
    `),
  ],

  // 27. 멤버 조합 — value: titles naming both members. {a}{b} reads as the pair's name, {n}
  pair: [
    T(0, `
      칭 {a}·{b} {n}번 조합 맛집 찾아냄
      까 {a}·{b} 영상 {n}번 조합 덕질 입문 ㅋㅋ
      칭 {a} {b} 같이 나온 거 {n}번 케미 감별사
      까 {a}랑 {b} 조합 {n}번 취향 들킴
      칭 {a}·{b} {n}번 조합 덕질 첫 단추
    `),
    T(10, `
      칭 {a}·{b} 조합 {n}번 이 조합 공식 지지자
      까 {a}·{b} {n}번 조합 덕질 중증 ㅋㅋ
      칭 {a}랑 {b} 같이 나온 거 {n}번 케미 연구원
      까 {a}·{b} 조합 {n}번 이 조합 영상만 골라 봄
      칭 {a}·{b} {n}번 이 조합 홍보대사 임명
    `),
    T(40, `
      칭 {a}·{b} {n}번 조합 덕질계 거물
      까 {a}·{b} {n}번 이 조합엔 약한 거 빼박 ㅋㅋ
      칭 {a}·{b} {n}번 이 조합 팬클럽 회장
      까 {a}·{b} 영상만 {n}번 조합 편애 인정?
      칭 {a}·{b} {n}번 이 조합 연구 논문 써도 됨
    `),
    T(150, `
      칭 {a}·{b} 조합 {n}번 ㄷㄷ 이 조합 1황
      까 {a}·{b} {n}번 이 조합 없으면 유튜브 안 켤 듯
      칭 {a}·{b} {n}번 이 조합 매니저급
      까 {a}·{b} {n}번 조합 덕질 말기
      칭 {a}·{b} 조합 {n}번 이 조합 수호신
    `),
  ],

  // 28. 최애 곡 — value: watches whose title names the song. {song} (gallery spelling), {n}, {v} versions
  song: [
    T(0, `
      까 {song} {n}번 최애곡치고 소박함 ㅋㅋ
      칭 {song} {n}번 최애곡 고르는 안목 인정
      까 최애곡 {song} {n}번 아직 탐색 중
      칭 {song} 버전 {v}개 골고루 챙김
      까 {song} {n}번이 1위 최애곡 선정 기준 낮음
    `),
    T(10, `
      칭 {song} {n}번 버전 {v}개 수집 완료
      까 {song} {n}번 나오면 못 넘김 ㅋㅋ
      칭 {song} {n}번 이 곡 전도사 등판
      까 {song} 버전만 {v}개 같은 노래 다른 옷
      칭 {song} {n}번 이 곡은 이 사람한테 물어봐
    `),
    T(50, `
      칭 {song} {n}번 버전 {v}개 수집 장인
      까 {song} {n}번 가사 이제 님 거임 ㅋㅋ
      칭 {song} {n}번 이 곡 공식 지킴이
      까 {song} 버전 {v}개 다 봄 무대마다 다 찾아감
      칭 {song} {n}번 이 노래 인간 플레이리스트
    `),
    T(200, `
      칭 {song} {n}번 ㄷㄷ 이 노래 최고 권위자
      까 {song} {n}번 노래가 님 때문에 지침 ㅋㅋ
      칭 {song} 버전 {v}개 이 곡 아카이브 운영 중
      까 {song} {n}번 귀에서 이 노래 안 빠짐
      칭 {song} {n}번 이 노래 평생 회원권 발급
    `),
  ],

  // 29. 음방 출석 — value: music-show watches in total. {t} total, {show} top show (엠카·음중·인가·뮤뱅·쇼챔·더쇼), {n} its count
  shows: [
    T(0, `
      까 음방 {t}번 본업은 가끔 챙김 ㅋㅋ
      칭 {show} 무대 챙겨 봄 본업 존중 인정
      까 음방 {t}번 본업 출석률 아쉬움
      칭 음방까지 챙기는 육각형 리마인
      까 {show} 몇 번 본 게 전부 음방 입문 단계
    `),
    T(5, `
      칭 음방 {t}번 본업 챙기는 모범생
      까 {show}만 {n}번 채널 고정함? ㅋㅋ
      칭 음방 {t}번 무대 맛을 아는 분
      까 {show} {n}번 최애 방송사 들킴
      칭 {show} {n}번 이 방송 시청률 책임짐
    `),
    T(20, `
      칭 음방 {t}번 본업 덕질 상위권
      까 {show} {n}번 이 정도면 {show} 고정 시청자 ㅋㅋ
      칭 음방 {t}번 본업 출석부 개근
      까 음방 {t}번 엔딩 컷까지 다 외움
      칭 {show} {n}번 {show} 명예 시청자
    `),
    T(60, `
      칭 음방 {t}번 ㄷㄷ 본업 덕질 국가 공인
      까 음방 {t}번 편성표 외웠을 듯 ㅋㅋ
      칭 {show} {n}번 {show} 공로상 수상
      까 음방 {t}번 무대 동선 다 외운 거 빼박
      칭 음방 {t}번 본업 성지 순례 완료
    `),
  ],

  // 30. 정주행률 — value: % of official videos seen (100 only when none are left). {seen}, {total}, {left}, {p}
  completion: [
    T(0, `
      까 공식 영상 {total}개 중 {seen}개 정주행 출발 전
      칭 {seen}개 봄 남은 {left}개가 다 설렘 포인트
      까 공식 영상 {p}만 봄 숙제 {left}개 밀림 ㅋㅋ
      칭 정주행 {p} 앞으로 볼 게 산더미라 부러움
      까 공식 채널 {p} 정복 등산로 입구에서 사진만 찍음
    `),
    T(10, `
      까 공식 영상 {p} 봄 숙제 검사하면 낙제 ㅋㅋ
      칭 공식 영상 {seen}개 정주행 시동 걸림
      까 남은 거 {left}개 이번 생에 다 볼 수 있음?
      칭 {seen}개 봤으면 기초 공사 끝
      까 정주행 {p} 공식 채널 아직 낯가림
    `),
    T(30, `
      칭 정주행 {p} 중턱까지 올라옴
      까 아직 {left}개 남음 숙제 검사 들어갑니다 ㅋㅋ
      칭 {seen}개 정주행 공식 채널 단골 인증
      까 {p}에서 멈춤 정주행 중간 휴게소
      칭 {total}개 중 {seen}개 이 성실함 표창감
    `),
    T(60, `
      까 {seen}개 본 성실함 ㄷㄷ 근데 {left}개는 누가 봄
      칭 공식 영상 {p} 정복 비공식 직원 채용 확정
      까 {left}개 남기고 멈춤 마지막 스퍼트 언제 함 ㅋㅋ
      칭 {seen}개 공식 채널 정주행 고트
      까 정주행 {p} 이 정도면 남은 것도 그냥 보셈
    `),
    T(90, `
      칭 공식 영상 {p} 봄 공식 채널 그 자체
      까 {left}개 남음 그 {left}개 일부러 남긴 거임? ㅋㅋ
      칭 {total}개 중 {seen}개 ㄷㄷ 공식 채널 명예 직원
      까 정주행 {p} 완주 직전에 멈추는 거 무슨 심리
      칭 공식 영상 {seen}개 정주행계 끝판왕
    `),
    T(100, `
      칭 공식 영상 {total}개 전부 봄 완주 레전드
      까 공식 영상 다 봄 이제 뭐 보고 삶? ㅋㅋ
      칭 {total}개 완주 공식 채널 정복자
      까 남은 게 0개 새 영상 올라오면 1분 컷 각
      칭 공식 채널 올클리어 이분께 경례
    `),
  ],

  // 31. 최초 공개 정각 입장 — value: % of official premieres/lives joined within 5 minutes. {n} joined, {m} total
  onTime: [
    T(0, `
      까 최초 공개 {m}번 중 정각 입장 0번 ㅋㅋ
      칭 정각 입장 0번 붐빌 때 피하는 현명함
      까 {m}번 기회 다 놓침 알람 맞추는 법 알려 줌?
      칭 정각 0번이라도 리센느 사랑은 정각
      까 정각 입장 0 시작 5분은 늘 남의 일
    `),
    T(1, `
      칭 {m}번 중 {n}번 정각 입장 귀한 출석
      까 정각 입장 {n}번 나머지는 다 지각 ㅋㅋ
      칭 최초 공개 정각 {n}번 그 순간 1열
      까 {m}번 중 {n}번 알람이 반만 울림?
      칭 정각 입장 {n}번 귀한 그 몇 번 박제
    `),
    T(40, `
      칭 {m}번 중 {n}번 정각 시간 약속 지키는 리마인
      까 정각 입장 {n}번 반타작 장인 ㅋㅋ
      칭 최초 공개 {n}번 정각 출석 알람의 신
      까 {m}번 중 {n}번 나머지는 무슨 사정이었냐
      칭 정각 {n}번 공개 카운트다운 같이 센 분
    `),
    T(75, `
      칭 {m}번 중 {n}번 정각 입장 ㄷㄷ 리센느 시계 그 자체
      까 정각 입장 {n}번 몇 분 전부터 대기 탔지 ㅋㅋ
      칭 최초 공개 {n}번 정각 시보 대신 써도 됨
      까 {m}번 중 {n}번 정각 ㅋㅋ 공개 시간 외우고 다님
      칭 정각 입장 {n}번 칼같은 리마인 표본
    `),
  ],

  // 32. 찐 인증 — value: views (at catalog build) of the least-viewed video watched. {v}.
  // Views grow after the snapshot, so lines speak of '그 시절'/'짜리'; the renderer adds '(조회수는 목록 만든 날 기준)'.
  lowest: [
    T(0, `
      칭 조회수 {v}회짜리까지 찾아봄 이건 찐이다
      까 조회수 {v}회 시절 영상 이런 건 어디서 주워 옴 ㅋㅋ
      칭 조회수 {v}회 시절 시청자 명단에 님 있음
      까 {v}회짜리 영상까지 털었네 무섭다 진짜
      칭 조회수 {v}회 시절 영상 발굴 리센느 탐사대장
    `),
    T(100, `
      칭 조회수 {v}회 시절 1회가 님임 ㄷㄷ 숨은 개국공신
      까 조회수 {v}회짜리까지 봄 수사관 해도 될 듯 ㅋㅋ
      칭 {v}회짜리 영상까지 챙김 리센느 발굴단장
      까 조회수 {v}회 시절 그걸 본 사람이 여기 있었네
      칭 조회수 {v}회짜리 남들 모르는 거 아는 고인물
    `),
    T(1000, `
      칭 조회수 {v}회짜리까지 봄 마이너 감별사
      까 제일 마이너한 게 {v}회짜리 아직 덜 팠음 ㅋㅋ
      칭 조회수 {v}회 시절 영상까지 챙김 성실함 인정
      까 {v}회짜리가 최저 마이너 탐험은 아직 초보
      칭 {v}회짜리 영상 시청 숨은 영상 지킴이
    `),
    T(10000, `
      까 제일 마이너한 게 {v}회짜리 유명한 것만 봄 ㅋㅋ
      칭 최저가 {v}회짜리 검증된 것만 보는 미식가
      까 조회수 {v}회짜리가 최저 찐 인증은 다음 기회에
      칭 {v}회짜리가 최저 대중픽 감별 능력자
      까 최저가 {v}회짜리 마이너 영상은 무서워서 못 봄?
    `),
    T(100000, `
      까 제일 마이너한 게 {v}회짜리 대중픽만 봄 ㅋㅋ
      칭 최저가 {v}회짜리 히트작 전문 감상가
      까 {v}회짜리가 제일 마이너 마이너 뜻 검색 ㄱㄱ
      칭 {v}회짜리 이상만 봄 리센느 명작선 큐레이터
      까 찐 인증 실패 최저가 {v}회짜리면 라이트 확정
    `),
  ],

  // 33. 역주행 — value: official videos from before the first watch, watched later. {n}
  backfill: [
    T(0, `
      칭 입덕 전 영상 {n}개 찾아봄 복습하는 모범생
      까 역주행 {n}개 과거는 별로 안 궁금함? ㅋㅋ
      칭 입덕 전 영상 {n}개 예습 복습 다 함
      까 옛날 영상 {n}개 역주행 엔진 아직 예열 중
      칭 역주행 {n}개 리센느 과거사 입문
    `),
    T(10, `
      칭 역주행 {n}개 고대 리마인 체험 중
      까 옛날 영상 {n}개 털음 과거 캐는 맛 알아 버림 ㅋㅋ
      칭 역주행 {n}개 리센느 역사 공부 성실
      까 입덕 전 영상 {n}개 늦게 온 거 만회 중
      칭 {n}개 역주행 리센느 연대기 수강 중
    `),
    T(50, `
      칭 입덕 전 영상 {n}개 늦게 와서 열심히 따라잡음
      까 역주행 {n}개 과거 영상 털이범 ㅋㅋ
      칭 {n}개 역주행 리센느 과거사 전문가
      까 입덕 전 영상만 {n}개 타임머신 탄 줄
      칭 역주행 {n}개 복습량 레전드
    `),
    T(200, `
      칭 입덕 전 영상 {n}개 ㄷㄷ 역주행계 1황
      까 역주행 {n}개 입덕 전 리센느도 다 가져감 ㅋㅋ
      칭 {n}개 역주행 리센느 역사책 집필 가능
      까 입덕 전 영상 {n}개 늦게 온 한 제대로 풂
      칭 역주행 {n}개 고대 리마인 명예 졸업
    `),
  ],

  // 34. 기념일 출석 — value: % of birthdays/debut days with RESCENE (100 = every one). {n} attended, {m} total, {miss}
  anniv: [
    T(0, `
      까 기념일 {m}번 중 출석 0번 달력 좀 보셈 ㅋㅋ
      칭 기념일 출석 0 축하는 마음속으로 하는 타입
      까 생일·데뷔일 {m}번 다 결석 사유서 제출
      칭 기념일 0번 내년엔 전부 출석할 기세
      까 기념일 {m}번 다 놓침 생일 알림 켜 두셈
    `),
    T(1, `
      칭 기념일 {m}번 중 {n}번 출석 생일상 차린 분
      까 기념일 {miss}번 결석 그날들 알리바이 제출 바람 ㅋㅋ
      칭 생일·데뷔일 {n}번 출석 축하 담당
      까 {m}번 중 {n}번 기념일 출석률 반성하셈
      칭 기념일 {n}번 챙김 리센느 달력 수습생
    `),
    T(50, `
      칭 기념일 {m}번 중 {n}번 출석 걸어 다니는 리센느 달력
      까 기념일 {miss}번 빠짐 그날은 뭐 했는지 해명 ㄱㄱ ㅋㅋ
      칭 생일·데뷔일 {n}번 출석 축하 개근 직전
      까 {m}번 중 {n}번 개근까지 {miss}번 모자람
      칭 기념일 {n}번 출석 리센느 생일 비서
    `),
    T(100, `
      칭 기념일 {m}번 전부 출석 개근상 드림
      까 기념일 {m}번 하나도 안 빠짐 무섭다 ㅋㅋ
      칭 생일·데뷔일 {m}번 다 챙김 ㄷㄷ 축하의 신
      까 기념일 개근 ㅋㅋ 생일 달력 외우고 다님
      칭 기념일 {m}번 개근 리센느 공식 축하 사절단
    `),
  ],

  // 35. 바람 지수 — value: other YouTube watches ÷ RESCENE watches. {ch} top other channel (name only), {n} its count,
  // {t} all other watches, {x} the ratio. Roast the fan, never the channel.
  others: [
    T(0, `
      칭 {ch}도 {n}번 리센느 앞에선 조연
      칭 리센느가 딴 영상 다 합친 것보다 많음 일편단심
      까 {ch} {n}번 외도했는데 티가 안 남 ㅋㅋ
      칭 딴 데 한눈팔아도 리센느가 압승 ㄷㄷ 본진 수호
      까 {ch} {n}번 바람 지수 낮음 봐준다
    `),
    T(0.5, `
      까 {ch} {n}번 리센느 몰래 꽤 봤네 ㅋㅋ
      칭 그래도 리센느가 1등 본진은 지킴
      까 딴 영상 {t}개 바람 지수 경고 단계
      칭 {ch}보다 리센느 마음은 이미 정해짐
      까 {ch} {n}번 이 정도면 썸은 타는 중
    `),
    T(1, `
      까 딴 영상이 리센느보다 많음 양다리 확정 ㅋㅋ
      까 {ch} {n}번 본진이 어딘지 해명 ㄱㄱ
      칭 딴 데 다녀와도 결산은 리센느 의리 인정
      까 리센느 1 대 딴 영상 {x} 바람 지수 위험
      칭 {ch}도 리센느도 다 챙김 문어발 덕질 장인
    `),
    T(2, `
      까 딴 영상이 리센느의 {x}배 본진 이사 감? ㅋㅋ
      까 {ch} {n}번 리센느는 부캐였음
      칭 그래도 결산은 리센느로 뽑음 마음은 리센느
      까 바람 지수 {x}배 {ch}한테 마음 뺏김
      까 {ch} {n}번 리센느 결산 주인공이 딴 채널
    `),
    T(5, `
      까 딴 영상이 리센느의 {x}배 리센느가 외도 상대임 ㅋㅋ
      까 {ch} {n}번 리센느 결산 맞음?
      칭 {x}배 차이에도 리센느 결산 뽑음 ㄷㄷ 의리 하나는 1등
      까 바람 지수 {x}배 리센느는 가끔 들르는 맛집
      까 {ch} {n}번 이 정도면 거기 고인물
    `),
  ],

  // 36. 입덕 기수 — value: era group of the first RESCENE video (0 데뷔 전, 1 데뷔·LOVE ATTACK, 2 Glow Up·Deja Vu·나연수,
  // 3 Bloom·안원잘부·거제 야호, 4 역주행·첫 1위, 5 With and later). {label} '○○ 기수' as Stats writes it.
  era: [
    T(0, `
      칭 {label} ㄷㄷ 남들보다 먼저 대기 탄 분
      까 {label} ㅋㅋ 될 줄 알고 미리 찜함
      칭 데뷔 전 입덕 이건 개국 공신 그 자체
      까 데뷔 전부터 봄 ㅋㅋ 예언가임?
      칭 {label} 리센느 역사 1페이지 등장인물
    `),
    T(1, `
      칭 {label} 고대 리마인 인증 ㄷㄷ
      까 {label} ㅋㅋ 고인물 냄새 진동
      칭 {label} 원년 팬 대우 받아야 함
      까 {label} 라떼는 소리 할 자격 있음
      칭 {label} 리센느 화석 박물관행
    `),
    T(2, `
      칭 {label} 이제 어엿한 중견 리마인
      까 {label} ㅋㅋ 고인물이라 하긴 애매함
      칭 {label} 리센느 성장기 직관한 분
      까 {label} 고대 리마인 앞에선 아직 막내
      칭 {label} 리센느 허리 라인의 든든함
    `),
    T(3, `
      칭 {label} 들어온 타이밍 기가 막힘
      까 {label} ㅋㅋ 유입 티 아직 남아 있음
      칭 {label} 좋을 때 와서 제대로 즐기는 분
      까 {label} 고인물 되려면 아직 멀었음
      칭 {label} 떡상 직전 탑승 눈치 백 단
    `),
    T(4, `
      칭 {label} 잘나갈 때 딱 탑승한 분
      까 {label} ㅋㅋ 뜨고 나서 온 거 티 남
      칭 {label} 리센느 전성기 개막 동기
      까 {label} 상승 열차 무임승차 ㅋㅋ
      칭 {label} 늦게 와도 화력은 고인물급
    `),
    T(5, `
      까 {label} ㅋㅋ 따끈따끈한 뉴비
      칭 {label} 컴백 맞춰 정확히 입장 ㄷㄷ
      까 {label} 뉴비가 결산부터 뽑는 패기
      칭 {label} 쌓을 기록이 더 많은 분
      까 {label} 고인물들 앞에선 숨 죽이셈
    `),
  ],

  // 37. 그날의 나 — one story marker on the map; a kicker under the note, <= 20 characters.
  // value: 0 그날 0개 · 1 그날 몇 개 · 2 생일에 봄 · 3 컴백·1위 같은 날 10개 이상 · 4 그날 그 영상을 봄 ·
  // 5 올라오고 1시간 안에 그 영상을 봄 (lagMin <= 60). Only group 5 may imply speed (바로 · 뜨자마자 · 1열 …).
  // The note above already shows the count or the time, so kickers don't repeat them.
  thatDay: [
    T(0, `
      까 하필 이날 결석 ㅋㅋ
      까 역사적인 날 0개 실화냐
      칭 이날은 마음으로 응원함
      까 그날만 리센느 휴무
      까 이날 출석부 빈칸
    `),
    T(1, `
      칭 이날도 출석 완료
      까 소박하게 챙기고 퇴장
      칭 그날의 증인 인증
      까 딱 할 만큼만 봄 ㅋㅋ
      칭 그날도 출석 도장 쾅
    `),
    T(2, `
      칭 생일 출석 ㄷㄷ
      칭 생일상 차려 드림
      까 선물은 조회수로 대신함
      칭 생일 당일 출석 인정
      까 생일에도 리센느 ㅋㅋ 당연함
    `),
    T(3, `
      칭 그날 축제 개최 ㄷㄷ
      까 신난 거 다 티 남 ㅋㅋ
      칭 화력 지원 완료
      까 그날 정신 못 차림 ㅋㅋ
      칭 그날 기록 역사에 남김
    `),
    T(4, `
      칭 놓칠 리가 없지 찐이다
      칭 당일 출석 인증 ㄷㄷ
      까 그날 기록 박제됨 못 숨김
      칭 그날 안에 챙김 성실 인정
      까 그날도 리센느 ㅋㅋ 역시나
    `),
    T(5, `
      칭 현장 인증 ㄷㄷ 역사의 1열
      까 딱 그 시간에 보고 있었네 ㅋㅋ
      칭 뜨자마자 출석 찐이다
      까 알림 오자마자 달려옴 ㅋㅋ
      칭 실시간급 출석 ㄷㄷ
    `),
  ],
};

export const CARD_KEYS = Object.keys(LINES);
export const MODE_NAMES = { 까: '돌려까기', 칭: '낯부끄 칭찬' };
