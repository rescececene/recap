import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from '../src/catalog.js';
import * as S from '../src/stats.js';
import { computeStats } from '../src/stats.js';
import { kst } from './fixtures/make.mjs';

const sec = (ms) => Math.floor(ms / 1000);
const TODAY = kst(2026, 12, 1, 12);
const V = (id, o = {}) => ({ id, t: o.title ?? id, p: sec(o.pub ?? kst(2024, 1, 1)), d: o.dur ?? 100, k: o.kind ?? 'video', ls: sec(o.ls ?? 0), le: sec(o.le ?? 0), s: 0, b: 0, v: o.views ?? 0, c: o.official === false ? 1 : 0 });
const mkCat = (o = {}) => loadCatalog({ chans: ['UCR'], videos: [], comebacks: [], ...o });
const r = (id, t, title) => ({ t, id, title: title ?? `RESCENE ${id}`, ch: 'RESCENE', chId: 'UCR', music: false });
const other = (id, t) => ({ t, id, title: 'misc', ch: 'x', chId: 'UCx', music: false });
const mus = (id, t, title) => ({ t, id, title, ch: 'RESCENE - Topic', chId: 'UCtopic', music: true });
const data = (watches = [], searches = []) => ({ watches, searches, skipped: { ad: 0, removed: 0, date: 0, other: 0 }, items: watches.length + searches.length });
const run = (watches, o = {}, cat = mkCat(), searches = []) => computeStats(data(watches, searches), cat, { period: 'all', today: TODAY, ...o });
const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i));

test('exported constants', () => {
  assert.deepEqual([S.KST_OFFSET, S.DAWN_END_HOUR, S.COMEBACK_WINDOW_DAYS, S.FAST_MINUTES, S.LITTLE_MIN, S.MEMBER_MIN, S.TREND_MONTH_MIN, S.TREND_MONTHS_MIN], [32400000, 5, 14, 60, 5, 5, 3, 3]);
});

test('empty input: every card null, no NaN', () => {
  for (const period of ['all', '2026']) {
    const s = run([], { period });
    assert.equal(s.resceneCount, 0); assert.equal(s.ytCount, 0); assert.equal(s.share, 0); assert.equal(s.little, true);
    for (const k of ['first', 'daysSinceFirst', 'lengthHours', 'shortsShare', 'top3', 'fancam', 'member', 'memberTrend', 'dawn', 'peak', 'comeback', 'fastest', 'live', 'search', 'streak', 'music', 'yearVideo',
      'entryPath', 'firstFancam', 'firstSearch', 'others', 'entryEra', 'todo', 'peakHour', 'weekday', 'binge', 'hiatus', 'dayRepeat', 'pair', 'song', 'shows', 'completion', 'onTime', 'lowest', 'anniv']) {
      assert.equal(s[k], null, k);
    }
    assert.equal(s.hours.length, 24); assert.ok(s.hours.every((x) => x === 0));
    assert.deepEqual(s.thatDay, []);
    assert.equal(s.onlyDays, 0); assert.equal(s.backfill, 0);
    const bad = [];
    (function walk(v, p) { if (typeof v === 'number' && !Number.isFinite(v)) bad.push(p); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${p}.${k}`); })(s, 's');
    assert.deepEqual(bad, []);
  }
});

test('period 2026 excludes 2025-12-31 23:59 KST, includes 2026-01-01 00:00 KST; first uses whole record', () => {
  const w = [r('A', kst(2025, 12, 31, 23, 59)), r('B', kst(2026, 1, 1, 0, 0))];
  assert.equal(run(w, { period: '2026' }).resceneCount, 1);
  assert.equal(run(w, { period: 'all' }).resceneCount, 2);
  const s = run(w, { period: '2026' });
  assert.equal(s.first.id, 'A'); assert.equal(s.first.date, '2025-12-31');
  assert.equal(s.daysSinceFirst, 336);
});

test('first skips non-featurable but counts them; daysSinceFirst = KST days + 1', () => {
  const cat = mkCat({ nofeat: ['NF'] });
  const s = run([r('NF', kst(2026, 11, 20)), r('B', kst(2026, 11, 28, 23, 0))], {}, cat);
  assert.equal(s.first.id, 'B'); assert.equal(s.resceneCount, 2);
  assert.equal(s.daysSinceFirst, 4);
  assert.equal(run([r('X', kst(2026, 12, 1, 0, 1))]).daysSinceFirst, 1);
});

test('counts, share, little; music never changes resceneCount or share', () => {
  const w = [r('A', kst(2026, 5, 1)), r('B', kst(2026, 5, 2)), other('O1', kst(2026, 5, 3)), other('O2', kst(2026, 5, 4))];
  const base = run(w);
  assert.equal(base.resceneCount, 2); assert.equal(base.ytCount, 4); assert.equal(base.share, 0.5);
  const withMusic = run([...w, mus('M1', kst(2026, 5, 5), 'x'), mus('M2', kst(2026, 5, 6), 'y')]);
  assert.equal(withMusic.resceneCount, 2); assert.equal(withMusic.ytCount, 4); assert.equal(withMusic.share, 0.5);
  assert.equal(run(rep(4, (i) => r('A', kst(2026, 5, 1 + i)))).little, true);
  assert.equal(run(rep(5, (i) => r('A', kst(2026, 5, 1 + i)))).little, false);
});

test('lengthHours and shortsShare', () => {
  const cat = mkCat({ videos: [V('V1', { dur: 1800 }), V('V2', { dur: 5400 }), V('SH', { kind: 'short', dur: 20 })] });
  const w = [r('V1', kst(2026, 5, 1)), r('V2', kst(2026, 5, 2)), r('SH', kst(2026, 5, 3)), r('ZZ', kst(2026, 5, 4))];
  const s = run(w, {}, cat);
  assert.ok(Math.abs(s.lengthHours - (1800 + 5400 + 20) / 3600) < 1e-9);
  assert.equal(s.shortsShare, 0.25);
  assert.equal(run([r('ZZ', kst(2026, 5, 4))]).lengthHours, null);
});

test('top3: count desc then id asc, catalog title else watch title, skips non-featurable', () => {
  const cat = mkCat({ videos: [V('A', { title: '카탈로그 A' })], nofeat: ['NF'] });
  const w = [...rep(3, (i) => r('A', kst(2026, 5, 1 + i))), ...rep(2, (i) => r('C', kst(2026, 5, 5 + i), 'RESCENE 씨')), ...rep(2, (i) => r('B', kst(2026, 5, 8 + i), 'RESCENE 비')), r('D', kst(2026, 5, 12)), ...rep(5, (i) => r('NF', kst(2026, 5, 13 + i)))];
  const s = run(w, {}, cat);
  assert.deepEqual(s.top3.map((x) => [x.id, x.count, x.title]), [['A', 3, '카탈로그 A'], ['B', 2, 'RESCENE 비'], ['C', 2, 'RESCENE 씨']]);
  assert.equal(s.resceneCount, 13);
});

test('fancam top with member', () => {
  const w = [...rep(2, (i) => r('F1', kst(2026, 5, 1 + i), 'RESCENE 원이 직캠')), ...rep(3, (i) => r('F2', kst(2026, 5, 4 + i), 'RESCENE 리브 직캠')), r('N', kst(2026, 5, 9), 'RESCENE 무대')];
  const s = run(w);
  assert.equal(s.fancam.id, 'F2'); assert.equal(s.fancam.member, '리브'); assert.equal(s.fancam.count, 3);
  assert.equal(run([r('N', kst(2026, 5, 9))]).fancam, null);
  assert.equal(run([r('F3', kst(2026, 5, 9), 'RESCENE 직캠')]).fancam.member, null);
});

test('member: name rules (MIN, 10% gap), counts for multi-member titles', () => {
  const t = (name, n, off) => rep(n, (i) => r(`${name}${i}`, kst(2026, 5, off + i), `RESCENE ${name} ${i}`));
  const s = run([...t('원이', 6, 1), ...t('리브', 3, 10)]);
  assert.equal(s.member.name, '원이'); assert.equal(s.member.counts['원이'], 6); assert.equal(s.member.counts['리브'], 3);
  assert.equal(run(t('원이', 4, 1)).member.name, null);
  assert.equal(run([...t('원이', 5, 1), ...t('리브', 5, 10)]).member.name, null);
  assert.equal(run([...t('원이', 11, 1), ...t('리브', 10, 12)]).member.name, null);
  assert.equal(run([...t('원이', 10, 1), ...t('리브', 8, 12)]).member.name, '원이');
  const multi = run([r('X', kst(2026, 5, 1), '원이 리브 브이로그'), r('Y', kst(2026, 5, 2), '원이 리브 직캠')]);
  assert.equal(multi.member.counts['원이'], 2); assert.equal(multi.member.counts['리브'], 2);
});

test('memberTrend: months with >=3 mentions, card needs >=3 such months', () => {
  const mo = (m, n, name) => rep(n, (i) => r(`${name}${m}${i}`, kst(2026, m, 1 + i), `RESCENE ${name} ${i}`));
  const s = run([...mo(3, 3, '원이'), ...mo(4, 4, '리브'), ...mo(5, 3, '원이'), ...mo(6, 2, '메이')]);
  assert.deepEqual(s.memberTrend, [{ month: '2026-03', name: '원이' }, { month: '2026-04', name: '리브' }, { month: '2026-05', name: '원이' }]);
  assert.equal(run([...mo(3, 3, '원이'), ...mo(4, 4, '리브'), ...mo(6, 2, '메이')]).memberTrend, null);
});

test('dawn: 00:00 and 04:59 count, 05:00 does not; latest 04:59', () => {
  const w = [r('A', kst(2026, 5, 1, 0, 0)), r('B', kst(2026, 5, 2, 4, 59)), r('C', kst(2026, 5, 3, 5, 0))];
  const s = run(w);
  assert.equal(s.dawn.count, 2); assert.ok(Math.abs(s.dawn.share - 2 / 3) < 1e-9);
  assert.equal(s.dawn.latest.id, 'B'); assert.equal(s.dawn.latest.clock, '04:59');
  assert.equal(run([r('C', kst(2026, 5, 3, 5, 0))]).dawn, null);
  const cat = mkCat({ nofeat: ['B'] });
  assert.equal(run(w, {}, cat).dawn.latest.id, 'A');
});

test('peak day (ties -> most recent) and release published that day or the day before (prefer mv)', () => {
  const cat = mkCat({ videos: [V('MV', { kind: 'mv', pub: kst(2026, 5, 1, 18) }), V('VID', { pub: kst(2026, 5, 2, 9) }), V('SHT', { kind: 'short', pub: kst(2026, 5, 2, 9) })] });
  const w = [...rep(3, (i) => r('A', kst(2026, 5, 1, 10 + i))), ...rep(3, (i) => r('B', kst(2026, 5, 2, 10 + i)))];
  const s = run(w, {}, cat);
  assert.equal(s.peak.date, '2026-05-02'); assert.equal(s.peak.count, 3); assert.equal(s.peak.release.id, 'MV');
  const cat2 = mkCat({ videos: [V('VID', { pub: kst(2026, 5, 2, 9) }), V('SHT', { kind: 'short', pub: kst(2026, 5, 2, 9) })] });
  assert.equal(run(w, {}, cat2).peak.release.id, 'VID');
  assert.equal(run(w, {}, mkCat()).peak.release, null);
});

test('comeback: 1/day before, 3/day after -> ratio 3; uncovered record ignored', () => {
  const cat = mkCat({ videos: [V('CB1'), V('CB2')], comebacks: [{ date: '2026-06-10', title: '컴백', id: 'CB1' }, { date: '2026-05-05', title: '이른 컴백', id: 'CB2' }] });
  const w = [r('E', kst(2026, 5, 1, 9)),
    ...rep(14, (i) => r('B', kst(2026, 5, 27 + i, 12))),
    ...rep(14, (d) => [10, 11, 12].map((h) => r('Af', kst(2026, 6, 10 + d, h)))).flat()];
  const s = run(w, {}, cat);
  assert.equal(s.comeback.date, '2026-06-10'); assert.equal(s.comeback.ratio, 3);
  assert.equal(s.comeback.before, 1); assert.equal(s.comeback.after, 3);
  assert.equal(s.comeback.id, 'CB1');
  const cat0 = mkCat({ videos: [V('CB1')], comebacks: [{ date: '2026-06-10', title: '컴백', id: 'CB1' }] });
  const w0 = [r('E', kst(2026, 5, 1, 9)), ...rep(3, (i) => r('Af', kst(2026, 6, 10 + i)))];
  const s0 = run(w0, {}, cat0);
  assert.equal(s0.comeback.ratio, null); assert.equal(s0.comeback.before, 0); assert.ok(s0.comeback.after > 0);
  assert.equal(run([r('E', kst(2026, 6, 1))], {}, cat0).comeback, null);
  assert.equal(run(w0, { period: '2026' }, mkCat({ comebacks: [{ date: '2025-06-10', title: 'x', id: 'CB1' }] })).comeback, null);
});

test('fastest: first watch 2 min after pub -> lagMin 2; within1h; negative lags ignored; ls preferred; non-featurable skipped', () => {
  const pub = kst(2026, 6, 1, 12);
  const cat = mkCat({ videos: [V('V1', { pub }), V('V2', { pub }), V('V3', { pub }), V('V4', { pub }), V('PR', { kind: 'premiere', pub: kst(2026, 6, 1, 9), ls: pub }), V('NF', { pub })], nofeat: ['NF'] });
  const w = [r('V1', pub + 2 * 60e3 + 30e3), r('V1', pub + 3 * 3600e3), r('V2', pub + 30 * 60e3), r('V3', pub - 60e3), r('V4', pub + 2 * 86400e3)];
  const s = run(w, {}, cat);
  assert.equal(s.fastest.best.id, 'V1'); assert.equal(s.fastest.best.lagMin, 2); assert.equal(s.fastest.within1h, 2);
  const s2 = run([...w, r('PR', pub + 60e3 + 1000), r('NF', pub)], {}, cat);
  assert.equal(s2.fastest.best.id, 'PR'); assert.equal(s2.fastest.best.lagMin, 1); assert.equal(s2.fastest.within1h, 4);
  assert.equal(run([r('V3', pub - 60e3)], {}, cat).fastest, null);
});

test('live: watched distinct ids, realtime inside ls..le', () => {
  const ls = kst(2026, 6, 1, 20);
  const cat = mkCat({ videos: [V('L1', { kind: 'live', ls, le: ls + 3600e3 }), V('L2', { kind: 'live', ls: ls + 86400e3, le: ls + 86400e3 + 3600e3 })] });
  const s = run([r('L1', ls + 30 * 60e3), r('L1', ls + 2 * 3600e3), r('L1', ls - 1000)], {}, cat);
  assert.deepEqual(s.live, { watched: 1, realtime: 1 });
  assert.equal(run([r('A', ls)], {}, cat).live, null);
});

test('search: rescene queries in period, trimmed, most frequent, ties -> latest', () => {
  const q = (t, x) => ({ t, q: x });
  const sr = [q(kst(2025, 12, 31, 12), '리센느 옛날'), q(kst(2026, 3, 1), ' 리센느 '), q(kst(2026, 3, 2), '리센느'), q(kst(2026, 3, 3), '리센느 뮤비'), q(kst(2026, 3, 4), '리센느 뮤비 '), q(kst(2026, 3, 5), 'bts')];
  const s = run([], { period: '2026' }, mkCat(), sr);
  assert.deepEqual(s.search, { count: 4, top: '리센느 뮤비' });
  assert.equal(run([], {}, mkCat(), [q(kst(2026, 3, 5), 'bts')]).search, null);
});

test('streak: dates 1,2,3,5,6 -> 3 days; ties -> most recent', () => {
  const d = (...days) => days.map((x) => r('A', kst(2026, 5, x, 12)));
  assert.deepEqual(run(d(1, 2, 3, 5, 6)).streak, { days: 3, from: '2026-05-01', to: '2026-05-03' });
  assert.deepEqual(run(d(1, 2, 3, 10, 11, 12)).streak, { days: 3, from: '2026-05-10', to: '2026-05-12' });
  assert.equal(run(d(1, 1)).streak.days, 1);
});

test('music: rescene music plays, top title; no effect on counts', () => {
  const cat = mkCat({ topicIds: ['UCtopic'] });
  const w = [...rep(3, (i) => mus('M1', kst(2026, 5, 1 + i), 'Song A')), mus('M2', kst(2026, 5, 5), 'Song B'), { ...mus('M3', kst(2026, 5, 6), 'Z'), ch: 'x', chId: 'UCx' }];
  const s = run(w, {}, cat);
  assert.deepEqual(s.music, { plays: 4, top: 'Song A' });
  assert.equal(s.resceneCount, 0);
  assert.equal(run([], {}, cat).music, null);
});

test('yearVideo: only in period all; top of 2026 by count, ties -> longer dur', () => {
  const cat = mkCat({ videos: [V('V1', { dur: 50 }), V('V2', { dur: 100 }), V('V3', { dur: 200 })] });
  const w = [...rep(5, (i) => r('V1', kst(2025, 5, 1 + i))), r('V2', kst(2026, 5, 1)), r('V2', kst(2026, 5, 2)), r('V3', kst(2026, 5, 3)), r('V3', kst(2026, 5, 4))];
  const s = run(w, {}, cat);
  assert.equal(s.yearVideo.id, 'V3'); assert.equal(s.yearVideo.durSec, 200); assert.equal(s.yearVideo.count, 2);
  assert.equal(run(w, { period: '2026' }, cat).yearVideo, null);
  assert.equal(run([r('ZZ', kst(2026, 5, 1))]).yearVideo.durSec, null);
});

// ---- more fields (topics 18-34) ----
const entry = (w, cat = mkCat()) => run([w], {}, cat).entryPath;
test('entryPath', () => {
  const cat = mkCat({ videos: [V('SH', { kind: 'short' }), V('MV', { kind: 'mv' }), V('LV', { kind: 'live' }), V('OF'), V('NO', { official: false })] });
  const T = 'RESCENE 무대';
  assert.equal(entry(r('SH', kst(2026, 5, 1)), cat), 'short');
  assert.equal(entry(r('QQ', kst(2026, 5, 1), 'RESCENE 원이 #shorts'), cat), 'short');
  assert.equal(entry(r('QQ', kst(2026, 5, 1), 'RESCENE 음악중심 1위 후보'), cat), 'stage');
  assert.equal(entry(r('QQ', kst(2026, 5, 1), 'RESCENE M COUNTDOWN'), cat), 'stage');
  assert.equal(entry(r('QQ', kst(2026, 5, 1), 'RESCENE 인가 직캠'), cat), 'stage');
  assert.equal(entry(r('QQ', kst(2026, 5, 1), 'RESCENE 인가요?'), cat), 'other');
  assert.equal(entry(r('MV', kst(2026, 5, 1)), cat), 'mv');
  assert.equal(entry(r('QQ', kst(2026, 5, 1), 'RESCENE 원이 직캠'), cat), 'fancam');
  assert.equal(entry(r('LV', kst(2026, 5, 1)), cat), 'live');
  assert.equal(entry(r('OF', kst(2026, 5, 1)), cat), 'content');
  assert.equal(entry(r('NO', kst(2026, 5, 1)), cat), 'other');
  assert.equal(entry(r('QQ', kst(2026, 5, 1), T), cat), 'other');
});

test('firstFancam and firstSearch use the whole record and skip non-featurable', () => {
  const cat = mkCat({ nofeat: ['F0'] });
  const w = [r('F0', kst(2025, 1, 1), 'RESCENE 직캠'), r('F1', kst(2025, 2, 1), 'RESCENE 메이 직캠'), r('F2', kst(2026, 3, 1), 'RESCENE 리브 직캠')];
  const sr = [{ t: kst(2025, 1, 5), q: 'bts' }, { t: kst(2025, 2, 5), q: '리센느 직캠' }, { t: kst(2026, 2, 5), q: '리센느' }];
  const s = run(w, { period: '2026' }, cat, sr);
  assert.deepEqual(s.firstFancam, { t: kst(2025, 2, 1), id: 'F1', title: 'RESCENE 메이 직캠', member: '메이' });
  assert.deepEqual(s.firstSearch, { t: kst(2025, 2, 5), q: '리센느 직캠' });
  assert.equal(run([r('A', kst(2026, 1, 1))]).firstFancam, null);
});

test('hours and peakHour (KST)', () => {
  const s = run([r('A', kst(2026, 5, 1, 22)), r('B', kst(2026, 5, 2, 22, 30)), r('C', kst(2026, 5, 3, 3))]);
  assert.equal(s.hours[22], 2); assert.equal(s.hours[3], 1); assert.equal(s.peakHour, 22);
});

test('weekday (0 = 일)', () => {
  const s = run([...rep(3, (i) => r('A', kst(2026, 11, 29, 10 + i))), r('B', kst(2026, 11, 30, 10))]);
  assert.deepEqual(s.weekday, { day: 0, label: '일', count: 3 });
  assert.equal(run([r('A', kst(2026, 11, 30, 10))]).weekday.label, '월');
});

test('binge: gaps <= 30 min, count >= 3', () => {
  const w = [r('A', kst(2026, 5, 1, 10)), r('B', kst(2026, 5, 1, 10, 20)), r('C', kst(2026, 5, 1, 10, 50)), r('D', kst(2026, 5, 1, 12)), r('E', kst(2026, 5, 1, 15)), r('F', kst(2026, 5, 1, 15, 10))];
  const s = run(w);
  assert.deepEqual(s.binge, { start: kst(2026, 5, 1, 10), end: kst(2026, 5, 1, 10, 50), count: 3, minutes: 50 });
  assert.equal(run(w.slice(3)).binge, null);
  assert.equal(run([r('A', kst(2026, 5, 1, 10)), r('B', kst(2026, 5, 1, 10, 31)), r('C', kst(2026, 5, 1, 11, 2))]).binge, null);
});

test('hiatus: longest gap >= 7 days, back is featurable', () => {
  const cat = mkCat({ nofeat: ['NF'] });
  const w = [r('A', kst(2026, 5, 1)), r('B', kst(2026, 5, 3)), r('NF', kst(2026, 5, 20)), r('C', kst(2026, 5, 21)), r('D', kst(2026, 5, 25))];
  const s = run(w, {}, cat);
  assert.deepEqual(s.hiatus, { days: 17, from: '2026-05-03', to: '2026-05-20', back: { id: 'C', title: 'RESCENE C' } });
  assert.equal(run([r('A', kst(2026, 5, 1)), r('B', kst(2026, 5, 7))]).hiatus, null);
  assert.equal(run([r('A', kst(2026, 5, 1)), r('B', kst(2026, 5, 8))]).hiatus.days, 7);
});

test('onlyDays: >=3 non-music watches, all RESCENE', () => {
  const day = (d, ws) => ws.map((f, i) => f(kst(2026, 5, d, 10 + i)));
  const w = [...day(1, [(t) => r('A', t), (t) => r('B', t), (t) => r('C', t)]),
    ...day(2, [(t) => r('A', t), (t) => r('B', t), (t) => other('O', t)]),
    ...day(3, [(t) => r('A', t), (t) => r('B', t)]),
    ...day(4, [(t) => r('A', t), (t) => r('B', t), (t) => r('C', t), (t) => mus('M', t + 1, 'x')])];
  assert.equal(run(w).onlyDays, 2);
});

test('dayRepeat: one id >= 3 times in a KST day, featurable', () => {
  const cat = mkCat({ nofeat: ['NF'] });
  const w = [...rep(4, (i) => r('X', kst(2026, 5, 1, 10 + i))), ...rep(3, (i) => r('X', kst(2026, 5, 2, 10 + i))), ...rep(2, (i) => r('Y', kst(2026, 5, 3, 10 + i))), ...rep(9, (i) => r('NF', kst(2026, 5, 4, 10 + i)))];
  assert.deepEqual(run(w, {}, cat).dayRepeat, { date: '2026-05-01', id: 'X', title: 'RESCENE X', count: 4 });
  assert.equal(run(w.slice(7, 9), {}, cat).dayRepeat, null);
});

test('pair: most frequent co-mentioned pair >= 3, MEMBERS order', () => {
  const w = [r('A', kst(2026, 5, 1), '리브 원이 브이로그'), r('B', kst(2026, 5, 2), '원이 리브 직캠'), r('C', kst(2026, 5, 3), '원이랑 리브'), r('D', kst(2026, 5, 4), '원이 메이 직캠'), r('E', kst(2026, 5, 5), '원이 메이')];
  assert.deepEqual(run(w).pair, { a: '원이', b: '리브', count: 3 });
  assert.equal(run(w.slice(0, 2)).pair, null);
});

test('song: quoted names in official mv titles, count and versions', () => {
  const mvT = 'RESCENE (리센느) ‘LOVE ATTACK’ Official MV';
  const cat = mkCat({ videos: [V('MV', { kind: 'mv', title: mvT }), V('MV2', { kind: 'mv', title: 'RESCENE "Pinball" MV', official: false })] });
  const w = [r('MV', kst(2026, 5, 1), mvT), r('A', kst(2026, 5, 2), 'RESCENE LOVE ATTACK dance'), r('B', kst(2026, 5, 3), 'RESCENE LOVE ATTACK 직캠'), r('B', kst(2026, 5, 4), 'RESCENE LOVE ATTACK 직캠'), r('P', kst(2026, 5, 5), 'RESCENE pinball'), r('P', kst(2026, 5, 6), 'RESCENE pinball'), r('P', kst(2026, 5, 7), 'RESCENE pinball')];
  assert.deepEqual(run(w, {}, cat).song, { name: 'LOVE ATTACK', count: 4, versions: 3 });
  assert.equal(run(w.slice(0, 2), {}, cat).song, null);
});

test('shows: counts per music show, desc', () => {
  const w = [r('A', kst(2026, 5, 1), 'RESCENE M COUNTDOWN'), r('B', kst(2026, 5, 2), 'RESCENE 엠카 직캠'), r('C', kst(2026, 5, 3), 'RESCENE 음악중심'), { ...r('D', kst(2026, 5, 4), 'RESCENE 무대'), ch: 'KBS Kpop 뮤직뱅크' }, r('E', kst(2026, 5, 5), 'RESCENE THE SHOW'), r('F', kst(2026, 5, 5), 'RESCENE 일상')];
  assert.deepEqual(run(w).shows, [{ show: 'M COUNTDOWN', count: 2 }, { show: '음악중심', count: 1 }, { show: '뮤직뱅크', count: 1 }, { show: '더쇼', count: 1 }]);
  assert.equal(run([r('F', kst(2026, 5, 5), 'RESCENE 일상')]).shows, null);
});

test('completion: official videos seen over total (whole record), homework', () => {
  const cat = mkCat({ videos: [V('MVO', { kind: 'mv', views: 10 }), V('SHO', { kind: 'short', views: 999 }), V('VO', { views: 500 }), V('VN', { views: 400 }), V('NO', { official: false, views: 9999 })], nofeat: ['VN'] });
  const s = run([r('MVO', kst(2025, 5, 1)), r('NO', kst(2026, 5, 1))], { period: '2026' }, cat);
  assert.deepEqual(s.completion, { seen: 1, total: 4, homework: { id: 'VO', title: 'VO', views: 500 } });
  assert.equal(run([r('A', kst(2026, 5, 1))]).completion, null);
  assert.equal(run([mus('MVO', kst(2026, 5, 1), 'x')], {}, cat).completion.seen, 0); // Music ignored
});

test('onTime: premiere/live within 5 minutes of start', () => {
  const t0 = kst(2026, 6, 1, 20);
  const cat = mkCat({ videos: [V('P1', { kind: 'premiere', ls: t0 }), V('L1', { kind: 'live', ls: t0 + 86400e3, le: t0 + 90000e3 }), V('P2', { kind: 'premiere', ls: t0 + 2 * 86400e3 }), V('OLD', { kind: 'premiere', ls: kst(2025, 1, 1) }), V('P3', { kind: 'premiere', ls: t0 + 3 * 86400e3, official: false })] });
  const w = [r('E', kst(2026, 5, 1)), r('P1', t0 + 5 * 60e3), r('L1', t0 + 86400e3 + 5 * 60e3 + 1)];
  assert.deepEqual(run(w, {}, cat).onTime, { count: 1, total: 3 });
  assert.equal(run([r('E', kst(2026, 8, 1))], {}, cat).onTime, null);
});

test('others: top 3 non-RESCENE channels, total, ratio; Music and missing channels ignored', () => {
  const o = (id, t, ch, chId) => ({ t, id, title: 'misc', ch, chId, music: false });
  const w = [r('A', kst(2026, 5, 1)), r('B', kst(2026, 5, 2)),
    o('1', kst(2026, 5, 3), 'Zed', 'UCz'), o('2', kst(2026, 5, 4), 'Zed', 'UCz'), o('3', kst(2026, 5, 5), 'Bee', 'UCb'), o('4', kst(2026, 5, 6), 'Bee', 'UCb'),
    o('5', kst(2026, 5, 7), 'Cee', 'UCc'), o('6', kst(2026, 5, 8), 'Dee', null), o('7', kst(2026, 5, 9), null, null), mus('M', kst(2026, 5, 10), 'x'), { ...mus('M2', kst(2026, 5, 10), 'y'), ch: 'Mus', chId: 'UCm' }];
  const s = run(w);
  assert.deepEqual(s.others, { top: [{ ch: 'Bee', chId: 'UCb', count: 2 }, { ch: 'Zed', chId: 'UCz', count: 2 }, { ch: 'Cee', chId: 'UCc', count: 1 }], total: 7, ratio: 3.5 });
  assert.equal(run([r('A', kst(2026, 5, 1))]).others, null);
  assert.equal(run([other('1', kst(2026, 5, 1))]).others.ratio, null);
  assert.equal(run([other('1', kst(2025, 5, 1))], { period: '2026' }).others, null);
});

test('lowest skips videos uploaded within 30 days before the catalog build', () => {
  const built = kst(2026, 11, 30);
  const cat = mkCat({ built: new Date(built).toISOString(), videos: [V('NEW', { views: 5, pub: built - 29 * 86400e3 }), V('OLD', { views: 50, pub: built - 31 * 86400e3 })], rel: ['REL1'], relV: [70] });
  assert.equal(cat.built, built);
  const w = [r('NEW', kst(2026, 12, 1)), r('OLD', kst(2026, 12, 1, 1)), r('REL1', kst(2026, 12, 1, 2))];
  assert.equal(run(w, {}, cat).lowest.id, 'OLD');
  assert.equal(run([w[0], w[2]], {}, cat).lowest.id, 'REL1');
});

test('lowest: smallest known view count among watched (catalog or relViews), featurable', () => {
  const cat = mkCat({ videos: [V('A', { views: 50 }), V('C', { views: 100 }), V('Z', { views: 0 }), V('NF', { views: 1 })], rel: ['REL1'], relV: [10], nofeat: ['NF'] });
  const w = [r('A', kst(2026, 5, 1)), r('C', kst(2026, 5, 2)), r('Z', kst(2026, 5, 3)), r('NF', kst(2026, 5, 4)), r('REL1', kst(2026, 5, 5), '아무 영상')];
  assert.deepEqual(run(w, {}, cat).lowest, { id: 'REL1', title: '아무 영상', views: 10 });
  assert.equal(run([r('Z', kst(2026, 5, 3))], {}, cat).lowest, null);
});

test('backfill: official videos older than first watch that were watched', () => {
  const cat = mkCat({ videos: [V('OLD', { pub: kst(2025, 1, 1) }), V('NEW', { pub: kst(2026, 5, 2) }), V('OLDN', { pub: kst(2025, 1, 1), official: false }), V('OLD2', { pub: kst(2025, 2, 1) })] });
  const w = [r('Z', kst(2026, 5, 1)), r('OLD', kst(2026, 5, 3)), r('OLD', kst(2026, 5, 4)), r('NEW', kst(2026, 5, 5)), r('OLDN', kst(2026, 5, 6)), mus('OLD2', kst(2026, 5, 7), 'x')];
  assert.equal(run(w, {}, cat).backfill, 1); // Music play of OLD2 is not counted
});

test('anniv: debut/birthday recurrences from first watch to today', () => {
  const events = [{ date: '2024-03-26', kind: 'debut', title: 'd', id: 'x', confirmed: false }, { date: '2025-07-07', kind: 'birthday', title: 'b', id: 'y', confirmed: true }, { date: '2024-08-27', kind: 'comeback', title: 'c', id: 'z', confirmed: true }];
  const w = [r('A', kst(2025, 3, 20)), r('B', kst(2025, 3, 26, 12)), r('C', kst(2026, 7, 7, 1))];
  assert.deepEqual(run(w, { events }).anniv, { attended: 2, total: 4 });
  assert.deepEqual(run(w, { period: '2026', events }).anniv, { attended: 1, total: 2 });
  assert.equal(run(w, { events: [] }).anniv, null);
  assert.equal(run(w).anniv, null);
});

test('song: ASCII names need quotes or official/ALL-CAPS case; contractions are not quotes', () => {
  const cat = mkCat({ videos: [V('MW', { kind: 'mv', title: "RESCENE 'With' MV" })] });
  const w = [r('MW', kst(2026, 5, 1), "RESCENE 'With' MV"), r('A', kst(2026, 5, 2), 'RESCENE Vlog with friends'), r('B', kst(2026, 5, 3), 'RESCENE without you'), r('C', kst(2026, 5, 4), 'RESCENE within'), r('D', kst(2026, 5, 5), 'RESCENE WITH 직캠'), r('E', kst(2026, 5, 6), 'RESCENE with u'), r('F', kst(2026, 5, 7), 'RESCENE With 1위 앵콜'), r('G', kst(2026, 5, 8), 'RESCENE [with] 직캠')];
  assert.deepEqual(run(w, {}, cat).song, { name: 'With', count: 4, versions: 4 }); // MW, D, F, G only
  assert.equal(run(w.slice(0, 2).concat(w.slice(2, 4), w.slice(5, 6)), {}, cat).song, null); // lowercase/embedded never count
  const cd = mkCat({ videos: [V('MD', { kind: 'mv', title: "RESCENE Don't Stop, I can't MV" })] });
  assert.equal(run(rep(5, (i) => r('X', kst(2026, 5, 1 + i), "RESCENE Don't Stop, I can't")), {}, cd).song, null);
  const cq = mkCat({ videos: [V('MQ', { kind: 'mv', title: "RESCENE 'Don't Stop' MV" })] });
  assert.equal(run(rep(5, (i) => r('X', kst(2026, 5, 1 + i), 'RESCENE t Stop')), {}, cq).song, null); // no junk name
  assert.equal(run(rep(5, (i) => r('X', kst(2026, 5, 1 + i), "RESCENE Don't Stop")), {}, cq).song.name, "Don't Stop");
});

const ERAS = [{ key: 'debut', name: '데뷔', from: '2024-03-26' }, { key: 'loveattack', name: 'LOVE ATTACK', from: '2024-08-27' }, { key: 'glowup', name: 'Glow Up', from: '2025-02-05' }];
test('entryEra: era containing the first watch (KST date), predebut before the first era', () => {
  const e = (y, m, d, h = 12, mi = 0) => run([r('A', kst(y, m, d, h, mi))], { eras: ERAS }).entryEra;
  assert.deepEqual(e(2024, 8, 26, 23, 59), { key: 'debut', name: '데뷔', label: '데뷔 기수' });
  assert.equal(e(2024, 8, 27, 0, 0).key, 'loveattack');
  assert.deepEqual(e(2025, 3, 1), { key: 'glowup', name: 'Glow Up', label: 'Glow Up 기수' });
  assert.deepEqual(e(2024, 3, 25, 23, 59), { key: 'predebut', name: '데뷔 전', label: '데뷔 전 기수' });
  assert.equal(run([r('A', kst(2025, 3, 1))], { eras: ERAS, period: '2026' }).entryEra.key, 'glowup');
  assert.equal(run([], { eras: ERAS }).entryEra, null);
});

test('thatDay: story markers inside first date..today and the period', () => {
  const story = [
    { date: '2026-05-10', kind: 'comeback', title: 'B', videos: [{ id: 'VB' }] },
    { date: '2026-05-01', kind: 'debut', title: 'A', videos: [{ id: 'VA' }, { id: 'VA2' }] },
    { date: '2026-04-30', kind: 'x', title: 'before first', videos: [] },
    { date: '2025-12-31', kind: 'x', title: 'other year', videos: [] },
    { date: '2027-01-01', kind: 'x', title: 'after today', videos: [] },
  ];
  const w = [r('Q', kst(2026, 5, 1, 8)), r('VA2', kst(2026, 5, 1, 21, 7)), r('VA', kst(2026, 5, 1, 22)), other('O', kst(2026, 5, 1, 9)), r('Q', kst(2026, 5, 10, 10))];
  const s = run(w, { story });
  assert.deepEqual(s.thatDay, [{ date: '2026-05-01', title: 'A', kind: 'debut', count: 3, sawVideo: true, sawAt: '21:07' }, { date: '2026-05-10', title: 'B', kind: 'comeback', count: 1, sawVideo: false, sawAt: null }]);
  const s2 = run([r('Q', kst(2025, 12, 30)), ...w], { story, period: '2026' });
  assert.deepEqual(s2.thatDay.map((x) => x.date), ['2026-04-30', '2026-05-01', '2026-05-10']);
  assert.deepEqual(run([r('Q', kst(2025, 12, 30)), ...w], { story }).thatDay.map((x) => x.date), ['2025-12-31', '2026-04-30', '2026-05-01', '2026-05-10']);
});

test('todo: unwatched official non-short videos by views desc, Music ignored, non-featurable skipped', () => {
  const cat = mkCat({ videos: [V('W', { views: 10 }), V('A', { views: 500, pub: kst(2025, 1, 1) }), V('B', { views: 500, pub: kst(2025, 6, 1) }), V('C', { views: 900 }), V('SH', { kind: 'short', views: 9999 }), V('N', { official: false, views: 5000 }), V('NF', { views: 7000 }), V('M', { views: 1 })], nofeat: ['NF'] });
  const s = run([r('W', kst(2026, 5, 1)), mus('M', kst(2026, 5, 2), 'x')], {}, cat);
  assert.deepEqual(s.todo.items.map((x) => x.id), ['C', 'B', 'A', 'M']);
  assert.equal(s.todo.total, 4);
  assert.deepEqual(Object.keys(s.todo.items[0]), ['id', 'title', 'views', 'pub']);
  assert.equal(run([r('W', kst(2026, 5, 1))], {}, mkCat({ videos: [V('W')] })).todo, null);
});

test('inferred user RESCENE channels (Ruling R): single-member titles on mostly-RESCENE channels count', () => {
  const f = (id, t, title, chId = 'UCfan') => ({ t, id, title, ch: 'Fan', chId, music: false });
  const strict = (n, off = 1) => rep(n, (i) => f(`S${off}${i}`, kst(2026, 5, off + i, 10), `RESCENE 영상 ${i}`));
  const singles = [f('X1', kst(2026, 5, 20), '제나가 의리녀인 이유'), f('X2', kst(2026, 5, 21), '미나미 일상')];
  const s = run([...strict(3), ...singles]);
  assert.equal(s.resceneCount, 5); assert.deepEqual(s.inferred, { channels: 1, watchesAll: 2 });
  assert.equal(run([...strict(2), ...singles]).resceneCount, 2);
  assert.deepEqual(run([...strict(2), ...singles]).inferred, { channels: 0, watchesAll: 0 });
  const noise = rep(5, (i) => f(`N${i}`, kst(2026, 6, 1 + i), 'misc'));
  assert.equal(run([...strict(3), ...noise, ...singles]).resceneCount, 3); // 3 of exactly 10 < 0.5
  assert.equal(run([...strict(3), ...rep(2, (i) => f(`N${i}`, kst(2026, 6, 1 + i), 'misc')), singles[0]]).resceneCount, 4); // exactly 3/6 = 0.5 counts
});

test('inferred: Music never counts, Best of May never counts, other channels and multi-name untouched, deterministic', () => {
  const f = (id, t, title, chId = 'UCfan') => ({ t, id, title, ch: 'Fan', chId, music: false });
  const base = [...rep(3, (i) => f(`S${i}`, kst(2026, 5, 1 + i), `RESCENE ${i}`)),
    { ...f('MU', kst(2026, 5, 10), '제나 노래'), music: true },
    f('BM', kst(2026, 5, 11), 'Best of May'),
    f('OT', kst(2026, 5, 12), '제나 일상', 'UCother'),
    f('OK', kst(2026, 5, 13), '제나 일상')];
  const s = run(base);
  assert.equal(s.resceneCount, 4); assert.equal(s.inferred.watchesAll, 1);
  assert.deepEqual(run([...base].reverse()), s);
  // Music plays do not help a channel reach the strict threshold
  const m = rep(3, (i) => ({ ...f(`M${i}`, kst(2026, 5, 1 + i), 'RESCENE x', 'UCmus'), music: true }));
  assert.equal(run([...m, f('Z', kst(2026, 5, 9), '제나 일상', 'UCmus')]).resceneCount, 0);
  // channel name used when chId is missing
  const n = (id, t, title) => ({ t, id, title, ch: 'NameOnly', chId: null, music: false });
  assert.equal(run([...rep(3, (i) => n(`S${i}`, kst(2026, 5, 1 + i), `RESCENE ${i}`)), n('Q', kst(2026, 5, 9), '리브 일상')]).resceneCount, 4);
});

test('inferred: month MAY is not the member (Ruling S); real MAY still counts', () => {
  const f = (id, t, title) => ({ t, id, title, ch: 'Fan', chId: 'UCfan', music: false });
  const base = rep(3, (i) => f(`S${i}`, kst(2026, 5, 1 + i), `RESCENE ${i}`));
  const n = (title) => run([...base, f('X', kst(2026, 5, 20), title)]).resceneCount;
  assert.equal(n('BEST OF MAY'), 3);
  assert.equal(n('MAY 2026 highlights'), 3);
  assert.equal(n('2026 MAY recap'), 3);
  assert.equal(n('in MAY'), 3);
  assert.equal(n('Best of May'), 3);
  assert.equal(n('MAY fancam'), 4);
});

test('inferred titles may be featured (top3) unless nofeat', () => {
  const f = (id, t, title) => ({ t, id, title, ch: 'Fan', chId: 'UCfan', music: false });
  const w = [...rep(8, (i) => f(`S${i}`, kst(2026, 5, 1 + i), `RESCENE ${i}`)), ...rep(4, (i) => f('INF', kst(2026, 5, 10 + i), '제나가 의리녀인 이유')), ...rep(3, (i) => f('NF', kst(2026, 5, 20 + i), '리브 일상'))];
  const s = run(w, {}, mkCat({ nofeat: ['NF'] }));
  assert.equal(s.resceneCount, 15);
  assert.deepEqual(s.top3.map((x) => x.id), ['INF', 'S0', 'S1']);
});

test('anniv (final review I4): birthdays stored with this year\'s date also count in earlier years of the record', () => {
  const events = [{ date: '2024-03-26', kind: 'debut', title: 'd', id: 'x', confirmed: false }, { date: '2026-05-25', kind: 'birthday', title: 'b1', id: null, confirmed: true }, { date: '2026-08-19', kind: 'birthday', title: 'b2', id: null, confirmed: true }];
  // watched on every debut day and birthday of 2025 and 2026 (12 days of 2025-2026; today is 2026-12-01)
  const days = [[2025, 3, 26], [2025, 5, 25], [2025, 8, 19], [2026, 3, 26], [2026, 5, 25], [2026, 8, 19]];
  const w = [r('A', kst(2025, 1, 5)), ...days.map(([y, m, d], i) => r(`D${i}`, kst(y, m, d, 12)))];
  assert.deepEqual(run(w, { events }).anniv, { attended: 6, total: 6 });
  assert.deepEqual(run(w, { period: '2026', events }).anniv, { attended: 3, total: 3 });
  // missing the two 2025 birthdays shows up as 4 / 6, not a flattering 4 / 4
  const miss = w.filter((x) => !['D1', 'D2'].includes(x.id));
  assert.deepEqual(run(miss, { events }).anniv, { attended: 4, total: 6 });
});

test('thatDay (final review I2): day buckets agree with a brute-force scan, and many markers stay cheap on a big record', () => {
  const story = [];
  for (let i = 0; i < 71; i++) story.push({ date: new Date(Date.UTC(2025, 0, 1) + i * 9 * 86400000).toISOString().slice(0, 10), title: `m${i}`, kind: 'comeback', videos: i % 3 ? [{ id: `X${i % 5}` }] : [] });
  const t0 = kst(2025, 1, 1, 0, 0);
  const mk = (n) => rep(n, (i) => (i % 4 ? r(`X${i % 5}`, t0 + ((i * 7919) % (660 * 86400000)) + (i % 86400) * 1000) : other(`O${i % 9}`, t0 + ((i * 104729) % (660 * 86400000)))));
  const w = mk(2000).sort((a, b) => a.t - b.t);
  const s = run(w, { story });
  const day = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
  const ref = story.filter((m) => m.date >= day(w[0].t) && m.date <= day(TODAY)).map((m) => {
    const ids = new Set(m.videos.map((x) => x.id));
    const same = w.filter((x) => day(x.t) === m.date);
    const saw = same.find((x) => ids.has(x.id));
    return { date: m.date, title: m.title, count: same.filter((x) => x.id.startsWith('X')).length, sawVideo: !!saw };
  });
  assert.ok(ref.length > 30 && ref.some((x) => x.count > 0));
  assert.deepEqual(s.thatDay.map((x) => ({ date: x.date, title: x.title, count: x.count, sawVideo: x.sawVideo })), ref);
  const big = mk(150000).sort((a, b) => a.t - b.t);
  const time = (o) => { const t = process.hrtime.bigint(); run(big, o); return Number(process.hrtime.bigint() - t) / 1e6; };
  time({});
  const base = time({}), withStory = time({ story });
  assert.ok(withStory - base < 1500, `71 story markers add ${(withStory - base).toFixed(0)} ms on 150k watches (base ${base.toFixed(0)} ms)`);
});

test('entryPath (M4c): describes the same watch as `first`, which is never a non-featurable one', () => {
  const cat = mkCat({ videos: [V('SH', { kind: 'short' }), V('MV', { kind: 'mv' })], nofeat: ['SH'] });
  const s = run([r('SH', kst(2026, 5, 1)), r('MV', kst(2026, 5, 2))], {}, cat);
  assert.equal(s.first.id, 'MV');
  assert.equal(s.entryPath, 'mv');
});

test('peak (M13): the release of the peak day is an official upload', () => {
  const cat = mkCat({ videos: [V('FAN', { kind: 'mv', official: false, pub: kst(2026, 5, 2, 3) }), V('OFF', { views: 5, pub: kst(2026, 5, 2, 4) })] });
  const w = [r('A', kst(2026, 5, 2, 9)), r('B', kst(2026, 5, 2, 10)), r('C', kst(2026, 5, 2, 11))];
  assert.equal(run(w, {}, cat).peak.release.id, 'OFF');
  assert.equal(run(w, {}, mkCat({ videos: [V('FAN', { kind: 'mv', official: false, pub: kst(2026, 5, 2, 3) })] })).peak.release, null);
});

test('lapsed (M4a): few watches this period but an earlier record is not a newcomer', () => {
  const w = [r('A', kst(2025, 3, 1)), r('B', kst(2025, 4, 1)), r('C', kst(2026, 6, 1))];
  assert.equal(run(w, { period: '2026' }).little, true);
  assert.equal(run(w, { period: '2026' }).lapsed, true);
  assert.equal(run([r('A', kst(2026, 3, 1))], { period: '2026' }).lapsed, false);
  assert.equal(run(w, { period: 'all' }).lapsed, false);
  assert.equal(run([], { period: '2026' }).lapsed, false);
});
