"""og.jpg (1200x630, the link preview in KakaoTalk / DC): the page cover in landscape, drawn with style.css's own
fonts, inks, torn edges and tape (needs Playwright Chromium and Pillow).  Usage: py -3 -X utf8 tools/make_og.py [out.jpg]"""
import os, re, sys, functools, http.server, threading
from playwright.sync_api import sync_playwright
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'og.jpg')
css = open(os.path.join(ROOT, 'style.css'), encoding='utf8').read()
root_vars = re.search(r':root\{.*?\n\}', css, re.S).group(0)
faces = '\n'.join(re.findall(r'@font-face\{[^}]*\}', css))

HTML = f"""<!doctype html><html><head><meta charset="utf-8"><base href="/"><style>
{faces}
{root_vars}
*{{box-sizing:border-box;margin:0;padding:0}}
html,body{{width:1200px;height:630px;overflow:hidden}}
body{{background:var(--paper) var(--grain);font-family:var(--gw);color:var(--ink);position:relative}}
.ttl{{position:absolute;left:64px;top:52px;font:800 152px/.94 var(--bhs);color:var(--blue);letter-spacing:-.015em}}
.ttl span{{display:block}}
.stk{{position:absolute;display:grid;place-items:center;border-radius:50%;background:var(--yellow);color:var(--ink);font:800 40px/1 var(--bhs);box-shadow:0 0 0 8px var(--paper2),0 12px 18px 6px rgba(50,35,10,.18)}}
.s0{{left:420px;top:44px;width:186px;height:186px;transform:rotate(-10deg)}}
.snap{{position:absolute;filter:var(--shadow)}}
.snap i{{display:block;padding:11px;background:var(--paper2);-webkit-mask:var(--m4);mask:var(--m4)}}
.snap i::before{{content:"";display:block;padding-top:56.25%;background:center/cover no-repeat;filter:sepia(.06) contrast(1.04)}}
.a{{left:690px;top:40px;width:430px;transform:rotate(4deg)}}
.a i::before{{background-image:url(data/thumbs/big/JYUilbw34Z0.jpg)}}
.b{{left:640px;top:318px;width:300px;transform:rotate(-5deg)}}
.b i::before{{background-image:url(data/thumbs/big/WQIerKK8zUQ.jpg)}}
.c{{left:910px;top:330px;width:250px;transform:rotate(3deg)}}
.c i::before{{background-image:url(data/thumbs/big/GJuMbGXXedY.jpg)}}
.tp{{position:absolute;width:120px;height:36px;background:var(--tape);clip-path:polygon(0.8% 0%,5.1% 16.7%,4.6% 33.3%,1.5% 50%,3% 66.7%,2.7% 83.3%,3.9% 100%,95.3% 100%,99.4% 83.3%,99.8% 66.7%,95% 50%,97.4% 33.3%,95.4% 16.7%,100% 0%)}}
.t1{{left:720px;top:30px;transform:rotate(-12deg)}}
.t2{{left:1040px;top:40px;transform:rotate(18deg)}}
.t3{{left:650px;top:310px;transform:rotate(-24deg)}}
.t4{{left:1080px;top:330px;transform:rotate(26deg)}}
.lab{{position:absolute;left:66px;top:540px;padding:13px 22px 11px;border-radius:8px;background:var(--ink);color:var(--paper2);font:800 30px/1 var(--bhs);letter-spacing:.06em;text-shadow:0 2px 0 rgba(0,0,0,.55);box-shadow:0 4px 0 rgba(0,0,0,.28),0 10px 16px rgba(50,35,10,.22);transform:rotate(-2deg)}}
</style></head><body>
<div class="ttl"><span>26년</span><span>너튜브</span><span>결산</span></div>
<div class="stk s0">리센느편</div>
<span class="snap a"><i></i></span><span class="snap b"><i></i></span><span class="snap c"><i></i></span>
<i class="tp t1"></i><i class="tp t2"></i><i class="tp t3"></i><i class="tp t4"></i>
<div class="lab">기록은 서버에 안 올라가요</div>
</body></html>"""


class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *x):
        pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
page = os.path.join(ROOT, '_og.html')  # served from the root so the page's relative font/thumb URLs resolve
png = os.path.join(ROOT, '_og.png')
try:
    with open(page, 'w', encoding='utf8') as fh:
        fh.write(HTML)
    with sync_playwright() as p:
        br = p.chromium.launch(args=['--mute-audio'])
        pg = br.new_page(viewport={'width': 1200, 'height': 630}, device_scale_factor=1)
        pg.goto(f'http://127.0.0.1:{srv.server_address[1]}/_og.html')
        pg.evaluate('document.fonts.ready')
        pg.wait_for_timeout(600)
        pg.screenshot(path=png)
        br.close()
    Image.open(png).convert('RGB').save(OUT, 'JPEG', quality=82, optimize=True, progressive=True)
finally:
    srv.shutdown()
    for f in (page, png):
        if os.path.exists(f):
            os.remove(f)
print(OUT, os.path.getsize(OUT))
