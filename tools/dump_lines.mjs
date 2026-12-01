// Writes every one-liner, grouped by card and number range, for the user to review.
//   node tools/dump_lines.mjs [out.txt]     (default: Desktop\리센느결산_문장목록.txt)
// Each range is shown with example numbers inside that range, made by the real card code (src/lines.js).
import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { LINES, CARDS, MODE_NAMES, fill, num, thatDayLine } from '../src/lines.js';
import { chooseTitle } from '../src/title.js';

const OUT = process.argv[2] ?? join(homedir(), 'Desktop', '리센느결산_문장목록.txt');
const DAY = 86400000;
const T0 = Date.UTC(2024, 6, 3, 14, 48); // 2024-07-03 23:48 KST
const NOV3 = Date.UTC(2026, 10, 3, 10, 17); // 2026-11-03 19:17 KST
const mon = (name) => ({ month: '2026-01', name });

// name: plain Korean heading; unit: for ranges; labels: named ranges; build(v, i): a Stats with that card's number = v
const CARD = {
  first: { name: '1. 입덕 추정일 (기록에 남은 첫 리센느 영상부터 며칠째)', unit: '일', build: (v) => ({ first: { t: T0, date: '2024-07-03' }, daysSinceFirst: v }) },
  total: { name: '2. 리센느 본 횟수', unit: '번', build: (v) => ({ resceneCount: v }) },
  top3: { name: '3. 무한 반복 1위 (같은 영상 반복)', unit: '번', build: (v) => ({ top3: [{ id: 'x', title: 'x', count: v }] }) },
  fancam: { name: '4. 최애 직캠', unit: '번', build: (v) => ({ fancam: { count: v, member: '미나미' } }) },
  member: { name: '5. 최애 멤버 (제목에 나온 멤버 1위)', unit: '회', build: (v) => ({ member: { name: '미나미', counts: { 미나미: v } } }) },
  memberAll: { name: '5. 최애 멤버 (한 명이 안 정해질 때)', unit: '회', build: (v) => ({ member: { name: null, counts: { 원이: v } } }) },
  trend: {
    name: '6. 최애 변화', labels: ['한 번도 안 바뀜', '한 번 바뀜', '두 번 이상 바뀜'],
    build: (v) => ({ memberTrend: [[mon('원이'), mon('원이'), mon('원이')], [mon('원이'), mon('원이'), mon('미나미')], [mon('원이'), mon('미나미'), mon('원이'), mon('제나')]][v] }),
  },
  dawn: { name: '7. 새벽 (자정~새벽 5시에 본 비율)', unit: '%', build: (v) => ({ dawn: { count: Math.round((2847 * v) / 100), share: v / 100, latest: { clock: '04:12' } } }) },
  peak: { name: '8. 덕질 피크 (제일 많이 본 날)', unit: '개', build: (v) => ({ peak: { date: '2026-11-03', count: v } }) },
  comeback: { name: '9. 컴백 집중도 (컴백 뒤 2주 ÷ 컴백 앞 2주)', unit: '배', ratio: true, build: (v) => ({ comeback: { before: 1.2, after: 1.2 * v, ratio: v } }) },
  fast: { name: '10. 칼같이 달려옴 (공개 뒤 제일 빨리 본 기록)', unit: '분', build: (v) => ({ fastest: { best: { lagMin: v }, within1h: 8 } }) },
  slow: { name: '10. 칼같이 달려옴 (제일 빨라도 1시간 넘을 때)', unit: '시간', build: (v) => ({ fastest: { best: { lagMin: v * 60 }, within1h: 0 } }) },
  live: { name: '11. 라방 출석 (라이브 중에 들어간 횟수)', unit: '번', build: (v) => ({ live: { watched: Math.max(6, v), realtime: v } }) },
  search: { name: '12. 직접 검색 (리센느 검색 횟수)', unit: '번', build: (v) => ({ search: { count: v, top: '리센느 미나미' } }) },
  streak: { name: '13. 연속 출석', unit: '일', build: (v) => ({ streak: { days: v } }) },
  shareLow: { name: '14. 리센느 비율 (절반이 안 될 때)', unit: '%', max: 50, build: (v) => ({ resceneCount: v * 100, ytCount: 10000, share: v / 100 }) },
  shareHigh: { name: '14. 리센느 비율 (절반이 넘을 때)', unit: '%', floor: 50, top: '100% (유튜브 기록이 전부 리센느)', build: (v) => ({ resceneCount: v * 10, ytCount: 1000, share: v / 100 }) },
  music: { name: '15. 유튜브 뮤직 (리센느 노래 재생)', unit: '번', build: (v) => ({ music: { plays: v } }) },
  year: { name: '16. 올해의 영상 (2026년에 제일 많이 본 영상)', unit: '번', build: (v) => ({ yearVideo: { count: v } }) },
  little: { name: '리센느 영상이 거의 없을 때 (5개 미만)', labels: ['0개', '1개', '2~4개'], build: (v) => ({ little: true, resceneCount: [0, 1, 3][v] }) },
  outro: { name: '17. 마무리 (맨 끝 한 줄)', unit: '번', build: (v) => ({ resceneCount: v }) },
  entryPath: {
    name: '18. 입덕 경로 (기록에 남은 첫 리센느 영상의 종류)', labels: ['그 밖 (공식이 아닌 영상)', '쇼츠', '음방', '뮤비', '직캠', '라방', '자컨 (그 밖의 공식 영상)'],
    build: (v) => ({ entryPath: ['other', 'short', 'stage', 'mv', 'fancam', 'live', 'content'][v] }),
  },
  firstFancam: { name: '19. 첫 직캠 (첫 리센느 영상부터 며칠 뒤)', unit: '일', zero: '같은 날', build: (v) => ({ first: { t: T0 }, firstFancam: { t: T0 + v * DAY, member: '미나미' } }) },
  firstSearch: { name: '20. 첫 검색 (첫 리센느 영상부터 며칠 뒤)', unit: '일', zero: '같은 날 (또는 영상보다 먼저 검색)', build: (v) => ({ first: { t: T0 }, firstSearch: { t: T0 + v * DAY, q: '리센느' } }) },
  hours: {
    name: '21. 24시간 (제일 많이 본 시각)', labels: ['새벽 (0~4시)', '아침 · 오전 (5~11시)', '낮 · 오후 (12~17시)', '저녁 (18~20시)', '밤 (21~23시)'],
    build: (v, i) => ({ peakHour: [4, 8, 15, 19, 23][i] }),
  },
  weekday: {
    name: '22. 요일 (제일 많이 본 요일)', labels: ['일요일', '월~목요일', '금요일', '토요일'],
    build: (v, i) => ({ weekday: { day: [0, 3, 5, 6][i], label: ['일', '수', '금', '토'][i], count: 520 } }),
  },
  binge: { name: '23. 몰아 보기 (30분 넘게 안 끊기고 이어 본 개수)', unit: '개', build: (v) => ({ binge: { start: NOV3, count: v, minutes: v * 11 } }) },
  hiatus: { name: '24. 휴덕 (제일 길게 안 본 기간)', unit: '일', build: (v) => ({ hiatus: { days: v } }) },
  onlyDays: { name: '25. 리센느만 본 날 (그날 본 게 3개 넘고 전부 리센느)', unit: '일', build: (v) => ({ onlyDays: v }) },
  dayRepeat: { name: '26. 하루 최다 반복 (한 영상을 하루에)', unit: '번', build: (v) => ({ dayRepeat: { date: '2026-11-03', count: Math.max(3, v) } }) }, // Stats needs >= 3
  pair: { name: '27. 멤버 조합 (제목에 같이 나온 두 멤버)', unit: '번', build: (v) => ({ pair: { a: '리브', b: '미나미', count: v } }) },
  // versions >= 3 so the '버전 N개' lines show (with 1–2 versions the image skips them)
  song: { name: '28. 최애 곡 (버전 줄은 서로 다른 영상이 3개 이상일 때만)', unit: '번', build: (v) => ({ song: { name: 'Deja Vu', count: v, versions: Math.max(3, Math.round(v / 6)) } }) },
  shows: {
    name: '29. 음방 출석', unit: '번',
    build: (v) => ({ shows: [{ show: '인기가요', count: Math.ceil(v * 0.6) }, { show: '음악중심', count: v - Math.ceil(v * 0.6) }].filter((x) => x.count > 0) }),
  },
  completion: { name: '30. 정주행률 (공식 영상 1,870개 중 본 비율)', unit: '%', top: '전부 봄', build: (v) => ({ completion: { seen: v >= 100 ? 1870 : Math.round((1870 * v) / 100), total: 1870 } }) },
  onTime: { name: '31. 최초 공개 · 라방 정각 입장 (시작 5분 안, 12번 중)', unit: '%', zero: '0번', build: (v) => ({ onTime: { count: Math.round((12 * v) / 100), total: 12 } }) },
  lowest: { name: '32. 찐 인증 (본 영상 중 조회수 제일 낮은 것, 목록 만든 날 기준)', unit: '회', build: (v) => ({ lowest: { views: v } }) },
  backfill: { name: '33. 역주행 (입덕 전에 올라온 공식 영상을 나중에 본 수)', unit: '개', build: (v) => ({ backfill: v }) },
  anniv: { name: '34. 기념일 출석 (멤버 생일 · 데뷔일, 9번 중)', unit: '%', zero: '0번', top: '전부 출석', build: (v) => ({ anniv: { attended: Math.round((9 * v) / 100), total: 9 } }) },
  others: {
    name: '35. 바람 지수 (리센느 아닌 영상 ÷ 리센느, 채널 이름만)', unit: '배', ratio: true,
    build: (v) => ({ others: { top: [{ ch: '고양이 채널', count: Math.round(2847 * v * 0.3) }], total: Math.round(2847 * v), ratio: v } }),
  },
  era: {
    name: '36. 입덕 기수 (기록에 남은 첫 리센느 영상이 든 시기)',
    labels: ['데뷔 전', '데뷔 · LOVE ATTACK', 'Glow Up · Deja Vu · 나연수', 'Bloom · 안원잘부 · 거제 야호', '역주행 · 첫 1위', 'With (그 뒤에 생기는 시기도 여기)'],
    build: (v, i) => {
      const [key, label] = [['predebut', '데뷔 전 기수'], ['loveattack', 'LOVE ATTACK 기수'], ['dejavu', 'Deja Vu 기수'], ['anwon', '안원잘부 기수'], ['reverse', '역주행 기수'], ['with', 'With 기수']][i];
      return { entryEra: { key, name: label.replace(/ 기수$/, ''), label } };
    },
  },
  // not a card: one note + kicker per story marker on the map (the kicker is <= 20 characters)
  thatDay: {
    name: '37. 그날의 나 (지도 명소 옆 작은 글씨: 위 칸 표시 + 아래 한마디, 20자 이내)',
    labels: ['그날 0개', '그날 몇 개 (생일 · 큰날 10개 이상 빼고)', '멤버 생일에 봄', '컴백 · 1위 같은 큰날에 10개 이상',
      '그날 그 명소 영상을 봄 (얼마나 빨리 봤는지는 모름)', '그 영상이 올라오고 1시간 안에 봄 (그때만 \'바로\')'],
    item: (i) => [
      { date: '2026-11-03', kind: 'comeback', count: 0, sawVideo: false, sawAt: null },
      { date: '2026-09-16', kind: 'variety', count: 4, sawVideo: false, sawAt: null },
      { date: '2026-11-29', kind: 'birthday', count: 6, sawVideo: false, sawAt: null },
      { date: '2026-11-10', kind: 'win', count: 14, sawVideo: false, sawAt: null },
      { date: '2026-11-03', kind: 'comeback', count: 9, sawVideo: true, sawAt: '22:04' },
      { date: '2026-11-03', kind: 'comeback', count: 9, sawVideo: true, sawAt: '18:04', lagMin: 4 },
    ][i],
  },
};

const BASE = { period: 'all', little: false, resceneCount: 2847, ytCount: 4120, share: 0.69, first: { t: T0, date: '2024-07-03' }, daysSinceFirst: 882 };
const r1 = (x) => Math.round(x * 10) / 10;
const fmt = (x, ratio) => (ratio ? String(r1(x)) : num(x));

function rep(min, next, ratio, max) {
  if (next === undefined && max !== undefined) {
    if (min >= max) return max;
    next = max;
  }
  if (min === 0) {
    if (next === undefined) return ratio ? 0.5 : 1;
    if (next <= 1 && !ratio) return 0;
    return ratio ? r1(next * 0.6) : Math.max(1, Math.round(next * 0.4));
  }
  if (next === undefined) return ratio ? r1(min * 1.6) : Math.round(min * 1.6);
  return ratio ? r1((min + next) / 2) : Math.round((min + next) / 2);
}

function rangeText(c, min, next) {
  const u = c.unit;
  if (min === 0 && c.zero && (next === undefined || next <= 1)) return c.zero;
  if (next === undefined && c.top && (min === 100)) return c.top;
  if (min === 0) return `${fmt(next, c.ratio)}${u} 미만`;
  if (next === undefined) return `${fmt(min, c.ratio)}${u} 이상`;
  return `${fmt(min, c.ratio)}${u} 이상 ${fmt(next, c.ratio)}${u} 미만`;
}

const out = [];
let total = 0;
const modeCount = { 까: 0, 칭: 0 };
for (const t of Object.values(LINES)) for (const x of t) for (const m of x.modes) { total++; modeCount[m]++; }

out.push('리센느 결산 한마디 전체 목록');
out.push('==========================');
out.push('');
out.push('- 카드마다 숫자 구간이 있고, 구간마다 다섯 줄 중 하나가 나옴. 같은 기록이면 늘 같은 줄.');
out.push('- [돌려까기] 내 기록을 오지게 놀림 / [낯부끄 칭찬] 민망할 만큼 띄워 줌.');
out.push('- 줄 안의 숫자 · 날짜 · 이름은 그 구간의 예시. 실제 그림에서는 각자 기록으로 바뀜.');
out.push(`- 모두 ${num(total)}줄 (돌려까기 ${num(modeCount.까)} · 낯부끄 칭찬 ${num(modeCount.칭)}).`);
out.push('');

for (const [key, tiers] of Object.entries(LINES)) {
  const c = CARD[key];
  out.push('');
  out.push(`■ ${c.name}`);
  tiers.forEach((t, i) => {
    if (c.item) {
      const it = c.item(i);
      const vars = { n: num(it.count), at: it.sawAt };
      out.push(`  ● ${c.labels[i]}  →  표시 '${thatDayLine(it, 0).note}'`);
      t.lines.forEach((line, j) => out.push(`    [${MODE_NAMES[t.modes[j]]}] ${fill(line, vars)}`));
      return;
    }
    const next = tiers[i + 1]?.min;
    const lo = t.min === 0 && c.floor ? c.floor : t.min;
    const v = c.labels ? i : rep(lo, next, c.ratio, c.unit === '%' ? (c.max ?? 100) : undefined);
    const stats = { ...BASE, ...c.build(v, i) };
    const a = CARDS[key](stats);
    if (!a) throw new Error(`${key}: example has no data`);
    const tierOf = [...tiers].reverse().find((x) => x.min <= a.value);
    if (tierOf !== t) throw new Error(`${key}: example ${v} lands in tier ${tierOf?.min}, not ${t.min}`);
    out.push(`  ● ${c.labels ? c.labels[i] : rangeText(c, lo, next)}`);
    t.lines.forEach((line, j) => out.push(`    [${MODE_NAMES[t.modes[j]]}] ${fill(line, a.vars)}`));
  });
}

// 칭호
const dawnH = Array(24).fill(0); dawnH[4] = 50;
const T = { little: false, resceneCount: 2847, daysSinceFirst: 882 };
const titles = [
  ['새벽 비율 42% (새벽 중 4시에 제일 많이) + 라방 실시간 5번', { ...T, dawn: { share: 0.42 }, hours: dawnH, live: { realtime: 5 } }],
  ['새벽 비율 42% + 같은 영상(데자뷰 뮤비) 47번', { ...T, dawn: { share: 0.42 }, hours: dawnH, top3: [{ title: "RESCENE (리센느) 'Deja Vu' Official MV", count: 47 }] }],
  ['공개 1시간 안에 본 영상 8개 (제일 빠른 2분) + 공식 영상 64% 봄', { ...T, fastest: { best: { lagMin: 2 }, within1h: 8 }, completion: { seen: 1203, total: 1870 } }],
  ['같은 직캠 15번 (미나미 직캠)', { ...T, fancam: { count: 15, member: '미나미' } }],
  ['새벽 비율 42% + 쇼츠 비율 71%', { ...T, dawn: { share: 0.42 }, hours: dawnH, shortsShare: 0.71 }],
  ['리센느 검색 34번 + 입덕 882일째', { ...T, search: { count: 34 } }],
  ['공식 영상 64% 봄 (다른 특징 없음)', { ...T, completion: { seen: 1203, total: 1870 } }],
  ['새벽 비율 42%만 두드러짐', { ...T, dawn: { share: 0.42 }, hours: dawnH }],
  ['눈에 띄는 특징 없음 + 입덕 882일째', { ...T }],
  ['눈에 띄는 특징 없음 + 입덕 40일째', { ...T, daysSinceFirst: 40 }],
  ['리센느 영상이 3개뿐', { little: true, resceneCount: 3 }],
];
out.push('');
out.push('');
out.push('■ 칭호 (맨 위와 맨 끝에 크게)');
out.push('  가장 두드러진 특징 두 개를 \'앞말 + 이름\'으로 붙임. 갤에서 사람 부르는 말투로, 귀여운 말(-러, 요정, 새내기, ~쟁이)은 안 씀.');
out.push('  앞말: 새벽 N시 (새벽 비율 30% 이상) · 공개 N분 컷 (공개 1시간 안에 본 게 5개 이상)');
out.push('  이름: 곡 이름 N회차 (같은 영상 30번 이상) · 직캠 고인물 (같은 직캠 10번 이상) · 라방 지박령 (라방 실시간 3번 이상)');
out.push('        검색창 단골 (검색 20번 이상) · 비공식 직원 (공식 영상 절반 이상 봄) · 쇼츠 중독자 (쇼츠 비율 50% 이상)');
out.push('  아무것도 없으면 리센느 고인물 N년차 / 리센느 뉴비 N일차, 리센느 영상이 5개 미만이면 리센느 찍먹 N회차.');
for (const [why, s] of titles) out.push(`    ${chooseTitle(s)}  ←  ${why}`);
out.push('');

writeFileSync(OUT, `﻿${out.join('\r\n')}`, 'utf8');
console.log(`wrote ${OUT} (${num(total)} lines)`);
