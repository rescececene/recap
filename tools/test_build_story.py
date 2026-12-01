import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_story as bs


def mk(date, kind, title, note, vids=()):
    return {"date": date, "kind": kind, "title": title, "note": note, "source": "src " + date,
            "videos": [{"id": v, "title": "t" + v, "channel": "c", "published": date, "views": 10} for v in vids]}


class T(unittest.TestCase):
    def test_uncertain_marker_dropped_and_sorted(self):
        raw = [mk("2026-11-11", "concert", "첫 단독 콘서트 발표", "x"), mk("2026-03-01", "meme", "b", "y"),
               mk("2024-03-26", "debut", "a", "z")]
        story, sources = bs.build_story(raw)
        self.assertEqual([m["date"] for m in story], ["2024-03-26", "2026-03-01"])
        self.assertEqual(len(sources), 2)
        self.assertNotIn("videos", sources[0])
        self.assertEqual(sources[0]["source"], "src 2024-03-26")
        self.assertNotIn("source", story[0])

    def test_award_names_stripped(self):
        raw = [mk("2026-11-07", "award", "KGMA", "고척스카이돔 KGMA. 이주헌 대표 수상 소감에 멤버들이 울었다."),
               mk("2026-11-20", "award", "첫 MAMA 무대", "첫 MAMA 무대. 공식 채널에 ‘2026 MAMA 🏆’ 영상이 있지만 상 이름은 확인 못 함."),
               mk("2026-11-10", "win", "With 1위 · 더 쇼 → 쇼챔 → 인기가요", "...")]
        story, _ = bs.build_story(raw)
        by = {m["date"]: m for m in story}
        self.assertIn("고척스카이돔 KGMA", by["2026-11-07"]["title"])
        self.assertNotIn("수상", by["2026-11-07"]["note"])
        self.assertIn("첫 MAMA 무대", by["2026-11-20"]["title"])
        self.assertNotIn("🏆", by["2026-11-20"]["note"])
        self.assertNotIn("확인", by["2026-11-20"]["note"])
        for k in ("더 쇼", "쇼! 챔피언", "인기가요"):
            self.assertIn(k, by["2026-11-10"]["note"])

    def test_note_one_short_sentence(self):
        self.assertEqual(bs.one_sentence("첫 문장이다. 둘째 문장이다."), "첫 문장이다.")
        self.assertEqual(bs.one_sentence("영상이 올라왔다(나무위키는 2/4라 적음). 더 있다."), "영상이 올라왔다.")
        self.assertEqual(bs.one_sentence("개봉했다(영상 설명 2건 기준)."), "개봉했다.")

    def test_rel_skips_existing_and_nofeat(self):
        story = [mk("2026-01-01", "x", "t", "n", ["a", "b", "c", "d"])]
        story[0]["videos"][3]["views"] = 99
        cat = {"videos": [{"id": "a"}], "rel": ["b", "z"], "relV": [5, 7], "nofeat": ["c"]}
        added = bs.merge_rel(cat, story)
        self.assertEqual(added, 1)
        self.assertEqual(cat["rel"], ["b", "d", "z"])
        self.assertEqual(cat["relV"], [5, 99, 7])
        self.assertEqual(bs.merge_rel(cat, story), 0)

    def test_birthdays_once(self):
        story = [mk("2026-11-27", "birthday", "제나(까엉이) 생일", "n"), mk("2026-05-25", "birthday", "원이 생일", "n"),
                 mk("2026-01-01", "meme", "t", "n")]
        ev = [{"date": "2024-03-26", "kind": "debut", "title": "d", "id": None, "confirmed": False}]
        self.assertEqual(bs.merge_birthdays(ev, story), 2)
        self.assertEqual(bs.merge_birthdays(ev, story), 0)
        b = [e for e in ev if e["kind"] == "birthday"]
        self.assertEqual(b[0], {"date": "2026-05-25", "kind": "birthday", "title": "원이 생일", "id": None, "confirmed": True})
        self.assertEqual(b[1]["title"], "제나 생일")
        self.assertEqual([e["date"] for e in ev], sorted(e["date"] for e in ev))

    def test_merge_into_data_idempotent(self):
        with tempfile.TemporaryDirectory() as d:
            story = [mk("2026-05-25", "birthday", "원이 생일", "n", ["q"])]
            for n, o in (("story", story), ("catalog", {"videos": [], "rel": [], "relV": [], "nofeat": []}),
                         ("events", [])):
                with open(os.path.join(d, n + ".json"), "w", encoding="utf-8") as f:
                    json.dump(o, f)
            self.assertEqual(bs.merge_into_data(d), (1, 1))
            self.assertEqual(bs.merge_into_data(d), (0, 0))

    SERIES = [{"name": "s", "playlist": "PL1", "channel": "UC1", "channelTitle": "ch", "ids": ["e1", "e2", "e3", "e4"],
               "episodes": [{"id": "e1", "title": "t1", "publishedAt": "2026-01-01T15:30:00Z", "views": 11},
                            {"id": "e2", "title": "t2", "publishedAt": "2026-01-16T09:00:00Z", "views": 22},
                            {"id": "e3", "title": "t3", "publishedAt": "2026-03-27T09:00:00Z", "views": 33},
                            {"id": "e4", "title": "t4", "publishedAt": "2026-04-01T09:00:00Z", "views": 44}]}]

    def test_series_merge_relv_idempotent_skips(self):
        cat = {"videos": [{"id": "e1"}], "rel": ["e2", "z"], "relV": [5, 7], "nofeat": ["e3"]}
        self.assertEqual(bs.merge_series(cat, self.SERIES), 1)
        self.assertEqual(cat["rel"], ["e2", "e4", "z"])
        self.assertEqual(cat["relV"], [5, 44, 7])
        self.assertEqual(bs.merge_series(cat, self.SERIES), 0)
        self.assertNotIn("e3", cat["rel"])

    def test_series_markers_added_once_sorted(self):
        story = [mk("2025-12-01", "meme", "a", "n"), mk("2026-02-05", "channel", "b", "n"),
                 mk("2026-04-08", "comeback", "c", "n")]
        marks = [{"date": "2026-03-27", "kind": "variety", "title": "m2", "note": "n2", "ids": ["e3"]},
                 {"date": "2026-01-02", "kind": "variety", "title": "m1", "note": "n1", "ids": ["e1", "e2"]},
                 {"date": "2026-05-01", "kind": "variety", "title": "gone", "note": "n", "ids": ["nope"]}]
        added = bs.add_series_markers(story, self.SERIES, marks)
        self.assertEqual(len(added), 2)
        self.assertEqual([m["date"] for m in story],
                         ["2025-12-01", "2026-01-02", "2026-02-05", "2026-03-27", "2026-04-08"])
        self.assertEqual(story[1]["videos"][0],
                         {"id": "e1", "title": "t1", "channel": "ch", "published": "2026-01-02", "views": 11})
        self.assertEqual(set(story[1]), set(story[0]) - {"source"})
        self.assertEqual(bs.add_series_markers(story, self.SERIES, marks), [])
        self.assertEqual(len(story), 5)

    def test_fetch_series_units_and_order(self):
        calls = []

        def api(path, key, **kw):
            calls.append(path)
            if path == "playlistItems":
                return {"items": [{"contentDetails": {"videoId": v}} for v in ("b", "a", "x")]}
            return {"items": [
                {"id": "b", "snippet": {"channelId": "UC1", "channelTitle": "ch", "title": "B",
                                        "publishedAt": "2026-02-01T00:00:00Z"}, "statistics": {"viewCount": "7"}},
                {"id": "a", "snippet": {"channelId": "UC1", "channelTitle": "ch", "title": "A",
                                        "publishedAt": "2026-01-01T00:00:00Z"}, "statistics": {"viewCount": "5"}},
                {"id": "x", "snippet": {"channelId": "OTHER", "channelTitle": "o", "title": "X",
                                        "publishedAt": "2026-01-05T00:00:00Z"}, "statistics": {}}]}
        series, units = bs.fetch_series([{"name": "s", "playlist": "PL1", "channel": "UC1"}], "k", api)
        self.assertEqual((units, calls), (2, ["playlistItems", "videos"]))
        self.assertEqual(series[0]["ids"], ["a", "b"])
        self.assertEqual(series[0]["episodes"][1]["views"], 7)

    def test_merge_into_data_with_series(self):
        with tempfile.TemporaryDirectory() as d:
            for n, o in (("story", []), ("catalog", {"videos": [], "rel": [], "relV": [], "nofeat": ["e3"]}),
                         ("events", []), ("series", self.SERIES)):
                with open(os.path.join(d, n + ".json"), "w", encoding="utf-8") as f:
                    json.dump(o, f)
            self.assertEqual(bs.merge_into_data(d), (3, 0))
            self.assertEqual(bs.merge_into_data(d), (0, 0))

    def test_committed_data_series_and_markers(self):
        def load(n):
            with open(os.path.join(bs.DATA, n), encoding="utf-8") as f:
                return json.load(f)
        story, cat, series = load("story.json"), load("catalog.json"), load("series.json")
        self.assertEqual([(m["date"], m["kind"]) for m in story], sorted((m["date"], m["kind"]) for m in story))
        by = {m["title"]: m for m in story}
        for k in bs.SERIES_MARKERS:
            m = by[k["title"]]
            self.assertEqual((m["date"], m["kind"], m["note"]), (k["date"], k["kind"], k["note"]))
            self.assertEqual([v["id"] for v in m["videos"]], k["ids"])
            for i in k["ids"]:
                self.assertTrue(os.path.isfile(os.path.join(bs.DATA, "thumbs", "story", i + ".jpg")))
        self.assertLessEqual(bs.thumbs_total(os.path.join(bs.DATA, "thumbs", "story")), bs.THUMB_BUDGET)
        s = series[0]
        self.assertEqual((s["name"], s["playlist"], len(s["ids"])), ("나의 연수 아저씨", bs.SERIES[0]["playlist"], 25))
        self.assertEqual(s["ids"], [e["id"] for e in s["episodes"]])
        ok = {v["id"] for v in cat["videos"]} | set(cat["rel"])
        nofeat = set(cat["nofeat"])
        self.assertEqual(len(cat["rel"]), len(cat["relV"]))
        for i in s["ids"]:
            self.assertTrue(i in ok or i in nofeat, i)

    @staticmethod
    def ev(date, title, place, group, vids=(), **kw):
        m = {"date": date, "kind": "stage", "title": title, "note": place + "에서 열린 무대. 둘째 문장.", "place": place,
             "group": group, "source": "namu " + title,
             "videos": [{"id": i, "title": "t" + i, "channel": "c", "published": date, "views": n, "x": 1}
                        for i, n in vids]}
        m.update(kw)
        return m

    def cands(self):
        e = self.ev
        return [e("2026-08-09", "쿠팡플레이 시리즈", "서울월드컵경기장", "big", [("s1", 50), ("s2", 5)]),
                e("2026-05-08", "KCON", "마쿠하리 멧세", "big", [("u1", 9)], uncertain=True, uncertain_why="w"),
                e("2025-05-16", "서강대 대동제", "서강대학교", "univ", [("f1", 10)]),
                e("2025-05-13", "남서울대 대동제", "남서울대학교", "univ"),
                e("2025-06-04", "목포대 축제", "국립목포대학교", "univ", [("f2", 30), ("f3", 20), ("f4", 40)]),
                e("2025-05-28", "임석대동제", "동국대학교 WISE캠퍼스", "univ", [("f5", 1)]),
                e("2025-09-10", "연합축제", "충남대학교 농업생명과학대학 운동장", "univ"),
                e("2025-10-23", "기념식", "동아대학교 승학캠퍼스 뉴턴공원 일대", "univ", [("f2", 30)]),
                e("2026-07-01", "여름 축제", "한양대학교 ERICA 대운동장", "univ", uncertain=True)]

    def test_events_uncertain_skipped_and_stage_shape(self):
        markers, sources, skipped = bs.build_events(self.cands())
        self.assertEqual([m["title"] for m in skipped], ["KCON", "여름 축제"])
        ids = {v["id"] for m in markers for v in m["videos"]}
        self.assertNotIn("u1", ids)
        st = [m for m in markers if m["kind"] == "stage"]
        self.assertEqual(len(st), 1)
        self.assertEqual(set(st[0]), {"date", "kind", "title", "note", "place", "videos"})
        self.assertEqual(st[0]["note"], "서울월드컵경기장에서 열린 무대.")
        self.assertEqual(set(st[0]["videos"][0]), {"id", "title", "channel", "published", "views"})
        self.assertEqual(len(sources), 7)
        self.assertNotIn("KCON", [s["title"] for s in sources])

    def test_festivals_grouped_per_season_all_items(self):
        markers, _, _ = bs.build_events(self.cands())
        fest = [m for m in markers if m["kind"] == "festivals"]
        self.assertEqual([m["title"] for m in fest], ["2025 봄 대학 축제 · 4곳", "2025 가을 대학 축제 · 2곳"])
        spring, fall = fest
        self.assertEqual(spring["date"], "2025-05-13")
        self.assertEqual(spring["note"], "남서울대학교 · 서강대학교 · 동국대학교 WISE캠퍼스 · 국립목포대학교")
        self.assertEqual([i["date"] for i in spring["items"]], ["2025-05-13", "2025-05-16", "2025-05-28", "2025-06-04"])
        self.assertEqual(set(spring["items"][0]), {"date", "place", "title", "videos"})
        self.assertEqual([v["id"] for v in spring["videos"]], ["f4", "f2", "f3"])  # top 3 by views
        self.assertEqual([v["id"] for v in spring["items"][3]["videos"]], ["f2", "f3", "f4"])
        self.assertEqual(fall["note"], "충남대학교 · 동아대학교 승학캠퍼스")
        self.assertEqual(bs.season_of("2026-07-11"), ("2026", "여름"))
        self.assertEqual(bs.season_of("2025-12-02"), ("2025", "겨울"))
        self.assertEqual([(m["date"], m["kind"]) for m in markers], sorted((m["date"], m["kind"]) for m in markers))

    def _data(self, d, t):
        from PIL import Image
        import random
        rnd = random.Random(2)
        os.makedirs(os.path.join(d, "thumbs", "story"))
        story = [mk("2025-01-01", "meme", "a", "n", ["o1"]), mk("2026-12-01", "meme", "b", "n", ["f1"])]
        for n, o in (("story", story), ("story_sources", [{"date": "2025-01-01", "title": "a", "source": "x"}]),
                     ("catalog", {"videos": [], "rel": [], "relV": [], "nofeat": ["f5"]}), ("events", [])):
            with open(os.path.join(d, n + ".json"), "w", encoding="utf-8") as f:
                json.dump(o, f)
        for i in ("s1", "s2", "f1", "f2", "f3", "f4", "f5", "u1"):
            im = Image.new("RGB", (480, 270))
            im.putdata([(rnd.randrange(256),) * 3 for _ in range(480 * 270)])
            im.save(os.path.join(t, i + ".jpg"), "JPEG", quality=30)
        for i in ("o1", "f1"):
            with open(os.path.join(d, "thumbs", "story", i + ".jpg"), "wb") as f:
                f.write(b"x" * 100)

    @staticmethod
    def _read(p):
        with open(p, "rb") as f:
            return f.read()

    def test_apply_events_idempotent_and_rel(self):
        with tempfile.TemporaryDirectory() as d, tempfile.TemporaryDirectory() as t:
            self._data(d, t)
            r1 = bs.apply_events(self.cands(), t, d)
            self.assertEqual((r1["stages"], r1["groups"], r1["festivals"], len(r1["skipped"])), (1, 2, 6, 2))
            self.assertEqual((r1["missing"], r1["trimmed"]), ([], 0))
            self.assertEqual(bs.merge_into_data(d), (7, 0))  # o1 f1 f2 f3 f4 s1 s2; f5 is nofeat
            names = ("story.json", "story_sources.json", "catalog.json")
            snap = {n: self._read(os.path.join(d, n)) for n in names}
            files = sorted(os.listdir(os.path.join(d, "thumbs", "story")))
            self.assertEqual(files, [i + ".jpg" for i in ("f1", "f2", "f3", "f4", "f5", "o1", "s1", "s2")])
            r2 = bs.apply_events(self.cands(), t, d)
            self.assertEqual(bs.merge_into_data(d), (0, 0))
            self.assertEqual(r2["thumbs"], r1["thumbs"])
            for n, b in snap.items():
                self.assertEqual(self._read(os.path.join(d, n)), b, n)
            story = json.loads(snap["story.json"].decode("utf-8"))
            self.assertEqual(len(story), 5)
            self.assertEqual([m["date"] for m in story], sorted(m["date"] for m in story))
            cat = json.loads(snap["catalog.json"].decode("utf-8"))
            self.assertEqual(dict(zip(cat["rel"], cat["relV"]))["f4"], 40)
            self.assertNotIn("f5", cat["rel"])
            self.assertNotIn("u1", cat["rel"])

    def test_apply_events_budget_keeps_top_and_first(self):
        with tempfile.TemporaryDirectory() as d, tempfile.TemporaryDirectory() as t:
            self._data(d, t)
            one = os.path.getsize(os.path.join(t, "s1.jpg"))
            r = bs.apply_events(self.cands(), t, d, budget=200 + one * 5)
            files = sorted(os.listdir(os.path.join(d, "thumbs", "story")))
            # groups' top videos (f4 f2 f3) + stage's first (s1) + other markers' own thumbs (o1 f1)
            self.assertEqual(files, [i + ".jpg" for i in ("f1", "f2", "f3", "f4", "o1", "s1")])
            self.assertEqual(r["trimmed"], 2)
            self.assertLessEqual(r["thumbs"], 200 + one * 5)

    def test_committed_data_events(self):
        def load(n):
            with open(os.path.join(bs.DATA, n), encoding="utf-8") as f:
                return json.load(f)
        story, cat = load("story.json"), load("catalog.json")
        fest = [m for m in story if m["kind"] == "festivals"]
        stages = [m for m in story if m["kind"] == "stage"]
        self.assertEqual(sum(len(m["items"]) for m in fest), 56)
        self.assertEqual(len(stages), 21)
        self.assertTrue(any("쿠팡플레이" in m["title"] for m in stages))
        self.assertFalse(any(m["title"] in ("K-Hi MELAKA", "KCON JAPAN 2026", "KCON LA 2026") for m in stages))
        for m in fest:
            self.assertRegex(m["title"], r"^20\d\d (봄|여름|가을|겨울) 대학 축제 · %d곳$" % len(m["items"]))
            self.assertEqual(m["date"], m["items"][0]["date"])
            self.assertLessEqual(len(m["videos"]), 3)
        ok = {v["id"] for v in cat["videos"]} | set(cat["rel"]) | set(cat["nofeat"])
        for m in fest + stages:
            for v in list(m["videos"]) + [v for it in m.get("items", []) for v in it["videos"]]:
                self.assertIn(v["id"], ok)
        self.assertLessEqual(bs.thumbs_total(os.path.join(bs.DATA, "thumbs", "story")), bs.THUMB_BUDGET)

    def test_thumbs_budget(self):
        from PIL import Image
        import random
        with tempfile.TemporaryDirectory() as d, tempfile.TemporaryDirectory() as o:
            rnd = random.Random(1)
            im = Image.new("RGB", (640, 480))  # 4:3 letterbox-like source
            im.putdata([(rnd.randrange(256), rnd.randrange(256), rnd.randrange(256)) for _ in range(640 * 480)])
            im.save(os.path.join(d, "v1.jpg"))
            total, missing = bs.write_thumbs(["v1", "nope"], d, o)
            self.assertEqual(missing, ["nope"])
            with Image.open(os.path.join(o, "v1.jpg")) as out:
                self.assertEqual(out.size, (480, 270))
            self.assertEqual(total, os.path.getsize(os.path.join(o, "v1.jpg")))
            self.assertLess(total, bs.THUMB_BUDGET)


if __name__ == "__main__":
    unittest.main()
