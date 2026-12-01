// Spec 7-2 extra fields (topics 18-34). Called by computeStats with its shared context.
import { membersIn, isFancam, isResceneQuery, MEMBERS } from './classify.js?v=20261202g';
import { DAY_MS, dayNum, dayStr, dateStr, dayStart, clockStr, hourOf, weekdayOf, dayNumOfStr } from './kst.js?v=20261202g';

const BINGE_GAP_MS = 30 * 60e3;
const BINGE_MIN = 3;
const HIATUS_MIN_DAYS = 7;
const ONLY_DAY_MIN = 3;
const REPEAT_MIN = 3;
const PAIR_MIN = 3;
const SONG_MIN = 3;
const ON_TIME_MS = 5 * 60e3;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

const SHOWS = [
  ['M COUNTDOWN', /m\s?countdown|엠카/i],
  ['음악중심', /음악중심|(?:^|[^가-힣])음중/],
  ['인기가요', /인기가요|(?:^|[^가-힣])인가(?![요은이를가의에])/],
  ['뮤직뱅크', /뮤직뱅크|뮤뱅/],
  ['쇼챔피언', /쇼챔피언|쇼챔/],
  ['더쇼', /더쇼|the\s?show(?![a-z])/i],
];
const showOf = (text) => SHOWS.find(([, re]) => re.test(text))?.[0] ?? null;

// A ' closes a quote only when not between two letters (contractions); an opening ' must not follow a letter.
// No lookbehind anywhere (Safari before 16.4 cannot parse one): a ' inside the quote is written as letter + ' (+ letter ahead),
// and the "must not follow a letter" rule is checked in quotedIn for the groups that start with ' or ".
const APOS = "'((?:[^']|[A-Za-z]'(?=[A-Za-z])){2,}?)'(?![A-Za-z])";
const EXTRACT_QUOTES = new RegExp(`${APOS}|‘([^’]{2,})’|"([^"]{2,})"`, 'g');
const SEGMENT_QUOTES = new RegExp(`${APOS}|‘([^’]+)’|"([^"]+)"|「([^」]+)」|\\[([^\\]]+)\\]`, 'g');
const WORDCH = /[A-Za-z0-9가-힣]/;
/** Quoted pieces of a title. guarded: the capture groups whose opening mark must not follow a letter, digit or Hangul. */
function quotedIn(title, re, guarded) {
  const r = new RegExp(re.source, re.flags);
  const out = [];
  for (let m; (m = r.exec(title));) {
    if (m.index > 0 && guarded.some((g) => m[g] !== undefined) && WORDCH.test(title[m.index - 1])) { r.lastIndex = m.index + 1; continue; }
    const q = m.slice(1).find((x) => x !== undefined).trim();
    if (q.length >= 2) out.push(q);
  }
  return out;
}
const EXTRACT_GUARD = [1, 3];
const SEGMENT_GUARD = [1];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = (s, flags) => new RegExp(`(?:^|[^A-Za-z0-9])${esc(s).replace(/ +/g, ' +')}(?![A-Za-z0-9])`, flags);

/** Does a title count for the song? Hangul names: substring. ASCII names: inside a quote pair (any case),
 * or a standalone word with the official capitalization / ALL CAPS (never plain lowercase). */
function songCounter(name, low) {
  if ([...name].some((ch) => ch.charCodeAt(0) > 127)) return (t) => t.toLowerCase().includes(low);
  const inQuote = wordRe(name, 'i');
  const exact = wordRe(name, '');
  const upper = wordRe(name.toUpperCase(), '');
  return (t) => quotedIn(t, SEGMENT_QUOTES, SEGMENT_GUARD).some((q) => inQuote.test(q)) || exact.test(t) || upper.test(t);
}

const asc = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function computeMore(ctx) {
  const { eras = [], story = [] } = ctx.opts;
  const { cat, all, yt, Rall, R, Y, inP, p0, today, events, fe, titleOf, group, firstWatch, searches } = ctx;

  // entryPath: kind of the first RESCENE watch that is shown as the start (the same watch as `first`, never a non-featurable one)
  let entryPath = null;
  if (ctx.firstFeWatch) {
    const w = ctx.firstFeWatch;
    const v = cat.byId.get(w.id);
    const title = titleOf(w);
    entryPath = v?.kind === 'short' || /#shorts/i.test(title) ? 'short'
      : showOf(`${title} ${w.ch ?? ''}`) ? 'stage'
        : v?.kind === 'mv' ? 'mv'
          : isFancam(title) ? 'fancam'
            : v?.kind === 'live' ? 'live'
              : v?.official ? 'content' : 'other';
  }

  const fcW = Rall.find((w) => fe(w.id) && isFancam(titleOf(w)));
  const firstFancam = fcW ? { t: fcW.t, id: fcW.id, title: titleOf(fcW), member: membersIn(titleOf(fcW))[0] ?? null } : null;
  const fs = [...searches].sort((a, b) => a.t - b.t).find((s) => isResceneQuery(s.q));
  const firstSearch = fs ? { t: fs.t, q: fs.q } : null;

  // hours / weekday
  const hours = Array(24).fill(0);
  const wd = Array(7).fill(0);
  for (const w of R) { hours[hourOf(w.t)]++; wd[weekdayOf(w.t)]++; }
  const hMax = Math.max(...hours);
  const peakHour = hMax > 0 ? hours.indexOf(hMax) : null;
  const dMax = Math.max(...wd);
  const weekday = dMax > 0 ? { day: wd.indexOf(dMax), label: WEEKDAYS[wd.indexOf(dMax)], count: dMax } : null;

  // binge: runs of consecutive R with every gap <= 30 min
  let binge = null;
  for (let i = 0, s = 0; i < R.length; i++) {
    if (i > 0 && R[i].t - R[i - 1].t > BINGE_GAP_MS) s = i;
    const cand = { start: R[s].t, end: R[i].t, count: i - s + 1, minutes: Math.round((R[i].t - R[s].t) / 60000) };
    if (cand.count >= BINGE_MIN && (!binge || cand.count > binge.count || (cand.count === binge.count && cand.minutes >= binge.minutes))) binge = cand;
  }

  // hiatus: longest gap between consecutive R dates
  const days = [...new Set(R.map((w) => dayNum(w.t)))].sort((a, b) => a - b);
  let hiatus = null;
  for (let i = 1; i < days.length; i++) {
    const gap = days[i] - days[i - 1];
    if (gap >= HIATUS_MIN_DAYS && (!hiatus || gap >= hiatus.days)) hiatus = { days: gap, from: dayStr(days[i - 1]), to: dayStr(days[i]), at: days[i] };
  }
  if (hiatus) {
    const bw = R.find((w) => dayNum(w.t) >= hiatus.at && fe(w.id));
    hiatus = bw ? { days: hiatus.days, from: hiatus.from, to: hiatus.to, back: { id: bw.id, title: titleOf(bw) } } : null;
  }

  // onlyDays: >= 3 non-music watches in a KST day, all RESCENE
  const perDayY = new Map();
  for (const w of Y) perDayY.set(dayNum(w.t), (perDayY.get(dayNum(w.t)) ?? 0) + 1);
  const perDayR = new Map();
  for (const w of R) perDayR.set(dayNum(w.t), (perDayR.get(dayNum(w.t)) ?? 0) + 1);
  let onlyDays = 0;
  for (const [d, n] of perDayY) if (n >= ONLY_DAY_MIN && (perDayR.get(d) ?? 0) === n) onlyDays++;

  // dayRepeat
  const rep = new Map();
  for (const w of R) {
    const k = `${dayNum(w.t)}|${w.id}`;
    rep.set(k, (rep.get(k) ?? 0) + 1);
  }
  let dayRepeat = null;
  for (const [k, n] of rep) {
    const [d, id] = [Number(k.split('|')[0]), k.slice(k.indexOf('|') + 1)];
    if (n >= REPEAT_MIN && fe(id) && (!dayRepeat || n > dayRepeat.count || (n === dayRepeat.count && d > dayRepeat.d))) {
      const w = R.find((x) => x.id === id);
      dayRepeat = { d, date: dayStr(d), id, title: titleOf(w), count: n };
    }
  }
  if (dayRepeat) { const { date, id, title, count } = dayRepeat; dayRepeat = { date, id, title, count }; }

  // pair
  const pairs = new Map();
  for (const w of R) {
    const ms = membersIn(titleOf(w));
    for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) {
      const k = `${ms[i]}|${ms[j]}`;
      pairs.set(k, (pairs.get(k) ?? 0) + 1);
    }
  }
  const pairBest = [...pairs.entries()].sort((a, b) => b[1] - a[1] || asc(MEMBERS.indexOf(a[0].split('|')[0]), MEMBERS.indexOf(b[0].split('|')[0])))[0];
  const pair = pairBest && pairBest[1] >= PAIR_MIN ? { a: pairBest[0].split('|')[0], b: pairBest[0].split('|')[1], count: pairBest[1] } : null;

  // song: quoted names inside official mv titles
  const names = new Map();
  for (const v of cat.videos) {
    if (!v.official || v.kind !== 'mv') continue;
    for (const n of quotedIn(v.title, EXTRACT_QUOTES, EXTRACT_GUARD)) if (!names.has(n.toLowerCase())) names.set(n.toLowerCase(), n);
  }
  let song = null;
  for (const [low, name] of names) {
    const count = songCounter(name, low);
    const hit = R.filter((w) => count(titleOf(w)));
    const cand = { name, count: hit.length, versions: new Set(hit.map((w) => w.id)).size };
    if (cand.count >= SONG_MIN && (!song || cand.count > song.count || (cand.count === song.count && cand.versions > song.versions))) song = cand;
  }

  // shows
  const showCount = new Map();
  for (const w of R) {
    const s = showOf(`${titleOf(w)} ${w.ch ?? ''}`);
    if (s) showCount.set(s, (showCount.get(s) ?? 0) + 1);
  }
  const shows = showCount.size
    ? SHOWS.map(([s]) => ({ show: s, count: showCount.get(s) ?? 0 })).filter((x) => x.count > 0).sort((a, b) => b.count - a.count)
    : null;

  // completion
  const seenIds = new Set(ctx.yt.map((w) => w.id)); // Music plays never count
  const official = cat.videos.filter((v) => v.official);
  const homeV = official.filter((v) => !seenIds.has(v.id) && v.kind !== 'short' && fe(v.id)).sort((a, b) => b.views - a.views || asc(a.id, b.id))[0];
  const completion = official.length === 0 ? null : {
    seen: official.filter((v) => seenIds.has(v.id)).length,
    total: official.length,
    homework: homeV ? { id: homeV.id, title: homeV.title, views: homeV.views } : null,
  };

  const rSet = new Set(R);

  // onTime
  const firstT = firstWatch?.t ?? null;
  const watchTimes = new Map();
  for (const w of Rall) { if (!watchTimes.has(w.id)) watchTimes.set(w.id, []); watchTimes.get(w.id).push(w.t); }
  let onTime = null;
  if (firstT !== null) {
    const evs = cat.videos.filter((v) => v.official && (v.kind === 'premiere' || v.kind === 'live'))
      .map((v) => ({ v, s: v.ls ?? v.pub })).filter((x) => inP(x.s) && x.s >= firstT && x.s <= today);
    if (evs.length) onTime = { count: evs.filter((x) => (watchTimes.get(x.v.id) ?? []).some((t) => t >= x.s && t <= x.s + ON_TIME_MS)).length, total: evs.length };
  }

  // entryEra: era containing the first RESCENE watch (whole record)
  let entryEra = null;
  if (ctx.first) {
    const d = ctx.first.date;
    const e = [...eras].reverse().find((x) => x.from <= d);
    entryEra = e ? { key: e.key, name: e.name, label: `${e.name} 기수` } : { key: 'predebut', name: '데뷔 전', label: '데뷔 전 기수' };
  }

  // thatDay: story markers inside [first date, today] and the period
  let thatDay = [];
  if (ctx.first && Number.isFinite(today)) {
    const d0 = ctx.first.date, d1 = dateStr(today);
    // The whole record is bucketed by KST day once (built on the first marker that needs it), so each marker is a lookup, not a scan of every watch.
    let byDay = null;
    const watchesOn = (date) => {
      if (!byDay) {
        byDay = new Map();
        for (const w of yt) { const n = dayNum(w.t); const a = byDay.get(n); if (a) a.push(w); else byDay.set(n, [w]); }
      }
      const n = dayNumOfStr(date);
      return Number.isFinite(n) && dayStr(n) === date ? byDay.get(n) ?? [] : [];
    };
    for (const m of [...story].sort((a, b) => asc(a.date, b.date))) {
      const mt = dayStart(m.date);
      if (m.date < d0 || m.date > d1 || !inP(mt)) continue;
      const ids = new Set((m.videos ?? []).map((x) => x.id));
      const sameDay = watchesOn(m.date);
      const saw = sameDay.find((w) => ids.has(w.id));
      thatDay.push({ date: m.date, title: m.title, kind: m.kind, count: sameDay.filter((w) => rSet.has(w)).length, sawVideo: !!saw, sawAt: saw ? clockStr(saw.t) : null });
    }
  }

  // todo: official non-short videos never watched
  const ytIds = new Set(yt.map((w) => w.id));
  const todoItems = cat.videos.filter((v) => v.official && v.kind !== 'short' && !ytIds.has(v.id) && fe(v.id))
    .sort((a, b) => b.views - a.views || b.pub - a.pub || asc(a.id, b.id)).map((v) => ({ id: v.id, title: v.title, views: v.views, pub: v.pub }));
  const todo = todoItems.length ? { total: todoItems.length, items: todoItems } : null;

  // others: non-RESCENE channels (names only, never titles)
  const oc = new Map();
  let otherTotal = 0;
  for (const w of Y) {
    if (rSet.has(w)) continue;
    otherTotal++;
    const key = w.chId || w.ch;
    if (!key) continue;
    const e = oc.get(key) ?? { ch: w.ch || null, chId: w.chId || null, count: 0 };
    e.count++; e.ch = e.ch || w.ch || null;
    oc.set(key, e);
  }
  const others = otherTotal === 0 ? null : {
    top: [...oc.values()].sort((a, b) => b.count - a.count || asc(a.ch ?? a.chId, b.ch ?? b.chId) || asc(a.chId ?? '', b.chId ?? '')).slice(0, 3),
    total: otherTotal,
    ratio: R.length ? otherTotal / R.length : null,
  };

  // lowest views (skip videos still gaining views: pub within 30 days before the catalog build)
  const fresh = (id) => { const v = cat.byId.get(id); return !!v && cat.built != null && v.pub >= cat.built - 30 * DAY_MS; };
  const lowG = group(R).map((g) => ({ ...g, views: cat.byId.get(g.id)?.views || cat.relViews?.get(g.id) || 0 }))
    .filter((g) => g.views > 0 && fe(g.id) && !fresh(g.id)).sort((a, b) => a.views - b.views || asc(a.id, b.id))[0];
  const lowest = lowG ? { id: lowG.id, title: lowG.title, views: lowG.views } : null;

  // backfill
  const backfill = firstT === null ? 0 : official.filter((v) => v.pub < firstT && seenIds.has(v.id)).length;

  // anniv
  let anniv = null;
  if (firstT !== null && Number.isFinite(today)) {
    const from = Math.max(dayNum(firstT), Number.isFinite(p0) ? dayNum(p0) : -Infinity);
    const to = dayNum(today);
    const set = new Set();
    // events.json stores each birthday with this year's date, but it recurs every year since the debut (2024), so it starts there, not at its own year.
    const debutYear = Number((events.find((e) => e.kind === 'debut')?.date ?? '2024').slice(0, 4)) || 2024;
    for (const e of events) {
      if (e.kind !== 'debut' && e.kind !== 'birthday') continue;
      const ey = e.kind === 'birthday' ? debutYear : Number(e.date.slice(0, 4));
      for (let y = Math.max(ey, new Date(from * DAY_MS).getUTCFullYear()); y <= new Date(to * DAY_MS).getUTCFullYear(); y++) {
        const s = `${y}-${e.date.slice(5)}`;
        const n = dayNumOfStr(s);
        if (Number.isFinite(n) && dayStr(n) === s && n >= from && n <= to) set.add(n);
      }
    }
    const rDays = new Set(Rall.map((w) => dayNum(w.t)));
    if (set.size) anniv = { attended: [...set].filter((n) => rDays.has(n)).length, total: set.size };
  }

  return { entryPath, firstFancam, firstSearch, others, entryEra, thatDay, todo, hours, peakHour, weekday, binge, hiatus, onlyDays, dayRepeat, pair, song, shows, completion, onTime, lowest, backfill, anniv };
}
