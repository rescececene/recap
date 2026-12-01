import datetime as dt
import os
import sqlite3
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_catalog as bc

ROBOTS = """User-agent: *
Disallow: /youtubei/
Disallow: /results
Disallow: /feeds/
Disallow: /api/
Allow: /
"""


class T(unittest.TestCase):
    def test_kind_short_from_playlist(self):
        v = {"title": "RESCENE 「X」 M/V", "d": 30}
        self.assertEqual(bc.classify(v, shorts_ids={"a"}, vid="a", live=None), "short")
        self.assertEqual(bc.classify({"title": "hi #Shorts", "d": 40}, set(), "b", None, fallback=True), "short")
        self.assertEqual(bc.classify({"title": "hi #Shorts", "d": 400}, set(), "b", None, fallback=True), "video")

    def test_kind_live_vs_premiere(self):
        self.assertTrue(bc.parse_is_live_content('x"isLiveContent":true,y') is True)
        self.assertIs(bc.parse_is_live_content('…"isLiveContent":false…'), False)
        self.assertIsNone(bc.parse_is_live_content('<html></html>'))
        v = {"title": "라이브", "d": 3000}
        self.assertEqual(bc.classify(v, set(), "a", True), "live")
        self.assertEqual(bc.classify(v, set(), "a", False), "premiere")

    def test_mv_regex(self):
        c = lambda t, d=200: bc.classify({"title": t, "d": d}, set(), "z", None)
        self.assertEqual(c("RESCENE 「X」 M/V"), "mv")
        self.assertEqual(c("MV 비하인드"), "video")  # ruling I: behind-the-scenes is not an mv
        self.assertEqual(c("뮤직비디오 공개"), "mv")
        self.assertEqual(c("그냥 영상"), "video")
        self.assertEqual(bc.classify({"title": "M/V #shorts", "d": 20}, {"z"}, "z", None), "short")
        self.assertEqual(bc.classify({"title": "M/V live", "d": 20}, set(), "z", True), "live")

    def test_pack_schema(self):
        p = bc.pack("2026-12-01T22:00:00+09:00", "UCx", [], {"w": 128, "h": 72, "cols": 20, "per": 400, "files": []}, [], [])
        self.assertEqual(list(p), ["v", "built", "channelId", "topicIds", "sprite", "videos", "comebacks"])

    def test_robots_gate(self):
        g = bc.RobotsGate(ROBOTS)
        self.assertTrue(g.allowed("/watch?v=x"))
        self.assertFalse(g.allowed("/youtubei/v1/next"))
        self.assertFalse(g.allowed("/results?search_query=a"))
        self.assertFalse(g.allowed("/feeds/videos.xml"))

    def test_mask(self):
        self.assertNotIn("SECRET", bc.mask("https://x/y?part=a&key=SECRET&id=1"))

    def test_duration(self):
        self.assertEqual(bc.iso_dur("PT3M35S"), 215)
        self.assertEqual(bc.iso_dur("PT1H2M3S"), 3723)
        self.assertEqual(bc.iso_dur("P0D"), 0)

    def test_not_mv(self):
        c = lambda t: bc.classify({"title": t, "d": 100}, set(), "z", None)
        self.assertEqual(c("RESCENE 'UhUh' Official MV"), "mv")
        for t in ["'UhUh' MV Teaser #1", "'X' MV 티저", "'X' MV Reaction😮", "[BASE NOTES] 'X' MV 비하인드",
                  "'X' MV Behind", "'X' MV (Performance ver.)", "'X' MV Making", "'X' MV Dance Practice"]:
            self.assertEqual(c(t), "video", t)

    def test_premiere_when_started(self):
        mk = lambda i, t, k, ls: {"id": i, "t": t, "d": 100, "k": k, "ls": ls}
        vs = [mk("a", "'X' Official MV Teaser", "video", 5), mk("b", "'X' Official MV", "mv", 5),
              mk("c", "live talk", "live", 5), mk("d", "plain", "video", 0), mk("e", "'X' MV Reaction", "premiere", 5)]
        bc.reclassify(vs)
        self.assertEqual([v["k"] for v in vs], ["premiere", "mv", "live", "video", "premiere"])
        self.assertEqual(bc.classify({"title": "t #2", "d": 20}, set(), "z", None, started=True), "premiere")
        self.assertEqual(bc.classify({"title": "'X' MV", "d": 20}, set(), "z", None, started=True), "mv")

    def test_debut_prerelease_release_comeback(self):
        D = lambda y, m, d: int(dt.datetime(y, m, d, 12, tzinfo=bc.KST).timestamp())
        vids = [{"id": "yo", "k": "mv", "p": D(2024, 2, 29), "c": 0, "t": "'YoYo' MV"},
                {"id": "uh", "k": "mv", "p": D(2024, 3, 26), "c": 0, "t": "'UhUh' MV"},
                {"id": "tz", "k": "video", "p": D(2024, 3, 22), "c": 0, "t": "'UhUh' MV Teaser #1"},
                {"id": "la", "k": "mv", "p": D(2024, 8, 27), "c": 0, "t": "'LOVE ATTACK' Official MV"},
                {"id": "jp", "k": "mv", "p": D(2026, 1, 21), "c": 0, "t": "'ピンボール (Pinball)' MV"},
                {"id": "fan", "k": "mv", "p": D(2024, 9, 1), "c": 1, "t": "fan M/V"}]
        ev = bc.build_events(vids, "2024-01-01T00:00:00Z")
        by = {}
        for e in ev:
            by.setdefault(e["kind"], []).append(e)
        self.assertEqual(by["debut"][0]["date"], "2024-03-26")
        self.assertEqual(by["debut"][0]["id"], "uh")
        self.assertEqual([e["id"] for e in by["prerelease"]], ["yo"])
        self.assertEqual([e["id"] for e in by["release"]], ["jp"])
        self.assertEqual([e["id"] for e in by["comeback"]], ["la"])
        self.assertEqual([c["id"] for c in bc.comeback_candidates(vids)], ["la"])
        self.assertEqual(by["milestone"][0]["date"], "2026-12-20")

    def test_events(self):
        vids = [{"id": "a", "k": "mv", "p": 1711411200, "c": 0, "t": "A M/V"},
                {"id": "b", "k": "mv", "p": 1711411300, "c": 0, "t": "B M/V"},
                {"id": "c", "k": "mv", "p": 1720000000, "c": 0, "t": "C M/V"},
                {"id": "d", "k": "mv", "p": 1, "c": 1, "t": "fan"}]
        ev = bc.build_events(vids, "2024-01-01T00:00:00Z")
        kinds = [e["kind"] for e in ev]
        self.assertEqual(kinds.count("debut"), 1)
        self.assertEqual(kinds.count("comeback"), 1)  # debut-date MVs are not comebacks
        self.assertEqual(kinds.count("channel"), 1)
        self.assertEqual(kinds.count("milestone"), 1)
        self.assertTrue(all(e["confirmed"] is False for e in ev))
        m = [e for e in ev if e["kind"] == "milestone"][0]
        d = [e for e in ev if e["kind"] == "debut"][0]
        self.assertEqual(d["date"], "2024-03-26")
        self.assertEqual(m["date"], "2026-12-20")

    def test_tracker_extract(self):
        with tempfile.TemporaryDirectory() as td:
            path = os.path.join(td, "t.db")
            c = sqlite3.connect(path)
            c.execute("create table videos(id text, channel_id text, title text, description text, tags text, views integer)")
            c.execute("create table judge1(vid text, data text)")
            c.execute("create table reviews(vid text, state text)")
            rows = [("rel", "CH1", '{"about_rescene":true,"suspicious":false}'),
                    ("unrel", "CH2", '{"about_rescene":false,"suspicious":false}'),
                    ("relsus", "CH1", '{"about_rescene":true,"suspicious":true}'),
                    ("posted", "CH3", '{"about_rescene":false,"suspicious":false}')]
            for vid, ch, d in rows:
                c.execute("insert into videos values(?,?,?,?,?,?)", (vid, ch, "RESCENE " + vid, "", "", 7))
                c.execute("insert into judge1 values(?,?)", (vid, d))
            c.execute("insert into reviews values('posted','posted')")
            c.execute("insert into reviews values('rel','new')")
            # fan channel: 10 videos, 9 related -> qualifies; 10 with 8 -> no; 9 all related -> no
            for i in range(10):
                c.execute("insert into videos values(?,?,?,?,?,?)", (f"f{i}", "FAN", "리센느", "", "", 0))
                c.execute("insert into judge1 values(?,?)", (f"f{i}", '{"about_rescene":%s}' % ("true" if i < 9 else "false")))
                c.execute("insert into videos values(?,?,?,?,?,?)", (f"g{i}", "NOT", "리센느", "", "", 0))
                c.execute("insert into judge1 values(?,?)", (f"g{i}", '{"about_rescene":%s}' % ("true" if i < 8 else "false")))
            for i in range(9):
                c.execute("insert into videos values(?,?,?,?,?,?)", (f"h{i}", "SMALL", "리센느", "", "", 0))
                c.execute("insert into judge1 values(?,?)", (f"h{i}", '{"about_rescene":true}'))
            c.commit()
            c.close()
            r = bc.extract_tracker(path, exclude=set())
            base = {"rel", "relsus"}
            self.assertEqual(set(r["rel"]) & {"rel", "unrel", "relsus", "posted"}, base | set())
            self.assertEqual(len([x for x in r["rel"] if x in ("rel", "unrel", "relsus")]), 2)
            self.assertEqual(set(r["nofeat"]), {"relsus", "posted"})
            self.assertEqual(r["fanCh"], ["FAN"])
            r2 = bc.extract_tracker(path, exclude={"rel"})
            self.assertNotIn("rel", r2["rel"])
            self.assertTrue(os.path.exists(path))


class T3(unittest.TestCase):
    def test_relV_and_mention_filter(self):
        with tempfile.TemporaryDirectory() as td:
            path = os.path.join(td, "t.db")
            c = sqlite3.connect(path)
            c.execute("create table videos(id text, channel_id text, title text, description text, tags text, views integer)")
            c.execute("create table judge1(vid text, data text)")
            c.execute("create table reviews(vid text, state text)")
            rows = [("t1", "제목 RESCENE 직캠", "", "", 100),
                    ("t2", "x", "메이 가 나옴", "", 5),
                    ("t3", "x", "", "#리센느,기타", None),
                    ("t4", "올데프 쇼츠", "", "", 999),      # AI false positive: no mention
                    ("t5", "메이크업 튜토리얼", "", "", 1),   # 메이크 is not 메이
                    ("t6", "Liv in Seoul vlog", "", "", 3)]
            for vid, t, d, tg, v in rows:
                c.execute("insert into videos values(?,?,?,?,?,?)", (vid, "C", t, d, tg, v))
                c.execute("insert into judge1 values(?,?)", (vid, '{"about_rescene":true}'))
            c.commit(); c.close()
            r = bc.extract_tracker(path, set())
            self.assertEqual(r["rel"], ["t1", "t2", "t3", "t6"])
            self.assertEqual(r["relV"], [100, 5, 0, 3])
            self.assertEqual(len(r["rel"]), len(r["relV"]))


class T2(unittest.TestCase):
    def test_tracker_four_videos(self):
        with tempfile.TemporaryDirectory() as td:
            path = os.path.join(td, "t.db")
            c = sqlite3.connect(path)
            c.execute("create table videos(id text, channel_id text, title text, description text, tags text, views integer)")
            c.execute("create table judge1(vid text, data text)")
            c.execute("create table reviews(vid text, state text)")
            for vid, ab, sus in [("a", 1, 0), ("b", 0, 0), ("c", 1, 1), ("d", 1, 0)]:
                c.execute("insert into videos values(?,?,?,?,?,?)", (vid, "C" + vid, "리센느 " + vid, "", "", 0))
                c.execute("insert into judge1 values(?,?)",
                          (vid, '{"about_rescene":%s,"suspicious":%s}' % ("true" if ab else "false", "true" if sus else "false")))
            c.execute("insert into reviews values('d','posted')")
            c.commit(); c.close()
            r = bc.extract_tracker(path, set())
            self.assertEqual(len(r["rel"]), 3)  # a, c, d related
            self.assertEqual(len(r["nofeat"]), 2)  # c, d
            self.assertEqual(r["fanCh"], [])


class TTopics(unittest.TestCase):
    def test_merge_topics(self):
        self.assertEqual(bc.merge_topics([], ["UCa"]), ["UCa"])
        self.assertEqual(bc.merge_topics(["UCa"], ["UCb", "UCa"]), ["UCa", "UCb"])
        self.assertEqual(bc.merge_topics(["UCa"], []), ["UCa"])

    def test_offline_main_keeps_old_and_adds_new_topic(self):
        import contextlib, io, json
        with tempfile.TemporaryDirectory() as d:
            os.makedirs(os.path.join(d, "thumbs"))
            old = {"v": 1, "built": "2026-01-01T00:00:00+09:00", "channelId": bc.OFFICIAL, "topicIds": ["UCold"],
                   "chans": [bc.OFFICIAL, "UCfan"], "videos": [], "comebacks": [],
                   "sprite": {"w": 128, "h": 72, "cols": 20, "per": 400, "files": []}}
            with open(os.path.join(d, "catalog.json"), "w", encoding="utf-8") as f:
                json.dump(old, f)
            with open(os.path.join(d, "events.json"), "w", encoding="utf-8") as f:
                json.dump([{"date": "2024-01-01", "kind": "channel", "title": "x", "id": "", "confirmed": True}], f)
            saved = (bc.DATA, bc.newest_tracker_db, sys.argv)
            try:
                bc.DATA, bc.newest_tracker_db = d, (lambda: None)
                sys.argv = ["build_catalog.py", "--offline", "--topic", "UCnew", "--topic", "UCold"]
                with contextlib.redirect_stdout(io.StringIO()):
                    bc.main()
            finally:
                bc.DATA, bc.newest_tracker_db, sys.argv = saved
            with open(os.path.join(d, "catalog.json"), encoding="utf-8") as f:
                out = json.load(f)
            self.assertEqual(out["topicIds"], ["UCold", "UCnew"])
            self.assertEqual(out["chans"], [bc.OFFICIAL, "UCfan"])

    def test_offline_main_keeps_an_existing_comebacks_json(self):
        """Final review T2: the user-confirmed data/comebacks.json must survive --offline (it used to be deleted)."""
        import contextlib, io, json
        with tempfile.TemporaryDirectory() as d:
            os.makedirs(os.path.join(d, "thumbs"))
            old = {"v": 1, "built": "2026-01-01T00:00:00+09:00", "channelId": bc.OFFICIAL, "topicIds": [],
                   "chans": [bc.OFFICIAL, "UCfan"], "videos": [], "comebacks": [],
                   "sprite": {"w": 128, "h": 72, "cols": 20, "per": 400, "files": []}}
            confirmed = [{"id": "CONFIRMED01", "t": 1700000000000, "confirmed": True}]
            cpath = os.path.join(d, "comebacks.json")
            for name, body in (("catalog.json", old), ("comebacks.json", confirmed),
                               ("events.json", [{"date": "2024-01-01", "kind": "channel", "title": "x", "id": "", "confirmed": True}])):
                with open(os.path.join(d, name), "w", encoding="utf-8") as f:
                    json.dump(body, f)
            before = open(cpath, "rb").read()
            saved = (bc.DATA, bc.newest_tracker_db, sys.argv)
            try:
                bc.DATA, bc.newest_tracker_db = d, (lambda: None)
                sys.argv = ["build_catalog.py", "--offline"]
                with contextlib.redirect_stdout(io.StringIO()):
                    bc.main()
            finally:
                bc.DATA, bc.newest_tracker_db, sys.argv = saved
            self.assertTrue(os.path.exists(cpath), "comebacks.json was deleted")
            self.assertEqual(open(cpath, "rb").read(), before, "comebacks.json was rewritten")
            with open(os.path.join(d, "catalog.json"), encoding="utf-8") as f:
                out = json.load(f)
            self.assertEqual(len(out["comebacks"]), 1)


if __name__ == "__main__":
    unittest.main()

