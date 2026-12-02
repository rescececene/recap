"""One-command visual check of the recap renderer (local, muted, nothing uploaded).

  py -3 -X utf8 tools/zine_check.py [--repo DIR] [--out DIR] [--takeout FILE] [--engines chromium,webkit] [--no-takeout]

Renders (a) a Takeout file (both periods), (b) the built-in example, (c) small synthetic records
from tools/e2e_fixtures.mjs / tests/fixtures/make.mjs; saves every part, a 'DC simulation'
(lossy WebP q80 method 6 -> back to PNG) and side-by-side review sheets (original | webp80, 50% scale,
2000px-tall slices). Prints a summary table. The takeout file is read in place and never copied.
Uses only generic selectors (#file-in, #go-example, button[data-period], window.__recap).
"""
import argparse, base64, functools, http.server, io, os, shutil, subprocess, sys, tempfile, threading, time
from datetime import datetime
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

Image.MAX_IMAGE_PIXELS = None
HERE = Path(__file__).resolve().parent
MAX_H, MAX_B = 16000, int(19.5 * 1024 * 1024)
SLICE = 2000
GET_B64 = """(i) => { const u = window.__recap.lastParts[i]; let s = ''; const CH = 0x8000;
  for (let k = 0; k < u.length; k += CH) s += String.fromCharCode.apply(null, u.subarray(k, k + CH));
  return btoa(s); }"""
SYN_MJS = """
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const repo = process.argv[2], out = process.argv[3];
const U = (p) => pathToFileURL(join(repo, p)).href;
const { loadCatalog } = await import(U('src/catalog.js'));
const { kst, htmlItems, zipOf } = await import(U('tests/fixtures/make.mjs'));
const { readFileSync } = await import('node:fs');
const cat = loadCatalog(JSON.parse(readFileSync(join(repo, 'data/catalog.json'), 'utf8')));
const pool = cat.videos.filter((v) => v.official && v.kind !== 'short').sort((a, b) => b.views - a.views).slice(0, 30);
const PATH = 'Takeout/YouTube 및 YouTube Music/history/';
const mk = (specs) => zipOf({ [PATH + '시청 기록.html']: htmlItems(specs, 'ko') });
const tiny = [0, 1, 2].map((i) => ({ kind: 'watch', id: pool[i].id, title: pool[i].title, ch: 'RESCENE', chId: cat.chans[0], t: kst(2026, 5, 3 + i, 20, i) }));
writeFileSync(join(out, 'tiny.zip'), mk(tiny));
const one = [];
for (let i = 0; i < 15; i++) one.push({ kind: 'watch', id: pool[0].id, title: pool[0].title, ch: 'RESCENE', chId: cat.chans[0], t: kst(2026, 2 + (i % 3), 1 + i, 21, i) });
writeFileSync(join(out, 'onevideo.zip'), mk(one));
console.log('ok');
"""


class Static(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript',
                      '.mjs': 'text/javascript', '.woff2': 'font/woff2', '.webp': 'image/webp', '.json': 'application/json'}

    def log_message(self, *a):
        pass


class Quiet(http.server.ThreadingHTTPServer):
    request_queue_size = 256

    def handle_error(self, request, client_address):
        pass


def sniff(b):
    if b[:8] == b'\x89PNG\r\n\x1a\n':
        return 'png'
    if b[:2] == b'\xff\xd8':
        return 'jpg'
    return 'bin'


def make_synth(repo, d):
    """Best effort: returns {name: path}. Failure just skips the synthetic cases."""
    try:
        f = Path(d) / 'syn.mjs'
        f.write_text(SYN_MJS, encoding='utf-8')
        r = subprocess.run(['node', str(f), str(repo), str(d)], capture_output=True, text=True, timeout=120, encoding='utf-8')
        if r.returncode != 0:
            print('synthetic fixtures skipped:', r.stderr.strip()[:300])
            return {}
        return {'작은기록': Path(d) / 'tiny.zip', '한영상만': Path(d) / 'onevideo.zip'}
    except Exception as e:  # noqa
        print('synthetic fixtures skipped:', e)
        return {}


def dc_sim(data):
    im = Image.open(io.BytesIO(data))
    im.load()
    if im.mode not in ('RGB', 'RGBA'):
        im = im.convert('RGB')
    buf = io.BytesIO()
    try:
        im.save(buf, 'WEBP', quality=80, method=6)
    except Exception:
        # WebP max side is 16383; shrink nothing, note failure
        return None, im
    wb = buf.getvalue()
    back = Image.open(io.BytesIO(wb)).convert('RGB')
    return wb, back


def sheets(orig, back, base, out):
    o = orig.convert('RGB')
    w, h = o.size
    n = 0
    for y in range(0, h, SLICE):
        n += 1
        a = o.crop((0, y, w, min(h, y + SLICE)))
        b = back.crop((0, y, w, min(back.size[1], y + SLICE)))
        sw, sh = max(1, a.size[0] // 2), max(1, a.size[1] // 2)
        a = a.resize((sw, sh), Image.LANCZOS)
        b = b.resize((sw, max(1, b.size[1] // 2)), Image.LANCZOS)
        canvas = Image.new('RGB', (sw * 2 + 12, sh), (128, 128, 128))
        canvas.paste(a, (0, 0))
        canvas.paste(b, (sw + 12, 0))
        canvas.save(out / f'{base}_비교_{n:02d}.jpg', quality=88)
    return n


def run_case(browser_name, br, base_url, tag, how, src, out, rows):
    """how: 'file' (src=path), 'example'. Renders every period the page offers."""
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    page = ctx.new_page()
    errs = []
    page.on('console', lambda m: errs.append(m.text[:160]) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errs.append(str(e)[:160]))
    page.goto(base_url)
    page.wait_for_function('window.__recap && window.__recap.ready')
    page.evaluate('window.__recap.ready')
    t0 = time.time()
    try:
        if how == 'file':
            page.set_input_files('#file-in', str(src))
        else:
            page.click('#go-example')
        page.wait_for_function("""() => (window.__recap.lastParts && window.__recap.lastStats && window.__recap.lastStats.period === '2026')
            || (document.getElementById('file-err') && !document.getElementById('file-err').hidden && document.getElementById('file-err').textContent)""", timeout=900000)
        fe = page.evaluate("() => { const e = document.getElementById('file-err'); return e && !e.hidden ? e.textContent : '' }")
        if fe and not page.evaluate('!!window.__recap.lastParts'):
            raise RuntimeError('page error: ' + fe)
    except Exception as e:
        rows.append(dict(case=tag, period='-', parts=0, info=f'FAIL {type(e).__name__}: {str(e)[:120]}',secs=time.time() - t0, errs=errs))
        ctx.close()
        return
    periods = [('2026', time.time() - t0)]
    harvest(page, tag, '2026', periods[0][1], out, rows, errs, browser_name)
    if page.query_selector('button[data-period="all"]'):
        page.evaluate('window.__prevParts = window.__recap.lastParts')
        t1 = time.time()
        try:
            page.click('button[data-period="all"]')
            page.wait_for_function("window.__recap.lastStats.period === 'all' && window.__recap.lastParts !== window.__prevParts", timeout=900000)
            harvest(page, tag, 'all', time.time() - t1, out, rows, errs, browser_name)
        except Exception as e:
            rows.append(dict(case=tag, period='all', parts=0, info=f'FAIL {type(e).__name__}', secs=time.time() - t1, errs=errs))
    ctx.close()


def harvest(page, tag, period, secs, out, rows, errs, eng):
    n = page.evaluate('window.__recap.lastParts.length')
    infos = []
    for i in range(n):
        data = base64.b64decode(page.evaluate(GET_B64, i))
        kind = sniff(data)
        base = f'{tag}_{period}_{i + 1}' + ('' if eng == 'chromium' else f'_{eng}')
        (out / f'{base}.{kind}').write_bytes(data)
        im = Image.open(io.BytesIO(data))
        w, h = im.size
        wb, back = dc_sim(data)
        if wb is not None:
            back.save(out / f'{base}_webp80.png')
        sheets(im, back, base, out)
        infos.append(dict(w=w, h=h, bytes=len(data), fmt=kind, wbytes=len(wb) if wb else None,
                          ok=(h <= MAX_H and len(data) <= MAX_B)))
    rows.append(dict(case=tag, period=period, parts=n, infos=infos, secs=secs, errs=list(errs)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--repo', default=str(HERE.parent))
    ap.add_argument('--out', default=None)
    ap.add_argument('--takeout', default=r'C:\Users\kbs\recap-web\private\watch.html')
    ap.add_argument('--engines', default='chromium')
    ap.add_argument('--no-takeout', action='store_true')
    a = ap.parse_args()
    repo = Path(a.repo).resolve()
    out = Path(a.out) if a.out else Path(r'C:\Users\kbs\Desktop\리센느결산_콜라주') / f'검사_{datetime.now():%H%M}'
    out.mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix='zine_'))
    cases = []
    if not a.no_takeout and Path(a.takeout).exists():
        cases.append(('내기록', 'file', a.takeout))
    elif not a.no_takeout:
        print('takeout file not found, skipped:', a.takeout)
    cases.append(('예시', 'example', None))
    for name, p in make_synth(repo, tmp).items():
        cases.append((name, 'file', p))

    srv = Quiet(('127.0.0.1', 0), functools.partial(Static, directory=str(repo)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{srv.server_address[1]}/'
    rows = []
    with sync_playwright() as p:
        for eng in [e.strip() for e in a.engines.split(',') if e.strip()]:
            kw = {'args': ['--mute-audio']} if eng == 'chromium' else {}
            br = getattr(p, eng).launch(**kw)
            for tag, how, src in cases:
                print(f'[{eng}] {tag} ...', flush=True)
                run_case(eng, br, url, tag, how, src, out, rows)
            br.close()
    srv.shutdown()
    shutil.rmtree(tmp, ignore_errors=True)

    print(f'\nout: {out}\n')
    print(f'{"case":<8}{"period":<7}{"part":<5}{"size":<12}{"bytes":>11}  {"fmt":<4}{"webp80":>11}  h<=16000  b<=19.5MiB  sec   console errors')
    bad = False
    for r in rows:
        if not r.get('infos'):
            print(f'{r["case"]:<8}{r["period"]:<7}{r["info"]}  {r["secs"]:.1f}s  errors={r["errs"][:3]}')
            bad = True
            continue
        for i, x in enumerate(r['infos']):
            hok = 'OK' if x['h'] <= MAX_H else 'NO'
            bok = 'OK' if x['bytes'] <= MAX_B else 'NO'
            bad |= (hok == 'NO' or bok == 'NO')
            last = i == 0
            print(f'{r["case"]:<8}{r["period"]:<7}{i + 1}/{r["parts"]:<3}{x["w"]}x{x["h"]:<7}{x["bytes"]:>11,}  {x["fmt"]:<4}{(x["wbytes"] or 0):>11,}  {hok:<9} {bok:<10} '
                  f'{(f"{r["secs"]:.1f}" if last else ""):<5} {(len(r["errs"]) if last else "")}')
        if r['errs']:
            print('   errors:', r['errs'][:3])
    print('\nLIMIT EXCEEDED' if bad else '\nall within limits')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
