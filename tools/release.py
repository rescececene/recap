"""Stamps ?v=<VERSION> on every relative module/script/style specifier.  Usage: py -3 -X utf8 tools/release.py [VERSION]
Default VERSION = today's YYYYMMDD + next letter (a, b, ...).  Idempotent."""
import datetime, glob, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXT = r'\.(?:m?js|css)'
# JS: static import/export-from, bare import 'x', dynamic import('x'), new Worker('x') -- relative specifiers only
JS_RE = re.compile(r"""(\b(?:from|import|Worker)\s*\(?\s*)(['"])(\.{1,2}/[^'"?#]*?""" + EXT + r""")(?:\?v=[^'"]*)?\2""")
# HTML: src/href attributes pointing at relative .js/.css
HTML_RE = re.compile(r"""(\b(?:src|href)\s*=\s*)(['"])(?!https?:|//|/)([^'"?#]*?""" + EXT + r""")(?:\?v=[^'"]*)?\2""")
VER_RE = re.compile(r"(const VERSION = )(['\"])[^'\"]*\2")


def stamp_js(text, v):
    text = JS_RE.sub(lambda m: f"{m.group(1)}{m.group(2)}{m.group(3)}?v={v}{m.group(2)}", text)
    return VER_RE.sub(lambda m: f"{m.group(1)}{m.group(2)}{v}{m.group(2)}", text)


def stamp_html(text, v):
    text = HTML_RE.sub(lambda m: f"{m.group(1)}{m.group(2)}{m.group(3)}?v={v}{m.group(2)}", text)
    return JS_RE.sub(lambda m: f"{m.group(1)}{m.group(2)}{m.group(3)}?v={v}{m.group(2)}", text)


def targets(root):
    files = [os.path.join(root, 'app.js'), os.path.join(root, 'index.html')]
    files += glob.glob(os.path.join(root, 'src', '**', '*.js'), recursive=True)
    return [f for f in files if os.path.exists(f)]


def next_version(root, today=None):
    day = (today or datetime.date.today()).strftime('%Y%m%d')
    cur = ''
    app = os.path.join(root, 'app.js')
    if os.path.exists(app):
        with open(app, encoding='utf8') as fh:
            m = VER_RE.search(fh.read())
        cur = m.group(0).split(m.group(2))[1] if m else ''
    if cur.startswith(day) and len(cur) == len(day) + 1 and cur[-1].isalpha() and cur[-1] != 'z':
        return day + chr(ord(cur[-1]) + 1)
    return day + 'a'


def release(root, v):
    changed = []
    for f in targets(root):
        with open(f, encoding='utf8', newline='') as fh:
            old = fh.read()
        new = (stamp_html if f.endswith('.html') else stamp_js)(old, v)
        if new != old:
            with open(f, 'w', encoding='utf8', newline='') as fh:
                fh.write(new)
            changed.append(os.path.relpath(f, root))
    return changed


if __name__ == '__main__':
    ver = sys.argv[1] if len(sys.argv) > 1 else next_version(ROOT)
    print('version', ver)
    for c in release(ROOT, ver):
        print('  stamped', c)
