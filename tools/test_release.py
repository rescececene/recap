import datetime, os, sys, tempfile, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import release as R


class T(unittest.TestCase):
    def test_static_dynamic_worker(self):
        s = ("import { a } from './x.js?v=1';\nimport '../y.js';\nexport * from './z.js';\n"
             "const m = await import('./d.js');\nnew Worker('./src/worker.js', { type: 'module' });\n"
             "import fs from 'node:fs';\nfetch('./data/a.json');\nimport { q } from '../../vendor/fflate.js';\n")
        out = R.stamp_js(s, '9')
        for want in ["from './x.js?v=9'", "import '../y.js?v=9'", "from './z.js?v=9'", "import('./d.js?v=9')",
                     "Worker('./src/worker.js?v=9'", "from '../../vendor/fflate.js?v=9'"]:
            self.assertIn(want, out)
        self.assertIn("'node:fs'", out)
        self.assertIn("'./data/a.json'", out)  # not a module

    def test_const_version(self):
        self.assertIn("const VERSION = '9';", R.stamp_js("const VERSION = '1';", '9'))

    def test_html(self):
        h = '<link rel="stylesheet" href="style.css"><script type="module" src="app.js?v=1"></script><img src="og.jpg"><script src="https://x/a.js"></script>'
        out = R.stamp_html(h, '9')
        self.assertIn('href="style.css?v=9"', out)
        self.assertIn('src="app.js?v=9"', out)
        self.assertIn('src="og.jpg"', out)
        self.assertIn('src="https://x/a.js"', out)

    def test_css(self):
        c = '@font-face{src:url("vendor/f.woff2") format("woff2")}a{background:url(img/a.webp?v=1)}b{background:url(data:image/png;base64,xx)}c{background:url(https://x/a.png)}'
        out = R.stamp_css(c, '9')
        self.assertIn('url("vendor/f.woff2?v=9")', out)
        self.assertIn('url(img/a.webp?v=9)', out)
        self.assertIn('url(data:image/png;base64,xx)', out)
        self.assertIn('url(https://x/a.png)', out)
        self.assertEqual(out, R.stamp_css(out, '9'))

    def test_idempotent(self):
        s = "import { a } from './x.js';\nnew Worker('./w.js');"
        once = R.stamp_js(s, '9')
        self.assertEqual(once, R.stamp_js(once, '9'))
        self.assertEqual(R.stamp_js(once, '10').count('?v='), 2)

    def test_release_and_version(self):
        with tempfile.TemporaryDirectory() as d:
            os.makedirs(os.path.join(d, 'src'))
            open(os.path.join(d, 'app.js'), 'w', encoding='utf8').write("const VERSION = '1';\nimport './src/a.js';\n")
            open(os.path.join(d, 'src', 'a.js'), 'w', encoding='utf8').write("import './b.js';\n")
            open(os.path.join(d, 'index.html'), 'w', encoding='utf8').write('<script type="module" src="app.js"></script>')
            day = datetime.date(2026, 12, 2)
            v = R.next_version(d, day)
            self.assertEqual(v, '20261202a')
            self.assertEqual(sorted(R.release(d, v)), ['app.js', 'index.html', os.path.join('src', 'a.js')])
            self.assertEqual(R.release(d, v), [])
            self.assertEqual(R.next_version(d, day), '20261202b')


if __name__ == '__main__':
    unittest.main()
