"""Render a test fixture of the recap image in headless Chromium (muted) and save the JPEG.

  py -3 -X utf8 tools/render_fixture.py [--fixture full|little|y2026|zero] [--out PATH] [--peek DIR]

Default out: Desktop\\리센느결산_시안4\\런타임_첫그림.jpg . --peek writes 390px-wide slices for a phone-size look.
Serves the repo root on a free local port; the page only loads the site's own files.
"""
import argparse, base64, functools, http.server, json, os, socket, sys, threading, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_OUT = os.path.join(os.path.expanduser("~"), "Desktop", "리센느결산_시안4", "런타임_첫그림.jpg")


class Quiet(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript", ".woff2": "font/woff2"}

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def main(argv):
    ap = argparse.ArgumentParser()
    ap.add_argument("--fixture", default="full")
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--peek", default=None)
    ap.add_argument("--hide-others", action="store_true")
    a = ap.parse_args(argv)
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    from playwright.sync_api import sync_playwright
    t0 = time.time()
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=["--mute-audio"])
        pg = b.new_page(viewport={"width": 1000, "height": 800})
        errs = []
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append(str(e)))
        url = f"http://127.0.0.1:{port}/tools/render_fixture.html?fixture={a.fixture}" + ("&hideOthers=1" if a.hide_others else "")
        pg.goto(url)
        pg.wait_for_function("window.__done !== undefined", timeout=300000)
        res = pg.evaluate("window.__done")
        b.close()
    srv.shutdown()
    if res.get("error"):
        print("오류:", res["error"])
        return 1
    data = base64.b64decode(res.pop("b64"))
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    with open(a.out, "wb") as f:
        f.write(data)
    print(json.dumps({k: v for k, v in res.items() if k != "sections"}, ensure_ascii=False))
    print("구역:", ", ".join(f"{k} {h}" for k, h in res["sections"]))
    if errs:
        print("콘솔 오류:", errs[:5])
    print(f"저장 {a.out} ({len(data) / 1e6:.2f} MB, {time.time() - t0:.0f}초)")
    if a.peek:
        from PIL import Image
        Image.MAX_IMAGE_PIXELS = None
        im = Image.open(a.out)
        os.makedirs(a.peek, exist_ok=True)
        for i, y in enumerate(range(0, im.height, 2600)):
            part = im.crop((0, y, 1000, min(im.height, y + 2600)))
            part.resize((390, round(part.height * 0.39)), Image.LANCZOS).save(os.path.join(a.peek, f"peek_{i:02d}.jpg"), quality=85)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
