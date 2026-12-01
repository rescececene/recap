# 리센느 유튜브 결산 (recap) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static page at `https://rescececene.github.io/recap/` that turns a fan's Google Takeout YouTube history into one long '리센느 결산' JPEG on their own phone, with nothing leaving the device.

**Architecture:** Plain ES modules, no build step. A Web Worker streams the Takeout (zip / json / html) through incremental parsers into `Watch` / `Search` lists and computes `Stats` for both periods against a prebuilt RESCENE catalog (`data/catalog.json`, made by a Python tool from the YouTube Data API). The main thread draws sections strip by strip onto a 1000px canvas and feeds a streaming JPEG encoder, producing one file ≤ 19.5MB.

**Tech Stack:** Vanilla JS (ES2022 modules), fflate 0.8.2 (MIT, vendored), Canvas 2D, Web Worker; tests with `node --test` (Node 26); tools and E2E with Python 3 (`py -3 -X utf8`), Playwright 1.64, Pillow 13.

**Spec:** `docs/superpowers/specs/2026-12-01-rescene-yt-recap-design.md` (Korean; executors read both).

## Global Constraints

- Repo `C:\Users\kbs\recap-web` (git `main`, author `rescececene <344421221+rescececene@users.noreply.github.com>`), published as GitHub `rescececene/recap` → `https://rescececene.github.io/recap/`. Static files only. **No push until the user says so (Task 12).**
- **Every visitor downloads the identical set of files.** No request may depend on the visitor's data. Zero network requests after a file is chosen. After the page has loaded it must work in airplane mode. No analytics, no external fonts/CDNs; libraries live in `vendor/` with `vendor/NOTICE.md`.
- Output: **one JPEG, width 1000px, ≤ 20,447,232 bytes (19.5 MiB)**, any height. Body text ≥ 34px. Korean labels only (no English headings). iPhone Safari cannot draw a canvas larger than 16,777,216 px in area → always render in strips. WebP is not used for the output (max side 16,383px).
- Times: KST = UTC+9 fixed offset; never use the device's local time APIs (`getHours`, `toLocaleString` …) in stats. Dawn = 00:00–04:59 KST. Period `'2026'` = `[2026-01-01 00:00 KST, 2027-01-01 00:00 KST)`.
- YouTube Music entries (`header` 'YouTube Music' / host `music.youtube.com`) never count in YouTube sections; only in the Music section. The RESCENE share denominator is YouTube (non-Music) watches.
- Same record + same period ⇒ same lines (seeded, no `Math.random`).
- Copy: 반말, short, dry DC tone; tease only the fan; never the members, the group or other fans. Banned anywhere in copy: 욕설 (`ㅅㅂ 시발 씨발 병신 좆 존나 지랄`), 탈덕, AI-ish phrases (`여정`, `특별한 순간`, `함께한 시간`), the em dash `—`. No facts that are not in the record or the catalog.
- Data collection (Task 2 only): YouTube Data API with env `YT_API_KEY` (never print it, never write it to a file); endpoints `channels`, `playlistItems`, `videos` only — **never `search.list`**; ≤ 150 units per build. Watch pages only for `isLiveContent`, after checking robots.txt, default Python UA, ≤ 1 request/s. Thumbnails from `i.ytimg.com`.
- The user's real Takeout never enters git (`private/`, `.gitignore` already covers zips and history files).
- Cache busting: every module specifier and the `app.js` script tag carry `?v=<VERSION>`; `tools/release.py` bumps them all.
- Tests and E2E are silent (Playwright muted). Python is `py -3 -X utf8` (`python3` is a fake stub). Write tool/Bash descriptions in Korean when a live progress screen is used.

## Review Focus

1. **Years of history on an iPhone** (an HTML of 100MB+, 300k items) → must finish without crashing; never hold a whole entry as one string. Pinned by Task 4 (perf test) and Task 11 (E2E #8, WebKit).
2. **Device clock not in Korea** (a fan abroad) → identical numbers. Pinned by Task 6 (stats test run with `TZ=America/Los_Angeles`).
3. **Wrong file** (search history only, a non-Takeout zip, or a full YouTube export with video files) → a clear Korean message, and video files are skipped unread. Pinned by Task 4 (`NO_WATCH`, `NOT_TAKEOUT`, `.mp4` skip test) and Task 11 (E2E #6).
4. **A fan with 0–4 RESCENE watches or no catalog matches** → a short, unbroken result; no `NaN`/`undefined` in text, no division by zero. Pinned by Task 6 (`little`), Task 9 (mock-ctx test on little stats), Task 11 (E2E fixture).
5. **Titles with emoji, Japanese or 200 characters** → wrapped to at most 3 lines with an ellipsis, drawn in the system font stack. Pinned by Task 9 (wrap test).

## File Map

```
index.html  style.css  app.js            page + UI flow (Task 10)
src/takeout/dates.js  items.js  read.js   Takeout reading (Tasks 3–4)
src/catalog.js  src/classify.js          catalog + RESCENE rules (Task 5)
src/stats.js                             numbers (Task 6)
src/lines.js  src/title.js               one-liners + 칭호 (Task 7)
src/render/jpeg.js  compose.js           streaming JPEG + strip composer (Task 8)
src/render/assets.js  style.js  sections.js   drawing in the chosen style (Task 9)
src/worker.js                            read + stats off the main thread (Task 10)
data/catalog.json  data/comebacks.json  data/thumbs/…  data/example.json
vendor/fflate.js  vendor/fonts/*.woff2  vendor/NOTICE.md
tools/serve.py build_catalog.py jpeg_check.py dump_lines.mjs make_example.py e2e.py release.py real_check.mjs crosscheck.py
tests/*.test.mjs  tests/fixtures/make.mjs  tests/fixtures/catalog.mini.json
```

**Order and parallelism:** Task 1 first. Then Tasks 2, 3, 5, 8 in parallel. Task 4 after 3. Task 6 after 4 and 5. Task 7 after 6 (it may start from the `Stats` type below). Task 9 after the user picks a style (drafts in `Desktop\리센느결산_시안`) and after 2 and 8. Task 10 after 4, 6, 7, 9. Task 11 after 10. Task 12 only on the user's word.

## Shared types (JSDoc in the owning files)

```js
// src/takeout/read.js
Watch  = { t: number /*ms UTC*/, id: string, title: string, ch: string|null, chId: string|null, music: boolean }
Search = { t: number, q: string }
TakeoutData = { watches: Watch[] /*t asc*/, searches: Search[], skipped: { ad: number, removed: number, date: number } }
// src/catalog.js
Video   = { id, title, pub: number /*ms*/, dur: number /*s*/, kind: 'mv'|'short'|'live'|'premiere'|'video', ls: number|null, le: number|null, slot: number, big: boolean }
Catalog = { byId: Map<string,Video>, channelId: string, topicIds: Set<string>, lives: Video[], comebacks: {date:string,t:number,title:string,id:string}[], sprite: {w,h,cols,per,files:string[]} }
// src/stats.js
Stats = {
  period: 'all'|'2026', example: boolean, little: boolean,
  first: {t,id,title}|null, daysSinceFirst: number|null,
  resceneCount: number, ytCount: number, share: number, lengthHours: number|null, shortsShare: number,
  top3: {id,title,count}[], fancam: {id,title,count,member:string|null}|null,
  member: {name: string|null, counts: Record<string,number>}|null,
  memberTrend: {month:string, name:string}[]|null,
  dawn: {count, share, latest:{t,id,title}}|null,
  peak: {date, count, release:{id,title}|null}|null,
  comeback: {date, title, before:number, after:number, ratio:number|null}|null,
  fastest: {best:{id,title,lagMin}, within1h:number}|null,
  live: {watched, realtime}|null, search: {count, top:string}|null,
  streak: {days, from, to}|null, music: {plays, top:{title,count}}|null,
  yearVideo: {id,title,count,durSec:number|null}|null
}
// src/render/compose.js
Section = { key: string, height: number, draw(ctx: CanvasRenderingContext2D): void }  // draws at local origin
```

---

### Task 1: Scaffold, vendored zip library, fixture builders

**Files:**
- Create: `package.json` — `{"name":"recap","private":true,"type":"module","scripts":{"test":"node --test tests/"}}`
- Create: `vendor/fflate.js` (fflate 0.8.2 `esm/browser.js`; get it with `npm pack fflate@0.8.2` inside `lab/`), `vendor/NOTICE.md` (fflate MIT text)
- Create: `tools/serve.py` — `py -3 -X utf8 tools/serve.py [port=8780]`, static server for the repo root with `Cache-Control: no-store`, prints the URL
- Create: `tests/fixtures/make.mjs`, Test: `tests/fixtures.test.mjs`

**Interfaces — Produces:**
- `kst(y, mo, d, h=0, mi=0, s=0): number` — ms UTC of that KST wall time
- `Spec = {kind:'watch'|'search'|'removed'|'ad', t, id?, title?, ch?, chId?, music?, q?}`
- `jsonItems(specs: Spec[]): string`, `htmlItems(specs: Spec[], lang: 'ko'|'en', opts?: {nnbsp?: boolean}): string`, `zipOf(files: Record<string, string|Uint8Array>): Uint8Array`

Fixture format (best knowledge; Task 11 corrects it against the user's real file). JSON item, pretty-printed with 2 spaces like Takeout:
```json
{ "header": "YouTube", "title": "Watched RESCENE 'TEST' MV",
  "titleUrl": "https://www.youtube.com/watch?v\u003dAAAAAAAAAAA",
  "subtitles": [{ "name": "RESCENE", "url": "https://www.youtube.com/channel/UCtKtCiaWRz-d3EZn2xd1mdA" }],
  "time": "2026-11-30T14:42:05.123Z", "products": ["YouTube"], "activityControls": ["YouTube watch history"] }
```
Ads add `"details": [{"name": "From Google Ads"}]`; removed videos have no `titleUrl`; searches use `"title": "Searched for 리센느"` and `results?search_query\u003d…`; Music uses `"header": "YouTube Music"` and `music.youtube.com`.
HTML item (en; ko puts `<a…>제목</a>&nbsp;을(를) 시청했습니다.` and dates like `2026. 11. 30. 오후 11:42:05 KST`, captions `제품:` / ads `Google 광고에서`):
```html
<div class="outer-cell mdl-cell mdl-cell--12-col mdl-shadow--2dp"><div class="mdl-grid"><div class="header-cell mdl-cell mdl-cell--12-col"><p class="mdl-typography--title">YouTube<br></p></div><div class="content-cell mdl-cell mdl-cell--6-col mdl-typography--body-1">Watched&nbsp;<a href="https://www.youtube.com/watch?v=AAAAAAAAAAA">RESCENE &#39;TEST&#39; MV</a><br><a href="https://www.youtube.com/channel/UCtKtCiaWRz-d3EZn2xd1mdA">RESCENE</a><br>Nov 30, 2026, 11:42:05 PM KST</div><div class="content-cell mdl-cell mdl-cell--6-col mdl-typography--body-1 mdl-typography--text-right"></div><div class="content-cell mdl-cell mdl-cell--12-col mdl-typography--caption"><b>Products:</b><br>&emsp;YouTube<br></div></div></div>
```
With `opts.nnbsp`, English times use U+202F before AM/PM (newer exports).

- [ ] **Step 1: Write the failing tests** (`tests/fixtures.test.mjs`)
```js
test('kst wall time', () => assert.equal(kst(2026,1,1), Date.UTC(2025,11,31,15)));
test('zip round trip', () => { const z = zipOf({'a/b.txt':'안녕'}); assert.equal(strFromU8(unzipSync(z)['a/b.txt']), '안녕'); });
test('ko html date text', () => assert.match(htmlItems([{kind:'watch',t:kst(2026,11,30,23,42,5),id:'AAAAAAAAAAA',title:'x',ch:'RESCENE',chId:'UCtKtCiaWRz-d3EZn2xd1mdA'}],'ko'), /2026\. 11\. 30\. 오후 11:42:05 KST/));
test('en nnbsp', () => assert.match(htmlItems([{kind:'watch',t:kst(2026,1,1,0,5),id:'AAAAAAAAAAA',title:'x'}],'en',{nnbsp:true}), /Jan 1, 2026, 12:05:00\u202fAM KST/));
```
- [ ] **Step 2: Run** `npm test` — Expected: FAIL (module not found)
- [ ] **Step 3: Implement** `package.json`, `vendor/`, `tests/fixtures/make.mjs`, `tools/serve.py`
- [ ] **Step 4: Run** `npm test` — Expected: 4 pass
- [ ] **Step 5: Commit** `git add -A; git commit -m "chore: scaffold, fflate, fixture builders"`

---

### Task 2: Catalog builder (Python, network)

**Files:**
- Create: `tools/build_catalog.py`, Test: `tools/test_build_catalog.py` (unittest, no network)
- Output: `data/catalog.json`, `data/comebacks.json` (candidates), `data/thumbs/s<N>.webp`, `data/thumbs/big/<id>.jpg`

**Interfaces — Produces** `data/catalog.json` (consumed by Task 5):
```json
{"v":1,"built":"2026-12-01T22:00:00+09:00","channelId":"UCtKtCiaWRz-d3EZn2xd1mdA","topicIds":[],
 "sprite":{"w":128,"h":72,"cols":20,"per":400,"files":["thumbs/s0.webp"]},
 "videos":[{"id":"…","t":"title","p":1711411200,"d":215,"k":"mv","ls":0,"le":0,"s":0,"b":1}],
 "comebacks":[{"date":"2024-03-26","title":"…","id":"…"}]}
```
`p`/`ls`/`le` are epoch seconds (0 = none); `s` = sprite slot (`sheet = floor(s/per)`); `b` = big thumb exists; `v` = view count (videos.list `statistics`, snapshot at build time); `c` = channel index into `"chans": ["UCtKtCiaWRz-d3EZn2xd1mdA", "<안원잘부 id>"]`.

**Second RESCENE channel (안원잘부):** '안녕하세요원이입니다잘부탁드립니다', handle `@helloiamwoninicetomeetyou` — resolve with `channels.list forHandle=helloiamwoninicetomeetyou`, include all its uploads with `c: 1` (same fields). It is RESCENE content but not the official channel: 정주행률 counts `c: 0` only.

**Event candidates:** write `data/events.json` = `[{"date":"YYYY-MM-DD","kind":"debut|comeback|channel|showcase|birthday|milestone","title":"…","id":"…"|null,"confirmed":false}]` with: debut = earliest official `mv` publish date; one `comeback` per official `mv` publish date; `channel` = 안원잘부 channel `publishedAt`; `milestone` 데뷔 1000일 = debut + 999 days. Everything `confirmed:false` (the user confirms in Task 11). Birthdays are not guessed — left for Task 11. CLI: `py -3 -X utf8 tools/build_catalog.py [--topic UC…] [--tracker PATH]`.

**Shorts-tracker additions** (user: "쇼츠추적기처럼 #리센느 #메이 이런 리센느 관련 영상인지 찾으려는 거였어"): read the tracker DB read-only (`--tracker`, default the newest `C:\Users\kbs\shorts-watch\data\backup\<date>\data\shorts.db`; open with `file:…?mode=ro`, never write) and add three fields to `catalog.json`:
- `"rel": ["id", …]` — every tracker video whose `judge1.data.about_rescene` is true (26,318 on 2026-12-01), minus ids already in `videos`.
- `"fanCh": ["UC…", …]` — channels with ≥ 10 tracker videos of which ≥ 90% are `about_rescene`.
- `"nofeat": ["id", …]` — ids with `judge1.data.suspicious` true or a `reviews.state` of `posted`; counted, never shown by title or thumbnail.
Add `test_tracker_extract` (a temp SQLite DB with 4 videos: related, unrelated, related+suspicious, posted → `rel` has 3, `nofeat` has 2, `fanCh` threshold respected).

Rules: uploads = `UU` + id[2:]. Shorts = ids in playlist `UUSH` + id[2:] (check `playlistItems` accepts it; if it errors, fallback `d ≤ 180 and '#shorts' in title.lower()`). Videos with `liveStreamingDetails.actualStartTime` → fetch the watch page and read `"isLiveContent":true|false` → `live` | `premiere` (`ls`/`le` from actual start/end). `mv` = title matches `/M\/?V\b|뮤직비디오/i` and not short/live. Else `video`. Sprite slots 128×72 WebP q≈60; big thumbs 640×360 JPEG q≈82 for every `mv` plus the 30 most-viewed non-shorts. Budget: all sprites + big ≤ 8 MB (lower quality if over). `comebacks` = `data/comebacks.json` if it exists, else all `mv` (printed for the user to confirm in Task 11).

- [ ] **Step 1: Failing tests** — `test_kind_short_from_playlist`, `test_kind_live_vs_premiere` (`parse_is_live_content('…"isLiveContent":false…') is False`, `None` when absent), `test_mv_regex` (`'RESCENE 「X」 M/V'` → mv, `'MV 비하인드'` → mv is acceptable, `'#shorts'` short wins), `test_pack_schema` (keys exactly `v,built,channelId,topicIds,sprite,videos,comebacks`), `test_robots_gate` (`/watch?v=x` allowed, `/youtubei/v1/next` blocked, from a saved robots.txt string)
- [ ] **Step 2: Run** `py -3 -X utf8 -m unittest tools/test_build_catalog.py` — Expected: FAIL
- [ ] **Step 3: Implement** `tools/build_catalog.py` (urllib; print quota units used)
- [ ] **Step 4: Run tests** — Expected: PASS
- [ ] **Step 5: Run for real** `py -3 -X utf8 tools/build_catalog.py` — Expected: ≈1,870 videos, units ≤ 100, total thumb bytes ≤ 8,388,608 printed
- [ ] **Step 6: Commit** `git add tools/build_catalog.py tools/test_build_catalog.py data; git commit -m "feat: RESCENE catalog builder + data"`

---

### Task 2b: Story markers into the data (added 12-01 22:3x)

The user asked for RESCENE's story ('서사') along the road, including other YouTubers' videos ("나연수 이런 거"). A research pass produced `lab/story/story.json` (45 markers, 79 videos, thumbnails in `lab/story/thumbs/`; lab/ is git-ignored).

**Files:**
- Create: `tools/build_story.py`, Test: `tools/test_build_story.py` (unittest, no network)
- Output: `data/story.json`, `data/thumbs/story/<id>.jpg`; Modify: `data/events.json` (add birthdays), `data/catalog.json` (story video ids → `rel` if not already RESCENE)

**Interfaces — Produces** `data/story.json` = `[{"date":"YYYY-MM-DD","kind":"…","title":"…","note":"…","videos":[{"id","title","channel","published","views"}]}]` sorted by date — the same shape as the research file minus `source` (keep `source` in a sibling `data/story_sources.json` for checking).

Rules:
- Uncertain facts never reach fans: drop the 2026-11-11 '첫 단독 콘서트 발표' marker; strip award names from the 2026-11-07 KGMA and 2026-11-20 MAMA titles/notes (keep '고척스카이돔 KGMA', '첫 MAMA 무대'); in the 2026-11-10 'With 1위' marker keep only wins named in broadcaster video titles (더 쇼, 쇼! 챔피언, 인기가요). Notes are trimmed to one short factual sentence.
- Story thumbnails: 480×270 JPEG q≈75, cropped 16:9, total ≤ 2.5 MB; every visitor downloads the same files.
- Story videos must count as RESCENE: add their ids to `catalog.json` `rel` (with `relV` from `views`) unless already in `videos`/`rel`; never add `nofeat` ids.
- Birthdays from the story birthday markers become `data/events.json` entries `{"date":"<this year's date>","kind":"birthday","title":"<멤버> 생일","id":null,"confirmed":true}` for 원이 05-25, 메이 08-19, 리브 10-11, 제나 11-27, 미나미 11-29 (namu-sourced; the stats code uses month-day).
- Tests: uncertain marker dropped / award names stripped; thumbs budget; rel additions skip existing + nofeat; birthdays added once (idempotent re-run).

- [ ] **Step 1:** failing tests → **Step 2:** implement → **Step 3:** run `py -3 -X utf8 tools/build_story.py` → **Step 4:** tests + `npm test` pass → **Step 5:** commit tool + tests + data

---

### Task 3: Takeout dates and item parsers

**Files:**
- Create: `src/takeout/dates.js`, `src/takeout/items.js`; Test: `tests/dates.test.mjs`, `tests/items.test.mjs`

**Interfaces — Produces:**
- `parseTakeoutDate(s: string): number|null` — ko `YYYY. M. D. 오전|오후 h:mm:ss TZ`, en `Mon D, YYYY, h:mm:ss[ |\u202f]AM|PM TZ`; TZ map: KST/JST +9, UTC/GMT 0, PST −8, PDT −7, EST −5, EDT −4, CET +1, CEST +2, `GMT±H[:MM]`; missing TZ → +9. Unknown format → `null`.
- `createJsonItemParser(onItem: (obj) => void): {push(chunk: string): void, end(): void}` — brace-depth scanner aware of strings/escapes, emits each top-level array element via `JSON.parse`.
- `createHtmlItemParser(onItem: (raw: HtmlRaw) => void): {push, end}`; `HtmlRaw = {header, links: {href, text}[], dateText, caption}` — splits on `<div class="outer-cell`, decodes entities.
- `toActivity(item, fmt: 'json'|'html'): {kind:'watch',t,id,title,ch,chId,music} | {kind:'search',t,q} | {skip:'ad'|'removed'|'date'|'other'}` — id from `watch?v=` (11 chars); title from the link text (html) or `title` minus `Watched ` / `을(를) 시청했습니다.` / ` 시청함` (json); ads when caption/details match `/Google Ads|Google 광고/`; `q` = decoded `search_query` (`+` → space).

- [ ] **Step 1: Failing tests**
```js
// dates
assert.equal(parseTakeoutDate('2026. 11. 30. 오후 11:42:05 KST'), Date.UTC(2026,10,30,14,42,5));
assert.equal(parseTakeoutDate('2026. 1. 1. 오전 12:05:00 KST'), Date.UTC(2025,11,31,15,5,0));
assert.equal(parseTakeoutDate('2026. 6. 1. 오후 12:00:00 KST'), Date.UTC(2026,5,1,3,0,0));
assert.equal(parseTakeoutDate('Nov 30, 2026, 11:42:05\u202fPM KST'), Date.UTC(2026,10,30,14,42,5));
assert.equal(parseTakeoutDate('Nov 30, 2026, 2:42:05 PM UTC'), Date.UTC(2026,10,30,14,42,5));
assert.equal(parseTakeoutDate('Nov 30, 2026, 6:42:05 AM PST'), Date.UTC(2026,10,30,14,42,5));
assert.equal(parseTakeoutDate('30.11.2026, 23:42:05 MEZ'), null);
// items: same specs → identical activities from jsonItems / htmlItems(ko) / htmlItems(en, nnbsp)
// items: chunk splits every 7 and every 1000 chars give the same result as one push
// items: '"title": "a } { \\" b"' survives the JSON scanner
// items: &amp; &#39; &quot; decoded in titles; ad → {skip:'ad'}; removed → {skip:'removed'}; music header → music:true
// items: search 'results?search_query=%EB%A6%AC%EC%84%BC%EB%8A%90+%EC%A7%81%EC%BA%A0' → q '리센느 직캠'
```
- [ ] **Step 2: Run** `node --test tests/dates.test.mjs tests/items.test.mjs` — Expected: FAIL
- [ ] **Step 3: Implement** both files
- [ ] **Step 4: Run** — Expected: PASS
- [ ] **Step 5: Commit** `git commit -m "feat: takeout date + item parsers"`

---

### Task 4: readTakeout (zip streaming, dedupe, errors)

**Files:**
- Create: `src/takeout/read.js`; Test: `tests/read.test.mjs`

**Interfaces:**
- Consumes: Task 3 functions; `vendor/fflate.js` (`Unzip`, `UnzipInflate`)
- Produces: `readTakeout(inputs: Blob[], onProgress?: (done: number, total: number) => void): Promise<TakeoutData>`; `class ReadError extends Error { code: 'NOT_TAKEOUT'|'NO_WATCH'|'BAD_DATES' }`

Rules: a Blob whose first bytes are `PK` is a zip; inside, read only entries ending `.json`/`.html` whose path contains `youtube` (case-insensitive); everything else is skipped **without decompressing**. Plain `.json`/`.html` inputs are read directly. Read inputs in 1 MiB slices, decode with `TextDecoder('utf-8', {stream: true})`, route to the JSON parser if the first non-space char is `[`, else HTML. Dedupe watches by `` `${t}|${id}` `` and searches by `` `${t}|${q}` ``; sort by `t`. Errors: no activity at all → `NOT_TAKEOUT`; watches empty but searches present → `NO_WATCH`; `skipped.date / items > 0.2` → `BAD_DATES`. `onProgress` is monotonic and ends with `done === total` (bytes of all inputs).

- [ ] **Step 1: Failing tests** — `zip(ko html watch + search) → counts match specs`; `plain json input`; `plain html input`; `same zip twice → no duplicates`; `zip without youtube path → NOT_TAKEOUT`; `search only → NO_WATCH`; `30% bad dates → BAD_DATES`; `progress monotonic, last done === total`; `zip with 5 MB 'Takeout/YouTube/videos/a.mp4' → skipped, result unchanged, finishes < 1 s`; `perf: 200k-item ko html zip parses < 15 s`
- [ ] **Step 2: Run** `node --test tests/read.test.mjs` — Expected: FAIL
- [ ] **Step 3: Implement** `readTakeout`
- [ ] **Step 4: Run** — Expected: PASS
- [ ] **Step 5: Commit** `git commit -m "feat: streaming takeout reader"`

---

### Task 5: Catalog loader and RESCENE rules

**Files:**
- Create: `src/catalog.js`, `src/classify.js`, `tests/fixtures/catalog.mini.json` (6 videos: 1 mv, 1 short, 1 live with ls/le, 1 premiere, 2 video; 1 comeback); Test: `tests/classify.test.mjs`

**Interfaces — Produces:**
- `loadCatalog(json): Catalog`
- `loadCatalog` also builds `cat.related: Set<string>` (from `rel`), `cat.fanChannels: Set<string>` (from `fanCh`), `cat.noFeature: Set<string>` (from `nofeat`), `cat.channels: Set<string>` (all of `chans`), and gives each `Video` `views: number` (from `v`) and `official: boolean` (`c === 0`).
- `isRescene(w: Watch, cat): boolean` = `cat.byId.has(w.id) || cat.related.has(w.id) || cat.channels.has(w.chId) || cat.fanChannels.has(w.chId) || /rescene|리센느/i.test(w.title) || /rescene|리센느/i.test(w.ch ?? '') || (membersIn(w.title).length >= 2) || (membersIn(w.title).length === 1 && RESCENE_CLUES.test(w.title))` where `RESCENE_CLUES` is a regex of RESCENE song titles and fandom words chosen from the tracker's related titles (record the list and where it came from in a comment).
- `canFeature(id, cat): boolean` = `!cat.noFeature.has(id)` — Stats must skip non-featurable ids when picking anything shown by title (top3, fancam, first, peak release, yearVideo, lowest-view, etc.), while still counting them.
- `isResceneMusic(w, cat): boolean` = `w.music && (cat.byId.has(w.id) || cat.topicIds.has(w.chId) || /rescene|리센느/i.test(w.ch ?? '') || /rescene|리센느/i.test(w.title))`
- `membersIn(title): string[]` — names `원이 리브 미나미 메이 제나` in that order, unique. Korean: `(?<![가-힣])(원이|리브|미나미|메이|제나)(?=$|[^가-힣]|(?:이랑|랑|이가|가|의|는|은|를|을|와|과|도|만|한테|에게|님|씨)(?:$|[^가-힣]))`. English: `\b(WONI|Woni|LIV|MINAMI|Minami|MAY|ZENA|Zena)\b` (LIV and MAY uppercase only).
- `isFancam(title): boolean` = `/직캠|세로캠|페이스캠|개인캠|fan\s?cam|face\s?cam|\bfocus\b/i`
- `isResceneQuery(q): boolean` = `/rescene|리센느/i`

- [ ] **Step 1: Failing tests**
```js
assert.ok(isRescene({id:'MVxxxxxxxxx',title:'x',ch:null,chId:null}, cat));          // catalog id
assert.ok(isRescene({id:'zzzzzzzzzzz',title:'x',ch:'RESCENE',chId:'UCtKtCiaWRz-d3EZn2xd1mdA'}, cat));
assert.ok(isRescene({id:'zzzzzzzzzzz',title:'Rescene 미나미 직캠',ch:'MBCkpop',chId:'UCx'}, cat));
assert.ok(!isRescene({id:'zzzzzzzzzzz',title:'미나미 직캠',ch:'MBCkpop',chId:'UCx'}, cat));
assert.ok(isRescene({id:'REL00000001',title:'귀여운 순간',ch:'누군가',chId:'UCy'}, cat));          // tracker 'rel'
assert.ok(isRescene({id:'zzzzzzzzzzz',title:'오늘의 영상',ch:'팬채널',chId:'UCfan0000000000000000001'}, cat)); // fanCh
assert.ok(!isRescene({id:'zzzzzzzzzzz',title:'어딜 감히 메이한테 덤벼 #오버워치 #메이',ch:'게임',chId:'UCz'}, cat));
assert.ok(isRescene({id:'zzzzzzzzzzz',title:'둘이 붙여놓으면 #원이 #미나미',ch:'모음',chId:'UCz'}, cat));
assert.ok(!canFeature('NOFEAT00001', cat) && canFeature('MVxxxxxxxxx', cat));
assert.deepEqual(membersIn('[RESCENE] 미나미의 하루'), ['미나미']);
assert.deepEqual(membersIn('원이랑 리브 브이로그'), ['원이','리브']);
assert.deepEqual(membersIn('올리브 오일 메이크업'), []);
assert.deepEqual(membersIn('RESCENE WONI FanCam'), ['원이']);
assert.deepEqual(membersIn('Best of May'), []);
assert.ok(isFancam('4K 직캠') && isFancam('FanCam') && isFancam('Focus') && !isFancam('캠핑 브이로그'));
assert.ok(isResceneQuery('리센느 직캠') && !isResceneQuery('미나미'));
```
- [ ] **Step 2: Run** `node --test tests/classify.test.mjs` — Expected: FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** — Expected: PASS
- [ ] **Step 5: Commit** `git commit -m "feat: catalog loader + RESCENE rules"`

---

### Task 6: Stats

**Files:**
- Create: `src/stats.js`; Test: `tests/stats.test.mjs`

**Interfaces:**
- Consumes: `TakeoutData` (Task 4), `Catalog` + rules (Task 5)
- Produces: `computeStats(data: TakeoutData, cat: Catalog, opts: {period: 'all'|'2026', today: number}): Stats`; exported constants `KST_OFFSET=32400000, DAWN_END_HOUR=5, COMEBACK_WINDOW_DAYS=14, FAST_MINUTES=60, LITTLE_MIN=5, MEMBER_MIN=5, TREND_MONTH_MIN=3, TREND_MONTHS_MIN=3`

Definitions (R = RESCENE YouTube watches in the period, Y = all non-Music watches in the period):
- `first` = earliest RESCENE watch in the **whole** record (both periods); `daysSinceFirst` = KST days from its date to `today`'s date, +1.
- `resceneCount=|R|`, `ytCount=|Y|`, `share=|R|/|Y|` (0 if Y empty), `little = |R| < LITTLE_MIN`.
- `lengthHours` = Σ catalog `dur` of R ÷ 3600 (null if no catalog hit). `shortsShare` = R in catalog kind 'short' ÷ |R|.
- `top3` by count desc, then id asc; title from catalog else the watch title.
- `fancam` = top of R with `isFancam(title)`; `member` = first `membersIn` hit of its title or null.
- `member`: counts of `membersIn` over R (a title can count for several); `name` = top, or `null` when top < MEMBER_MIN or (top − second) / top < 0.1.
- `memberTrend`: per KST month with ≥ TREND_MONTH_MIN mentions → top name; card only if ≥ TREND_MONTHS_MIN such months, else null.
- `dawn`: R with KST hour < 5; `share` = count / |R|; `latest` = the one with the latest KST clock time.
- `peak`: KST date with most R (ties → most recent); `release` = catalog non-short video published that date or the day before (prefer `mv`).
- `comeback`: for each catalog comeback date C inside the period whose before-window is covered by the record (earliest watch of any kind ≤ C − 14 d): `before` = R in [C−14d, C) ÷ 14, `after` = R in [C, C+14d) ÷ 14, `ratio = after/before` (null when before is 0); pick the largest ratio (null ratio counts as largest when after > 0).
- `fastest`: for catalog videos watched in R, lag = first watch − (`ls` ?? `pub`); keep lag ≥ 0; `best` = min lag in minutes (floor); `within1h` = count with lag < 60 min.
- `live`: catalog `live` videos in R → `watched` (distinct ids), `realtime` (watches with `ls ≤ t ≤ le`).
- `search`: searches in period with `isResceneQuery` → count, most frequent trimmed query (ties → latest).
- `streak`: longest run of consecutive KST dates with ≥ 1 R → `{days, from, to}` (ties → most recent).
- `music`: Music watches in period with `isResceneMusic` → `plays`, top title.
- `yearVideo`: only when period is 'all': top of R restricted to 2026 by count (ties → longer catalog `dur`), `durSec` from catalog or null. In period '2026' it is null.
- Anything shown by title or thumbnail (first, top3, fancam, dawn.latest, peak.release, fastest.best, yearVideo, and later 'lowest views') skips ids where `canFeature` is false; counts still include them.
- Null for any card without data; never NaN.

**More fields (spec 7-2, topics 18–34; added 12-01 22:4x).** `opts` gains `events?: {date, kind, title, id, confirmed}[]` (from `data/events.json`). `TakeoutData` really is `{watches, searches, skipped:{ad,removed,date,other}, items}` (Task 4). `loadCatalog` must also expose `cat.relViews: Map<id, number>` built from `rel` + `relV` (add it in `src/catalog.js` with a test). Fields (R = period RESCENE YouTube watches, KST everywhere, null when the data is missing):
- `entryPath: 'short'|'stage'|'mv'|'fancam'|'live'|'content'|'other'|null` — kind of `first`: catalog `short` or `#shorts` in title → short; music-show name (list below) → stage; catalog `mv` → mv; `isFancam` → fancam; catalog `live` → live; other official (`official`) → content; else other.
- `firstFancam: {t,id,title,member}|null` — earliest R with `isFancam` (whole record, both periods), featurable only.
- `firstSearch: {t,q}|null` — earliest `isResceneQuery` search (whole record).
- `hours: number[24]` (R by KST hour) and `peakHour: number|null`.
- `weekday: {day: 0..6 /*0=일*/, label: '일'|'월'|…, count}|null` — most R.
- `binge: {start, end, count, minutes}|null` — longest run of consecutive R with every gap ≤ 30 min (by count, ties → longer minutes, then most recent); only if count ≥ 3.
- `hiatus: {days, from, to, back:{id,title}}|null` — longest gap between consecutive R dates after `first` (≥ 7 days), `back` = the watch that ended it (featurable, else the next featurable).
- `onlyDays: number` — KST days with ≥ 3 non-Music watches, all RESCENE.
- `dayRepeat: {date,id,title,count}|null` — max count of one id within one KST day (≥ 3), featurable.
- `pair: {a,b,count}|null` — most frequent member pair co-occurring in R titles (≥ 3), names in MEMBERS order.
- `song: {name,count,versions}|null` — song list = quoted names inside official `mv` titles ('…' / ‘…’ / "…"); count = R whose title contains the name (case-insensitive), versions = distinct ids among them; top by count (≥ 3).
- `shows: {show,count}[]|null` — R per music show by title/channel: M COUNTDOWN|엠카 → 'M COUNTDOWN', 음악중심|음중 → '음악중심', 인기가요|인가 → '인기가요', 뮤직뱅크|뮤뱅 → '뮤직뱅크', 쇼챔피언|쇼챔 → '쇼챔피언', 더쇼|THE SHOW → '더쇼'; sorted desc, null if total 0.
- `completion: {seen,total,homework:{id,title,views}|null}|null` — official (`official`) catalog videos: distinct watched (whole record) / total; homework = unwatched official non-short with the most `views` (featurable).
- `onTime: {count,total}|null` — catalog `premiere` + `live` videos (official) in the period: total; count = those with a watch in `[ls, ls + 5 min]`.
- `lowest: {id,title,views}|null` — among watched R ids with a known view count (catalog `views` or `cat.relViews`), the smallest (featurable).
- `backfill: number` — distinct official videos published before `first.t` that were watched (whole record).
- `anniv: {attended,total}|null` — anniversaries = every yearly recurrence of `events` with kind `debut` or `birthday` (confirmed or not, using month-day) from `first.t` to `today`; attended = days with ≥ 1 R; null if total 0.
Tests: one per field above with hand-built data (plus the TZ re-run).

- [ ] **Step 1: Failing tests** — one test per definition above with hand-built watches via `kst(...)`, including: dawn 00:00 and 04:59 count, 05:00 does not, `latest` is 04:59; period '2026' excludes 2025-12-31 23:59 KST and includes 2026-01-01 00:00 KST; streak dates 1,2,3,5,6 → `{days:3}`; comeback 1/day before and 3/day after → `ratio 3`; fastest first watch 2 min after `pub` → `lagMin 2`; live watch inside `ls..le` → `realtime 1`; music plays never change `resceneCount` or `share`; `little` with 4 watches; empty input → every card null, no NaN anywhere (`JSON.stringify` has no `null` numbers in counts)
- [ ] **Step 2: Run** `node --test tests/stats.test.mjs` — Expected: FAIL
- [ ] **Step 3: Implement** (UTC getters on `t + KST_OFFSET` only)
- [ ] **Step 4: Run** `node --test tests/stats.test.mjs`, then `$env:TZ='America/Los_Angeles'; node --test tests/stats.test.mjs; Remove-Item Env:TZ` — Expected: PASS both
- [ ] **Step 5: Commit** `git commit -m "feat: recap stats"`

---

### Task 7: Lines and 칭호

**Files:**
- Create: `src/lines.js`, `src/title.js`, `tools/dump_lines.mjs`; Test: `tests/lines.test.mjs`

**Interfaces — Produces:**
- `LINES: Record<CardKey, {min: number, lines: string[]}[]>` with `CardKey ∈ first,total,top3,fancam,member,memberAll,trend,dawn,peak,comeback,fast,slow,live,search,streak,shareLow,shareHigh,music,year,little,outro` **plus (12-01, topics 18–34 and the chosen '그림 지도' road): entryPath, firstFancam, firstSearch, hours, weekday, binge, hiatus, onlyDays, dayRepeat, pair, song, shows, completion, onTime, lowest, backfill, anniv**; 3–5 lines per tier; tiers ascending by `min` (first tier `min: 0`).
- **Tone (user-chosen R2 map):** short map-annotation voice (지도 주석체) — dry, factual, 음슴체/명사형, the joke comes from the map fitting the fact. Good examples written in the drafts: "나가는 길 47번 지나침." (회전교차로 · 47번), "쉬어 가라고 둔 벤치. 안 앉음." (새벽 4:12), "간판만 17자. 읽다가 쉬어 감." (안원잘부), "터널 안에는 발자국이 안 찍힘." (휴덕), "가게 41칸, 한 칸이 영상 하나." (11월 3일). Lines may reference the map object of their stop (회전교차로, 터널, 장날, 벤치, 휴게소, 단속 카메라, 전망대, 돌 …) — the stop ↔ object table is decided in Task 9 from the chosen draft's DESIGN.md; keep the line bank keyed by topic and let `vars.place` carry the object name.
- `pickLine(key: CardKey, value: number, seed: number, vars?: Record<string, string|number>): string` — tier = last with `min ≤ value`; line = `lines[seed % n]`; `{name}` placeholders filled from `vars`.
- `seedOf(stats: Stats): number` — FNV-1a 32-bit over `period|first.t|resceneCount|top3 ids`.
- `chooseTitle(stats: Stats): string` — adjective from the strongest of {dawn.share ≥ 0.3 → '새벽형', fastest.within1h ≥ 5 → '광속', top3[0].count ≥ 30 → '무한 반복', shortsShare ≥ 0.5 → '쇼츠 중독'} + noun from the strongest of {fancam.count ≥ 10 → '직캠 수집가', live.realtime ≥ 3 → '라방 지박령', search.count ≥ 20 → '검색 장인', default → '리센느 팬'}; `little` → '리센느 새내기'.
- `tools/dump_lines.mjs` writes every line, grouped by card and tier, to `C:\Users\kbs\Desktop\리센느결산_문장목록.txt` for the user.

Tone: spec examples — "이 정도면 채널 관리자 아니냐", "이쯤 되면 외웠지?", "잠은 언제 자냐", "너 팬 맞냐", "나머지 97%는 뭐 본 거냐", "유튜브를 리센느 전용 앱으로 쓰네", "3월엔 원이, 7월부터 미나미. 갈아탔네?".

- [ ] **Step 1: Failing tests** — `pickLine` deterministic and tier-correct; every line non-empty, ≤ 32 characters after filling sample vars, no leftover `{`/`}`; banned list (Global Constraints) absent from all lines; `seedOf` differs between periods; `chooseTitle({dawn:{share:.4}, fancam:{count:12}, …})` === `'새벽형 직캠 수집가'`; little → `'리센느 새내기'`
- [ ] **Step 2: Run** `node --test tests/lines.test.mjs` — Expected: FAIL
- [ ] **Step 3: Implement** and write the lines
- [ ] **Step 4: Run** — Expected: PASS; run `node tools/dump_lines.mjs` — Expected: Desktop file written
- [ ] **Step 5: Commit** `git commit -m "feat: lines + titles"`

---

### Task 8: Streaming JPEG encoder and strip composer

**Files:**
- Create: `src/render/jpeg.js`, `src/render/compose.js`, `tools/jpeg_check.py`; Test: `tests/jpeg.test.mjs`

**Interfaces — Produces:**
- `class JpegStreamEncoder { constructor(width, height, quality /*1–100*/); addStrip(rgba: Uint8ClampedArray|Uint8Array, rows: number): void; finish(): Uint8Array }` — baseline DCT, JFIF, **4:4:4** (no chroma subsampling, keeps colored caption edges sharp), Annex K tables scaled IJG-style; every strip except the last has `rows % 8 === 0`. Port the encoding core from a permissively licensed encoder (e.g. jpeg-js encoder, check its license and record it in `vendor/NOTICE.md`) and make the bit writer persist across strips.
- `composeJpeg(sections: Section[], opts?: {width=1000, maxBytes=20447232, qualities=[92,85,78,70,62,55], stripHeight=1024, onProgress?, makeCanvas?: (w,h) => {ctx}}): Promise<{bytes: Uint8Array, height: number, quality: number, overLimit: boolean}>` — per strip: white fill, draw each intersecting section with `ctx.save(); ctx.translate(0, top - stripTop); s.draw(ctx); ctx.restore()`, `getImageData` → encoder; retry the next quality while `bytes.length > maxBytes`; `overLimit` true if even the last quality is too big. Yields to the event loop between strips.
- `tools/jpeg_check.py <file> <w> <h> [r g b tol]` — exit 0 if Pillow decodes it with that size (and mean color within tol).

- [ ] **Step 1: Failing tests** — `solid red 64×48 q90 decodes (jpeg_check) with mean (255,0,0)±6`; `noise 320×200: one strip vs strips of 8/16/40/200 → byte-identical`; `height 205 (last strip 5 rows) decodes 320×205`; `composeJpeg with fake canvas: height = Σ section heights, sections drawn at correct offsets (recorded translate calls)`; `maxBytes 2000 → quality 55, overLimit true`; `perf: 1000×20000 encodes < 20 s`
- [ ] **Step 2: Run** `node --test tests/jpeg.test.mjs` — Expected: FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** — Expected: PASS
- [ ] **Step 5: Commit** `git commit -m "feat: streaming jpeg + strip composer"`

---

### Task 9a: Real-map panels (build time) — added 12-01 23:4x, replaces the old Task 9's look

The user chose the **real-map** design: draft `C:\Users\kbs\Desktop\리센느결산_시안4\R2B_v4_실제지도.jpg`, source + notes `lab/drafts5/v4/` (build.py, NOTES.md with panel coordinates/zoom/bearing and the date→panel mapping), real-map renderer `lab/drafts5/realmap/` (MapLibre GL + OpenFreeMap, custom premium palette). Title '26년 너튜브 결산 · 리센느편'.

**Files:** Create `tools/render_map_panels.py` (+ `tools/map_panel.html`), Test `tools/test_render_map_panels.py`; Output `data/maps/<key>.jpg` (q≈82) + `data/maps/places.json`.
**Interfaces — Produces** `data/maps/places.json` = `[{"key","name","from":"YYYY-MM-DD","to":"YYYY-MM-DD","img":"maps/<key>.jpg","w":1000,"h":<px>,"place":{"x","y"},"route":[[x,y],…]}]` in time order: one tall panel per real place from the v4 NOTES (서울 강북 · 타이베이 · 거제 · 상암 · 오사카 · 고척), each tall enough (≥ 4,000px) that the runtime can crop the height it needs; `route` = a smooth polyline in panel pixels passing through `place` from top edge to bottom edge. Everything identical for every visitor. OpenFreeMap terms: attribution 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap' (drawn at runtime per panel), ≤ 4 parallel requests, unique honest User-Agent, total ≤ 3,000 tiles. Total `data/maps` ≤ 4 MB.
- [ ] Tests (places.json schema, every img exists and matches h, route starts at y=0 and ends at y=h, budget) → render → tests pass → commit.

### Task 9b: Recap image layout + drawing (runtime, v4 design)

**Files:** Create `src/render/assets.js`, `src/render/layout.js`, `src/render/draw.js` (primitives), `src/render/sections.js`; Test `tests/sections.test.mjs`.
**Interfaces:**
- Consumes: `Stats` (incl. `others`, `entryEra`, `thatDay`, `todo`), `lineFor(card, stats, seed)` + `chooseTitle` (Task 7), `seedOf`, `data/story.json`, `data/maps/places.json` (Task 9a — until it lands, use a plain paper placeholder of the same size), catalog sprites/big/story thumbs, `composeJpeg`/`Section` (Task 8).
- Produces: `loadAssets(base): Promise<Assets>` (loads ALL map panels, sprite sheets, big + story thumbs and fonts — identical for every visitor); `buildSections(stats, assets, opts: {seed, hideOthers: boolean}): Section[]`.
Layout (follow the v4 draft and lab/drafts5/v4/build.py): header (period 'all' → '너튜브 결산 · 리센느편 · 입덕부터', '2026' → '26년 너튜브 결산 · 리센느편') → for each place panel whose date range overlaps the period: a crop of the panel tall enough for its content, the vermilion route along `route`, the place label, story markers in that range as **text-only** map labels with the 그날의 나 note ('그날 나: 14개' / '바로 봄 22:04'), and the fan's stops in that range as tinted blocks (big vermilion numeral, the stop's own video photo with white keyline and caption, one seeded hand-drawn red circle + arrow + short gallery-voice annotation, the `lineFor` line) → between places a paper travel band with a dashed line and '서울 → 타이베이 · 직선 약 1,490km' → data gags as overlays: 47-ring spiral (top3[0]), dark 휴덕 tunnel band (hiatus, never covering another place's label), 41-car jam (binge), night palette (dawn), 1000일 sign at the end → totals table (numbers in vermilion, one red circle) → 칭호 block + '입덕 기수' badge → closing line → legend → per-panel attribution + '예시' marks only when `stats.example`. 바람 지수 block unless `opts.hideOthers`. Never draw a title/thumbnail for a non-featurable id; no footprint glyphs; text ≥ 34px (map labels ≥ 24px, attribution ≥ 18px); deterministic for the same stats+seed.
- [ ] Tests with a mock ctx on three fixtures (full / little / period 2026): heights positive and deterministic; no drawn string contains 'undefined', 'NaN', 'null', '{', '}'; font-size rules; gags only when their data exists; hideOthers removes the 바람 지수 block; no drawImage with a null image.
- [ ] Visual check: render the full fixture in Chromium via a tiny harness page (`tools/render_fixture.html` + Playwright, muted) to `C:\Users\kbs\Desktop\리센느결산_시안4\런타임_첫그림.jpg` and compare with the v4 draft by eye; fix until it reads the same.
- [ ] Commit.

### Task 9 (old — superseded by 9a/9b; kept for history): Assets and sections in the chosen style

**Blocked until the user picks A, B or C from `C:\Users\kbs\Desktop\리센느결산_시안` (sources in `lab/drafts/`).** Follow the chosen draft's look; keep everything Canvas-2D-drawable.

**Files:**
- Create: `src/render/assets.js`, `src/render/style.js`, `src/render/sections.js`, `vendor/fonts/*.woff2` (OFL, subset to ASCII + KS X 1001 Hangul + punctuation with fontTools `pyftsubset`; licenses in `vendor/NOTICE.md`); Test: `tests/sections.test.mjs`

**Interfaces:**
- Consumes: `Stats`, `pickLine`, `seedOf`, `chooseTitle`, `Catalog.sprite`, `Section`
- Produces: `loadAssets(cat: Catalog, base: string): Promise<Assets>`, `Assets = {thumb(id): {img, sx, sy, sw, sh}|null, big(id): CanvasImageSource|null, fonts: Promise<void>}` — loads **all** sprite sheets and **all** big thumbs listed in the catalog (identical for every visitor) and the vendored fonts via `FontFace`.
- Produces: `buildSections(stats: Stats, assets: Assets, opts: {seed: number}): Section[]` — header first (title '나의 리센느 결산' or '2026 리센느 결산', 칭호, 2–3 key numbers), then spec cards 1–17 in order, skipping null ones, outro last (칭호 again, 4 key numbers, small `rescececene.github.io/recap`). `stats.example` → '예시' mark on the header and every section. `stats.little` → header + first (if any) + little + outro.
- Wording pinned by the spec: card 1 says `기록에 남은 첫 리센느 영상`; card 2's hours say `영상 길이로 치면 N시간` (never 시청 시간); card 16 says `영상 길이로 치면 N분`; card 12 never claims the rest came from the algorithm.
- Rules: body text ≥ 34px (only the outro URL may be 24px); video titles in `"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif`, wrapped to ≤ 3 lines with `…`; display text in the vendored font; missing thumbnail → the style's text-only fallback, never a broken image.

- [ ] **Step 1: Failing tests** (mock ctx records `fillText/strokeText/font/drawImage`) — for three fixtures (full stats, little stats, period 2026): every section height in [300, 2400]; no drawn string contains `undefined`, `NaN`, `null`, `{`, `}`; every font size ≥ 34px except the outro URL (≥ 24px); 2026 fixture has no `year` section and header says '2026 리센느 결산'; a 200-char title with emoji and Japanese wraps to ≤ 3 lines ending in `…`; with `assets.thumb() === null` everywhere, nothing calls `drawImage` with null
- [ ] **Step 2: Run** `node --test tests/sections.test.mjs` — Expected: FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** — Expected: PASS
- [ ] **Step 5: Commit** `git commit -m "feat: sections in chosen style"`

---

### Task 10 (v2, 12-01 23:4x): Mobile page screens, worker, guide, 도장깨기

Supersedes the copy and flow below where they differ. Name everywhere: **'26년 너튜브 결산(리센느편)'** (og title too). Default period **2026**, toggle [입덕부터 전체]. Mobile-first screens (390px): ① 첫 화면 — name, one line ('내 유튜브 기록으로 그리는 리센느 지도'), the example image preview, [시작] ② 받는 법 — button [구글 테이크아웃 열기] → `https://takeout.google.com/settings/takeout/custom/youtube` (opens only-YouTube selection; no '모두 선택 해제' step), steps + FAQ from `C:\Users\kbs\Desktop\테이크아웃_안내_초안.md` (keep [사진] placeholders hidden until screenshots exist), ③ 파일 넣기 (zip as is) ④ 만드는 중 (progress + remaining time) ⑤ 결과 — the long image, [그림 저장] / [공유], [2026] ↔ [입덕부터 전체], [바람 지수 숨기기] (re-renders with hideOthers), and **도장깨기**: '아직 안 본 공식 영상 N개' list from `stats.todo` (thumbnail from the sprite, title, views), first 20 + [더 보기], each row a link to `https://www.youtube.com/watch?v=<id>` (target _blank). In-app browser banner only when detected (KAKAOTALK / NAVER / Instagram / FBAN|FBAV / Line / dcinside UA): Kakao → `kakaotalk://web/openExternal?url=…`; Android → `intent://<host><path>#Intent;scheme=https;end`; iPhone others → '오른쪽 위 ⋯ → Safari로 열기' + [주소 복사]. Visual language = the v4 map (paper, ink green, vermilion, serif). No analytics, no external requests at runtime except the user's own clicks.
- Interfaces: `src/worker.js` (read + stats for both periods; message protocol as below), `app.js` uses `loadAssets`, `buildSections(stats, assets, {seed, hideOthers})`, `composeJpeg`.
- Tests: E2E in Task 11.

### Task 10 (old): Page, worker, example

**Files:**
- Create: `index.html`, `style.css`, `app.js`, `src/worker.js`, `data/example.json`, `tools/make_example.py`, `og.jpg`, `ex/preview.jpg`, `.nojekyll`

**Interfaces:**
- Consumes: `readTakeout`, `ReadError`, `loadCatalog`, `computeStats`, `loadAssets`, `buildSections`, `seedOf`, `composeJpeg`
- Produces: worker protocol — main → `{type:'read', files: File[], today: number}`; worker → `{type:'progress', done, total}` | `{type:'done', all: Stats, y2026: Stats}` | `{type:'error', code}`. Debug hook `window.__recap = {lastStats, lastBytes}` for E2E.

Flow: on load fetch `data/catalog.json` + `loadAssets` (prefetch; same for everyone). File input (`accept=".zip,.json,.html"`, multiple) → worker → progress bar with remaining time (from bytes/s) → compose 'all' → show `<img>` from a Blob URL + [그림 저장] above and below → [2026년만] / [전체 기록] toggle re-composes from cached stats → [다른 파일 넣기]. Save: `navigator.canShare({files})` → `navigator.share`, else `<a download="리센느결산_MMDD.jpg">`. [예시 보기] renders `data/example.json` (`example: true`). Layout tuned for 390px phones only.

Exact copy:
- title / h1 `나의 리센느 결산`; lead `유튜브 기록 넣으면 나의 리센느 결산이 나와요`
- privacy box `기록은 서버에 안 올라가요 · 페이지가 열린 뒤엔 비행기 모드에서도 돼요`
- buttons `파일 넣기` `테이크아웃 받는 법` `예시 보기` `그림 저장` `2026년만` `전체 기록` `다른 파일 넣기`
- guide (ordered): `takeout.google.com 에 들어가요` / `[모두 선택 해제]를 눌러요` / `'YouTube 및 YouTube Music'만 체크해요` / `[모든 YouTube 데이터 포함됨]을 눌러 '기록'만 남겨요. 안 하면 직접 올린 영상까지 담겨서 엄청 커져요` / `형식은 그대로 두고 [다음 단계] → [내보내기 생성]` / `메일이 오면(몇 분~몇 시간) zip을 받아서 여기에 그대로 넣어요. 압축 안 풀어도 돼요`
- errors: NOT_TAKEOUT `유튜브 기록 파일이 아니에요. 테이크아웃에서 받은 zip을 그대로 넣어 주세요.` · NO_WATCH `검색 기록만 들어 있어요. '시청 기록'이 든 파일이나 zip 전체를 넣어 주세요.` · BAD_DATES `날짜를 못 읽었어요. 테이크아웃에서 형식을 JSON으로 바꿔 다시 받아 주세요.` · other `파일을 읽다가 멈췄어요. 다시 한 번 넣어 주세요.` · overLimit `그림이 너무 커서 저장이 안 될 수 있어요.`
- hints `저장이 안 되면 그림을 길게 눌러 저장하세요` · `갤에 글 쓸 때 이 그림 한 장만 올리면 돼요`
- og: title `나의 리센느 결산`, description `유튜브 기록 넣으면 폰에서 바로 결산 그림이 나와요 · 기록은 서버에 안 올라가요`, image `og.jpg` (1200×630 from the example)

- [ ] **Step 1: Implement** page, worker, `data/example.json` (plausible numbers, `example: true`)
- [ ] **Step 2: Make previews** `py -3 -X utf8 tools/make_example.py` → `ex/preview.jpg` (600px-wide top crop of the example image) and `og.jpg`
- [ ] **Step 3: Smoke** `py -3 -X utf8 tools/serve.py` and open `http://127.0.0.1:8780/` at 390px; choose `tests` fixture zip (write one with `node -e` from `tests/fixtures/make.mjs`) — Expected: image shows, toggle works, no console errors
- [ ] **Step 4: Commit** `git commit -m "feat: page, worker, example"`

---

### Task 11: E2E, real Takeout check, release script

**Files:**
- Create: `tools/e2e.py`, `tools/release.py`, `tools/real_check.mjs`, `tools/crosscheck.py`

**E2E** (`py -3 -X utf8 tools/e2e.py [--url URL]`; Chromium and WebKit, 390×844, DPR 2, muted; serves the repo itself when no URL):
1. intro renders, zero console errors
2. fixture zip (ko html) → `<img>` natural width 1000; `__recap.lastBytes.length ≤ 20447232`
3. toggle → `__recap.lastStats.period === '2026'`, then back to `'all'`
4. zero requests after `set_input_files` (listen to `page.on('request')`)
5. `context.set_offline(True)` after load → result still produced
6. NOT_TAKEOUT and NO_WATCH fixtures show the exact error copy
7. max-sections stats with long titles → height ≥ 18,000 on WebKit, decodes
8. generated 300k-item html zip (temp dir, not committed) → finishes on WebKit < 90 s
9. Chromium download filename matches `^리센느결산_\d{4}\.jpg$`

**Real Takeout** (the user gives the path; outputs stay in `private/`):
- `node tools/real_check.mjs <zip>` → `private/real_audit.txt`: counts, both Stats, every RESCENE-classified title (deduped, with count), every title with a member name that was **not** classified, top channels among RESCENE watches, unparsed date strings.
- `py -3 -X utf8 tools/crosscheck.py <zip>` → recomputes `resceneCount`, `top3` counts, `dawn.count`, `streak.days` independently → must equal the JS values.
- Fix parsers/fixtures where the real format differs (verbs, captions, dates). Put the 'RESCENE - Topic' channel id from real Music entries into `topicIds` (`tools/build_catalog.py --topic …`).
- Show the user: their image (`Desktop\리센느결산_내결과.jpg`), the lines file, the comeback candidates → write the confirmed list to `data/comebacks.json`, rebuild the catalog.

**Release:** `py -3 -X utf8 tools/release.py` → replaces every `?v=\d{8}[a-z]?` in `index.html`, `app.js`, `src/**/*.js` with today's `YYYYMMDD` + next letter; prints it.

- [ ] **Step 1: Write** `tools/e2e.py`; run — Expected: all 9 checks pass on both engines (fix and rerun until they do)
- [ ] **Step 2: Real Takeout** (when the user's zip arrives): run `real_check.mjs` and `crosscheck.py` — Expected: crosscheck equal; audit reviewed by eye; fixes committed
- [ ] **Step 3: User review**: image + lines + comeback table sent to the user; apply their changes
- [ ] **Step 4: Write** `tools/release.py`, run it, rerun `npm test` and `tools/e2e.py` — Expected: PASS
- [ ] **Step 5: Commit** `git commit -m "test: e2e, real data checks, release"`

---

### Task 12: Publish (only after the user says to)

- [ ] **Step 1:** Get a token with `git credential fill` (protocol=https, host=github.com, username=rescececene), `POST /user/repos` `{"name":"recap"}` (ASCII-only JSON), set `origin`, push `main` with `-c credential.interactive=always -c credential.username=rescececene`, `POST /repos/rescececene/recap/pages` `{"source":{"branch":"main","path":"/"}}`
- [ ] **Step 2:** Wait until `https://rescececene.github.io/recap/` returns 200, then `py -3 -X utf8 tools/e2e.py --url https://rescececene.github.io/recap/` (checks 1–5) — Expected: PASS
- [ ] **Step 3:** Tell the user the address and ask them to test-upload one result image to the test gallery (jinsong) to see how DC shows a very long image; Claude does not post to DC.
