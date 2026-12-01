"""실제 지도 칸(Task 9a) 시험: 도구의 계산 함수 + 만들어 둔 data/maps 결과물.
py -3 -X utf8 -m unittest tools/test_render_map_panels.py
"""
import datetime as dt
import json
import math
import os
import re
import struct
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import render_map_panels as rm

MAPS = os.path.join(ROOT, "data", "maps")
KEYS = ["seoul", "taipei", "geoje", "sangam", "osaka", "gocheok"]
FIELDS = {"key", "name", "from", "to", "img", "w", "h", "place", "route"}
FIRST, LAST = "2024-03-26", "2026-12-20"


def jpeg_size(path):
    """JPEG 머리에서 (폭, 높이) 읽기 — Pillow 없이."""
    with open(path, "rb") as f:
        data = f.read()
    assert data[:2] == b"\xff\xd8", "JPEG 아님"
    i = 2
    while i < len(data):
        if data[i] != 0xFF:
            i += 1
            continue
        m = data[i + 1]
        if m in (0xC0, 0xC1, 0xC2):
            h, w = struct.unpack(">HH", data[i + 5:i + 9])
            return w, h
        if m in (0xD8, 0x01) or 0xD0 <= m <= 0xD7:
            i += 2
            continue
        i += 2 + struct.unpack(">H", data[i + 2:i + 4])[0]
    raise AssertionError("SOF 없음")


def turn_angles(route):
    out = []
    for (x0, y0), (x1, y1), (x2, y2) in zip(route, route[1:], route[2:]):
        a = math.atan2(x1 - x0, y1 - y0)
        b = math.atan2(x2 - x1, y2 - y1)
        out.append(abs(math.degrees(b - a)))
    return out


def check_route(t, route, w, h, place):
    t.assertGreaterEqual(len(route), 8)
    t.assertEqual(route[0][1], 0)
    t.assertEqual(route[-1][1], h)
    ys = [p[1] for p in route]
    t.assertEqual(ys, sorted(set(ys)), "y 는 위에서 아래로만")
    for x, y in route:
        t.assertTrue(0 <= x <= w and 0 <= y <= h)
    t.assertIn([place["x"], place["y"]], [list(p) for p in route], "길이 장소를 지나야 함")
    t.assertLess(max(turn_angles(route)), 12, "꺾이는 곳 없이 부드럽게")
    t.assertLessEqual(max(b - a for a, b in zip(ys, ys[1:])), 60, "점 간격")


class Calc(unittest.TestCase):
    def test_mercator_roundtrip(self):
        for lon, lat, z in [(127.0273277, 37.6314389, 14.0), (135.5014539, 34.6937569, 12.2)]:
            x, y = rm.merc(lon, lat, z)
            lon2, lat2 = rm.inv(x, y, z)
            self.assertAlmostEqual(lon, lon2, places=7)
            self.assertAlmostEqual(lat, lat2, places=7)

    def test_chunks_cover_height(self):
        for h in (4000, 4700, 8110, 4801):
            cs = rm.chunks(h)
            self.assertEqual(cs[0][0], 0)
            self.assertEqual(cs[-1][1], h)
            for (a, b), (c, d) in zip(cs, cs[1:]):
                self.assertEqual(b, c)
            self.assertTrue(all(0 < b - a <= rm.MAX_CHUNK for a, b in cs))

    def test_chunk_center_puts_place_at_vx_vy(self):
        p = rm.PANELS[0]
        a, b = 0, p["h"]
        lon, lat = rm.chunk_center(p, a, b)
        cx, cy = rm.merc(lon, lat, p["zoom"])
        ax, ay = rm.merc(p["at"][0], p["at"][1], p["zoom"])
        self.assertAlmostEqual(ax - cx, p["vx"] - rm.W / 2, places=3)
        self.assertAlmostEqual(ay - cy, p["vy"] - (a + b) / 2, places=3)

    def test_route_for(self):
        for w, h, x, y in [(1000, 4700, 380, 4050), (1000, 4000, 420, 430), (1000, 8110, 140, 4060), (1000, 4000, 500, 430)]:
            check_route(self, rm.route_for(w, h, x, y), w, h, {"x": x, "y": y})

    def test_panels_table(self):
        self.assertEqual([p["key"] for p in rm.PANELS], KEYS)
        for p in rm.PANELS:
            self.assertGreaterEqual(p["h"], 4000)
            self.assertTrue(0 < p["vx"] < rm.W and 0 < p["vy"] < p["h"])
        rm.check_ranges(rm.PANELS, FIRST, LAST)

    def test_check_ranges_rejects_gap_and_overlap(self):
        ok = [{"key": "a", "from": "2024-03-26", "to": "2025-01-01"}, {"key": "b", "from": "2025-01-02", "to": "2026-12-20"}]
        rm.check_ranges(ok, FIRST, LAST)
        gap = [dict(ok[0]), dict(ok[1], **{"from": "2025-01-03"})]
        lap = [dict(ok[0]), dict(ok[1], **{"from": "2025-01-01"})]
        short = [dict(ok[0]), dict(ok[1], to="2026-12-19")]
        for bad in (gap, lap, short):
            with self.assertRaises(ValueError):
                rm.check_ranges(bad, FIRST, LAST)

    def test_is_tile(self):
        self.assertTrue(rm.is_tile("https://tiles.openfreemap.org/planet/20261125_001001_pt/14/13973/6336.pbf"))
        self.assertFalse(rm.is_tile("https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf"))
        self.assertFalse(rm.is_tile("https://tiles.openfreemap.org/styles/positron"))

    def test_user_agent_is_honest(self):
        self.assertNotRegex(rm.UA, r"(?i)mozilla|chrome/|safari")
        self.assertRegex(rm.UA, r"^[\w.-]+/\d")
        self.assertLessEqual(rm.MAX_PARALLEL, 4)
        self.assertLessEqual(rm.TILE_BUDGET, 3000)


class Tool(unittest.TestCase):
    def test_maplibre_pinned_and_only_in_build_tool(self):
        with open(os.path.join(HERE, "map_panel.html"), encoding="utf-8") as f:
            html = f.read()
        urls = re.findall(r"https://[^\"' )]+maplibre-gl[^\"' )]*", html)
        self.assertTrue(urls)
        for u in urls:
            self.assertRegex(u, r"maplibre-gl@\d+\.\d+\.\d+/")
        for base in ("src", "tests"):
            for d, _, files in os.walk(os.path.join(ROOT, base)):
                for n in files:
                    if n.endswith((".js", ".mjs", ".html", ".css")):
                        with open(os.path.join(d, n), encoding="utf-8") as f:
                            body = f.read().lower()
                        self.assertNotIn("maplibre", body, n)
                        self.assertNotIn("openfreemap.org/", body, n)


class Data(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(os.path.join(MAPS, "places.json"), encoding="utf-8") as f:
            cls.places = json.load(f)

    def test_schema_and_order(self):
        self.assertEqual([p["key"] for p in self.places], KEYS)
        for p in self.places:
            self.assertEqual(set(p), FIELDS)
            self.assertTrue(p["name"])
            self.assertEqual(p["img"], f"maps/{p['key']}.jpg")
            self.assertEqual(p["w"], 1000)
            self.assertIsInstance(p["h"], int)
            self.assertGreaterEqual(p["h"], 4000)
            self.assertEqual(set(p["place"]), {"x", "y"})
            self.assertTrue(0 < p["place"]["x"] < p["w"] and 0 < p["place"]["y"] < p["h"])
            for d in (p["from"], p["to"]):
                dt.date.fromisoformat(d)

    def test_images_exist_and_match(self):
        for p in self.places:
            path = os.path.join(ROOT, "data", p["img"])
            self.assertTrue(os.path.isfile(path), path)
            self.assertEqual(jpeg_size(path), (p["w"], p["h"]))

    def test_routes(self):
        for p in self.places:
            check_route(self, p["route"], p["w"], p["h"], p["place"])
            self.assertEqual(p["route"], [list(q) for q in rm.route_for(p["w"], p["h"], p["place"]["x"], p["place"]["y"])])

    def test_date_ranges_cover_everything(self):
        self.assertEqual(self.places[0]["from"], FIRST)
        self.assertEqual(self.places[-1]["to"], LAST)
        for a, b in zip(self.places, self.places[1:]):
            self.assertEqual(dt.date.fromisoformat(b["from"]) - dt.date.fromisoformat(a["to"]), dt.timedelta(days=1), (a["key"], b["key"]))
        for p in self.places:
            self.assertLessEqual(p["from"], p["to"])
        rm.check_ranges(self.places, FIRST, LAST)

    def test_matches_tool_table(self):
        for p, t in zip(self.places, rm.PANELS):
            self.assertEqual((p["key"], p["name"], p["from"], p["to"], p["h"]), (t["key"], t["name"], t["from"], t["to"], t["h"]))
            self.assertEqual(p["place"], {"x": t["vx"], "y": t["vy"]})

    def test_budget(self):
        names = sorted(os.listdir(MAPS))
        self.assertEqual(names, sorted([k + ".jpg" for k in KEYS] + ["places.json"]))
        total = sum(os.path.getsize(os.path.join(MAPS, n)) for n in names)
        self.assertLessEqual(total, 4 * 1024 * 1024, f"data/maps {total:,} bytes")

    def test_render_log_within_terms(self):
        with open(os.path.join(HERE, "map_panels_log.json"), encoding="utf-8") as f:
            log = json.load(f)
        self.assertEqual(sorted(log["panels"]), sorted(KEYS))
        self.assertGreater(log["tiles"], 0)
        self.assertEqual(log["tiles"], sum(v["tiles"] for v in log["panels"].values()))
        self.assertLessEqual(log["tiles"], 3000)
        self.assertLessEqual(log["max_parallel"], 4)
        self.assertEqual(log["user_agent"], rm.UA)


if __name__ == "__main__":
    unittest.main()
