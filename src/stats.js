// Every number the recap image shows. Pure functions: no DOM, no network, KST only.
import { isRescene, isResceneMusic, membersIn, isFancam, isResceneQuery, canFeature, MEMBERS } from './classify.js?v=20261202i';
import { KST_OFFSET, DAY_MS, dayNum, dayStr, dateStr, monthStr, hourOf, clockStr, msOfDay, dayStart } from './kst.js?v=20261202i';
import { computeMore } from './stats_more.js?v=20261202i';

export { KST_OFFSET };
export const DAWN_END_HOUR = 5;
export const COMEBACK_WINDOW_DAYS = 14;
export const FAST_MINUTES = 60;
export const LITTLE_MIN = 5;
export const MEMBER_MIN = 5;
export const TREND_MONTH_MIN = 3;
export const TREND_MONTHS_MIN = 3;

/** Entries of a Map keyed by id with {count,...}: sort count desc, then id asc. */
const byCountThenId = (a, b) => b.count - a.count || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Ruling S: for inference only, an English MAY that reads as the month (next to a number, or after OF/IN) is not the member. */
export function inferredMembers(title) {
  const t = String(title ?? '')
    .replace(/\bMAY(?=\s*\d)/g, ' ')
    .replace(/(\d\s*)MAY\b/g, '$1 ')
    .replace(/(\b(?:of|in)\s+)MAY\b/gi, '$1 ');
  return membersIn(t);
}

const chanKey = (w) => w.chId || w.ch || null;

/** Ruling R: channels where >= 3 watches are strictly RESCENE and strict/total >= 0.5 (non-Music, whole record). */
export function inferUserChannels(watches, cat) {
  const m = new Map();
  for (const w of watches) {
    if (w.music) continue;
    const key = chanKey(w);
    if (!key) continue;
    const e = m.get(key) ?? { strict: 0, total: 0 };
    e.total++;
    if (isRescene(w, cat)) e.strict++;
    m.set(key, e);
  }
  return new Set([...m].filter(([, e]) => e.strict >= 3 && e.strict / e.total >= 0.5).map(([key]) => key));
}

export function computeStats(data, cat, opts) {
  const { period = 'all', today, events = [] } = opts;
  const all = [...(data.watches ?? [])].sort((a, b) => a.t - b.t);
  const searches = data.searches ?? [];
  const p0 = period === '2026' ? dayStart('2026-01-01') : -Infinity;
  const p1 = period === '2026' ? dayStart('2027-01-01') : Infinity;
  const inP = (t) => t >= p0 && t < p1;
  const yt = all.filter((w) => !w.music);
  const userCh = inferUserChannels(yt, cat);
  const inferredSet = new Set(yt.filter((w) => userCh.has(chanKey(w)) && inferredMembers(w.title).length === 1 && !isRescene(w, cat)));
  const Rall = yt.filter((w) => isRescene(w, cat) || inferredSet.has(w));
  const R = Rall.filter((w) => inP(w.t));
  const Y = yt.filter((w) => inP(w.t));
  const fe = (id) => canFeature(id, cat);
  const titleOf = (w) => cat.byId.get(w.id)?.title ?? w.title ?? '';

  /** id -> {id, title, count, w (first watch)} over a watch list. */
  const group = (ws) => {
    const m = new Map();
    for (const w of ws) {
      const g = m.get(w.id);
      if (g) g.count++;
      else m.set(w.id, { id: w.id, title: titleOf(w), count: 1, w });
    }
    return [...m.values()];
  };
  const gR = group(R);
  const gFe = gR.filter((g) => fe(g.id));

  // first = earliest featurable RESCENE watch in the whole record
  const firstW = Rall.find((w) => fe(w.id)) ?? null;
  const first = firstW ? { t: firstW.t, id: firstW.id, title: titleOf(firstW), date: dateStr(firstW.t) } : null;
  const daysSinceFirst = firstW && Number.isFinite(today) ? Math.max(1, dayNum(today) - dayNum(firstW.t) + 1) : null;

  const resceneCount = R.length;
  const ytCount = Y.length;
  const hits = R.map((w) => cat.byId.get(w.id)).filter(Boolean);

  const top3 = [...gFe].sort(byCountThenId).slice(0, 3).map(({ id, title, count }) => ({ id, title, count }));

  const fcTop = gFe.filter((g) => isFancam(g.title)).sort(byCountThenId)[0];
  const fancam = fcTop ? { id: fcTop.id, title: fcTop.title, count: fcTop.count, member: membersIn(fcTop.title)[0] ?? null } : null;

  // member counts (a title may count for several members)
  const counts = Object.fromEntries(MEMBERS.map((m) => [m, 0]));
  const monthly = new Map();
  for (const w of R) {
    const ms = membersIn(titleOf(w));
    const mo = monthStr(w.t);
    for (const m of ms) {
      counts[m]++;
      if (!monthly.has(mo)) monthly.set(mo, Object.fromEntries(MEMBERS.map((x) => [x, 0])));
      monthly.get(mo)[m]++;
    }
  }
  const ranked = MEMBERS.map((m) => [m, counts[m]]).sort((a, b) => b[1] - a[1]);
  const [topName, topN] = ranked[0];
  const secondN = ranked[1][1];
  const member = topN === 0 ? null : {
    name: topN < MEMBER_MIN || (topN - secondN) / topN < 0.1 ? null : topName,
    counts,
  };
  const trend = [...monthly.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).flatMap(([month, c]) => {
    const top = MEMBERS.map((m) => [m, c[m]]).sort((a, b) => b[1] - a[1])[0];
    return top[1] >= TREND_MONTH_MIN ? [{ month, name: top[0] }] : [];
  });
  const memberTrend = trend.length >= TREND_MONTHS_MIN ? trend : null;

  // dawn
  const dawnW = R.filter((w) => hourOf(w.t) < DAWN_END_HOUR);
  const latestW = dawnW.filter((w) => fe(w.id)).reduce((b, w) => (!b || msOfDay(w.t) >= msOfDay(b.t) ? w : b), null);
  const dawn = dawnW.length === 0 ? null : {
    count: dawnW.length,
    share: dawnW.length / R.length,
    latest: latestW ? { t: latestW.t, id: latestW.id, title: titleOf(latestW), clock: clockStr(latestW.t) } : null,
  };

  // peak day
  const perDay = new Map();
  for (const w of R) perDay.set(dayNum(w.t), (perDay.get(dayNum(w.t)) ?? 0) + 1);
  let peakDay = null;
  for (const [d, n] of [...perDay.entries()].sort((a, b) => a[0] - b[0])) if (!peakDay || n >= peakDay.n) peakDay = { d, n };
  let peak = null;
  if (peakDay) {
    const cands = cat.videos.filter((v) => v.official && v.kind !== 'short' && fe(v.id) && (dayNum(v.pub) === peakDay.d || dayNum(v.pub) === peakDay.d - 1));
    const rel = cands.find((v) => v.kind === 'mv') ?? [...cands].sort((a, b) => b.views - a.views)[0] ?? null;
    peak = { date: dayStr(peakDay.d), count: peakDay.n, release: rel ? { id: rel.id, title: rel.title } : null };
  }

  // comeback (windows use the whole record so a comeback near the period start still sees its "before")
  let comeback = null;
  const rec0 = all.length ? all[0].t : null;
  const W = COMEBACK_WINDOW_DAYS * DAY_MS;
  const rangeCount = (a, b) => Rall.filter((w) => w.t >= a && w.t < b).length;
  for (const c of cat.comebacks) {
    if (!inP(c.t) || rec0 === null || rec0 > c.t - W || !fe(c.id)) continue;
    const bn = rangeCount(c.t - W, c.t);
    const an = rangeCount(c.t, c.t + W);
    if (bn === 0 && an === 0) continue;
    const cand = { date: c.date, id: c.id, title: c.title, before: bn / COMEBACK_WINDOW_DAYS, after: an / COMEBACK_WINDOW_DAYS, ratio: bn === 0 ? null : an / bn };
    const key = (x) => (x.ratio === null ? Infinity : x.ratio);
    if (!comeback || key(cand) >= key(comeback)) comeback = cand;
  }

  // fastest
  const lags = [];
  for (const g of gR) {
    const v = cat.byId.get(g.id);
    if (!v) continue;
    const lag = g.w.t - (v.ls ?? v.pub);
    if (lag >= 0) lags.push({ id: g.id, title: v.title, lag });
  }
  const bestLag = lags.filter((x) => fe(x.id)).sort((a, b) => a.lag - b.lag || (a.id < b.id ? -1 : 1))[0];
  const fastest = lags.length === 0 ? null : {
    best: bestLag ? { id: bestLag.id, title: bestLag.title, lagMin: Math.floor(bestLag.lag / 60000) } : null,
    within1h: lags.filter((x) => x.lag < FAST_MINUTES * 60000).length,
  };

  // live
  const liveIds = new Set(cat.lives.map((v) => v.id));
  const liveW = R.filter((w) => liveIds.has(w.id));
  const live = liveW.length === 0 ? null : {
    watched: new Set(liveW.map((w) => w.id)).size,
    realtime: liveW.filter((w) => { const v = cat.byId.get(w.id); return v.ls !== null && v.le !== null && w.t >= v.ls && w.t <= v.le; }).length,
  };

  // search
  const sq = searches.filter((s) => inP(s.t) && isResceneQuery(s.q));
  let search = null;
  if (sq.length) {
    const m = new Map();
    for (const s of sq) {
      const q = String(s.q).trim();
      const e = m.get(q) ?? { q, n: 0, last: -Infinity };
      e.n++; e.last = Math.max(e.last, s.t); m.set(q, e);
    }
    const top = [...m.values()].sort((a, b) => b.n - a.n || b.last - a.last)[0];
    search = { count: sq.length, top: top.q };
  }

  // streak
  const days = [...perDay.keys()].sort((a, b) => a - b);
  let streak = null;
  for (let i = 0, s = 0; i < days.length; i++) {
    if (i > 0 && days[i] !== days[i - 1] + 1) s = i;
    const len = i - s + 1;
    if (!streak || len >= streak.days) streak = { days: len, from: dayStr(days[s]), to: dayStr(days[i]) };
  }

  // music
  const mw = all.filter((w) => w.music && inP(w.t) && isResceneMusic(w, cat));
  let music = null;
  if (mw.length) {
    const top = group(mw).filter((g) => fe(g.id)).sort(byCountThenId)[0];
    music = { plays: mw.length, top: top ? top.title : null };
  }

  // yearVideo
  let yearVideo = null;
  if (period === 'all') {
    const y0 = dayStart('2026-01-01'), y1 = dayStart('2027-01-01');
    const best = group(R.filter((w) => w.t >= y0 && w.t < y1)).filter((g) => fe(g.id))
      .map((g) => ({ ...g, durSec: cat.byId.get(g.id)?.dur ?? null }))
      .sort((a, b) => b.count - a.count || (b.durSec ?? 0) - (a.durSec ?? 0) || (a.id < b.id ? -1 : 1))[0];
    if (best) yearVideo = { id: best.id, title: best.title, count: best.count, durSec: best.durSec };
  }

  const ctx = { opts, first, cat, all, yt, Rall, R, Y, inP, p0, p1, today, events, period, fe, titleOf, group, byCountThenId, firstWatch: Rall[0] ?? null, firstFeWatch: firstW, searches };
  return {
    period,
    inferred: { channels: userCh.size, watchesAll: inferredSet.size },
    first, daysSinceFirst,
    resceneCount, ytCount, share: ytCount ? resceneCount / ytCount : 0, little: resceneCount < LITTLE_MIN,
    // few watches in this period, but the record starts before it (the 2026 view of a fan who came earlier): not a newcomer
    lapsed: resceneCount < LITTLE_MIN && firstW !== null && firstW.t < p0,
    lengthHours: hits.length ? hits.reduce((s, v) => s + v.dur, 0) / 3600 : null,
    shortsShare: resceneCount ? hits.filter((v) => v.kind === 'short').length / resceneCount : null,
    top3: top3.length ? top3 : null,
    fancam, member, memberTrend, dawn, peak, comeback, fastest, live, search, streak, music, yearVideo,
    ...computeMore(ctx),
  };
}
