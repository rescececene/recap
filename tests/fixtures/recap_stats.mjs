// Hand-built Stats in the exact shape computeStats returns, for the recap image tests and the visual harness
// (tools/render_fixture.html). Numbers follow the v4 map draft; video ids are real catalog ids so the harness
// shows real thumbnails. No Node imports: this file also runs in the browser.

const KST = 9 * 3600e3;
const DAY = 86400e3;
/** ms UTC of a KST wall time. */
export const kstMs = (y, mo, d, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h, mi) - KST;
const dayNum = (t) => Math.floor((t + KST) / DAY);
const dayStr = (n) => new Date(n * DAY).toISOString().slice(0, 10);

/** thatDay entries for story markers between two dates (inclusive), with made-up but stable counts. */
export function thatDayFor(story, from, to, { gap = null, inPeriod = () => true } = {}) {
  return [...story].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .filter((m) => m.date >= from && m.date <= to && inPeriod(m.date))
    .map((m) => {
      const n = Number(m.date.replace(/-/g, '')) % 23;
      const count = gap && m.date > gap[0] && m.date < gap[1] ? 0 : n + 1;
      const saw = count >= 9;
      return { date: m.date, title: m.title, kind: m.kind, count, sawVideo: saw, sawAt: saw ? `${String(18 + (n % 6)).padStart(2, '0')}:0${n % 10}` : null };
    });
}

const HOURS = [40, 50, 60, 70, 90, 10, 5, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 120, 150, 200, 260, 300, 330];

export function fullStats(story, o = {}) {
  const first = { t: kstMs(2024, 7, 3, 23, 48), id: 'zpSejlkSXLA', title: 'RESCENE (리센느) ‘UhUh’ MV', date: '2024-07-03' };
  return {
    period: 'all', example: true, little: false,
    first, daysSinceFirst: 882,
    resceneCount: 2847, ytCount: 4120, share: 2847 / 4120, lengthHours: 210.5, shortsShare: 0.31,
    top3: [
      { id: 'ZbO9PBdFRdc', title: "RESCENE (리센느) 'Deja Vu' Official MV", count: 47 },
      { id: 'pey3E47eSc8', title: "RESCENE (리센느) 'With' Official MV", count: 30 },
      { id: 'zpSejlkSXLA', title: 'RESCENE (리센느) ‘UhUh’ MV', count: 20 },
    ],
    fancam: { id: 'A5PB2NXHkzY', title: '볼링장 미나미 🎳💙', count: 15, member: '미나미' },
    member: { name: '미나미', counts: { 원이: 300, 리브: 250, 미나미: 412, 메이: 200, 제나: 180 } },
    memberTrend: [{ month: '2025-03', name: '원이' }, { month: '2025-04', name: '원이' }, { month: '2025-07', name: '미나미' }],
    dawn: { count: 883, share: 0.31, latest: { t: kstMs(2026, 11, 4, 4, 12), id: 'pey3E47eSc8', title: "RESCENE (리센느) 'With' Official MV", clock: '04:12' } },
    peak: { date: '2026-11-03', count: 41, release: { id: 'pey3E47eSc8', title: "RESCENE (리센느) 'With' Official MV" } },
    comeback: { date: '2026-11-03', id: 'pey3E47eSc8', title: "RESCENE (리센느) 'With' Official MV", before: 2.1, after: 6.4, ratio: 3.05 },
    fastest: { best: { id: 'DbOcwO0cdqg', title: "RESCENE (리센느) 2027 SEASON'S GREETINGS Behind", lagMin: 2 }, within1h: 8 },
    live: { watched: 12, realtime: 9 },
    search: { count: 34, top: '리센느 미나미' },
    streak: { days: 87, from: '2026-07-01', to: '2026-09-25' },
    music: { plays: 640, top: 'With' },
    yearVideo: { id: 'pey3E47eSc8', title: "RESCENE (리센느) 'With' Official MV", count: 33, durSec: 207 },
    entryPath: 'mv',
    firstFancam: { t: kstMs(2024, 8, 10, 21, 5), id: 'A5PB2NXHkzY', title: '볼링장 미나미 🎳💙', member: '미나미' },
    firstSearch: { t: kstMs(2024, 7, 5, 1, 20), q: '리센느' },
    others: { top: [{ ch: '고양이 채널', chId: 'UCcat', count: 412 }, { ch: '요리하는 집', chId: 'UCcook', count: 201 }, { ch: null, chId: 'UCx', count: 90 }], total: 1273, ratio: 1273 / 2847 },
    entryEra: { key: 'loveattack', name: 'LOVE ATTACK', label: 'LOVE ATTACK 기수' },
    thatDay: thatDayFor(story, '2024-07-03', '2026-12-01', { gap: ['2026-10-03', '2026-10-26'] }),
    todo: { total: 667, items: [{ id: 'kmDGZd1mv7I', title: 'RESCENE [PULSE] Highlight Medley', views: 1747820, pub: kstMs(2026, 10, 26, 18) }] },
    hours: HOURS, peakHour: 23,
    weekday: { day: 5, label: '금', count: 520 },
    binge: { start: kstMs(2026, 11, 3, 19, 17), end: kstMs(2026, 11, 4, 2, 38), count: 41, minutes: 441 },
    hiatus: { days: 23, from: '2026-10-03', to: '2026-10-26', back: { id: 'kmDGZd1mv7I', title: 'RESCENE [PULSE] Highlight Medley' } },
    onlyDays: 37,
    dayRepeat: { date: '2026-11-03', id: 'pey3E47eSc8', title: "RESCENE (리센느) 'With' Official MV", count: 9 },
    pair: { a: '리브', b: '미나미', count: 64 },
    song: { name: 'Deja Vu', count: 120, versions: 18 },
    shows: [{ show: '인기가요', count: 30 }, { show: 'M COUNTDOWN', count: 12 }],
    completion: { seen: 1203, total: 1870, homework: { id: 'kmDGZd1mv7I', title: 'RESCENE [PULSE] Highlight Medley', views: 1747820 } },
    onTime: { count: 9, total: 12 },
    lowest: { id: 'DbOcwO0cdqg', title: "RESCENE (리센느) 2027 SEASON'S GREETINGS Behind", views: 312 },
    backfill: 140,
    anniv: { attended: 7, total: 9 },
    ...o,
  };
}

/** Period 2026 of the same record: entry stays the 2024 first watch, everything else counted inside 2026. */
export function y2026Stats(story, o = {}) {
  const f = fullStats(story);
  return {
    ...f,
    period: '2026', example: false,
    resceneCount: 1630, ytCount: 2210, share: 1630 / 2210,
    top3: [{ id: 'pey3E47eSc8', title: "RESCENE (리센느) 'With' Official MV", count: 31 }, { id: 'rsZwrTNklos', title: "RESCENE (리센느) 'Runaway' Official MV", count: 22 }],
    yearVideo: null,
    streak: { days: 41, from: '2026-04-02', to: '2026-05-12' },
    thatDay: thatDayFor(story, '2026-01-01', '2026-12-01', { gap: ['2026-10-03', '2026-10-26'] }),
    others: { top: [{ ch: '고양이 채널', chId: 'UCcat', count: 2100 }], total: 2580, ratio: 2580 / 1630 },
    ...o,
  };
}

/** A fan with 3 RESCENE watches (little). */
export function littleStats(story, o = {}) {
  const first = { t: kstMs(2026, 11, 20, 21, 30), id: 'pey3E47eSc8', title: "RESCENE (리센느) 'With' Official MV", date: '2026-11-20' };
  return {
    period: 'all', example: false, little: true,
    first, daysSinceFirst: 12,
    resceneCount: 3, ytCount: 900, share: 3 / 900, lengthHours: 0.2, shortsShare: 0,
    top3: [{ id: 'pey3E47eSc8', title: first.title, count: 2 }],
    fancam: null, member: null, memberTrend: null, dawn: null,
    peak: { date: '2026-11-20', count: 2, release: null }, comeback: null,
    fastest: null, live: null, search: null, streak: { days: 1, from: '2026-11-20', to: '2026-11-20' }, music: null, yearVideo: null,
    entryPath: 'mv', firstFancam: null, firstSearch: null,
    others: { top: [{ ch: '게임 채널', chId: 'UCgame', count: 500 }], total: 897, ratio: 299 },
    entryEra: { key: 'with', name: 'With', label: 'With 기수' },
    thatDay: thatDayFor(story, '2026-11-20', '2026-12-01'),
    todo: null,
    hours: Array(24).fill(0), peakHour: 21, weekday: { day: 5, label: '금', count: 2 },
    binge: null, hiatus: null, onlyDays: 0, dayRepeat: null, pair: null, song: null, shows: null,
    completion: { seen: 1, total: 1870, homework: null }, onTime: null, lowest: null, backfill: 0, anniv: { attended: 0, total: 2 },
    ...o,
  };
}

/** Nothing RESCENE at all (first watch unknown). */
export function zeroStats(o = {}) {
  return {
    period: 'all', example: false, little: true, first: null, daysSinceFirst: null,
    resceneCount: 0, ytCount: 120, share: 0, lengthHours: null, shortsShare: null,
    top3: null, fancam: null, member: null, memberTrend: null, dawn: null, peak: null, comeback: null, fastest: null,
    live: null, search: null, streak: null, music: null, yearVideo: null, entryPath: null, firstFancam: null, firstSearch: null,
    others: { top: [{ ch: '뉴스 채널', chId: 'UCnews', count: 120 }], total: 120, ratio: null },
    entryEra: null, thatDay: [], todo: null, hours: Array(24).fill(0), peakHour: null, weekday: null, binge: null, hiatus: null,
    onlyDays: 0, dayRepeat: null, pair: null, song: null, shows: null, completion: { seen: 0, total: 1870, homework: null },
    onTime: null, lowest: null, backfill: 0, anniv: null,
    ...o,
  };
}

export const dayOf = (t) => dayStr(dayNum(t));
