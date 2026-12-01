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
