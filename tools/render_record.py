"""Draw a Takeout record through the real page and save every part of both views, plus WebP copies as DC would show them.

  py -3 -X utf8 tools/render_record.py <takeout.zip|watch.html> <out_dir> [--prefix 내결과]

Serves the repo on 127.0.0.1 (free port), opens the page in headless Chromium (muted), picks the file like a visitor,
and writes <prefix>_2026_N.png / <prefix>_입덕부터_N.png (the PNG parts the page saves) and *_webp80.png
(each part re-encoded the way DC does: lossy WebP, quality 80, 4:2:0, decoded back to PNG for viewing).
The record is only read by the page in the browser; nothing is copied into the repo.
"""
import argparse, base64, functools, http.server, io, os, sys, threading, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARTS = """async () => {
  const out = [];
  for (const b of window.__recap.lastParts) {
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    out.push(btoa(s));
  }
  return out;
}"""


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript', '.woff2': 'font/woff2'}

    def log_message(self, *a):
        pass


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 256

    def handle_error(self, *a):
        pass


def save_parts(pg, out, name, webp):
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    paths = []
    for i, b64 in enumerate(pg.evaluate(PARTS)):
        data = base64.b64decode(b64)
        ext = 'png' if data[:4] == b'\x89PNG' else 'jpg'
        p = os.path.join(out, f'{name}_{i + 1}.{ext}')
        with open(p, 'wb') as f:
            f.write(data)
        im = Image.open(io.BytesIO(data))
        line = f'  {os.path.basename(p)}  {im.width}x{im.height}  {len(data) / 1048576:.2f} MiB'
        if webp:
            buf = io.BytesIO()
            im.convert('RGB').save(buf, 'WEBP', quality=80)
            Image.open(io.BytesIO(buf.getvalue())).convert('RGB').save(os.path.join(out, f'{name}_{i + 1}_webp80.png'))
            line += f'  (WebP q80 {len(buf.getvalue()) / 1048576:.2f} MiB)'
        print(line, flush=True)
        paths.append(p)
    return paths


def main(argv):
    ap = argparse.ArgumentParser()
    ap.add_argument('record')
    ap.add_argument('out')
    ap.add_argument('--prefix', default='내결과')
    ap.add_argument('--no-webp', action='store_true')
    ap.add_argument('--engine', default='chromium', choices=['chromium', 'webkit'])
    a = ap.parse_args(argv)
    os.makedirs(a.out, exist_ok=True)
    srv = Server(('127.0.0.1', 0), functools.partial(Handler, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}/'
    from playwright.sync_api import sync_playwright
    t0 = time.time()
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--mute-audio']) if a.engine == 'chromium' else pw.webkit.launch()
        pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(base)
        pg.wait_for_function('window.__recap && window.__recap.ready')
        pg.evaluate('window.__recap.ready')
        pg.set_input_files('#file-in', a.record)
        pg.wait_for_selector('#s-result:not([hidden])', timeout=300000)
        pg.wait_for_function('document.getElementById("out").complete && document.getElementById("busy").hidden', timeout=300000)
        print(f'2026 ({time.time() - t0:.0f}s)')
        save_parts(pg, a.out, f'{a.prefix}_2026', not a.no_webp)
        pg.click('[data-period=all]')
        pg.wait_for_function('window.__recap.lastStats.period === "all" && document.getElementById("busy").hidden', timeout=300000)
        print(f'입덕부터 ({time.time() - t0:.0f}s)')
        save_parts(pg, a.out, f'{a.prefix}_입덕부터', not a.no_webp)
        b.close()
    srv.shutdown()
    if errs:
        print('console errors:', errs[:5])
    return 1 if errs else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
