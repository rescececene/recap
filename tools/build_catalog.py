#!/usr/bin/env python3
"""Build data/catalog.json (+ events.json, comebacks candidates, thumbnails) for the RESCENE recap page.

Usage:  py -3 -X utf8 tools/build_catalog.py [--topic UC...] [--tracker PATH]

Rules (see task brief):
  * API key only from env YT_API_KEY; never printed / written; URLs are masked when logged.
  * Only channels / playlistItems / videos endpoints. NEVER search.list.
  * Watch pages only for isLiveContent, gated on robots.txt, default UA, <= 1 req/s.
  * Shorts-tracker DB opened strictly read-only.
"""
import argparse
import concurrent.futures as cf
import datetime as dt
import io
import json
import os
import re
import sqlite3
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser

OFFICIAL = "UCtKtCiaWRz-d3EZn2xd1mdA"
FAN_HANDLE = "helloiamwoninicetomeetyou"
API = "https://www.googleapis.com/youtube/v3/"
KST = dt.timezone(dt.timedelta(hours=9))
MV_RE = re.compile(r"M/?V\b|뮤직비디오", re.I)
# official music videos only: teasers, reactions, behind-the-scenes, performance versions etc. are plain videos
NOT_MV_RE = re.compile(r"teaser|티저|reaction|리액션|behind|비하인드|base\s*notes|making|메이킹|performance|퍼포먼스|dance\s*practice|안무\s*연습", re.I)
KANA_RE = re.compile(r"[぀-ヿ]")
DEBUT_DATE = dt.date(2024, 3, 26)
# tracker 'rel' must really mention RESCENE or a member (the AI label has false positives)
MENTION_RE = re.compile(
    r"rescene|리센느|\b(?:woni|liv|minami|may|zena)\b|(?<![가-힣])(?:원이|리브|미나미|메이|제나)(?:가|는|은|의|를|을|도|와|랑|야|한테|에게|로|에)?(?![가-힣])",
    re.I)
LIVE_RE = re.compile(r'"isLiveContent"\s*:\s*(true|false)')
SPRITE_W, SPRITE_H, SPRITE_COLS, SPRITE_PER = 128, 72, 20, 400
BUDGET = 8 * 1024 * 1024
QUOTA_LIMIT = 150
TRACKER_ROOT = r"C:\Users\kbs\shorts-watch\data\backup"

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")


# ---------------------------------------------------------------- pure helpers
def mask(url):
    return re.sub(r"(key=)[^&\s]+", r"\1***", url)


def iso_dur(s):
    m = re.fullmatch(r"P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?", s or "")
    if not m:
        return 0
    d, h, mi, se = (int(x or 0) for x in m.groups())
    return d * 86400 + h * 3600 + mi * 60 + se


def parse_is_live_content(html):
    m = LIVE_RE.search(html or "")
    if not m:
        return None
    return m.group(1) == "true"


def classify(v, shorts_ids, vid, live, fallback=False, started=False):
    """live: None = no live details / unknown, True = live stream, False = premiere.
    started: video has liveStreamingDetails.actualStartTime; if it is neither short/live/mv it premiered."""
    title = v.get("title", "")
    if vid in shorts_ids:
        return "short"
    if fallback and v.get("d", 0) <= 180 and "#shorts" in title.lower():
        return "short"
    if live is True:
        return "live"
    if MV_RE.search(title) and not NOT_MV_RE.search(title):  # premiered M/Vs stay mv
        return "mv"
    if live is False or started:
        return "premiere"
    return "video"


class RobotsGate:
    def __init__(self, text):
        self.rp = urllib.robotparser.RobotFileParser()
        self.rp.parse(text.splitlines())

    def allowed(self, path):
        return self.rp.can_fetch("*", "https://www.youtube.com" + path)


def pack(built, channel_id, videos, sprite, comebacks, topic_ids, extra=None):
    out = {"v": 1, "built": built, "channelId": channel_id, "topicIds": list(topic_ids),
           "sprite": sprite, "videos": videos, "comebacks": comebacks}
    if extra:
        out.update(extra)
    return out


def kst_date(epoch):
    return dt.datetime.fromtimestamp(epoch, KST).date()


def is_japanese(title):
    return bool(KANA_RE.search(title or ""))


def mv_groups(videos):
    """Official (c=0) 'mv' videos split by role, oldest first, one per publish date.

    prerelease = before DEBUT_DATE, debut = on DEBUT_DATE, release = Japanese version,
    comeback = title-track official MV after the debut."""
    off = sorted((v for v in videos if v["k"] == "mv" and v["c"] == 0), key=lambda v: (v["p"], v["id"]))
    out = {"prerelease": [], "debut": [], "release": [], "comeback": []}
    seen = {}
    for v in off:
        d = str(kst_date(v["p"]))
        if d < str(DEBUT_DATE):
            role = "prerelease"
        elif d == str(DEBUT_DATE):
            role = "debut"
        elif is_japanese(v["t"]):
            role = "release"
        else:
            role = "comeback"
        if (role, d) in seen:
            continue
        seen[(role, d)] = 1
        out[role].append(v)
    return out


def comeback_candidates(videos):
    return [{"date": str(kst_date(v["p"])), "title": v["t"], "id": v["id"]} for v in mv_groups(videos)["comeback"]]


def build_events(videos, fan_published_at):
    g = mv_groups(videos)
    ev = []
    deb = g["debut"][0] if g["debut"] else None
    ev.append({"date": str(DEBUT_DATE), "kind": "debut", "title": "데뷔 (‘UhUh’)", "id": deb["id"] if deb else None, "confirmed": False})
    for v in g["prerelease"]:
        ev.append({"date": str(kst_date(v["p"])), "kind": "prerelease", "title": v["t"], "id": v["id"], "confirmed": False})
    for v in g["release"]:
        ev.append({"date": str(kst_date(v["p"])), "kind": "release", "title": v["t"], "id": v["id"], "confirmed": False})
    for v in g["comeback"]:
        ev.append({"date": str(kst_date(v["p"])), "kind": "comeback", "title": v["t"], "id": v["id"], "confirmed": False})
    ev.append({"date": str(DEBUT_DATE + dt.timedelta(days=999)), "kind": "milestone", "title": "데뷔 1000일", "id": None, "confirmed": False})
    if fan_published_at:
        ev.append({"date": fan_published_at[:10], "kind": "channel", "title": "안원잘부 채널 개설", "id": None, "confirmed": False})
    return sorted(ev, key=lambda e: (e["date"], e["kind"]))


def extract_tracker(path, exclude, exclude_channels=()):
    """Read-only. Returns rel / fanCh / nofeat lists."""
    uri = "file:" + path.replace("\\", "/") + "?mode=ro"
    con = sqlite3.connect(uri, uri=True)
    try:
        about, sus, chan, mention, views = {}, set(), {}, set(), {}
        for vid, ch, data, title, desc, tags, vw in con.execute(
                "select v.id, v.channel_id, j.data, v.title, v.description, v.tags, v.views "
                "from videos v left join judge1 j on j.vid=v.id"):
            chan[vid] = ch
            views[vid] = int(vw or 0)
            if MENTION_RE.search(f"{title or ''}\n{desc or ''}\n{tags or ''}"):
                mention.add(vid)
            try:
                d = json.loads(data) if data else {}
            except ValueError:
                d = {}
            about[vid] = bool(d.get("about_rescene"))
            if d.get("suspicious"):
                sus.add(vid)
        posted = {r[0] for r in con.execute("select vid from reviews where state='posted'")}
    finally:
        con.close()
    rel = sorted(v for v, a in about.items() if a and v in mention and v not in exclude)
    tot, hit = {}, {}
    for vid, ch in chan.items():
        if not ch or ch in exclude_channels:
            continue
        tot[ch] = tot.get(ch, 0) + 1
        hit[ch] = hit.get(ch, 0) + (1 if about[vid] else 0)
    fan = sorted(c for c, n in tot.items() if n >= 10 and hit[c] * 10 >= n * 9)
    nofeat = sorted(sus | posted)
    return {"rel": rel, "relV": [views[v] for v in rel], "fanCh": fan, "nofeat": nofeat}


def newest_tracker_db():
    if not os.path.isdir(TRACKER_ROOT):
        return None
    for d in sorted(os.listdir(TRACKER_ROOT), reverse=True):
        p = os.path.join(TRACKER_ROOT, d, "data", "shorts.db")
        if os.path.isfile(p):
            return p
    return None


# ---------------------------------------------------------------- network
class Api:
    def __init__(self):
        self.key = os.environ.get("YT_API_KEY")
        if not self.key:
            sys.exit("YT_API_KEY 환경변수가 없습니다.")
        self.units = 0

    def get(self, endpoint, **params):
        assert endpoint in ("channels", "playlistItems", "videos"), endpoint  # never search
        if self.units + 1 > QUOTA_LIMIT:
            sys.exit(f"쿼터 한도({QUOTA_LIMIT}) 초과 방지로 중단: units={self.units}")
        q = urllib.parse.urlencode(dict(params, key=self.key))
        url = f"{API}{endpoint}?{q}"
        self.units += 1
        print(f"  GET {mask(url)}", flush=True)
        with urllib.request.urlopen(url, timeout=30) as r:
            return json.loads(r.read().decode("utf-8"))

    def playlist_ids(self, pid):
        ids, tok = [], None
        while True:
            p = {"part": "contentDetails", "playlistId": pid, "maxResults": 50}
            if tok:
                p["pageToken"] = tok
            j = self.get("playlistItems", **p)
            ids += [i["contentDetails"]["videoId"] for i in j.get("items", [])]
            tok = j.get("nextPageToken")
            if not tok:
                return ids

    def videos(self, ids):
        out = {}
        for i in range(0, len(ids), 50):
            j = self.get("videos", part="snippet,contentDetails,statistics,liveStreamingDetails",
                         id=",".join(ids[i:i + 50]), maxResults=50)
            for it in j.get("items", []):
                out[it["id"]] = it
        return out


def to_epoch(s):
    if not s:
        return 0
    return int(dt.datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp())


class WatchFetcher:
    def __init__(self):
        req = urllib.request.Request("https://www.youtube.com/robots.txt")
        with urllib.request.urlopen(req, timeout=30) as r:
            self.gate = RobotsGate(r.read().decode("utf-8", "replace"))
        self.last = 0.0
        self.n = 0

    def is_live_content(self, vid):
        path = f"/watch?v={vid}"
        if not self.gate.allowed(path):
            return None
        wait = 1.05 - (time.time() - self.last)
        if wait > 0:
            time.sleep(wait)
        self.last = time.time()
        self.n += 1
        try:
            with urllib.request.urlopen("https://www.youtube.com" + path, timeout=30) as r:  # default UA
                html = r.read(3_000_000).decode("utf-8", "replace")
        except Exception as e:
            print(f"  watch fetch failed {vid}: {type(e).__name__}", flush=True)
            return None
        return parse_is_live_content(html)


def fetch_channel_videos(api, channel_id, c_index, watcher_holder):
    uploads = "UU" + channel_id[2:]
    ids = api.playlist_ids(uploads)
    shorts = set()
    fallback = False
    try:
        shorts = set(api.playlist_ids("UUSH" + channel_id[2:]))
        if not shorts:
            fallback = True
    except urllib.error.HTTPError as e:
        print(f"  UUSH 재생목록 거부({e.code}) -> 제목/길이 대체 규칙 사용")
        fallback = True
    info = api.videos(ids)
    out = []
    for vid in ids:
        it = info.get(vid)
        if not it:
            continue
        sn, cd, st = it["snippet"], it["contentDetails"], it.get("statistics", {})
        ls = it.get("liveStreamingDetails") or {}
        start, end = ls.get("actualStartTime"), ls.get("actualEndTime")
        live = None
        if start and vid not in shorts:
            if watcher_holder[0] is None:
                watcher_holder[0] = WatchFetcher()
            live = watcher_holder[0].is_live_content(vid)
        v = {"title": sn["title"], "d": iso_dur(cd.get("duration"))}
        k = classify(v, shorts, vid, live, fallback, started=bool(start))
        out.append({"id": vid, "t": sn["title"], "p": to_epoch(sn.get("publishedAt")), "d": v["d"], "k": k,
                    "ls": to_epoch(start), "le": to_epoch(end), "s": 0, "b": 0,
                    "v": int(st.get("viewCount", 0)), "c": c_index})
    return out


def http_bytes(url):
    try:
        with urllib.request.urlopen(url, timeout=30) as r:
            return r.read()
    except Exception:
        return None


def thumb_small(vid):
    from PIL import Image
    b = http_bytes(f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg")
    if not b:
        return Image.new("RGB", (SPRITE_W, SPRITE_H), (40, 40, 40))
    return Image.open(io.BytesIO(b)).convert("RGB").resize((SPRITE_W, SPRITE_H), Image.LANCZOS)


def thumb_big(vid):
    from PIL import Image
    b = http_bytes(f"https://i.ytimg.com/vi/{vid}/maxresdefault.jpg")
    if b:
        return Image.open(io.BytesIO(b)).convert("RGB").resize((640, 360), Image.LANCZOS)
    b = http_bytes(f"https://i.ytimg.com/vi/{vid}/sddefault.jpg")
    if b:
        im = Image.open(io.BytesIO(b)).convert("RGB")  # 640x480 with letterbox bars
        w, h = im.size
        top = (h - w * 9 // 16) // 2
        return im.crop((0, top, w, h - top)).resize((640, 360), Image.LANCZOS)
    b = http_bytes(f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg")
    if b:
        return Image.open(io.BytesIO(b)).convert("RGB").resize((640, 360), Image.LANCZOS)
    return None


def encode_sheets(smalls, q):
    from PIL import Image
    per = SPRITE_PER
    rows = per // SPRITE_COLS
    sheets = []
    for s in range(0, max(len(smalls), 1), per):
        sheet = Image.new("RGB", (SPRITE_COLS * SPRITE_W, rows * SPRITE_H), (0, 0, 0))
        for i, im in enumerate(smalls[s:s + per]):
            sheet.paste(im, ((i % SPRITE_COLS) * SPRITE_W, (i // SPRITE_COLS) * SPRITE_H))
        buf = io.BytesIO()
        sheet.save(buf, "WEBP", quality=q, method=6)
        sheets.append(buf.getvalue())
    return sheets


def encode_bigs(bigs, q):
    out = {}
    for vid, im in bigs.items():
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=q, optimize=True, progressive=True)
        out[vid] = buf.getvalue()
    return out


def write_thumbs(videos):
    thumbs_dir = os.path.join(DATA, "thumbs")
    big_dir = os.path.join(thumbs_dir, "big")
    os.makedirs(big_dir, exist_ok=True)
    for d in (thumbs_dir, big_dir):
        for f in os.listdir(d):
            if f.endswith((".webp", ".jpg")):
                os.remove(os.path.join(d, f))
    for i, v in enumerate(videos):
        v["s"] = i
    big_ids = {v["id"] for v in videos if v["k"] == "mv"}
    top = sorted((v for v in videos if v["k"] != "short"), key=lambda v: -v["v"])[:30]
    big_ids |= {v["id"] for v in top}
    print(f"썸네일 내려받기: 스프라이트 {len(videos)}장, 큰 썸네일 {len(big_ids)}장")
    with cf.ThreadPoolExecutor(8) as ex:
        smalls = list(ex.map(lambda v: thumb_small(v["id"]), videos))
        bigs = dict(zip(sorted(big_ids), ex.map(thumb_big, sorted(big_ids))))
    bigs = {k: v for k, v in bigs.items() if v is not None}
    sq, bq = 60, 82
    while True:
        sheets = encode_sheets(smalls, sq)
        bigb = encode_bigs(bigs, bq)
        total = sum(map(len, sheets)) + sum(map(len, bigb.values()))
        print(f"  인코딩 sprite q={sq} big q={bq}: {total} bytes")
        if total <= BUDGET or (sq <= 30 and bq <= 50):
            break
        sq, bq = max(30, sq - 8), max(50, bq - 8)
    files = []
    for i, b in enumerate(sheets):
        with open(os.path.join(thumbs_dir, f"s{i}.webp"), "wb") as f:
            f.write(b)
        files.append(f"thumbs/s{i}.webp")
    for vid, b in bigb.items():
        with open(os.path.join(big_dir, f"{vid}.jpg"), "wb") as f:
            f.write(b)
    for v in videos:
        v["b"] = 1 if v["id"] in bigb else 0
    return files, total, sum(map(len, sheets)), sum(map(len, bigb.values()))


def reclassify(videos):
    """Offline re-run of classify() on stored titles. short/live are kept (they needed the network)."""
    for v in videos:
        if v["k"] in ("short", "live"):
            continue
        v["k"] = classify({"title": v["t"], "d": v["d"]}, set(), v["id"], None, started=v["ls"] > 0)


def dump(path, obj):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def merge_topics(old, new):
    """Topic channel ids: those already in catalog.json plus --topic ones, order kept, no duplicates."""
    return list(dict.fromkeys(list(old) + list(new)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--topic", action="append", default=[], help="Topic channel id(s) (UC...)")
    ap.add_argument("--tracker", default=None)
    ap.add_argument("--offline", action="store_true",
                    help="no network: re-classify + rebuild events/comebacks/tracker fields from data/catalog.json")
    a = ap.parse_args()
    os.makedirs(DATA, exist_ok=True)
    cpath = os.path.join(DATA, "comebacks.json")
    api = None
    holder = [None]
    if a.offline:
        with open(os.path.join(DATA, "catalog.json"), encoding="utf-8") as f:
            old = json.load(f)
        with open(os.path.join(DATA, "events.json"), encoding="utf-8") as f:
            fan_pub = next((e["date"] for e in json.load(f) if e["kind"] == "channel"), "")
        videos, chans = old["videos"], old["chans"]
        a.topic = merge_topics(old.get("topicIds", []), a.topic)  # offline: keep old, add --topic
        reclassify(videos)
        files = old["sprite"]["files"]
        total = sbytes = bbytes = 0
        for root, _, names in os.walk(os.path.join(DATA, "thumbs")):
            if os.path.basename(root) == "story":  # story thumbs are build_story's, not part of the sprite budget
                continue
            for n in names:
                sz = os.path.getsize(os.path.join(root, n))
                total += sz
                if "big" in os.path.relpath(root, DATA):
                    bbytes += sz
                else:
                    sbytes += sz
        # data/comebacks.json is kept: once the user has confirmed the list it must survive every offline rebuild
        # (the old code deleted it here, so the next step silently replaced it with auto-generated candidates).
    else:
        api = Api()
        print("안원잘부 채널 확인")
        fj = api.get("channels", part="snippet", forHandle=FAN_HANDLE)
        fan = fj["items"][0]
        fan_id, fan_pub = fan["id"], fan["snippet"].get("publishedAt", "")
        chans = [OFFICIAL, fan_id] + list(a.topic)

        videos = []
        for ci, cid in enumerate(chans):
            print(f"채널 {cid} (c={ci})")
            videos += fetch_channel_videos(api, cid, ci, holder)
        videos.sort(key=lambda v: (v["p"], v["id"]))
        files, total, sbytes, bbytes = write_thumbs(videos)
    counts = {}
    for v in videos:
        counts[v["k"]] = counts.get(v["k"], 0) + 1

    # comebacks: an existing data/comebacks.json (user-confirmed) wins, else title-track MV candidates
    if os.path.exists(cpath):
        with open(cpath, encoding="utf-8") as f:
            comebacks = json.load(f)
    else:
        comebacks = comeback_candidates(videos)
        dump(cpath, comebacks)

    tpath = a.tracker or newest_tracker_db()
    extra = {"chans": chans}
    if tpath:
        print(f"트래커 DB(읽기 전용): {tpath}")
        tr = extract_tracker(tpath, {v["id"] for v in videos}, set(chans))
        extra.update(tr)
    else:
        print("트래커 DB 없음 - rel/fanCh/nofeat 생략")
        extra.update({"rel": [], "relV": [], "fanCh": [], "nofeat": []})

    built = dt.datetime.now(KST).replace(microsecond=0).isoformat()
    sprite = {"w": SPRITE_W, "h": SPRITE_H, "cols": SPRITE_COLS, "per": SPRITE_PER, "files": files}
    cat = pack(built, OFFICIAL, videos, sprite, comebacks, a.topic, extra)
    dump(os.path.join(DATA, "catalog.json"), cat)
    dump(os.path.join(DATA, "events.json"), build_events(videos, fan_pub))
    import build_story  # re-apply story rel + birthdays (no-op without data/story.json), so --offline keeps them
    sr = build_story.merge_into_data(DATA)
    if sr:
        print(f"스토리 병합: rel +{sr[0]}, 생일 +{sr[1]}")

    print("---- 요약 ----")
    print("종류별:", counts)
    print("공식(c=0):", sum(1 for v in videos if v["c"] == 0), "/ 전체:", len(videos))
    print(f"API 쿼터 사용: {api.units if api else 0} units (한도 {QUOTA_LIMIT})")
    print(f"워치 페이지 요청: {holder[0].n if holder[0] else 0}")
    print(f"썸네일 합계 {total} bytes (sprite {sbytes}, big {bbytes}) / 한도 {BUDGET}")
    print(f"rel={len(extra['rel'])} fanCh={len(extra['fanCh'])} nofeat={len(extra['nofeat'])}")
    print(f"comebacks 후보 {len(comebacks)}개 - Task 11 에서 확정")


if __name__ == "__main__":
    main()
