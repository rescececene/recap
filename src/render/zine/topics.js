// Which pages a record gets and what each one says: the topic choice, data and lines of the earlier map design
// (layout.js buildStops), without any road or map words. Pure: Stats + Assets (video lookups, photos) + seed in.
import { lineFor, songKo, num, fnv1a } from '../../lines.js?v=20261202i';

/* ---------- dates and words (KST) ---------- */
const DAY = 86400000;
const KST = 9 * 3600000;
export const dn = (ymd) => Math.floor(Date.parse(`${ymd}T00:00:00Z`) / DAY);
export const ds = (n) => new Date(n * DAY).toISOString().slice(0, 10);
export const kd = (t) => ds(Math.floor((t + KST) / DAY));
export const hm = (t) => { const d = new Date(t + KST); return [d.getUTCHours(), d.getUTCMinutes()]; };
export const partOfDay = (h) => (h === 0 ? '밤' : h < 5 ? '새벽' : h < 9 ? '아침' : h < 12 ? '오전' : h < 18 ? '오후' : h < 21 ? '저녁' : '밤');
export const clock12 = (h, m) => `${h % 12 || 12}:${String(m).padStart(2, '0')}`;
/** '아침 7:54' */
export const timeKo = (t) => { const [h, m] = hm(t); return `${partOfDay(h)} ${clock12(h, m)}`; };
/** '저녁 7시 26분' from a KST time or 'HH:MM'. */
export const timeLong = (tOrHHMM) => {
  const [h, m] = typeof tOrHHMM === 'string' ? tOrHHMM.split(':').map(Number) : hm(tOrHHMM);
  return `${partOfDay(h)} ${h % 12 || 12}시${m ? ` ${m}분` : ''}`;
};
/** '8월 27일', with '24년' in front when the year is not the reference year. */
export const dateKo = (ymd, refYear = null) => {
  const md = `${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일`;
  return refYear && ymd.slice(0, 4) !== refYear ? `${ymd.slice(2, 4)}년 ${md}` : md;
};
export const durKo = (sec) => {
  const s = Math.round(sec);
  if (s >= 3600) return `${Math.floor(s / 3600)}시간${Math.floor((s % 3600) / 60) ? ` ${Math.floor((s % 3600) / 60)}분` : ''}`;
  return s >= 60 ? `${Math.floor(s / 60)}분${s % 60 ? ` ${s % 60}초` : ''}` : `${s}초`;
};
export const spanKo = (sec) => {
  const m = Math.max(1, Math.round(sec / 60));
  return m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}` : `${m}분`;
};
export const dec = (x) => { const s = (Math.round(x * 10) / 10).toFixed(1); return s.endsWith('.0') ? s.slice(0, -2) : s; };
export const pct = (x) => `${x > 0 && x < 0.01 ? (x * 100).toFixed(1) : Math.round(x * 100)}%`;
export const N = (x) => num(x);

/** Copy rules on the image: no emoji, no long dashes, straight quotes (video titles and channel names are data, kept otherwise). */
export function clean(s) {
  const raw = String(s ?? '');
  let t = raw
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/[—―–]/g, '-')
    .replace(/\p{Extended_Pictographic}|[‍︎️⃣]|[\u{1f3fb}-\u{1f3ff}]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  // '🥟와 🐶 출동' -> '와 출동': the particle left behind by an emoji at the start goes too
  if (/^\p{Extended_Pictographic}/u.test(raw.trim())) t = t.replace(/^(와|과|랑|이랑|하고|이|가|의)\s+/, '');
  return t;
}
/** A video title made short for a caption: brand prefix and 'Official' dropped. */
export function shortTitle(title) {
  let t = clean(title);
  t = t.replace(/RESCENE\s*\(리센느\)\s*/gi, '').replace(/^\s*RESCENE\s+/i, '').replace(/\s*\|\s*$/, '');
  t = t.replace(/\bOfficial\s+(?=MV\b)/i, '');
  t = t.replace(/(^|\s)#[^\s#\d][^\s#]*/g, ' '); // hashtags (#리센느 #shorts) are not part of the title; '#2' stays
  return t.replace(/\s{2,}/g, ' ').replace(/^[\s|·-]+|[\s|·-]+$/g, '').trim();
}
/** The song name in quotes inside a title ('Deja Vu'), or null. */
export const quoted = (title) => /'([^']{2,40})'/.exec(clean(title))?.[1]?.trim() ?? null;
/** A story marker title as written on the image: straight quotes, no trailing note in brackets. */
export const storyName = (title) => clean(title).replace(/\s*\([^)]*\)\s*$/, '').replace(/ · (?=')/g, ' ').trim();

// Short marker notes (Dokdo) next to a drawing. Plain gallery words, no claims beyond the record, nothing about roads or maps.
export const SAYS = {
  start: ['입덕 순간', '시작은 여기', '첫 재생'],
  firstFancam: ['직캠 입문', '직캠 개시', '첫 직캠'],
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
  little: ['시작은 여기', '첫 재생'],
  lapsed: ['올해는 이만큼', '올해 기록'],
  total: ['이게 맞냐', '실화냐', '많이도 봄'],
};

/**
 * The shared reading of a record: window, dates, lookups. opts.today (ms) when known; otherwise the last day
 * counted by daysSinceFirst. Nothing here reads the device clock.
 */
export function envOf(stats, assets, opts) {
  const S = stats;
  const A = assets;
  const seed = (opts.seed ?? 0) >>> 0;
  const period = S.period === '2026' ? '2026' : 'all';
  const entry = S.first ? (S.first.date ?? kd(S.first.t)) : null;
  const today = Number.isFinite(opts.today) ? kd(opts.today)
    : entry && S.daysSinceFirst ? ds(dn(entry) + S.daysSinceFirst - 1) : null;
  let w0 = entry ?? today ?? '2026-12-31';
  let w1 = today ?? '2026-12-31';
  if (period === '2026') { w0 = w0 > '2026-01-01' ? w0 : '2026-01-01'; w1 = w1 < '2026-12-31' ? w1 : '2026-12-31'; }
  const refYear = (today ?? '2026-12-31').slice(0, 4);
  return {
    S, A, M: A.measure, seed, period, example: !!S.example, entry, today, w0, w1, refYear,
    inWin: (d) => !!d && d >= w0 && d <= w1,
    pick: (list, key) => list[fnv1a(`${seed}|say|${key}`) % list.length],
    L: (card) => lineFor(card, S, seed),
    fe: (id) => !!id && A.canFeature(id),
    titleOf: (x) => (x ? A.video(x.id)?.title ?? x.title ?? '' : ''),
    /** Days the record covers in this view (from the first watch, or Jan 1 for an earlier fan's 2026). */
    days: entry && today ? Math.max(1, dn(today) - dn(period === '2026' && entry < '2026-01-01' ? '2026-01-01' : entry) + 1) : null,
  };
}

/** The fan's topics in page order (each one page), from the record. Little records get littleTopics instead. */
export function buildTopics(env) {
  const { S, A, inWin, pick, L, fe, titleOf, entry } = env;
  const out = [];
  const add = (o) => out.push(o);
  const bingeDate = S.binge ? kd(S.binge.start) : null;
  const photoOf = (x) => (x && fe(x.id) ? { id: x.id, title: titleOf(x) } : null);

  if (S.first && inWin(entry)) {
    add({ id: 'start', date: entry, t: S.first.t, line: L('entryPath') ?? L('first'), say: pick(SAYS.start, 'start'), photo: photoOf(S.first), title: titleOf(S.first) });
  }
  const ff = S.firstFancam;
  if (ff && fe(ff.id) && entry) {
    const d = kd(ff.t);
    if (inWin(d) && ff.id !== S.first?.id) {
      add({ id: 'firstFancam', date: d, days: Math.max(0, dn(d) - dn(entry)), member: ff.member ?? null, line: L('firstFancam'), say: pick(SAYS.firstFancam, 'firstFancam'), photo: photoOf(ff) });
    }
  }
  const fsr = S.firstSearch;
  if (fsr && entry && inWin(kd(fsr.t))) {
    const d = kd(fsr.t);
    add({ id: 'firstSearch', date: d, t: fsr.t, days: Math.max(0, dn(d) - dn(entry)), q: clean(fsr.q), line: L('firstSearch'), say: pick(SAYS.firstSearch, 'firstSearch') });
  }
  const top = S.top3?.[0];
  if (top && top.count >= 3) {
    const v = A.video(top.id);
    const okF = fe(top.id);
    add({ id: 'ring', count: top.count, dur: v?.dur > 0 ? v.dur : null, song: okF ? quoted(titleOf(top)) : null,
      photo: okF ? { id: top.id, title: titleOf(top) } : null, line: L('top3'), say: pick(SAYS.ring, 'ring') });
  }
  if (S.peak && inWin(S.peak.date)) {
    const rel = S.peak.release && fe(S.peak.release.id) ? S.peak.release : null;
    const rv = rel ? A.video(rel.id) : null;
    const sameDay = rv?.pub ? kd(rv.pub) === S.peak.date : true;
    const binge = S.binge && bingeDate === S.peak.date ? S.binge : null; // the same day: one page tells both
    add({ id: 'peak', date: S.peak.date, count: S.peak.count, rel: rel ? { id: rel.id, title: titleOf(rel), sameDay } : null, binge,
      line: L('peak'), say: pick(SAYS.peak, 'peak') });
  }
  const cb = S.comeback;
  if (cb && inWin(cb.date)) {
    add({ id: 'comeback', date: cb.date, song: fe(cb.id) ? quoted(cb.title) : null, before: cb.before, after: cb.after, ratio: cb.ratio,
      line: L('comeback'), say: pick(SAYS.comeback, 'comeback') });
  }
  if (S.streak && S.streak.days >= 7 && inWin(S.streak.from)) {
    add({ id: 'streak', days: S.streak.days, from: S.streak.from, to: S.streak.to, line: L('streak'), say: pick(SAYS.streak, 'streak') });
  }
  const hi = S.hiatus;
  if (hi && inWin(hi.from)) {
    add({ id: 'hiatus', days: hi.days, from: hi.from, to: hi.to, back: inWin(hi.to) ? { date: hi.to, photo: photoOf(hi.back) } : null,
      line: L('hiatus'), say: pick(SAYS.hiatus, 'hiatus'), sayBack: pick(SAYS.back, 'back') });
  }
  const bg = S.binge;
  if (bg && inWin(bingeDate) && !out.some((x) => x.id === 'peak' && x.binge)) {
    add({ id: 'binge', date: bingeDate, start: bg.start, end: bg.end, count: bg.count, minutes: bg.minutes, line: L('binge'), say: pick(SAYS.binge, 'binge') });
  }
  const dr = S.dayRepeat;
  if (dr && fe(dr.id) && inWin(dr.date) && dr.date !== bingeDate && dr.id !== top?.id) {
    add({ id: 'dayRepeat', date: dr.date, count: dr.count, photo: photoOf(dr), line: L('dayRepeat'), say: pick(SAYS.dayRepeat, 'dayRepeat') });
  }
  if (S.dawn) {
    const lt = S.dawn.latest;
    add({ id: 'dawn', count: S.dawn.count, share: S.dawn.share, latest: lt ? { t: lt.t, photo: photoOf(lt) } : null, line: L('dawn'), say: pick(SAYS.dawn, 'dawn') });
  }
  if (S.member?.name) {
    const fc = S.fancam && S.fancam.member === S.member.name && fe(S.fancam.id) ? S.fancam : null;
    add({ id: 'member', name: S.member.name, counts: S.member.counts, n: S.member.counts[S.member.name], photo: photoOf(fc), line: L('member'), say: pick(SAYS.member, 'member') });
  } else if (S.member) {
    const sum = Object.values(S.member.counts).reduce((a, b) => a + b, 0);
    add({ id: 'member', name: null, counts: S.member.counts, n: sum, photo: null, line: L('memberAll'), say: pick(SAYS.member, 'member') });
  }
  const b = S.fastest?.best;
  if (b && fe(b.id)) {
    const v = A.video(b.id);
    const pubT = v?.pub ?? null;
    if (b.lagMin < 60) {
      add({ id: 'fast', lag: Math.max(1, b.lagMin), pubT, within1h: S.fastest.within1h ?? 0, photo: photoOf(b), line: L('fast'), say: pick(SAYS.fast, 'fast') });
    } else {
      add({ id: 'slow', hrs: Math.floor(b.lagMin / 60), pubT, photo: photoOf(b), line: L('slow'), say: pick(SAYS.slow, 'slow') });
    }
  }
  // No '정각 입장' page (premiere/live joined within 5 minutes): watching a premiere live leaves no entry in the
  // YouTube watch history (checked 12-02 on the user's own record: the premiere hour is an empty gap, the first entry
  // is the next day), so fans who were there on time got 0. Only what the record does keep: watches during a live.
  if (S.live) {
    add({ id: 'live', watched: S.live.watched, realtime: S.live.realtime, line: L('live'), say: pick(SAYS.live, 'live') });
  }
  if (S.completion?.total && S.completion.seen > 0) {
    add({ id: 'completion', seen: S.completion.seen, total: S.completion.total, line: L('completion'), say: pick(SAYS.completion, 'completion') });
  }
  if (S.song) {
    add({ id: 'song', name: clean(S.song.name), ko: songKo(S.song.name), count: S.song.count, versions: S.song.versions, line: L('song'), say: pick(SAYS.song, 'song') });
  }
  if (S.lowest && fe(S.lowest.id)) {
    add({ id: 'lowest', views: S.lowest.views, photo: photoOf(S.lowest), line: L('lowest'), say: pick(SAYS.lowest, 'lowest') });
  }
  if (S.anniv?.total) {
    add({ id: 'anniv', attended: S.anniv.attended, total: S.anniv.total, line: L('anniv'), say: pick(SAYS.anniv, 'anniv') });
  }
  return out;
}

/** One page for a record with very few RESCENE watches (or none that can be shown). */
export function littleTopic(env) {
  const { S, L, fe, titleOf, entry, pick } = env;
  const hidden = !entry && (S.resceneCount ?? 0) > 0; // watches exist, but none may be shown (so no first video to name)
  return {
    id: 'little', date: entry, t: S.first?.t ?? null, count: S.resceneCount ?? 0, lapsed: !!S.lapsed, hidden,
    head: entry ? '첫 리센느 영상' : hidden ? '기록엔 있는데 그림엔 못 올림' : '기록에 리센느 영상이 아직 없음',
    line: L('little'), say: pick(S.lapsed ? SAYS.lapsed : SAYS.little, 'little'),
    photo: S.first && fe(S.first.id) ? { id: S.first.id, title: titleOf(S.first) } : null,
  };
}

export { songKo, fnv1a };
