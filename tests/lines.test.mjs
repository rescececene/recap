import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LINES, CARD_KEYS, CARDS, sampleFor, pickLine, fill, seedOf, lineFor, thatDayLine } from '../src/lines.js';
import { chooseTitle } from '../src/title.js';
import { computeStats } from '../src/stats.js';
import { loadCatalog } from '../src/catalog.js';
import { kst } from './fixtures/make.mjs';

const KEYS = ['first', 'total', 'top3', 'fancam', 'member', 'memberAll', 'trend', 'dawn', 'peak', 'comeback', 'fast', 'slow', 'live', 'search',
  'streak', 'shareLow', 'shareHigh', 'music', 'year', 'little', 'outro', 'entryPath', 'firstFancam', 'firstSearch', 'hours', 'weekday', 'binge',
  'hiatus', 'onlyDays', 'dayRepeat', 'pair', 'song', 'shows', 'completion', 'onTime', 'lowest', 'backfill', 'anniv', 'others', 'era', 'thatDay'];
const len = (s) => [...s].length;
const every = () => KEYS.flatMap((k) => LINES[k].flatMap((t, ti) => t.lines.map((line, i) => ({ k, ti, min: t.min, line, mode: t.modes[i] }))));
const PH = /\{(\w+)\}/g;
const holes = (s) => [...s.matchAll(PH)].map((m) => m[1]);

// A full Stats in the shape computeStats returns (example numbers from the map drafts).
const FULL = {
  period: 'all', little: false,
  first: { t: kst(2024, 7, 3, 23, 48), id: 'zpSejlkSXLA', title: "RESCENE (리센느) ‘UhUh’ MV", date: '2024-07-03' },
  daysSinceFirst: 882, resceneCount: 2847, ytCount: 4120, share: 2847 / 4120, lengthHours: 210.5, shortsShare: 0.31,
  top3: [{ id: 'ZbO9PBdFRdc', title: "RESCENE (리센느) 'Deja Vu' Official MV", count: 47 }, { id: 'B0000000000', title: 'b', count: 30 }, { id: 'C0000000000', title: 'c', count: 20 }],
  fancam: { id: 'F0000000000', title: '[페이스캠4K] 리센느 미나미', count: 15, member: '미나미' },
  member: { name: '미나미', counts: { 원이: 300, 리브: 250, 미나미: 412, 메이: 200, 제나: 180 } },
  memberTrend: [{ month: '2025-03', name: '원이' }, { month: '2025-04', name: '원이' }, { month: '2025-07', name: '미나미' }],
  dawn: { count: 883, share: 0.31, latest: { t: kst(2026, 10, 31, 4, 12), id: 'W0000000000', title: "'With' MV #2", clock: '04:12' } },
  peak: { date: '2026-11-03', count: 41, release: { id: 'pey3E47eSc8', title: "RESCENE (리센느) 'With' Official MV" } },
  comeback: { date: '2026-11-03', id: 'pey3E47eSc8', title: 'With', before: 2.1, after: 6.4, ratio: 3.05 },
  fastest: { best: { id: 'S0000000000', title: 'x', lagMin: 2 }, within1h: 8 },
  live: { watched: 12, realtime: 9 },
  search: { count: 34, top: '리센느 미나미' },
  streak: { days: 87, from: '2026-08-01', to: '2026-10-26' },
  music: { plays: 640, top: 'With' },
  yearVideo: { id: 'Y0000000000', title: 'y', count: 33, durSec: 207 },
  entryPath: 'mv',
  firstFancam: { t: kst(2024, 8, 10), id: 'F0000000000', title: 'f', member: '미나미' },
  firstSearch: { t: kst(2024, 7, 5), q: '리센느' },
  others: { top: [{ ch: '고양이 채널', chId: 'UCcat', count: 412 }], total: 1273, ratio: 1273 / 2847 },
  hours: [40, 50, 60, 70, 90, 10, 5, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 120, 150, 200, 260, 300, 330], peakHour: 23,
  weekday: { day: 5, label: '금', count: 520 },
  binge: { start: kst(2026, 11, 3, 19, 17), end: kst(2026, 11, 4, 2, 38), count: 41, minutes: 441 },
  hiatus: { days: 23, from: '2026-10-03', to: '2026-10-26', back: { id: 'M0000000000', title: 'm' } },
  onlyDays: 37,
  dayRepeat: { date: '2026-11-03', id: 'W0000000000', title: 'w', count: 9 },
  pair: { a: '리브', b: '미나미', count: 64 },
  song: { name: 'Deja Vu', count: 120, versions: 18 },
  shows: [{ show: '인기가요', count: 30 }, { show: 'M COUNTDOWN', count: 12 }],
  completion: { seen: 1203, total: 1870, homework: { id: 'H0000000000', title: 'h', views: 1e6 } },
  onTime: { count: 9, total: 12 },
  lowest: { id: 'L0000000000', title: 'l', views: 312 },
  backfill: 140,
  anniv: { attended: 7, total: 9 },
  entryEra: { key: 'loveattack', name: 'LOVE ATTACK', label: 'LOVE ATTACK 기수' },
  thatDay: [{ date: '2026-11-03', title: "미니 4집 [PULSE] · 'With'", kind: 'comeback', count: 41, sawVideo: true, sawAt: '18:02' },
    { date: '2026-11-29', title: '미나미 생일', kind: 'birthday', count: 6, sawVideo: false, sawAt: null }],
};
const SLOW = { ...FULL, fastest: { best: { id: 'S0000000000', title: 'x', lagMin: 3 * 24 * 60 + 5 }, within1h: 0 } };

test('every CardKey has 5-line tiers ascending from min 0, each tier mixing both modes', () => {
  assert.deepEqual([...CARD_KEYS].sort(), [...KEYS].sort());
  assert.deepEqual(Object.keys(LINES).sort(), [...KEYS].sort());
  for (const k of KEYS) {
    const tiers = LINES[k];
    assert.ok(tiers.length >= 2, k);
    assert.equal(tiers[0].min, 0, k);
    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i];
      if (i) assert.ok(t.min > tiers[i - 1].min, `${k} tiers ascending`);
      assert.equal(t.lines.length, 5, `${k} tier ${t.min} has 5 lines`);
      assert.equal(t.modes.length, 5);
      assert.ok(t.modes.every((m) => m === '까' || m === '칭'), `${k} tier ${t.min} modes`);
      assert.ok(t.modes.includes('까') && t.modes.includes('칭'), `${k} tier ${t.min} has both roast and praise`);
      assert.equal(new Set(t.lines).size, 5, `${k} tier ${t.min} no duplicate lines`);
    }
  }
  assert.ok(every().length >= 600, 'bank size');
  assert.equal(new Set(every().map((x) => x.line)).size, every().length, 'no line repeated anywhere');
});

test('pickLine: tier = last with min <= value, line = lines[seed % n], placeholders filled, deterministic', () => {
  const t = LINES.top3;
  const tierOf = (v) => [...t].reverse().find((x) => x.min <= v);
  for (const v of [0, 4, 5, 14, 15, 29, 30, 47, 59, 60, 500]) {
    for (const seed of [0, 1, 7, 12345, 2 ** 32 - 1]) {
      const tier = tierOf(v);
      assert.equal(pickLine('top3', v, seed, { n: v }), fill(tier.lines[seed % tier.lines.length], { n: v }));
      assert.equal(pickLine('top3', v, seed, { n: v }), pickLine('top3', v, seed, { n: v }));
    }
  }
  assert.equal(fill('같은 영상 {n}번 {x}', { n: 47 }), '같은 영상 47번 {x}');
  assert.equal(pickLine('top3', 47, 0, { n: 47 }).includes('{'), false);
  assert.throws(() => pickLine('nope', 1, 0, {}));
});

test('every line fits: <= 32 characters after filling worst-case sample vars, no leftover braces', () => {
  for (const { k, ti, min, line } of every()) {
    const out = fill(line, sampleFor(k, ti));
    assert.ok(!/[{}]/.test(out), `${k}@${min} leftover: ${out}`);
    assert.ok(out.trim().length > 0);
    assert.ok(len(out) <= 32, `${k}@${min} ${len(out)} chars: ${out}`);
  }
});

test('banned words, dashes, emoji and English never appear', () => {
  const BANNED = ['ㅅㅂ', '시발', '씨발', '병신', '좆', '존나', '지랄', 'ㅈㄴ', '새끼', '미친놈', '탈덕', '여정', '특별한', '함께한', '추억', '치사량',
    '했어야 했다', '잠은 죽어서', '시스템 오류', '출구 봉쇄', '진심이었', '손이 먼저', '지분', '노예', '센저씨', '잼민', '—', '–'];
  for (const { k, line } of every()) {
    for (const b of BANNED) assert.ok(!line.includes(b), `${k}: '${b}' in ${line}`);
    assert.ok(!/\p{Extended_Pictographic}/u.test(line), `${k}: emoji in ${line}`);
    assert.ok(!/[A-Za-z]/.test(line.replace(PH, '')), `${k}: English in ${line}`);
  }
});

test('no facts outside the record (sleep, job, school, family, money); search never credits the algorithm', () => {
  const FACT = /잠(?!수|깐)|안 자|출근|퇴근|회사|직장|학교|수업|월급|통장|엄마|아빠|부모|남친|여친|애인|결혼/;
  for (const { k, line } of every()) assert.ok(!FACT.test(line), `${k}: ${line}`);
  for (const k of ['search', 'firstSearch', 'entryPath']) {
    for (const t of LINES[k]) for (const l of t.lines) assert.ok(!/알고리즘|추천/.test(l), `${k}: ${l}`);
  }
});

test('particles after a variable match how the variable ends', () => {
  const VOWEL_END = ['name', 'a', 'b', 'p', 'rest', 'h', 'label']; // 원이·리브·미나미·메이·제나 / 31% / 새벽 4시 / ○○ 기수
  const CONS_END = ['who', 'wd', 'date', 'm', 't'];              // 미나미 직캠 / 금요일 / 11월 3일 / 2분 / 7시간 21분
  const afterVowel = /^(은|이|을|과|으로|이랑|아)(?![가-힣])/;      // consonant forms
  const afterCons = /^(는|가|를|와|로|랑|야)(?![가-힣])/;          // vowel forms
  for (const { k, line } of every()) {
    for (const m of line.matchAll(PH)) {
      const rest = line.slice(m.index + m[0].length);
      const v = m[1];
      if (VOWEL_END.includes(v)) assert.ok(!afterVowel.test(rest), `${k}: {${v}}${rest}`);
      else if (CONS_END.includes(v)) assert.ok(!afterCons.test(rest), `${k}: {${v}}${rest}`);
      else assert.ok(!afterVowel.test(rest) && !afterCons.test(rest), `${k}: {${v}} takes an ending-dependent particle in ${line}`);
    }
  }
});

test('ㅋㅋ and ㄷㄷ stay near gallery frequency (not on every line)', () => {
  const all = every();
  const kk = all.filter((x) => x.line.includes('ㅋㅋ')).length / all.length;
  const dd = all.filter((x) => x.line.includes('ㄷㄷ')).length / all.length;
  assert.ok(kk >= 0.1 && kk <= 0.25, `ㅋㅋ ${kk}`);
  assert.ok(dd <= 0.08, `ㄷㄷ ${dd}`);
});

test('the 15 approved sample lines are in the bank', () => {
  const APPROVED = [
    ['top3', '같은 영상 {n}번 ㄷㄷ 기네스 측에 연락 드렸습니다'],
    ['top3', '{n}번이면 이제 그 영상이 님을 무서워함'],
    ['dawn', '{at}에 리센느 ㅋㅋ 부지런하다고 해야 되나'],
    ['dawn', '새벽에만 {n}번 이 시대 마지막 충신'],
    ['binge', '{t} 동안 {n}개 이 체력 국대 뽑아야 됨'],
    ['binge', "{n}개 연속 ㅋㅋ '계속 시청하시겠습니까' 몇 번 누름"],
    ['hiatus', '{d}일 잠수 ㅋㅋ 그동안 어디서 뭐 했는지 해명 ㄱㄱ'],
    ['fast', '공개 {m} 컷 ㄷㄷ 업로드 버튼이랑 같이 누른 수준'],
    ['completion', '{seen}개 본 성실함 ㄷㄷ 근데 {left}개는 누가 봄'],
    ['lowest', '조회수 {v}회 시절 1회가 님임 ㄷㄷ 숨은 개국공신'],
    ['member', '{name} {n}회 {name}단 명예 회장으로 추대함'],
    ['entryPath', '첫 영상이 뮤비 ㅋㅋ 남들 다 가는 길로 옴'],
    ['anniv', '기념일 {m}번 중 {n}번 출석 걸어 다니는 리센느 달력'],
    ['little', '리센느 {n}개로 결산 뽑은 패기 떡잎부터 다름'],
    ['outro', '이 기록 갤에 올릴 용기 ㅇㅈ 다음 타자 나와라'],
  ];
  for (const [k, l] of APPROVED) assert.ok(LINES[k].some((t) => t.lines.includes(l)), `${k}: ${l}`);
  // and they land in the tier of their example numbers
  assert.ok(pickLineTier('top3', 47).lines.includes(APPROVED[0][1]));
  assert.ok(pickLineTier('dawn', 31).lines.includes(APPROVED[2][1]));
  assert.ok(pickLineTier('binge', 41).lines.includes(APPROVED[4][1]));
  assert.ok(pickLineTier('hiatus', 23).lines.includes(APPROVED[6][1]));
  assert.ok(pickLineTier('fast', 2).lines.includes(APPROVED[7][1]));
  assert.ok(pickLineTier('completion', 64).lines.includes(APPROVED[8][1]));
  assert.ok(pickLineTier('lowest', 312).lines.includes(APPROVED[9][1]));
  assert.ok(pickLineTier('member', 412).lines.includes(APPROVED[10][1]));
  assert.ok(pickLineTier('little', 3).lines.includes(APPROVED[13][1]));
});
const pickLineTier = (k, v) => [...LINES[k]].reverse().find((x) => x.min <= v);

test('seedOf: FNV-1a 32-bit, deterministic, changes with period and top3', () => {
  const s = seedOf(FULL);
  assert.equal(s, seedOf(structuredClone(FULL)));
  assert.ok(Number.isInteger(s) && s >= 0 && s < 2 ** 32);
  assert.notEqual(seedOf({ ...FULL, period: '2026' }), s);
  assert.notEqual(seedOf({ ...FULL, top3: [FULL.top3[1], FULL.top3[0]] }), s);
  assert.notEqual(seedOf({ ...FULL, resceneCount: 2848 }), s);
  // empty-ish stats still seed
  assert.ok(Number.isInteger(seedOf({ period: 'all', first: null, resceneCount: 0, top3: null })));
});

test('lineFor: every card on full stats gives a filled line of at most 32 characters', () => {
  const seed = seedOf(FULL);
  for (const k of KEYS) {
    const s = k === 'slow' ? SLOW : k === 'little' ? { ...FULL, little: true, resceneCount: 3 } : k === 'memberAll' ? { ...FULL, member: { name: null, counts: FULL.member.counts } } : k === 'shareLow' ? { ...FULL, share: 0.12 } : FULL;
    const get = () => (k === 'thatDay' ? lineFor(k, s, seed, FULL.thatDay[0]) : lineFor(k, s, seed));
    const out = get();
    assert.equal(typeof out, 'string', k);
    assert.ok(!/[{}]|undefined|NaN|null/.test(out), `${k}: ${out}`);
    assert.ok(len(out) <= 32, `${k}: ${out}`);
    assert.equal(out, get(), `${k} deterministic`);
  }
  // values route to the right tier with the right numbers
  assert.match(lineFor('completion', FULL, 0), /1,203|667|64%|1,870/);
  assert.equal(CARDS.top3(FULL).value, 47);
  assert.equal(CARDS.dawn(FULL).value, 31);
  assert.equal(CARDS.dawn(FULL).vars.at, '새벽 4:12');
  assert.equal(CARDS.binge(FULL).vars.t, '7시간 21분');
  assert.equal(CARDS.completion(FULL).vars.left, '667');
  assert.equal(CARDS.shows(FULL).vars.show, '인가');
  assert.equal(CARDS.song(FULL).vars.song, '데자뷰');
  assert.equal(CARDS.weekday(FULL).vars.wd, '금요일');
  assert.equal(CARDS.hours(FULL).vars.h, '밤 11시');
  assert.equal(CARDS.fast(FULL).vars.m, '2분');
  assert.equal(CARDS.slow(SLOW).vars.m, '3일');
  assert.equal(CARDS.entryPath(FULL).value, LINES.entryPath.findIndex((t) => t.lines.includes('첫 영상이 뮤비 ㅋㅋ 남들 다 가는 길로 옴')));
  assert.equal(CARDS.others(FULL).vars.ch, '고양이 채널');
});

test('lineFor: null when the card has no data; fast/slow split at one hour; comeback with no "before"', () => {
  const none = { period: 'all', little: true, resceneCount: 0, ytCount: 0, share: 0, first: null, daysSinceFirst: null, top3: null, fancam: null, member: null,
    memberTrend: null, dawn: null, peak: null, comeback: null, fastest: null, live: null, search: null, streak: null, music: null, yearVideo: null,
    entryPath: null, firstFancam: null, firstSearch: null, others: null, hours: Array(24).fill(0), peakHour: null, weekday: null, binge: null, hiatus: null,
    onlyDays: 0, dayRepeat: null, pair: null, song: null, shows: null, completion: null, onTime: null, lowest: null, backfill: 0, anniv: null,
    entryEra: null, thatDay: [] };
  for (const k of KEYS.filter((x) => !['little', 'outro', 'shareLow'].includes(x))) assert.equal(lineFor(k, none, 1), null, k);
  assert.equal(lineFor('fast', SLOW, 1), null);
  assert.equal(lineFor('slow', FULL, 1), null);
  assert.equal(lineFor('shareHigh', { ...FULL, share: 0.2 }, 1), null);
  assert.equal(lineFor('shareLow', FULL, 1), null);
  assert.equal(lineFor('memberAll', FULL, 1), null);
  assert.equal(lineFor('member', { ...FULL, member: { name: null, counts: FULL.member.counts } }, 1), null);
  assert.equal(lineFor('others', { ...FULL, others: { top: [{ ch: null, chId: 'UCx', count: 3 }], total: 3, ratio: 0.01 } }, 1), null);
  const cb = { ...FULL, comeback: { ...FULL.comeback, before: 0, ratio: null } };
  for (let seed = 0; seed < 40; seed++) assert.ok(!/[{}]|null/.test(lineFor('comeback', cb, seed)), lineFor('comeback', cb, seed));
  assert.equal(CARDS.comeback({ ...FULL, comeback: { ...FULL.comeback, after: 0, ratio: 0 } }).vars.r, '0');
  assert.equal(CARDS.comeback({ ...FULL, comeback: { ...FULL.comeback, ratio: 0.6 } }).vars.r, '0.6');
  const noLatest = { ...FULL, dawn: { ...FULL.dawn, latest: null } };
  for (let seed = 0; seed < 40; seed++) assert.ok(!/[{}]/.test(lineFor('dawn', noLatest, seed)));
  for (const t of LINES.comeback.filter((x) => x.min >= 5)) for (const l of t.lines) assert.ok(!l.includes('{r}'), l);
});

test('lineFor works on real computeStats output', () => {
  const sec = (ms) => Math.floor(ms / 1000);
  const V = (id, o = {}) => ({ id, t: o.title ?? id, p: sec(o.pub ?? kst(2024, 1, 1)), d: 200, k: o.kind ?? 'video', ls: 0, le: 0, s: 0, b: 0, v: o.views ?? 1000, c: 0 });
  const cat = loadCatalog({ chans: ['UCR'], videos: [V('MV000000001', { title: "RESCENE 'Deja Vu' Official MV", kind: 'mv', pub: kst(2025, 7, 2, 18) }), V('VID00000002', { title: 'RESCENE 미나미 직캠', views: 312 })], comebacks: [] });
  const w = (id, t, title) => ({ t, id, title: title ?? id, ch: 'RESCENE', chId: 'UCR', music: false });
  const watches = [];
  for (let i = 0; i < 40; i++) watches.push(w('MV000000001', kst(2025, 7, 2, 18, 2 + i)));
  for (let i = 0; i < 12; i++) watches.push(w('VID00000002', kst(2025, 8, 1 + i, 3, 10), 'RESCENE 미나미 직캠'));
  watches.push({ t: kst(2025, 8, 20), id: 'OTHER000001', title: 'cat video', ch: '고양이 채널', chId: 'UCcat', music: false });
  const eras = [{ key: 'debut', name: '데뷔', from: '2024-03-26' }, { key: 'dejavu', name: 'Deja Vu', from: '2025-07-02' }, { key: 'with', name: 'With', from: '2026-11-03' }];
  const story = [{ date: '2025-07-02', kind: 'comeback', title: "싱글 2집 · 'Deja Vu'", videos: [{ id: 'MV000000001' }] }, { date: '2025-08-20', kind: 'birthday', title: '메이 생일', videos: [] }];
  const stats = computeStats({ watches, searches: [{ t: kst(2025, 7, 1), q: '리센느' }], skipped: { ad: 0, removed: 0, date: 0, other: 0 }, items: 0 }, cat, { period: 'all', today: kst(2026, 12, 1, 12), events: [], eras, story });
  const seed = seedOf(stats);
  let shown = 0;
  for (const k of KEYS) {
    const out = lineFor(k, stats, seed);
    if (out === null) continue;
    shown++;
    assert.ok(!/[{}]|undefined|NaN|null/.test(out), `${k}: ${out}`);
    assert.ok(len(out) <= 32, `${k}: ${out}`);
  }
  assert.ok(shown >= 15, `cards with lines: ${shown}`);
  assert.equal(CARDS.top3(stats).value, 40);
  assert.equal(stats.entryEra.key, 'dejavu');
  assert.ok(lineFor('era', stats, seed).length > 0);
  assert.equal(stats.thatDay.length, 2);
  const [mvDay, bday] = stats.thatDay.map((x) => thatDayLine(x, seed));
  assert.match(mvDay.note, /^그날 봄 18:\d\d$/); // Stats has no lagMin yet → never '바로'
  assert.equal(bday.note, '그날 나: 0개');
});

test('chooseTitle: dawn + live', () => {
  const hours = Array(24).fill(1); hours[4] = 30; hours[2] = 20;
  const s = { little: false, resceneCount: 120, daysSinceFirst: 400, dawn: { count: 60, share: 0.4, latest: { clock: '04:40' } }, hours, live: { watched: 6, realtime: 5 } };
  assert.equal(chooseTitle(s), '새벽 4시 라방 지박령');
});

test('chooseTitle: little', () => {
  assert.equal(chooseTitle({ little: true, resceneCount: 3 }), '리센느 찍먹 3회차');
  assert.equal(chooseTitle({ little: true, resceneCount: 0 }), '리센느 찍먹 대기 중');
});

test('chooseTitle: the sample titles', () => {
  const dawnH = Array(24).fill(0); dawnH[4] = 50;
  const dawn = { dawn: { count: 883, share: 0.42 }, hours: dawnH };
  const base = { little: false, resceneCount: 2847, daysSinceFirst: 882 };
  assert.equal(chooseTitle({ ...base, ...dawn, top3: [{ id: 'Z', title: "RESCENE (리센느) 'Deja Vu' Official MV", count: 47 }] }), '새벽 4시 데자뷰 47회차');
  assert.equal(chooseTitle({ ...base, ...dawn, top3: [{ id: 'Z', title: '리센느 무대 모음', count: 47 }] }), '새벽 4시 같은 영상 47회차');
  assert.equal(chooseTitle({ ...base, fastest: { best: { lagMin: 2 }, within1h: 8 }, completion: { seen: 1203, total: 1870 } }), '공개 2분 컷 비공식 직원');
  assert.equal(chooseTitle({ ...base, fancam: { count: 15, member: '미나미' } }), '미나미 직캠 고인물');
  assert.equal(chooseTitle({ ...base, ...dawn, shortsShare: 0.71 }), '새벽 4시 쇼츠 중독자');
  assert.equal(chooseTitle({ ...base, search: { count: 34, top: '리센느' } }), '검색창 단골 3년차');
  assert.equal(chooseTitle({ ...base }), '리센느 고인물 3년차');
  assert.equal(chooseTitle({ ...base, daysSinceFirst: 40 }), '리센느 뉴비 40일차');
  assert.equal(chooseTitle({ ...base, completion: { seen: 1203, total: 1870 } }), '공식 채널 비공식 직원');
  assert.equal(chooseTitle({ ...base, ...dawn }), '새벽 4시 상주 인원');
  const midnight = Array(24).fill(0); midnight[0] = 9;
  assert.equal(chooseTitle({ ...base, dawn: { count: 9, share: 0.5 }, hours: midnight, live: { realtime: 4 } }), '밤 12시 라방 지박령');
});

test('chooseTitle: never cute, never long, never broken, whatever the traits', () => {
  const H = Array(24).fill(0); H[3] = 9;
  const traits = {
    dawn: { dawn: { count: 50, share: 0.5 }, hours: H },
    fast: { fastest: { best: { lagMin: 59 }, within1h: 40 } },
    repeat: { top3: [{ id: 'Z', title: '아주 긴 제목의 리센느 영상', count: 999 }] },
    fancam: { fancam: { count: 99, member: null } },
    live: { live: { realtime: 99 } },
    search: { search: { count: 999 } },
    done: { completion: { seen: 1800, total: 1870 } },
    shorts: { shortsShare: 0.9 },
  };
  const names = Object.keys(traits);
  for (let mask = 0; mask < 2 ** names.length; mask++) {
    for (const days of [null, 5, 364, 365, 1200]) {
      const s = { little: false, resceneCount: 500, daysSinceFirst: days };
      names.forEach((n, i) => { if (mask & (1 << i)) Object.assign(s, traits[n]); });
      const t = chooseTitle(s);
      assert.ok(typeof t === 'string' && t.length > 0);
      assert.ok(!/러$|요정|새내기|쟁이/.test(t), t);
      assert.ok(!/undefined|null|NaN|[{}]/.test(t), t);
      assert.ok(len(t) <= 16, `${t} (${len(t)})`);
    }
  }
});

test('song: a line about versions only when there are 3+ versions', () => {
  for (const t of LINES.song) assert.ok(t.lines.some((l) => !l.includes('{v}')), `song@${t.min} needs a line without {v}`);
  for (const versions of [1, 2]) {
    for (const count of [3, 12, 60, 250]) {
      for (let seed = 0; seed < 60; seed++) {
        const out = lineFor('song', { ...FULL, song: { name: 'Deja Vu', count, versions } }, seed);
        assert.ok(!out.includes('버전') && !/[{}]/.test(out), out);
      }
    }
  }
  let sawV = false;
  for (let seed = 0; seed < 60; seed++) if (lineFor('song', { ...FULL, song: { name: 'Deja Vu', count: 60, versions: 9 } }, seed).includes('버전 9개')) sawV = true;
  assert.ok(sawV, 'with 9 versions the {v} lines are still used');
});

test('shareHigh: 100% never mentions other videos; exactly 50% never claims more than half', () => {
  for (let seed = 0; seed < 80; seed++) {
    const all = lineFor('shareHigh', { ...FULL, share: 1 }, seed);
    assert.ok(!/나머지|딴 영상|미끄러진|실수로/.test(all), all);
    const half = lineFor('shareHigh', { ...FULL, share: 0.5 }, seed);
    assert.ok(!/넘게|과반|압승/.test(half), half);
  }
  assert.equal(CARDS.shareHigh({ ...FULL, share: 0.996 }).value, 99);
  assert.equal(CARDS.shareHigh({ ...FULL, share: 1 }).value, 100);
});

test('pair names are joined with a middle dot; a one-month trend has no line', () => {
  for (const t of LINES.pair) for (const l of t.lines) assert.ok(!l.includes('{a}{b}'), l);
  assert.ok(LINES.pair.some((t) => t.lines.some((l) => l.includes('{a}·{b}'))));
  assert.equal(lineFor('trend', { ...FULL, memberTrend: [{ month: '2026-01', name: '원이' }] }, 1), null);
  for (const t of LINES.trend) for (const l of t.lines) assert.ok(!l.includes('몇 달째'), l);
});

test('era: every era maps to a group, lines fit the longest label, deterministic', () => {
  const keys = ['predebut', 'debut', 'loveattack', 'glowup', 'dejavu', 'nayeonsu', 'bloom', 'anwon', 'geoje', 'reverse', 'firstwin', 'with', 'someday'];
  const groups = keys.map((key) => CARDS.era({ ...FULL, entryEra: { key, name: key, label: `${key} 기수` } }).value);
  assert.deepEqual(groups, [0, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 5, 5]);
  assert.equal(LINES.era.length, 6);
  for (const label of ['데뷔 전 기수', 'LOVE ATTACK 기수', '거제 야호 기수', 'With 기수']) {
    for (const key of keys) {
      for (let seed = 0; seed < 10; seed++) {
        const s = { ...FULL, entryEra: { key, name: label, label } };
        const out = lineFor('era', s, seed);
        assert.equal(out, lineFor('era', s, seed));
        assert.ok(len(out) <= 32 && !/[{}]/.test(out), out);
      }
    }
  }
  assert.equal(lineFor('era', { ...FULL, entryEra: null }, 1), null);
});

test('thatDay: short note + kicker (<= 20 each), the right group for the day, deterministic', () => {
  const day = (o) => ({ date: '2026-11-10', title: 'With 1위', kind: 'win', count: 0, sawVideo: false, sawAt: null, ...o });
  const groupOf = (item) => {
    const k = thatDayLine(item, 3).kicker;
    return LINES.thatDay.findIndex((t) => t.lines.some((l) => fill(l, { n: String(item.count), at: item.sawAt?.replace(/^0(?=\d)/, '') }) === k));
  };
  assert.equal(groupOf(day({ count: 0 })), 0);
  assert.equal(groupOf(day({ count: 4, kind: 'variety' })), 1);
  assert.equal(groupOf(day({ count: 4, kind: 'birthday' })), 2);
  assert.equal(groupOf(day({ count: 14, kind: 'comeback' })), 3);
  assert.equal(groupOf(day({ count: 14, kind: 'win', sawVideo: true, sawAt: '22:04' })), 4);
  assert.equal(groupOf(day({ count: 14, kind: 'win', sawVideo: true, sawAt: '22:04', lagMin: 30 })), 5);
  assert.equal(groupOf(day({ count: 14, kind: 'win', sawVideo: true, sawAt: '22:04', lagMin: 90 })), 4);
  assert.equal(thatDayLine(day({ count: 14 }), 1).note, '그날 나: 14개');
  assert.equal(thatDayLine(day({ count: 0 }), 1).note, '그날 나: 0개');
  assert.equal(thatDayLine(day({ count: 3, sawVideo: true, sawAt: '09:05' }), 1).note, '그날 봄 9:05');
  assert.equal(thatDayLine(day({ count: 3, sawVideo: true, sawAt: '09:05', lagMin: 30 }), 1).note, '바로 봄 9:05');
  assert.equal(thatDayLine(day({ count: 3, sawVideo: true, sawAt: '09:05', lagMin: 61 }), 1).note, '그날 봄 9:05');
  for (const t of LINES.thatDay) for (const l of t.lines) assert.ok(len(fill(l, { n: '1,234', at: '23:59' })) <= 20, l);
  for (let seed = 0; seed < 50; seed++) {
    for (const item of [day({ count: 0 }), day({ count: 1234, kind: 'birthday' }), day({ count: 99, sawVideo: true, sawAt: '23:59' })]) {
      const a = thatDayLine(item, seed);
      assert.deepEqual(a, thatDayLine(item, seed));
      assert.ok(len(a.note) <= 20 && len(a.kicker) <= 20 && !/[{}]|null|undefined/.test(a.note + a.kicker), JSON.stringify(a));
      assert.equal(lineFor('thatDay', FULL, seed, item), a.kicker);
    }
  }
  assert.equal(lineFor('thatDay', FULL, 1), null);
});

test('stock words stay rare enough that one image does not read templated', () => {
  const lines = every().map((x) => x.line);
  const count = (re) => lines.filter((l) => re.test(l)).length;
  assert.ok(count(/이분/) <= 8, `이분 ${count(/이분/)}`);
  assert.ok(count(/입갤/) <= 3, `입갤 ${count(/입갤/)}`);
  assert.ok(count(/고트/) <= 3, `고트 ${count(/고트/)}`);
  assert.ok(count(/1황/) <= 6, `1황 ${count(/1황/)}`);
  assert.ok(count(/리마인$/) <= 6, `…리마인 ${count(/리마인$/)}`);
  assert.ok(count(/^리센느 \{n\}번/) <= 4, `리센느 {n}번 openers ${count(/^리센느 \{n\}번/)}`);
  assert.ok(!lines.some((l) => l.includes('요정')), 'no 요정 anywhere');
});

test('thatDay never claims speed without proof (Ruling Q): 바로 only with lagMin <= 60', () => {
  const SPEED = /바로|딱 그 시간|뜨자마자|오자마자|실시간|1열|칼같|광속/;
  const base = { date: '2026-11-03', title: 'With', kind: 'comeback', count: 9, sawVideo: true, sawAt: '22:04' };
  for (let seed = 0; seed < 80; seed++) {
    for (const item of [base, { ...base, lagMin: 61 }, { ...base, lagMin: null }, { ...base, sawVideo: false, sawAt: null }, { ...base, count: 0, sawVideo: false, sawAt: null }]) {
      const a = thatDayLine(item, seed);
      assert.ok(!SPEED.test(a.note) && !SPEED.test(a.kicker), `${JSON.stringify(item)} → ${a.note} / ${a.kicker}`);
    }
    assert.equal(thatDayLine({ ...base, lagMin: 30 }, seed).note, '바로 봄 22:04');
  }
  // speed words live only in the lagMin <= 60 group
  LINES.thatDay.forEach((t, i) => { if (i !== 5) for (const l of t.lines) assert.ok(!SPEED.test(l), l); });
});

test('chooseTitle (M4): a lapsed fan and an all-hidden record', () => {
  assert.equal(chooseTitle({ little: true, lapsed: true, resceneCount: 2 }), '올해 리센느 2회');
  assert.equal(chooseTitle({ little: true, lapsed: true, resceneCount: 0 }), '올해 리센느 0회');
  assert.equal(chooseTitle({ little: false, resceneCount: 12, first: null, daysSinceFirst: null }), '리센느 12회 시청');
  assert.equal(lineFor('little', { little: true, lapsed: true, resceneCount: 2, first: { t: 1, date: '2025-01-01' } }, 1), null);
});
