// 칭호: the two strongest traits as a gallery nickname ("새벽 4시 라방 지박령"), never a cute badge
// (no '-러', 요정, 새내기, ~쟁이 — user 12-01: "너무 귀여운 말투"). Words the gallery uses for people:
// 상주 인원 · 지박령 · 단골 · 고인물 · 뉴비 · 비공식 직원 · 대기조 · 중독자 · N회차 · 찍먹.
import { hourKo, songKo, tenure } from './lines.js?v=20261202i';

const MAX = 16;
const fits = (t) => [...t].length <= MAX;
const quoted = (title) => /[‘'"“]([^’'"”]{2,})[’'"”]/.exec(title ?? '')?.[1]?.trim() ?? null;
const strongest = (list) => list.reduce((a, b) => (!a || b.s > a.s ? b : a), null);

/** Most-watched dawn hour (00–04 KST) → '새벽 4시' / '밤 12시'; falls back to the latest dawn clock. */
function dawnAt(s) {
  let hour = null;
  if (Array.isArray(s.hours)) {
    let most = 0;
    for (let h = 0; h < 5; h++) if (s.hours[h] > most) { most = s.hours[h]; hour = h; }
  }
  if (hour === null && s.dawn?.latest?.clock) hour = Number(s.dawn.latest.clock.slice(0, 2));
  return hour === null ? '새벽' : hourKo(hour);
}

export function chooseTitle(s) {
  if (s.little && s.lapsed) return `올해 리센느 ${s.resceneCount}회`; // the record starts before this period: not a newcomer
  if (s.little) return s.resceneCount > 0 ? `리센느 찍먹 ${s.resceneCount}회차` : '리센느 찍먹 대기 중';
  const ten = tenure(s.daysSinceFirst);

  // when-traits → the front of the nickname
  const when = [];
  if (s.dawn?.share >= 0.3) when.push({ s: s.dawn.share / 0.3, pre: dawnAt(s), alone: '상주 인원' });
  if (s.fastest?.within1h >= 5) {
    const lag = s.fastest.best?.lagMin;
    when.push({ s: s.fastest.within1h / 5, pre: lag != null && lag < 60 ? `공개 ${Math.max(1, lag)}분 컷` : '공개 1시간 컷', alone: '대기조' });
  }

  // who-traits → the noun
  const who = [];
  const top = s.top3?.[0];
  if (top?.count >= 30) {
    const base = `${songKo(quoted(top.title)) ?? '같은 영상'} ${top.count}회차`;
    who.push({ s: top.count / 30, base, solo: base });
  }
  if (s.fancam?.count >= 10) who.push({ s: s.fancam.count / 10, base: '직캠 고인물', solo: s.fancam.member ? `${s.fancam.member} 직캠 고인물` : null });
  if (s.live?.realtime >= 3) who.push({ s: s.live.realtime / 3, base: '라방 지박령' });
  if (s.search?.count >= 20) who.push({ s: s.search.count / 20, base: '검색창 단골' });
  const done = s.completion?.total ? s.completion.seen / s.completion.total : 0;
  if (done >= 0.5) who.push({ s: done / 0.5, base: '비공식 직원', solo: '공식 채널 비공식 직원' });
  if (s.shortsShare >= 0.5) who.push({ s: s.shortsShare / 0.5, base: '쇼츠 중독자' });

  const A = strongest(when);
  const N = strongest(who);
  const solo = (n) => n.solo ?? (ten && fits(`${n.base} ${ten}`) ? `${n.base} ${ten}` : n.base);
  if (A && N) {
    const both = `${A.pre} ${N.base}`;
    if (fits(both)) return both;
    return A.s >= N.s ? `${A.pre} ${A.alone}` : solo(N);
  }
  if (A) return `${A.pre} ${A.alone}`;
  if (N) return solo(N);
  if (s.first === null) return `리센느 ${s.resceneCount}회 시청`; // every watch is one that is never shown: no start date to call anyone a veteran by
  if (!ten) return '리센느 고인물';
  return s.daysSinceFirst >= 365 ? `리센느 고인물 ${ten}` : `리센느 뉴비 ${ten}`;
}
