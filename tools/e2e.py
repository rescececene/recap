"""End-to-end phone test (Chromium + WebKit, 390x844, DPR 2, muted).

  py -3 -X utf8 tools/e2e.py [--url URL] [--engines chromium,webkit] [--only 1,5,10] [--big N]

With no --url the repo is served from a throw-away static server on a free port (port 0).
Fixtures are generated into a temp dir by tools/e2e_fixtures.mjs and are never committed.
Any failing check makes the run exit non-zero.
Nothing here touches private/ or reads any API key.
"""
import argparse, functools, http.server, os, re, shutil, subprocess, sys, tempfile, threading, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))

# exact copy from app.js ERR
ERR = {
    'NOT_TAKEOUT': '유튜브 기록 파일이 아니에요. 테이크아웃에서 받은 zip을 그대로 넣어 주세요.',
    'NO_WATCH': "검색 기록만 들어 있어요. '시청 기록'이 든 파일이나 zip 전체를 넣어 주세요.",
    'OTHER': '파일을 읽다가 멈췄어요. 다시 한 번 넣어 주세요.',
    'DATA': '페이지 데이터를 못 불러왔어요. 새로고침해 주세요.',
}
MAX_BYTES = 20447232
VIEW = {'width': 390, 'height': 844}
KAKAO_UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
            '(KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.4.0')

JPEG_H = """(b) => { let i = 2; while (i + 9 < b.length) { if (b[i] !== 0xFF) { i++; continue; } const m = b[i + 1];
  if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return [(b[i + 5] << 8) | b[i + 6], (b[i + 7] << 8) | b[i + 8]];
  i += 2 + ((b[i + 2] << 8) | b[i + 3]); } return null; }"""
SHOW = 'window.__recap.lastBytes'


class Static(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript'}

    def end_headers(self):
        self.send_header('Cache-Control', 'max-age=600')  # like Pages: so a page already open can still load its worker offline
        super().end_headers()

    def log_message(self, *a):
        pass


class Quiet(http.server.ThreadingHTTPServer):
    request_queue_size = 256  # the page opens hundreds of files at once; the default backlog of 5 refuses connections (ERR_CONNECTION_REFUSED)

    def handle_error(self, request, client_address):
        pass  # browsers abort image/worker downloads; not interesting


def serve():
    srv = Quiet(('127.0.0.1', 0), functools.partial(Static, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f'http://127.0.0.1:{srv.server_address[1]}/'


class Ctx:
    """One page with console/request logs."""
    def __init__(self, browser, base, **kw):
        self.base = base
        self.ctx = browser.new_context(viewport=VIEW, device_scale_factor=2, **kw)
        self.errors, self.reqs = [], []
        self.pg = self.ctx.new_page()
        self.pg.on('console', lambda m: self.errors.append(m.text) if m.type == 'error' else None)
        self.pg.on('pageerror', lambda e: self.errors.append(f'pageerror: {e}'))
        self.ctx.on('request', lambda r: self.reqs.append((r.method, r.url)))

    def open(self):
        self.pg.goto(self.base)
        self.pg.wait_for_function('window.__recap && window.__recap.ready')
        self.pg.evaluate('window.__recap.ready')
        return self.pg

    def result(self, path, timeout=60000):
        pg = self.pg
        pg.set_input_files('#file-in', path)
        pg.wait_for_selector('#s-result:not([hidden])', timeout=timeout)
        pg.wait_for_function('document.getElementById("out").complete && document.getElementById("out").naturalWidth > 0 && document.getElementById("busy").hidden', timeout=timeout)
        return pg

    def close(self):
        try:
            self.ctx.close()
        except Exception:
            pass


def jpeg_dims(pg):
    return pg.evaluate(f'({JPEG_H})({SHOW})')


MAX_PART = 16000  # DC re-encodes to WebP (max side 16,383); taller parts get shrunk
PARTS_DIMS = """async () => {
  const out = [];
  for (const b of window.__recap.lastParts) {
    const kind = b[0] === 0x89 && b[1] === 0x50 ? 'png' : (b[0] === 0xFF && b[1] === 0xD8 ? 'jpeg' : '?');
    const bm = await createImageBitmap(new Blob([b]));
    out.push([kind, bm.width, bm.height, b.length]);
    if (bm.close) bm.close();
  }
  return out;
}"""


def parts_dims(pg):
    """[(kind, width, height, bytes)] for every saved part, decoded by the browser itself."""
    return [tuple(x) for x in pg.evaluate(PARTS_DIMS)]


# ---- checks: each takes (browser, base, fx, name) and raises AssertionError on failure -------------------
def c1_intro(br, base, fx, eng):
    c = Ctx(br, base)
    try:
        pg = c.open()
        assert pg.is_visible('#s-home'), 'intro screen not visible'
        assert pg.is_visible('#go-guide'), 'start button not visible'
        pg.click('#go-guide'); assert pg.is_visible('#s-guide')
        pg.click('#go-file'); assert pg.is_visible('#s-file')
        assert not c.errors, f'console errors: {c.errors}'
    finally:
        c.close()


def c2_image(br, base, fx, eng):
    c = Ctx(br, base)
    try:
        c.open(); pg = c.result(fx['ok'])
        w = pg.evaluate('document.getElementById("out").naturalWidth')
        assert w == 1000, f'img natural width {w}'
        for kind, pw, ph, n in parts_dims(pg):
            assert kind == 'png', f'part is {kind}, expected png'
            assert pw == 1000 and 0 < ph <= MAX_PART, f'part {pw}x{ph}'
            assert 0 < n <= MAX_BYTES, f'bytes {n}'
        assert not c.errors, c.errors
    finally:
        c.close()


def c3_toggle(br, base, fx, eng):
    c = Ctx(br, base)
    try:
        c.open(); pg = c.result(fx['ok'])
        per = lambda: pg.evaluate('window.__recap.lastStats.period')
        assert per() == '2026', f'initial period {per()}'
        pg.click('[data-period=all]')
        pg.wait_for_function('window.__recap.lastStats.period === "all" && document.getElementById("busy").hidden', timeout=60000)
        pg.click('[data-period="2026"]')
        pg.wait_for_function('window.__recap.lastStats.period === "2026" && document.getElementById("busy").hidden', timeout=60000)
        pg.click('[data-period=all]')
        pg.wait_for_function('window.__recap.lastStats.period === "all" && document.getElementById("busy").hidden', timeout=60000)
        assert not c.errors, c.errors
    finally:
        c.close()


def prime(c):
    """Visit every screen once (example run) so lazy images/fonts/code are loaded before the file is picked."""
    pg = c.pg
    pg.click('#go-guide'); pg.click('#go-file')
    pg.evaluate('window.__recap.ready')
    pg.goto(c.base); pg.evaluate('window.__recap.ready')
    pg.click('#go-example')
    pg.wait_for_selector('#s-result:not([hidden])', timeout=60000)
    pg.wait_for_function('document.getElementById("out").complete && document.getElementById("busy").hidden')
    pg.wait_for_timeout(1500)
    pg.click('#again')
    pg.wait_for_function('window.__recap.workerReady === true', timeout=30000)
    pg.wait_for_timeout(1500)  # let the file screen's own background settle too


def _zero_after_pick(c, fx):
    mark = len(c.reqs)
    c.result(fx['ok'])
    after = [r for r in c.reqs[mark:] if not r[1].startswith(('blob:', 'data:'))]
    assert not after, f'requests after file pick: {after[:10]}'


def c4_no_upload(br, base, fx, eng):
    """After a file is chosen the page makes NO network request at all (blob:/data: only).
    (a) fresh unprimed page, (b) page that already visited every screen."""
    c = Ctx(br, base)
    try:
        c.open()
        c.pg.wait_for_function('window.__recap.workerReady === true && window.__recap.bgDone === true', timeout=30000)
        c.pg.wait_for_load_state('networkidle')
        try:
            _zero_after_pick(c, fx)
        except AssertionError as e:
            raise AssertionError(f'(a) unprimed: {e}')
    finally:
        c.close()
    c = Ctx(br, base)
    try:
        c.open(); prime(c)
        try:
            _zero_after_pick(c, fx)
        except AssertionError as e:
            raise AssertionError(f'(b) primed: {e}')
    finally:
        c.close()


def c13_worker_requests_visible(br, base, fx, eng):
    """Probe: a dedicated worker's fetch must show up in the context-level request listener, or check 4 would be blind."""
    c = Ctx(br, base)
    try:
        c.pg.route('**/e2e_probe.js', lambda r: r.fulfill(content_type='text/javascript', body="fetch('/e2e_probe_from_worker').catch(() => {});"))
        c.pg.goto(base)
        c.pg.evaluate("new Worker('/e2e_probe.js')")
        for _ in range(50):
            if any('e2e_probe_from_worker' in r[1] for r in c.reqs):
                break
            c.pg.wait_for_timeout(200)  # pumps Playwright events (time.sleep would not)
        assert any('e2e_probe_from_worker' in r[1] for r in c.reqs), 'context request listener does not see worker fetches'
    finally:
        c.close()


def c5_offline(br, base, fx, eng):
    c = Ctx(br, base)
    try:
        c.open()
        c.pg.wait_for_function('window.__recap.workerReady === true', timeout=30000)  # reader code fully loaded, as for a user who waits a moment
        c.ctx.set_offline(True)
        c.result(fx['ok'])
        assert c.pg.evaluate('window.__recap.lastBytes.length') > 0
    finally:
        c.close()


def c6_errors(br, base, fx, eng):
    c = Ctx(br, base)
    try:
        pg = c.open()
        for key, f in (('NOT_TAKEOUT', fx['not_takeout']), ('NO_WATCH', fx['no_watch'])):
            pg.set_input_files('#file-in', f)
            pg.wait_for_selector('#file-err:not([hidden])', timeout=30000)
            got = pg.inner_text('#file-err').strip()
            assert got == ERR[key], f'{key}: got {got!r}'
            assert pg.is_visible('#s-file'), f'{key}: not back on file screen'
    finally:
        c.close()


def long_example(base_url):
    """data/example.json with every title/name stretched, to stress text wrapping in the drawing."""
    import json, urllib.request
    with urllib.request.urlopen(base_url + 'data/example.json', timeout=20) as r:
        d = json.loads(r.read().decode('utf8'))
    long = '아주아주 길고 긴 영상 제목이 들어간 경우를 시험하기 위해 일부러 길게 늘린 리센느 영상 제목 ' * 2

    def walk(o):
        if isinstance(o, dict):
            for k, v in o.items():
                if k in ('title', 'name', 'ch', 'channel') and isinstance(v, str):
                    o[k] = long.strip()
                else:
                    walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)
    walk(d)
    return json.dumps(d, ensure_ascii=False)


def c7_tall(br, base, fx, eng):
    body = long_example(base)
    c = Ctx(br, base)
    try:
        c.pg.route('**/data/example.json*', lambda r: r.fulfill(status=200, content_type='application/json', body=body))
        pg = c.open()
        pg.click('#go-example')
        pg.wait_for_selector('#s-result:not([hidden])', timeout=120000)
        pg.wait_for_function('document.getElementById("out").complete && document.getElementById("out").naturalWidth > 0', timeout=120000)
        dims = parts_dims(pg)  # decodes every part in the page
        assert len(dims) >= 2, f'expected the tall image in parts, got {len(dims)}'
        total = sum(ph for _, _, ph, _ in dims)
        assert total >= 18000, f'total height {total} < 18000'
        for kind, pw, ph, n in dims:
            assert pw == 1000, f'part width {pw}'
            assert ph <= MAX_PART, f'part height {ph} > {MAX_PART} (DC would shrink it)'
            assert n <= MAX_BYTES, f'part bytes {n}'
    finally:
        c.close()


def c8_big(br, base, fx, eng):
    c = Ctx(br, base)
    try:
        c.open()
        t = time.time()
        c.result(fx['big'], timeout=150000)
        dt = time.time() - t
        n = c.pg.evaluate('window.__recap.lastStats.ytCount')
        print(f'      (300k zip: {dt:.1f}s, ytCount {n})')
        assert dt < 90, f'took {dt:.1f}s (limit 90s)'
    finally:
        c.close()


def c9_download(br, base, fx, eng):
    if eng != 'chromium':
        raise Skip('Chromium only')
    c = Ctx(br, base, accept_downloads=True)
    try:
        c.open(); pg = c.result(fx['ok'])
        with pg.expect_download() as d:
            pg.click('#save')
        name = d.value.suggested_filename
        assert re.match(r'^리센느결산_\d{4}(_\d+)?\.(png|jpg)$', name), f'filename {name!r}'
    finally:
        c.close()


BREAK_RENDER = "export function buildSections() { throw new Error('forced render failure (e2e)'); }\n"


def c10_render_fail(br, base, fx, eng):
    c = Ctx(br, base)
    try:
        hits = []
        def brk(r):
            hits.append(r.request.url)
            r.fulfill(status=200, content_type='text/javascript', body=BREAK_RENDER)
        c.pg.route('**/src/render/sections.js*', brk)
        pg = c.open()
        assert hits, 'route did not catch src/render/sections.js'
        # file path
        pg.click('#go-guide'); pg.click('#go-file')
        pg.set_input_files('#file-in', fx['ok'])
        pg.wait_for_selector('#file-err:not([hidden])', timeout=60000)
        got = pg.inner_text('#file-err').strip()
        assert got == ERR['OTHER'], f'file path: got {got!r}'
        assert pg.is_visible('#s-file') and not pg.is_visible('#s-result')
        # example path (used to show the data-error copy)
        pg.goto(base); pg.evaluate('window.__recap.ready')
        pg.click('#go-example')
        pg.wait_for_selector('#file-err:not([hidden])', timeout=30000)
        got = pg.inner_text('#file-err').strip()
        assert got != ERR['DATA'], 'example render failure shows the data-error copy'
        assert got == ERR['OTHER'], f'example path: got {got!r}'
        assert pg.is_visible('#s-file')
    finally:
        c.close()


def c11_cancel(br, base, fx, eng):
    c = Ctx(br, base)
    try:
        c.open()
        pg = c.pg
        pg.set_input_files('#file-in', fx['big'])
        pg.wait_for_selector('#s-work:not([hidden])', timeout=30000)
        pg.wait_for_function('document.getElementById("work-pct").textContent !== "0"', timeout=30000)  # reading really started
        assert not pg.is_visible('#s-result'), 'big file finished before cancel'
        pg.click('#cancel')
        pg.wait_for_selector('#s-file:not([hidden])', timeout=5000)
        assert not pg.is_visible('#s-work'), 'work screen still visible'
        # a leaked worker would keep posting progress / finally 'done': watch the screens for a while
        pg.wait_for_function('window.__recap.workerReady === true', timeout=30000)  # a fresh spare worker is armed
        pg.wait_for_timeout(3000)
        assert pg.is_visible('#s-file') and not pg.is_visible('#s-result') and not pg.is_visible('#s-work'), 'screen changed after cancel (worker still alive?)'
        assert pg.evaluate('window.__recap.lastBytes') is None, 'a result was produced after cancel'
        pg.set_input_files('#file-in', fx['ok'])
        pg.wait_for_selector('#s-result:not([hidden])', timeout=60000)
    finally:
        c.close()


def c14_retry_offline(br, base, fx, eng):
    """Wrong file -> airplane mode -> right file still works (the worker was kept/re-armed)."""
    c = Ctx(br, base)
    try:
        pg = c.open()
        pg.set_input_files('#file-in', fx['not_takeout'])
        pg.wait_for_selector('#file-err:not([hidden])', timeout=30000)
        pg.wait_for_function('window.__recap.workerReady === true', timeout=30000)
        c.ctx.set_offline(True)
        c.result(fx['ok'])
        assert pg.evaluate('window.__recap.lastBytes.length') > 0
    finally:
        c.close()


def c12_inapp(br, base, fx, eng):
    k = Ctx(br, base, user_agent=KAKAO_UA)
    try:
        pg = k.open()
        assert pg.is_visible('#inapp'), 'banner hidden with a KakaoTalk UA'
        assert pg.locator('#inapp a[href^="kakaotalk://"]').count() == 1, 'no kakaotalk open-external link'
    finally:
        k.close()
    n = Ctx(br, base)
    try:
        pg = n.open()
        assert not pg.is_visible('#inapp'), 'banner visible with a normal UA'
    finally:
        n.close()


def c15_pick_early(br, base, fx, eng):
    """Picking a file while the shared page data is still downloading: the work screen shows at once (with the download step),
    a second pick replaces the first, and only one reader worker is ever started."""
    c = Ctx(br, base)
    try:
        held, hits = [], []
        # one of the shared drawing files (a thumbnail sprite sheet; the map panels are not downloaded any more)
        c.pg.route('**/data/thumbs/s0.webp*', lambda r: held.append(r))
        c.pg.route('**/src/worker.js*', lambda r: (hits.append(1), r.continue_()))
        pg = c.pg
        pg.goto(base)
        pg.wait_for_selector('#s-home')
        pg.wait_for_timeout(800)
        assert held, 'sprite sheet request was not held (the page data cannot be pending)'
        pg.set_input_files('#file-in', fx['ok'])
        pg.wait_for_selector('#s-work:not([hidden])', timeout=5000)
        step = pg.inner_text('#work-step')
        assert '그림 자료' in step, f'work step while the data is pending: {step!r}'
        assert not pg.is_visible('#s-result') and not pg.is_visible('#file-err')
        pg.set_input_files('#file-in', fx['ok'])  # a second pick while waiting
        pg.wait_for_timeout(300)
        for r in held:
            r.continue_()
        pg.wait_for_selector('#s-result:not([hidden])', timeout=90000)
        pg.wait_for_function('document.getElementById("out").complete && document.getElementById("out").naturalWidth > 0 && document.getElementById("busy").hidden', timeout=60000)
        assert len(hits) == 1, f'reader worker requested {len(hits)} times (a second run started?)'
        assert not c.errors, c.errors
    finally:
        c.close()


def c16_cancel_keeps_worker(br, base, fx, eng):
    """그만두기 keeps the loaded reader worker: going offline right after, the next file still works and worker.js was fetched once."""
    c = Ctx(br, base)
    try:
        hits = []
        c.pg.route('**/src/worker.js*', lambda r: (hits.append(1), r.continue_()))
        pg = c.open()
        pg.wait_for_function('window.__recap.workerReady === true', timeout=30000)
        pg.set_input_files('#file-in', fx['big'])
        pg.wait_for_selector('#s-work:not([hidden])', timeout=30000)
        pg.wait_for_function('document.getElementById("work-pct").textContent !== "0"', timeout=30000)
        pg.click('#cancel')
        pg.wait_for_selector('#s-file:not([hidden])', timeout=5000)
        pg.wait_for_function('window.__recap.workerReady === true', timeout=30000)
        c.ctx.set_offline(True)
        c.result(fx['ok'])
        assert len(hits) == 1, f'reader worker requested {len(hits)} times (cancel threw the loaded worker away)'
    finally:
        c.close()


SHARE_MOCK = """
navigator.canShare = (d) => !!(d && d.files && d.files.length);
navigator.share = async (d) => { window.__shared = d.files.map((f) => [f.name, f.type, f.size]); };
"""


def c17_phone_save_shares(br, base, fx, eng):
    """On a touch phone that can share files, [그림 저장] opens the share sheet with every part (iPhone: 이미지 저장 -> Photos), no download."""
    c = Ctx(br, base, is_mobile=True, has_touch=True, accept_downloads=True)
    try:
        c.pg.add_init_script(SHARE_MOCK)
        c.open(); pg = c.result(fx['ok'])
        n = len(pg.evaluate('window.__recap.lastParts'))
        downloads = []
        pg.on('download', lambda d: downloads.append(d))
        pg.click('#save')
        pg.wait_for_function('window.__shared', timeout=10000)
        got = pg.evaluate('window.__shared')
        assert len(got) == n and n >= 1, f'shared {len(got)} files, parts {n}'
        assert all(re.match(r'^리센느결산_\d{4}(_\d+)?\.(png|jpg)$', f[0]) for f in got), got
        pg.wait_for_timeout(1200)
        assert not downloads, 'a download started although the share sheet took the save'
        assert not pg.is_hidden('#share'), 'the share button disappeared'
    finally:
        c.close()


class Skip(Exception):
    pass


# (id, name, fn, needs renderer, only-engines)
CHECKS = [
    (1, 'intro renders, no console errors', c1_intro, False),
    (2, 'zip -> img width 1000, bytes <= 20447232', c2_image, True),
    (3, 'toggle 2026 <-> all', c3_toggle, False),
    (4, 'zero network requests after file pick', c4_no_upload, False),
    (5, 'offline after load still produces result', c5_offline, False),
    (6, 'NOT_TAKEOUT / NO_WATCH copy', c6_errors, False),
    (7, 'max-sections tall image >= 18000 px, decodes', c7_tall, True),
    (8, '300k-item zip < 90 s', c8_big, True),
    (9, 'download filename', c9_download, True),
    (10, 'forced render failure shows render-failure copy', c10_render_fail, False),
    (11, 'cancel during reading returns to start', c11_cancel, False),
    (12, 'in-app browser banner (KakaoTalk UA)', c12_inapp, False),
    (13, 'probe: context listener sees worker fetches', c13_worker_requests_visible, False),
    (14, 'wrong file -> offline -> right file works', c14_retry_offline, False),
    (15, 'pick before the page data is ready: work screen at once, one run', c15_pick_early, True),
    (16, 'cancel keeps the reader worker (offline next file works)', c16_cancel_keeps_worker, True),
    (17, 'phone with share files: [그림 저장] opens the share sheet', c17_phone_save_shares, True),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url')
    ap.add_argument('--engines', default='chromium,webkit')
    ap.add_argument('--only', default='')
    ap.add_argument('--big', type=int, default=300000)
    a = ap.parse_args()
    only = {int(x) for x in a.only.split(',') if x}

    tmp = tempfile.mkdtemp(prefix='recap_e2e_')
    srv = None
    try:
        r = subprocess.run(['node', '--max-old-space-size=4096', os.path.join(ROOT, 'tools', 'e2e_fixtures.mjs'), tmp, str(a.big)],
                           capture_output=True, text=True, encoding='utf8', cwd=ROOT)
        if r.returncode:
            print(r.stderr); return 2
        fx = {'ok': os.path.join(tmp, 'ok.zip'), 'big': os.path.join(tmp, 'big.zip'),
              'not_takeout': os.path.join(tmp, 'not_takeout.json'), 'no_watch': os.path.join(tmp, 'no_watch.json')}
        if a.url:
            base = a.url if a.url.endswith('/') else a.url + '/'
        else:
            srv, base = serve()
        print('testing', base)

        results = {}
        with sync_playwright() as p:
            for eng in a.engines.split(','):
                kw = {'args': ['--mute-audio']} if eng == 'chromium' else {}
                br = getattr(p, eng).launch(**kw)
                print(f'== {eng} {br.version}')
                for n, name, fn, needs_r in CHECKS:
                    if only and n not in only:
                        continue
                    t = time.time()
                    try:
                        fn(br, base, fx, eng)
                        st, why = 'PASS', ''
                    except Skip as s:
                        st, why = 'SKIP', str(s)
                    except Exception as e:
                        st = 'FAIL'
                        why = (str(e).splitlines() or [type(e).__name__])[0][:300]
                    results[(eng, n)] = (st, why)
                    print(f'  [{n:>2}] {st:<20} {name} ({time.time() - t:.1f}s){"  -- " + why if why else ""}', flush=True)
                br.close()

        print('\nsummary')
        hard = [(k, v) for k, v in results.items() if v[0] == 'FAIL']
        print(f'  {sum(v[0] == "PASS" for v in results.values())} pass, '
              f'{sum(v[0] == "FAIL" for v in results.values())} fail, {sum(v[0] == "SKIP" for v in results.values())} skip')
        return 1 if hard else 0
    finally:
        if srv:
            srv.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    sys.exit(main())
