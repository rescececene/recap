"""Smoke check at 390x844. Usage: py -3 -X utf8 tools/smoke.py <fixture.zip> <out_dir>  (server on :8780 must be running)"""
import sys, os, tempfile
from playwright.sync_api import sync_playwright
ZIP, OUT = sys.argv[1], sys.argv[2].rstrip('/\\') + '/'
bad = os.path.join(tempfile.gettempdir(), 'bad_recap.json')
open(bad, 'w').write('{"a":1}')
errs = []; reqs = []
with sync_playwright() as p:
    b = p.chromium.launch(args=['--mute-audio'])
    pg = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2).new_page()
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('request', lambda r: reqs.append(r.url) if not r.url.startswith('http://127.0.0.1:8780') and not r.url.startswith('blob:') and not r.url.startswith('data:') else None)
    pg.goto('http://127.0.0.1:8780/')
    pg.wait_for_function('window.__recap.ready')
    pg.screenshot(path=OUT + '1_첫화면.png')
    pg.click('#go-guide'); pg.screenshot(path=OUT + '2_받는법.png', full_page=True)
    pg.click('#go-file')
    pg.set_input_files('#file-in', bad)
    pg.wait_for_selector('#file-err:not([hidden])'); print('err copy:', pg.inner_text('#file-err'))
    pg.screenshot(path=OUT + '3_파일넣기.png')
    pg.set_input_files('#file-in', ZIP)
    pg.wait_for_selector('#s-result:not([hidden])', timeout=60000)
    pg.wait_for_function('document.getElementById("out").complete && document.getElementById("busy").hidden')
    st = pg.evaluate('window.__recap.lastStats')
    print('entryEra', st['entryEra'], 'resceneCount', st['resceneCount'], 'todo', st['todo']['total'])
    assert st['entryEra']['key'] != 'predebut'
    pg.screenshot(path=OUT + '5_결과.png', full_page=True)
    pg.click('[data-period=all]'); pg.wait_for_function('window.__recap.lastStats.period==="all" && document.getElementById("busy").hidden')
    assert pg.locator('#hide-others').count() == 0
    pg.click('#todo-more'); print('todo rows', pg.locator('#todo-list li').count())
    print('href', pg.get_attribute('#todo-list li a', 'href'))
    pg.screenshot(path=OUT + '5b_결과_전체.png', full_page=True)
    pg.goto('http://127.0.0.1:8780/'); pg.click('#go-guide'); pg.click('#go-file')
    pg.evaluate('document.getElementById("s-file").hidden=true;document.getElementById("s-work").hidden=false;document.getElementById("bar-i").style.width="64%";document.getElementById("work-pct").textContent="64";document.getElementById("work-eta").textContent="남은 시간 약 15초"')
    pg.screenshot(path=OUT + '4_만드는중.png')
    pg.goto('http://127.0.0.1:8780/'); pg.wait_for_function('window.__recap.ready'); pg.click('#go-example')
    pg.wait_for_selector('#s-result:not([hidden])', timeout=30000); print('example ok')
    b.close()
print('errors', errs); print('external requests', reqs)
