"""Builds img/bg_*.webp (map crops) and vendor/fonts/ui/NotoSansKR-subset.woff2.
Usage: py -3 -X utf8 tools/make_ui_assets.py   (needs Pillow, fontTools, brotli; run after editing index.html/app.js text)"""
import os
from PIL import Image
from fontTools import subset

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAP = r'C:/Users/kbs/Desktop/리센느결산_시안4/R2B_v4_실제지도.jpg'
FONT = r'C:/Users/kbs/recap-web/lab/drafts/fonts/NotoSansKR.ttf'


def crops():
    os.makedirs(os.path.join(ROOT, 'img'), exist_ok=True)
    im = Image.open(MAP)
    for name, box, w in [('bg_hero', (100, 10600, 900, 11640), 720), ('bg_geoje', (0, 7890, 1000, 9130), 720),
                         ('bg_osaka', (0, 13400, 440, 13950), 440), ('bg_seoul', (0, 4530, 1000, 5560), 720)]:
        x = im.crop(box)
        x = x.resize((w, x.height * w // x.width), Image.LANCZOS)
        p = os.path.join(ROOT, 'img', name + '.webp')
        x.save(p, 'WEBP', quality=70, method=6)
        print(name, os.path.getsize(p))


def font():
    chars = {chr(i) for i in range(0x20, 0x7f)}
    for hi in range(0xB0, 0xC9):  # KS X 1001 Hangul (2350 syllables)
        for lo in range(0xA1, 0xFF):
            try:
                chars.add(bytes([hi, lo]).decode('euc-kr'))
            except UnicodeDecodeError:
                pass
    chars |= set('·—–…‘’“”→←↑↓×※○●▶‹›')
    for f in ['index.html', 'app.js']:
        with open(os.path.join(ROOT, f), encoding='utf8') as fh:
            chars |= set(fh.read())
    opts = subset.Options()
    opts.flavor = 'woff2'; opts.layout_features = ['kern', 'locl']; opts.notdef_outline = True
    f = subset.load_font(FONT, opts)
    s = subset.Subsetter(opts); s.populate(text=''.join(chars)); s.subset(f)
    out = os.path.join(ROOT, 'vendor', 'fonts', 'ui', 'NotoSansKR-subset.woff2')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subset.save_font(f, out, opts)
    print('font', len(chars), os.path.getsize(out))


if __name__ == '__main__':
    crops(); font()
