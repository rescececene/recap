"""Subset the OFL fonts of the recap image into vendor/fonts/*.woff2.

  py -3 -X utf8 tools/build_fonts.py [--src DIR]

Default source folder: the fonts the map drafts used (Desktop\\갤러리분석\\컨갤2호_Ceci\\_보조\\fonts).
Character set: ASCII + Latin-1 + general punctuation + arrows + CJK punctuation + Hangul compatibility jamo
(ㅋㅋ ㄷㄷ ㅇㅈ ...) + the 2,350 KS X 1001 Hangul syllables. Anything else (rare syllables, emoji, Japanese in
video titles) falls back to the device font through the font stacks in src/render/draw.js.

Output (family names are the ones src/render/assets.js registers with FontFace):
  sr-400 / sr-700 / sr-800   Noto Serif KR (variable font instanced at that weight)    -> family 'Sr'
  sr-900                      Noto Serif KR 900, only the glyphs of the fixed headline   -> family 'Sr'
  ds-400                      DM Serif Display Regular (Latin only)                      -> family 'Ds'
  sn-800                      Gothic A1 ExtraBold                                        -> family 'Sn'
"""
import argparse, io, os, sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "vendor", "fonts")
SRC = os.path.join(os.path.expanduser("~"), "Desktop", "갤러리분석", "컨갤2호_Ceci", "_보조", "fonts")

# Big title glyphs drawn at weight 900 (src/render/sections.js header).
HEADLINE_900 = "결산입덕부터"


def ksx1001_hangul():
    out = []
    for hi in range(0xB0, 0xC9):
        for lo in range(0xA1, 0xFF):
            try:
                ch = bytes([hi, lo]).decode("euc-kr")
            except UnicodeDecodeError:
                continue
            if "가" <= ch <= "힣":
                out.append(ord(ch))
    return out


def base_unicodes():
    u = set(range(0x20, 0x7F)) | set(range(0xA0, 0x100))
    u |= set(range(0x2010, 0x2028)) | {0x2030, 0x2032, 0x2033, 0x203B}
    u |= set(range(0x2190, 0x2194)) | {0x2022, 0x2026, 0x2116, 0x2122}
    u |= set(range(0x3000, 0x3019)) | set(range(0x3131, 0x318F))
    u |= set(ksx1001_hangul())
    return sorted(u)


def save_subset(font, unicodes, path):
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.hinting = False
    opts.desubroutinize = True
    opts.layout_features = ["kern", "liga", "clig", "calt", "ccmp", "locl", "mark", "mkmk", "palt", "vert"]
    opts.name_IDs = ["*"]
    opts.name_languages = ["*"]
    opts.notdef_outline = True
    sub = subset.Subsetter(options=opts)
    sub.populate(unicodes=unicodes)
    sub.subset(font)
    font.flavor = "woff2"
    font.save(path)
    return os.path.getsize(path)


ZINE = [  # collage design (docs/superpowers/specs/2026-12-02-zine-redesign.md); sources from github.com/google/fonts ofl/*
    ("bhs.woff2", "BlackHanSans-Regular.ttf"),      # big titles and numbers -> family 'Bhs'
    ("pen.woff2", "NanumPenScript-Regular.ttf"),    # handwritten lines        -> family 'Pen'
    ("dokdo.woff2", "Dokdo-Regular.ttf"),           # marker notes             -> family 'Dokdo'
    ("gowun.woff2", "GowunDodum-Regular.ttf"),      # small captions, titles   -> family 'Gowun'
]


def zine(src):
    lines = open(os.path.join(ROOT, "src", "lines.js"), encoding="utf-8").read()
    uni = sorted(set(base_unicodes()) | {ord(c) for c in lines if ord(c) >= 0x20} | {0xD7, 0x2190, 0x2192, 0x2605, 0x2606})
    total = 0
    for name, file in ZINE:
        size = save_subset(TTFont(os.path.join(src, file)), uni, os.path.join(OUT, name))
        total += size
        print(f"{name:12s} {size / 1024:7.1f} KB  <- {file}", flush=True)
    print(f"total {total / 1024:.0f} KB -> {OUT}")


def main(argv):
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=SRC)
    ap.add_argument("--zine", action="store_true", help="build the collage fonts (bhs/pen/dokdo/gowun) from --src")
    a = ap.parse_args(argv)
    os.makedirs(OUT, exist_ok=True)
    if a.zine:
        return zine(a.src)
    uni = base_unicodes()
    total = 0
    jobs = []
    for w in (400, 700, 800):
        jobs.append((f"sr-{w}.woff2", "NotoSerifKR.ttf", w, uni))
    jobs.append(("sr-900.woff2", "NotoSerifKR.ttf", 900, sorted({ord(c) for c in HEADLINE_900})))
    jobs.append(("ds-400.woff2", "DMSerifDisplay-Regular.ttf", None, uni))
    jobs.append(("sn-800.woff2", "GothicA1-ExtraBold.ttf", None, uni))
    for name, src, weight, unicodes in jobs:
        font = TTFont(os.path.join(a.src, src))
        if weight is not None and "fvar" in font:
            font = instancer.instantiateVariableFont(font, {"wght": weight}, updateFontNames=False)
            buf = io.BytesIO(); font.save(buf); buf.seek(0); font = TTFont(buf)
        size = save_subset(font, unicodes, os.path.join(OUT, name))
        total += size
        print(f"{name:14s} {size / 1024:7.1f} KB  <- {src}" + (f" @{weight}" if weight else ""), flush=True)
    print(f"total {total / 1024:.0f} KB -> {OUT}")


if __name__ == "__main__":
    main(sys.argv[1:])
