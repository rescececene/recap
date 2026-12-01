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
