#!/usr/bin/env python3
"""Build data/story.json (+ story_sources.json, thumbs/story/*.jpg) from the research file, then merge into
catalog.json (rel) and events.json (birthdays).

Usage:  py -3 -X utf8 tools/build_story.py [--src PATH] [--thumbs DIR] [--merge-only | --series | --events]

* default source: <main tree>/lab/story/story.json (git-ignored research output) + its thumbs/ folder.
* --merge-only (also called at the end of build_catalog.py, so `--offline` re-runs keep the story data):
  only re-apply the rel / birthday merge using the committed data/story.json.  Idempotent.
* --series: refresh data/series.json (web series whose every episode counts as RESCENE) from the YouTube
  Data API (env YT_API_KEY; playlistItems + videos only, 2 units per series), add the series story markers
  (+ their thumbnails) to the committed data/story.json, then merge.  The merge step also puts every series
  episode into catalog rel/relV.
* --events [PATH]: add RESCENE's big stages from <main tree>/lab/story/events_candidates.json (+ thumbs_events/)
  to the committed data/story.json: every non-uncertain big stage as its own 'stage' marker, the university
  festivals grouped into one 'festivals' marker per season (every festival kept in `items`).  Re-running replaces
  the 'stage' / 'festivals' markers, so it is idempotent; their videos reach rel/relV through the normal merge.
"""
import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
DEFAULT_SRC = r"C:\Users\kbs\recap-web\lab\story\story.json"
THUMB_W, THUMB_H, THUMB_Q = 480, 270, 75
THUMB_BUDGET = 2_500_000

# uncertain facts never reach fans
DROP = {("2026-11-11", "concert")}  # '첫 단독 콘서트 발표' (date/venue not officially confirmed)
OVERRIDES = {  # (date, kind) -> fields replaced verbatim
    ("2026-11-07", "award"): {"title": "고척스카이돔 KGMA",
                              "note": "고척스카이돔 KGMA에서 원이가 단독 오프닝 무대를 했다."},
    ("2026-11-20", "award"): {"title": "첫 MAMA 무대",
                              "note": "첫 MAMA 무대에서 ‘With’와 ‘LOVE ATTACK’을 불렀다."},
    ("2026-11-10", "win"): {"title": "With 1위 · 더 쇼 · 쇼! 챔피언 · 인기가요",
                            "note": "‘With’로 더 쇼(11/10), 쇼! 챔피언(11/11), 인기가요(11/15)에서 1위를 했다."},
}
# web series: every episode is a RESCENE video (ids/episodes are filled into data/series.json by --series)
SERIES = [{"name": "나의 연수 아저씨", "playlist": "PLHaOuA_c7itAJGXEvoUdQl63N6ls0HR00",
           "channel": "UCpTlj6pukpEPvPnC1PGo9uw"}]
SERIES_MARKERS = [  # story markers whose videos are series episodes
    {"date": "2026-01-02", "kind": "variety", "title": "내비 없이 거제까지 · 나연수",
     "note": "초보운전 원이가 내비 없이 왕복 8시간 거제 운전.", "ids": ["RAdzJewQUs0", "aFhYXNCn-g8"]},
    {"date": "2026-03-27", "kind": "variety", "title": "리센느 봄나들이 · 나연수",
     "note": "리센느 멤버들과 카니발 타고 봄나들이.", "ids": ["2ej7jEBCJnQ"]},
]
DEFAULT_EVENTS = r"C:\Users\kbs\recap-web\lab\story\events_candidates.json"
EVENT_KINDS = ("stage", "festivals")  # markers owned by the events step
SEASONS = {3: "봄", 4: "봄", 5: "봄", 6: "봄", 7: "여름", 8: "여름", 9: "가을", 10: "가을", 11: "가을"}
SCHOOL = re.compile(r"\S*대학교(?:\s+(?:\S*캠퍼스|ERICA))?")
VID_KEYS = ("id", "title", "channel", "published", "views")
API = "https://www.googleapis.com/youtube/v3/"
META_PAREN = re.compile(r"\s*\([^()]*(?:나무위키|확인|기준|안 나간|아직 영상)[^()]*\)")


def one_sentence(note):
    """Trim to a single short factual sentence: drop source/uncertainty parentheticals, keep the first sentence."""
    s = META_PAREN.sub("", note or "").strip()
    m = re.search(r"\.(?=\s|$)", s)
    return s[:m.end()] if m else s


def clean_marker(m):
    out = {"date": m["date"], "kind": m["kind"], "title": m["title"], "note": one_sentence(m["note"]),
           "videos": [{k: v[k] for k in ("id", "title", "channel", "published", "views")} for v in m["videos"]]}
    out.update(OVERRIDES.get((m["date"], m["kind"]), {}))
    return out


def build_story(raw):
    """-> (story, sources); story sorted by date, uncertain markers dropped, notes trimmed."""
    kept = [m for m in raw if (m["date"], m["kind"]) not in DROP]
    kept.sort(key=lambda m: (m["date"], m["kind"]))
    story = [clean_marker(m) for m in kept]
    sources = [{"date": m["date"], "title": c["title"], "source": m.get("source", "")} for m, c in zip(kept, story)]
    return story, sources


def story_ids(story):
    seen, out = set(), []
    for m in story:
        for v in m["videos"]:
            if v["id"] not in seen:
                seen.add(v["id"])
                out.append(v["id"])
    return out


# ---------------------------------------------------------------- merge into catalog / events
def _merge_ids(cat, id_views):
    """Add (id, views) pairs to rel (+relV) unless already a catalog video / rel / nofeat."""
    have = {v["id"] for v in cat["videos"]} | set(cat.get("rel", [])) | set(cat.get("nofeat", []))
    pairs = dict(zip(cat.get("rel", []), cat.get("relV", [])))
    added = 0
    for vid, views in id_views:
        if vid not in have:
            have.add(vid)
            pairs[vid] = int(views)
            added += 1
    rel = sorted(pairs)
    cat["rel"], cat["relV"] = rel, [pairs[v] for v in rel]
    return added


def merge_rel(cat, story):
    """Story videos count as RESCENE: add to rel (+relV) unless already a catalog video / rel / nofeat."""
    views = {}  # also the videos of every festival inside a 'festivals' marker (`items`)
    for m in story:
        for v in list(m["videos"]) + [v for it in m.get("items", []) for v in it["videos"]]:
            views[v["id"]] = v["views"]
    return _merge_ids(cat, list(views.items()))


def merge_series(cat, series):
    """Every episode of a series counts as RESCENE: same rule as merge_rel, relV = episode views."""
    views = {e["id"]: e.get("views", 0) for s in series for e in s.get("episodes", [])}
    return _merge_ids(cat, [(vid, views.get(vid, 0)) for s in series for vid in s["ids"]])


def kst_date(iso):
    import datetime as dt
    t = dt.datetime.strptime(iso[:19], "%Y-%m-%dT%H:%M:%S") + dt.timedelta(hours=9)
    return t.strftime("%Y-%m-%d")


def add_series_markers(story, series, markers=None):
    """Insert the series story markers (video details from the series episodes); once each, keeps date order."""
    markers = SERIES_MARKERS if markers is None else markers
    eps = {e["id"]: (e, s) for s in series for e in s.get("episodes", [])}
    have = {(m["date"], m["kind"], m["title"]) for m in story}
    added = []
    for mk in markers:
        if (mk["date"], mk["kind"], mk["title"]) in have or any(i not in eps for i in mk["ids"]):
            continue
        vids = [{"id": i, "title": eps[i][0]["title"], "channel": eps[i][1].get("channelTitle", ""),
                 "published": kst_date(eps[i][0]["publishedAt"]), "views": int(eps[i][0]["views"])}
                for i in mk["ids"]]
        m = {"date": mk["date"], "kind": mk["kind"], "title": mk["title"], "note": mk["note"], "videos": vids}
        story.append(m)
        added.append(m)
    story.sort(key=lambda m: (m["date"], m["kind"]))
    return added


def merge_birthdays(events, story):
    """birthday markers -> events {date, kind:'birthday', title:'<멤버> 생일', id:None, confirmed:True}; once each."""
    have = {(e["date"], e["kind"], e["title"]) for e in events}
    added = 0
    for m in story:
        if m["kind"] != "birthday":
            continue
        name = re.match(r"[^\s(]+", m["title"]).group(0)
        e = {"date": m["date"], "kind": "birthday", "title": f"{name} 생일", "id": None, "confirmed": True}
        if (e["date"], e["kind"], e["title"]) not in have:
            events.append(e)
            have.add((e["date"], e["kind"], e["title"]))
            added += 1
    events.sort(key=lambda e: (e["date"], e["kind"]))
    return added


def _load(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def _dump(p, obj):
    with open(p, "w", encoding="utf-8", newline="\n") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def merge_into_data(data_dir=DATA):
    sp = os.path.join(data_dir, "story.json")
    if not os.path.exists(sp):
        return None
    story = _load(sp)
    cp, ep = os.path.join(data_dir, "catalog.json"), os.path.join(data_dir, "events.json")
    cat, ev = _load(cp), _load(ep)
    r, b = merge_rel(cat, story), merge_birthdays(ev, story)
    srp = os.path.join(data_dir, "series.json")
    if os.path.exists(srp):
        r += merge_series(cat, _load(srp))
    _dump(cp, cat)
    _dump(ep, ev)
    return r, b


# ---------------------------------------------------------------- thumbnails
def make_thumb(src, dst):
    from PIL import Image
    im = Image.open(src).convert("RGB")
    w, h = im.size
    th = round(w * 9 / 16)  # center-crop to 16:9 (drops letterbox bars of 4:3 sources)
    if th <= h:
        top = (h - th) // 2
        im = im.crop((0, top, w, top + th))
    else:
        tw = round(h * 16 / 9)
        left = (w - tw) // 2
        im = im.crop((left, 0, left + tw, h))
    im = im.resize((THUMB_W, THUMB_H), Image.LANCZOS)
    im.save(dst, "JPEG", quality=THUMB_Q, optimize=True, progressive=True)
    return os.path.getsize(dst)


def write_thumbs(ids, src_dir, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    for f in os.listdir(out_dir):
        if f.endswith(".jpg"):
            os.remove(os.path.join(out_dir, f))
    total, missing = 0, []
    for vid in ids:
        s = os.path.join(src_dir, vid + ".jpg")
        if not os.path.isfile(s):
            missing.append(vid)
            continue
        total += make_thumb(s, os.path.join(out_dir, vid + ".jpg"))
    return total, missing


def fetch_thumb(vid, out_dir):
    """Download the public hqdefault thumbnail and store it like the other story thumbs."""
    import tempfile
    os.makedirs(out_dir, exist_ok=True)
    with urllib.request.urlopen(f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg", timeout=30) as r:
        raw = r.read()
    fd, tmp = tempfile.mkstemp(suffix=".jpg")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(raw)
        return make_thumb(tmp, os.path.join(out_dir, vid + ".jpg"))
    finally:
        os.remove(tmp)


def thumbs_total(out_dir):
    if not os.path.isdir(out_dir):
        return 0
    return sum(os.path.getsize(os.path.join(out_dir, f)) for f in os.listdir(out_dir) if f.endswith(".jpg"))


# ---------------------------------------------------------------- events (big stages + university festivals)
def _vids(m):
    return [{k: v[k] for k in VID_KEYS} for v in m["videos"]]


def school_name(place):
    """'충남대학교 농업생명과학대학 운동장' -> '충남대학교'; campus names stay ('동국대학교 WISE캠퍼스')."""
    m = SCHOOL.search(place or "")
    return m.group(0) if m else (place or "")


def season_of(date):
    return date[:4], SEASONS.get(int(date[5:7]), "겨울")


def build_events(cands):
    """-> (markers, sources, skipped uncertain).  Big stages one marker each; festivals one marker per season."""
    skipped = [m for m in cands if m.get("uncertain")]
    kept = sorted((m for m in cands if not m.get("uncertain")), key=lambda m: (m["date"], m["title"]))
    markers = [{"date": m["date"], "kind": "stage", "title": m["title"], "note": one_sentence(m["note"]),
                "place": m["place"], "videos": _vids(m)} for m in kept if m.get("group") != "univ"]
    groups = {}
    for m in kept:
        if m.get("group") == "univ":
            groups.setdefault(season_of(m["date"]), []).append(m)
    for (year, season), fs in groups.items():
        best = {}
        for f in fs:
            for v in _vids(f):
                best.setdefault(v["id"], v)
        top = sorted(best.values(), key=lambda v: (-v["views"], v["id"]))[:3]
        schools = []
        for f in fs:
            n = school_name(f["place"])
            if n not in schools:
                schools.append(n)
        markers.append({"date": fs[0]["date"], "kind": "festivals", "title": f"{year} {season} 대학 축제 · {len(fs)}곳",
                        "note": " · ".join(schools),
                        "items": [{"date": f["date"], "place": f["place"], "title": f["title"], "videos": _vids(f)}
                                  for f in fs],
                        "videos": top})
    markers.sort(key=lambda m: (m["date"], m["kind"]))
    sources = [{"date": m["date"], "title": m["title"], "source": m.get("source", "")} for m in kept]
    return markers, sources, skipped


def event_thumb_ids(markers, minimal=False):
    """All event video ids; minimal = only the season groups' top videos + each stage's first video."""
    out = []
    for m in markers:
        vs = m["videos"][:1] if (minimal and m["kind"] == "stage") else list(m["videos"])
        if not minimal:
            vs += [v for it in m.get("items", []) for v in it["videos"]]
        for v in vs:
            if v["id"] not in out:
                out.append(v["id"])
    return out


def copy_thumb(src, dst):
    """Candidates' thumbs are already 480x270 story thumbs: copy as is, otherwise re-make."""
    import shutil
    from PIL import Image
    with Image.open(src) as im:
        same = im.size == (THUMB_W, THUMB_H) and im.format == "JPEG"
    if same:
        shutil.copyfile(src, dst)
        return os.path.getsize(dst)
    return make_thumb(src, dst)


def apply_events(cands, thumbs_dir, data_dir=DATA, budget=None):
    """Replace the 'stage'/'festivals' markers in the committed story.json (+ sources, thumbnails).
    -> dict(stages, groups, festivals, skipped, thumbs, missing, trimmed)."""
    budget = THUMB_BUDGET if budget is None else budget
    sp, srcp = os.path.join(data_dir, "story.json"), os.path.join(data_dir, "story_sources.json")
    markers, sources, skipped = build_events(cands)
    base = [m for m in _load(sp) if m["kind"] not in EVENT_KINDS]
    story = sorted(base + markers, key=lambda m: (m["date"], m["kind"]))
    tdir = os.path.join(data_dir, "thumbs", "story")
    os.makedirs(tdir, exist_ok=True)
    missing = []
    for vid in event_thumb_ids(markers):
        dst, src = os.path.join(tdir, vid + ".jpg"), os.path.join(thumbs_dir, vid + ".jpg")
        if os.path.isfile(dst):
            continue
        if os.path.isfile(src):
            copy_thumb(src, dst)
        else:
            missing.append(vid)
    trimmed = 0
    if thumbs_total(tdir) > budget:  # keep only the groups' top videos + the stages' first video
        keep = set(story_ids(base)) | set(event_thumb_ids(markers, minimal=True))
        for vid in event_thumb_ids(markers):
            f = os.path.join(tdir, vid + ".jpg")
            if vid not in keep and os.path.isfile(f):
                os.remove(f)
                trimmed += 1
    total = thumbs_total(tdir)
    if total > budget:
        sys.exit(f"스토리 썸네일 {total} bytes > 한도 {budget}")
    _dump(sp, story)
    old = _load(srcp) if os.path.exists(srcp) else []
    seen, src = set(), []
    for e in old + sources:
        k = (e["date"], e["title"], e["source"])
        if k not in seen:
            seen.add(k)
            src.append(e)
    src.sort(key=lambda e: e["date"])
    _dump(srcp, src)
    fest = [m for m in markers if m["kind"] == "festivals"]
    return {"stages": len(markers) - len(fest), "groups": len(fest), "festivals": sum(len(m["items"]) for m in fest),
            "skipped": [f"{m['date']} {m['title']}" for m in skipped], "thumbs": total, "missing": missing,
            "trimmed": trimmed}


def run_events(path, thumbs=None):
    r = apply_events(_load(path), thumbs or os.path.join(os.path.dirname(path), "thumbs_events"))
    print(f"큰 무대 {r['stages']}, 대학 축제 묶음 {r['groups']} (축제 {r['festivals']}곳), 불확실 제외 {r['skipped']}, "
          f"썸네일 {r['thumbs']} bytes (줄임 {r['trimmed']}, 누락 {r['missing']})")
    return r


# ---------------------------------------------------------------- series (YouTube Data API)
def _api(path, key, **params):
    """One Data API call (1 unit).  The key never appears in output: errors show only the HTTP status."""
    url = API + path + "?" + urllib.parse.urlencode(dict(params, key=key))
    try:
        with urllib.request.urlopen(url, timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(f"YouTube API {path} 실패: HTTP {e.code}")
    except urllib.error.URLError:
        sys.exit(f"YouTube API {path} 실패: 연결 오류")


def fetch_series(defs, key, api=_api):
    """-> (series list for data/series.json, API units).  playlistItems + videos only (never search.list)."""
    out, units = [], 0
    for d in defs:
        ids, token = [], None
        while True:
            kw = {"part": "contentDetails", "playlistId": d["playlist"], "maxResults": 50}
            if token:
                kw["pageToken"] = token
            j = api("playlistItems", key, **kw)
            units += 1
            ids += [it["contentDetails"]["videoId"] for it in j.get("items", [])]
            token = j.get("nextPageToken")
            if not token:
                break
        eps, ch_title = [], ""
        for i in range(0, len(ids), 50):
            j = api("videos", key, part="snippet,statistics", id=",".join(ids[i:i + 50]))
            units += 1
            for it in j.get("items", []):
                sn = it["snippet"]
                if sn.get("channelId") != d["channel"]:
                    continue  # someone else's video dropped into the playlist
                ch_title = ch_title or sn.get("channelTitle", "")
                eps.append({"id": it["id"], "title": sn["title"], "publishedAt": sn["publishedAt"],
                            "views": int(it.get("statistics", {}).get("viewCount", 0))})
        eps.sort(key=lambda e: (e["publishedAt"], e["id"]))  # private/deleted items are simply absent
        out.append({"name": d["name"], "playlist": d["playlist"], "channel": d["channel"],
                    "channelTitle": ch_title, "ids": [e["id"] for e in eps], "episodes": eps})
    return out, units


def apply_series_markers(series, data_dir=DATA, fetch=None):
    """Add the series markers to the committed story.json (+ sources, thumbnails).  -> (added, thumb bytes)."""
    fetch = fetch or fetch_thumb
    sp, srcp = os.path.join(data_dir, "story.json"), os.path.join(data_dir, "story_sources.json")
    story = _load(sp)
    added = add_series_markers(story, series)
    tdir = os.path.join(data_dir, "thumbs", "story")
    keys = {(k["date"], k["kind"], k["title"]) for k in SERIES_MARKERS}
    for m in story:
        if (m["date"], m["kind"], m["title"]) in keys:
            for v in m["videos"]:
                if not os.path.isfile(os.path.join(tdir, v["id"] + ".jpg")):
                    fetch(v["id"], tdir)
    total = thumbs_total(tdir)
    if total > THUMB_BUDGET:
        sys.exit(f"스토리 썸네일 {total} bytes > 한도 {THUMB_BUDGET}")
    if added:
        _dump(sp, story)
        if os.path.exists(srcp):
            src = _load(srcp)
            src += [{"date": m["date"], "title": m["title"], "source": "api: playlist " + series[0]["playlist"]}
                    for m in added]
            src.sort(key=lambda s: s["date"])
            _dump(srcp, src)
    return len(added), total


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=DEFAULT_SRC)
    ap.add_argument("--thumbs", default=None)
    ap.add_argument("--merge-only", action="store_true")
    ap.add_argument("--series", action="store_true")
    ap.add_argument("--events", nargs="?", const=DEFAULT_EVENTS, default=None, metavar="PATH")
    a = ap.parse_args()
    srp = os.path.join(DATA, "series.json")
    if a.series:
        key = os.environ.get("YT_API_KEY")
        if not key:
            sys.exit("YT_API_KEY 환경변수가 없습니다")
        series, units = fetch_series(SERIES, key)
        _dump(srp, series)
        n, total = apply_series_markers(series)
        print(f"시리즈 {[(s['name'], len(s['ids'])) for s in series]}, API {units} units, "
              f"마커 추가 {n}, 썸네일 {total} bytes")
    elif a.events:
        run_events(a.events)
    elif not a.merge_only:
        raw = _load(a.src)
        story, sources = build_story(raw)
        ids = story_ids(story)
        total, missing = write_thumbs(ids, a.thumbs or os.path.join(os.path.dirname(a.src), "thumbs"),
                                      os.path.join(DATA, "thumbs", "story"))
        if total > THUMB_BUDGET:
            sys.exit(f"스토리 썸네일 {total} bytes > 한도 {THUMB_BUDGET}")
        _dump(os.path.join(DATA, "story.json"), story)
        _dump(os.path.join(DATA, "story_sources.json"), sources)
        if os.path.exists(srp):  # a full rebuild keeps the series markers
            apply_series_markers(_load(srp))
        if os.path.exists(DEFAULT_EVENTS):  # ... and the big stages / festivals
            run_events(DEFAULT_EVENTS)
        print(f"마커 {len(raw)} -> {len(story)} (제외 {len(raw) - len(story)}), 영상 {len(ids)}, "
              f"썸네일 {total} bytes, 누락 {missing}")
    res = merge_into_data()
    if res:
        print(f"rel 추가 {res[0]}, 생일 추가 {res[1]}")


if __name__ == "__main__":
    main()
