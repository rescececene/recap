"""Rebuild the landing previews from the example drawing:  py -3 -X utf8 tools/make_previews.py

  ex/preview.jpg  780 x 1120  the top of the example image (its cover page)
  og.jpg          1200 x 630  link preview (og:image): the cover title, sticker and photos

The example is drawn by the real page (예시 보기) in headless Chromium (muted), so the previews always show the current look.
"""
import base64, functools, http.server, io, os, sys, threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript', '.woff2': 'font/woff2'}

    def log_message(self, *a):
        pass


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 256

    def handle_error(self, *a):
        pass


def main():
    from PIL import Image
    from playwright.sync_api import sync_playwright
    Image.MAX_IMAGE_PIXELS = None
    srv = Server(('127.0.0.1', 0), functools.partial(Handler, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--mute-audio'])
        pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg.goto(base)
        pg.wait_for_function('window.__recap && window.__recap.ready')
        pg.evaluate('window.__recap.ready')
        pg.click('#go-example')
        pg.wait_for_selector('#s-result:not([hidden])', timeout=120000)
        pg.wait_for_function('document.getElementById("out").complete && document.getElementById("busy").hidden', timeout=120000)
        b64 = pg.evaluate("""() => { const b = window.__recap.lastParts[0]; let s = '';
          for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); }""")
        b.close()
    srv.shutdown()
    im = Image.open(io.BytesIO(base64.b64decode(b64))).convert('RGB')
    top = im.crop((0, 0, 1000, round(1000 * 1120 / 780)))
    top.resize((780, 1120), Image.LANCZOS).save(os.path.join(ROOT, 'ex', 'preview.jpg'), quality=86, optimize=True, progressive=True)
    # og: the first two pages side by side like an open zine (the cover ends where the paper ground does)
    from PIL import ImageFilter, ImageStat
    # (the left 12 px margin is only ever page ground: nothing on the cover reaches it)
    paper = ImageStat.Stat(im.crop((0, 0, 12, 30))).mean
    cut = next((y for y in range(900, min(im.height, 4000)) if sum(abs(a - b) for a, b in zip(ImageStat.Stat(im.crop((0, y, 12, y + 1))).mean, paper)) > 90), 1600)
    ph = 1310
    pages = [im.crop((0, 0, 1000, ph)), im.crop((0, cut, 1000, cut + ph))]
    og = Image.new('RGB', (1200, 630), (214, 207, 193))
    h = 590
    w = round(1000 * h / ph)
    shadow = Image.new('L', (1200, 630), 0)
    xs = [600 - w - 10, 600 + 10]
    for x in xs:
        shadow.paste(150, (x + 4, 28, x + w + 4, 28 + h))
    shadow = shadow.filter(ImageFilter.GaussianBlur(9))
    og.paste(Image.new('RGB', (1200, 630), (60, 52, 40)), (0, 0), shadow)
    for x, pg_im in zip(xs, pages):
        og.paste(pg_im.resize((w, h), Image.LANCZOS), (x, 20))
    og.save(os.path.join(ROOT, 'og.jpg'), quality=86, optimize=True, progressive=True)
    for p in ('ex/preview.jpg', 'og.jpg'):
        print(p, Image.open(os.path.join(ROOT, p)).size, os.path.getsize(os.path.join(ROOT, p)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
