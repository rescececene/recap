#!/usr/bin/env python3
"""Build data/story.json (+ story_sources.json, thumbs/story/*.jpg) from the research file, then merge into
catalog.json (rel) and events.json (birthdays).

Usage:  py -3 -X utf8 tools/build_story.py [--src PATH] [--thumbs DIR] [--merge-only]

* default source: <main tree>/lab/story/story.json (git-ignored research output) + its thumbs/ folder.
* --merge-only (also called at the end of build_catalog.py, so `--offline` re-runs keep the story data):
  only re-apply the rel / birthday merge using the committed data/story.json.  Idempotent.
"""
import argparse
import json
import os
import re
import sys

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
def merge_rel(cat, story):
    """Story videos count as RESCENE: add to rel (+relV) unless already a catalog video / rel / nofeat."""
    have = {v["id"] for v in cat["videos"]} | set(cat.get("rel", [])) | set(cat.get("nofeat", []))
    views = {v["id"]: v["views"] for m in story for v in m["videos"]}
    pairs = dict(zip(cat.get("rel", []), cat.get("relV", [])))
    added = 0
    for vid in story_ids(story):
        if vid not in have:
            pairs[vid] = int(views[vid])
            added += 1
    rel = sorted(pairs)
    cat["rel"], cat["relV"] = rel, [pairs[v] for v in rel]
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=DEFAULT_SRC)
    ap.add_argument("--thumbs", default=None)
    ap.add_argument("--merge-only", action="store_true")
    a = ap.parse_args()
    if not a.merge_only:
        raw = _load(a.src)
        story, sources = build_story(raw)
        ids = story_ids(story)
        total, missing = write_thumbs(ids, a.thumbs or os.path.join(os.path.dirname(a.src), "thumbs"),
                                      os.path.join(DATA, "thumbs", "story"))
        if total > THUMB_BUDGET:
            sys.exit(f"스토리 썸네일 {total} bytes > 한도 {THUMB_BUDGET}")
        _dump(os.path.join(DATA, "story.json"), story)
        _dump(os.path.join(DATA, "story_sources.json"), sources)
        print(f"마커 {len(raw)} -> {len(story)} (제외 {len(raw) - len(story)}), 영상 {len(ids)}, "
              f"썸네일 {total} bytes, 누락 {missing}")
    res = merge_into_data()
    if res:
        print(f"rel 추가 {res[0]}, 생일 추가 {res[1]}")


if __name__ == "__main__":
    main()
