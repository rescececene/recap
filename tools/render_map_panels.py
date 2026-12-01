# -*- coding: utf-8 -*-
"""실제 지도 칸 만들기 (Task 9a) — 만들 때 한 번만 돌리는 도구. 사이트는 결과 그림만 씀.

  py -3 -X utf8 tools/render_map_panels.py            # 받아 둔 원본(.cache/maps)이 있으면 다시 안 받고 JPEG·places.json 만 다시 만듦
  py -3 -X utf8 tools/render_map_panels.py --fetch    # 지도를 전부 다시 받아 그림
  py -3 -X utf8 tools/render_map_panels.py --only seoul,osaka --fetch

결과: data/maps/<key>.jpg (폭 1000, 장소마다 긴 그림 한 장) + data/maps/places.json
      tools/map_panels_log.json (받은 타일 수 등 — 사이트에는 안 씀)

지도: OpenFreeMap 벡터 타일을 MapLibre GL(버전 고정, tools/map_panel.html 에서만 불러옴)로 헤드리스 크로미움에서 그림.
OpenFreeMap 예의: 동시에 4개까지만 요청, 정직한 User-Agent, 한 번 돌릴 때 타일 3,000장 이하(넘으면 멈춤).
출처 글자 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap' 는 사이트가 칸마다 직접 그림(그림 안에는 없음).
칸 좌표 · 날짜 범위의 출처: lab/drafts5/v4/NOTES.md (시안4 '실제 지도').
"""
import argparse
import collections
import datetime as dt
import json
import math
import re
import sys
import time
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
OUT = ROOT / "data" / "maps"
CACHE = ROOT / ".cache" / "maps"          # 받아 둔 원본 PNG (git 에 안 올림)
LOG = TOOLS / "map_panels_log.json"
PAGE = TOOLS / "map_panel.html"

W = 1000
MIN_H = 4000
MAX_CHUNK = 3700        # 한 번에 그리는 높이(넘으면 나눠 그려 붙임). 헤드리스 그림판 한도가 4096 이라 여유분까지 그 안이어야 함
MARGIN = 150            # 조각 위아래로 더 그렸다가 잘라 냄
QUALITY = 66            # 계획은 q≈82 였지만 높이 4,000 이상 × 6칸이면 5.3 MB — 4 MB 안에 넣으려고 낮춤(2배로 키워 봐도 차이 거의 없음)
BUDGET = 4_000_000
TILE_BUDGET = 3000
MAX_PARALLEL = 4
UA = "rescene-recap-map-build/1.0 (static map panels for a fan recap site; build-time only; MapLibre GL in headless Chromium)"
ATTRIBUTION = "OpenFreeMap © OpenMapTiles Data from OpenStreetMap"
FIRST, LAST = "2024-03-26", "2026-12-20"

# 위 → 아래 = 시간. at = 실제 좌표(경도, 위도), (vx, vy) = 그 좌표가 칸 안에서 놓이는 픽셀. 전부 북쪽이 위.
# 시안4 값 그대로이고, 높이만 4,000 이상으로 늘림(아래쪽으로 지도가 더 이어짐).
PANELS = [
    dict(key="seoul", name="서울 · 강북", at=[127.0273277, 37.6314389], zoom=14.0, vx=380, vy=4050, h=4700,
         **{"from": "2024-03-26", "to": "2025-09-30"}, src="Nominatim: 성신여자대학교 운정그린캠퍼스"),
    dict(key="taipei", name="타이베이", at=[121.5637, 25.0375], zoom=12.0, vx=420, vy=430, h=4000,
         **{"from": "2025-10-01", "to": "2026-02-28"}, src="타이베이 시 중심(시청 근처) — 공연장을 OSM 에서 못 찾음"),
    dict(key="geoje", name="거제", at=[128.6212633, 34.8804810], zoom=10.8, vx=430, vy=520, h=4000,
         **{"from": "2026-03-01", "to": "2026-06-30"}, src="Nominatim: 거제시청"),
    dict(key="sangam", name="서울 · 상암", at=[126.8905176, 37.5810603], zoom=14.4, vx=400, vy=1050, h=4000,
         **{"from": "2026-07-01", "to": "2026-10-02"}, src="Nominatim: 상암 MBC 사옥"),
    dict(key="osaka", name="오사카", at=[135.5014539, 34.6937569], zoom=12.2, vx=500, vy=430, h=4000,
         **{"from": "2026-10-03", "to": "2026-10-25"}, src="Nominatim: 오사카시 (도시 중심)"),
    dict(key="gocheok", name="서울 · 고척", at=[126.8670731, 37.4981936], zoom=14.7, vx=140, vy=4060, h=8110,
         **{"from": "2026-10-26", "to": "2026-12-20"}, src="Nominatim: 고척스카이돔"),
]


# ── 계산 ─────────────────────────────────────────────
def merc(lon, lat, z):
    """경도·위도 → 그 줌에서의 세계 픽셀(타일 512 기준, MapLibre 와 같음)."""
    ws = 512 * 2 ** z
    s = math.sin(math.radians(lat))
    return (lon + 180) / 360 * ws, (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * ws


def inv(x, y, z):
    ws = 512 * 2 ** z
    return x / ws * 360 - 180, math.degrees(math.atan(math.sinh(math.pi - 2 * math.pi * y / ws)))


def chunks(h):
    """높이 h 를 MAX_CHUNK 이하 조각 [(a, b), …] 으로."""
    k = math.ceil(h / MAX_CHUNK)
    return [(round(h * i / k), round(h * (i + 1) / k)) for i in range(k)]


def chunk_center(p, a, b):
    """칸의 a~b 구간을 그릴 때 화면 가운데에 와야 하는 좌표."""
    ax, ay = merc(p["at"][0], p["at"][1], p["zoom"])
    return inv(ax + (W / 2 - p["vx"]), ay + ((a + b) / 2 - p["vy"]), p["zoom"])


def route_for(w, h, px, py, span=900, step=40):
    """위 가장자리(y=0) 가운데에서 내려와 장소 (px, py) 를 지나 아래 가장자리(y=h) 가운데로 나가는 부드러운 길.
    장소에서 span 보다 먼 곳은 가운데 세로줄. 점은 step 픽셀마다 [x, y] 정수."""
    mid = w // 2
    up, down = min(span, py), min(span, h - py)

    def x_at(y):
        d = (py - y) / up if y <= py else (y - py) / down
        if d >= 1:
            return mid
        t = 1 - d
        return mid + (px - mid) * t * t * (3 - 2 * t)      # smoothstep: 장소에서 기울기 0, 끝에서 기울기 0

    ys = sorted(set(range(0, h, step)) | {py, h})
    ys = [y for y in ys if y in (0, py, h) or (abs(y - py) >= step / 2 and h - y >= step / 2)]
    return [[int(round(x_at(y))), y] for y in ys]


def check_ranges(panels, first=FIRST, last=LAST):
    """날짜 범위가 first~last 를 빈 날·겹치는 날 없이 덮는지. 아니면 ValueError."""
    if not panels:
        raise ValueError("칸이 없음")
    d = dt.date.fromisoformat
    if panels[0]["from"] != first:
        raise ValueError(f"첫 칸은 {first} 부터여야 함: {panels[0]['from']}")
    if panels[-1]["to"] != last:
        raise ValueError(f"마지막 칸은 {last} 까지여야 함: {panels[-1]['to']}")
    for p in panels:
        if d(p["from"]) > d(p["to"]):
            raise ValueError(f"{p['key']}: 시작이 끝보다 늦음")
    for a, b in zip(panels, panels[1:]):
        gap = (d(b["from"]) - d(a["to"])).days
        if gap != 1:
            raise ValueError(f"{a['key']} → {b['key']}: {'겹침' if gap < 1 else '빈 날'} ({a['to']} / {b['from']})")


_TILE = re.compile(r"^https://tiles\.openfreemap\.org/(?!fonts/|styles/).*/\d+/\d+/\d+\.pbf(\?.*)?$")


def is_tile(url):
    return bool(_TILE.match(url))


def build_places(panels):
    return [{"key": p["key"], "name": p["name"], "from": p["from"], "to": p["to"], "img": f"maps/{p['key']}.jpg",
             "w": W, "h": p["h"], "place": {"x": p["vx"], "y": p["vy"]}, "route": route_for(W, p["h"], p["vx"], p["vy"])}
            for p in panels]


# ── 지도 받아 그리기 ──────────────────────────────────
class Gate:
    """OpenFreeMap 요청을 가로채 동시에 MAX_PARALLEL 개까지만 내보내고 센다."""

    def __init__(self):
        self.pending = collections.deque()
        self.inflight = 0
        self.max_parallel = 0
        self.requests = collections.Counter()
        self.tiles = collections.Counter()
        self.key = ""

    @property
    def total_tiles(self):
        return sum(self.tiles.values())

    def handle(self, route):
        self.pending.append(route)
        self.pump()

    def pump(self):
        while self.pending and self.inflight < MAX_PARALLEL:
            route = self.pending.popleft()
            url = route.request.url
            if is_tile(url):
                if self.total_tiles >= TILE_BUDGET:
                    route.abort()
                    raise RuntimeError(f"타일 {TILE_BUDGET}장 한도를 넘음 — 멈춤")
                self.tiles[self.key] += 1
            self.requests[self.key] += 1
            self.inflight += 1
            self.max_parallel = max(self.max_parallel, self.inflight)
            try:
                route.fulfill(response=route.fetch())      # 기다리는 동안 다른 요청이 들어와 겹칠 수 있음(그래서 셈)
            except Exception as e:                           # 쪽을 옮기며 끊긴 요청 등
                print("    요청 실패:", url[-60:], str(e)[:80], flush=True)
            finally:
                self.inflight -= 1


def render(panels):
    from PIL import Image
    from playwright.sync_api import sync_playwright
    CACHE.mkdir(parents=True, exist_ok=True)
    gate = Gate()
    t0 = time.time()
    todo = sum(len(chunks(p["h"])) for p in panels)
    done = 0
    with sync_playwright() as pw:
        br = pw.chromium.launch(args=["--mute-audio", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        ctx = br.new_context(viewport={"width": W, "height": 1400}, device_scale_factor=1, user_agent=UA)
        ctx.route("https://tiles.openfreemap.org/**", gate.handle)
        pg = ctx.new_page()
        pg.on("console", lambda m: print("    console:", m.text[:200], flush=True) if "MAPERR" in m.text else None)
        for p in panels:
            gate.key = p["key"]
            im = Image.new("RGB", (W, p["h"]), "#F0ECE3")
            for a, b in chunks(p["h"]):
                h = b - a
                lon, lat = chunk_center(p, a, b)
                pg.set_viewport_size({"width": W, "height": h + 2 * MARGIN})
                pg.goto(PAGE.as_uri() + f"?lon={lon:.7f}&lat={lat:.7f}&z={p['zoom']}")
                pg.wait_for_function("window.__done===true", timeout=300000)
                pg.wait_for_timeout(500)
                if pg.evaluate("window.__err||0"):
                    raise RuntimeError(f"{p['key']}: 지도 그리다 오류")
                size = pg.evaluate("window.__size")
                if size != [W, h + 2 * MARGIN]:
                    raise RuntimeError(f"{p['key']}: 그림판 크기가 다름 {size} (원한 것 {[W, h + 2 * MARGIN]}) — MAX_CHUNK 를 줄일 것")
                tmp = CACHE / "_tmp.png"
                pg.screenshot(path=str(tmp))
                shot = Image.open(tmp).convert("RGB")
                if shot.size != (W, h + 2 * MARGIN):
                    raise RuntimeError(f"{p['key']}: 화면 그림 크기가 다름 {shot.size}")
                im.paste(shot.crop((0, MARGIN, W, MARGIN + h)), (0, a))
                done += 1
                el = time.time() - t0
                left = el / done * (todo - done)
                eta = (dt.datetime.now() + dt.timedelta(seconds=left)).strftime("%H:%M:%S")
                print(f"  {p['key']} {a}~{b} · 타일 {gate.tiles[p['key']]} (모두 {gate.total_tiles}) · {el:.0f}초 지남 · 남은 시간 약 {left:.0f}초 · 예상 종료 {eta}", flush=True)
            im.save(CACHE / f"{p['key']}.png")
        br.close()
    log = json.loads(LOG.read_text(encoding="utf-8")) if LOG.exists() else {"panels": {}}
    for p in panels:
        log["panels"][p["key"]] = {"tiles": gate.tiles[p["key"]], "requests": gate.requests[p["key"]]}
    log["panels"] = {p["key"]: log["panels"][p["key"]] for p in PANELS if p["key"] in log["panels"]}
    log["tiles"] = sum(v["tiles"] for v in log["panels"].values())
    log["requests"] = sum(v["requests"] for v in log["panels"].values())
    log["max_parallel"] = max(gate.max_parallel, log.get("max_parallel", 0))
    log["user_agent"] = UA
    log["rendered"] = dt.date.today().isoformat()
    log["source"] = "OpenFreeMap vector tiles (tiles.openfreemap.org) · MapLibre GL JS 4.7.1"
    log["attribution"] = ATTRIBUTION
    LOG.write_text(json.dumps(log, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"지도 받기 끝 · 타일 {gate.total_tiles}장 · 요청 {sum(gate.requests.values())}건 · 동시 최대 {gate.max_parallel} · {time.time()-t0:.0f}초")


def encode(panels, quality=QUALITY):
    from PIL import Image
    OUT.mkdir(parents=True, exist_ok=True)
    for p in panels:
        im = Image.open(CACHE / f"{p['key']}.png").convert("RGB")
        if im.size != (W, p["h"]):
            raise RuntimeError(f"{p['key']}: 받아 둔 원본 크기 {im.size} 가 표와 다름 — --fetch 로 다시 받을 것")
        im.save(OUT / f"{p['key']}.jpg", "JPEG", quality=quality, optimize=True, progressive=True, subsampling="4:2:0")
    (OUT / "places.json").write_text(json.dumps(build_places(PANELS), ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    total = 0
    for f in sorted(OUT.iterdir()):
        total += f.stat().st_size
        print(f"  {f.name:14s} {f.stat().st_size:>10,}")
    print(f"  모두 {total:,} bytes ({total/1024/1024:.2f} MB) · 한도 {BUDGET/1e6:.0f} MB")
    if total > BUDGET:
        raise SystemExit("data/maps 가 4 MB 를 넘음")


def main(argv=None):
    ap = argparse.ArgumentParser(description="실제 지도 칸 만들기")
    ap.add_argument("--fetch", action="store_true", help="받아 둔 원본이 있어도 다시 받아 그림")
    ap.add_argument("--only", default="", help="쉼표로 나눈 칸 이름만 (예: seoul,osaka)")
    ap.add_argument("--quality", type=int, default=QUALITY)
    a = ap.parse_args(argv)
    check_ranges(PANELS)
    for p in PANELS:
        if p["h"] < MIN_H:
            raise SystemExit(f"{p['key']}: 높이가 {MIN_H} 보다 작음")
    only = [k for k in a.only.split(",") if k]
    sel = [p for p in PANELS if not only or p["key"] in only]
    need = [p for p in sel if a.fetch or not (CACHE / f"{p['key']}.png").exists()]
    if need:
        print("지도 받기:", ", ".join(p["key"] for p in need), flush=True)
        render(need)
    encode(sel, a.quality)


if __name__ == "__main__":
    sys.exit(main())
