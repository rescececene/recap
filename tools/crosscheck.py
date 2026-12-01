"""Independent Python recount of the recap numbers from a real Takeout zip (no JS code reused).
   py -3 -X utf8 tools/crosscheck.py <zip> [--stats private/real_stats.json]
Compares resceneCount, top3 counts, dawn.count and streak.days with the JS values that tools/real_check.mjs saved."""
import html, json, re, sys, zipfile
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KST = timezone(timedelta(hours=9))
cat = json.loads((ROOT / 'data' / 'catalog.json').read_text('utf-8'))
IDS = {v['id'] for v in cat['videos']}
REL = set(cat.get('rel', []))
CH = set(cat.get('chans', [])) | set(cat.get('fanCh', []))
NOFEAT = set(cat.get('nofeat', []))
RS = re.compile(r'rescene|리센느', re.I)
CLUES = re.compile(r'안원잘부|거제야호|백화요란|러브\s?어택|love\s?attack|리마인|까엉이|리센느빵|프리티걸', re.I)
KO = re.compile(r'(?<![가-힣])(원이|리브|미나미|메이|제나)(?=$|[^가-힣]|(?:이랑|랑|이가|가|의|는|은|를|을|와|과|도|만|한테|에게|님|씨)(?:$|[^가-힣]))')
EN = re.compile(r'\b(WONI|Woni|LIV|MINAMI|Minami|MAY|ZENA|Zena)\b', re.A)
EN2KO = {'WONI': '원이', 'Woni': '원이', 'LIV': '리브', 'MINAMI': '미나미', 'Minami': '미나미', 'MAY': '메이', 'ZENA': '제나', 'Zena': '제나'}
DATE = re.compile(r'(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(오전|오후)\s*(\d{1,2}):(\d{2}):(\d{2})')


def members(title):
    f = {m.group(1) for m in KO.finditer(title)} | {EN2KO[m.group(1)] for m in EN.finditer(title)}
    return f


def is_rescene(w):
    if w['id'] in IDS or w['id'] in REL or w['chId'] in CH:
        return True
    if RS.search(w['title']) or RS.search(w['ch']):
        return True
    m = members(w['title'])
    return len(m) >= 2 or (len(m) == 1 and CLUES.search(w['title']) is not None)


def read(path):
    z = zipfile.ZipFile(path)
    name = next(n for n in z.namelist() if n.endswith('.html') and 'youtube' in n.lower())
    s = z.read(name).decode('utf-8')
    out, seen = [], set()
    for cell in s.split('<div class="outer-cell')[1:]:
        mh = re.search(r'header-cell[^"]*"><p[^>]*>(.*?)<', cell, re.S)
        music = bool(mh and 'Music' in mh.group(1))
        main = re.search(r'content-cell[^"]*body-1">(.*?)</div>', cell, re.S)
        if not main:
            continue
        main = main.group(1)
        wm = re.search(r'<a href="https?://(?:www|music)\.youtube\.com/watch\?v=([\w-]{11})[^"]*">(.*?)</a>', main)
        dm = DATE.search(main)
        if not wm or not dm or 'Google 광고' in cell:
            continue
        y, mo, d, ap, h, mi, sec = dm.groups()
        h = int(h) % 12 + (12 if ap == '오후' else 0)
        t = datetime(int(y), int(mo), int(d), h, int(mi), int(sec), tzinfo=KST)
        title = html.unescape(re.sub('<[^>]+>', '', wm.group(2)))
        if re.match(r'https?://', title):
            title = ''
        cm = re.search(r'<a href="https?://www\.youtube\.com/channel/([\w-]+)">(.*?)</a>', main[wm.end():])
        key = (t, wm.group(1))
        if key in seen:
            continue
        seen.add(key)
        out.append(dict(id=wm.group(1), t=t, title=title, music=music,
                        chId=cm.group(1) if cm else None, ch=html.unescape(cm.group(2)) if cm else ''))
    return out


def compute(ws, year):
    yt = [w for w in ws if not w['music']]
    # Ruling R: channels with >=3 strict RESCENE watches and strict/total >= 0.5 also count single-member titles
    st = {}
    for w in yt:
        k = w['chId'] or w['ch'] or None
        if k:
            e = st.setdefault(k, [0, 0])
            e[1] += 1
            e[0] += is_rescene(w)
    user = {k for k, (s, t) in st.items() if s >= 3 and s / t >= 0.5}

    def month_free(title):  # Ruling S: MAY next to a number or after OF/IN is the month
        t = re.sub(r'\bMAY(?=\s*\d)', ' ', title)
        t = re.sub(r'(\d\s*)MAY\b', r'\1 ', t)
        return re.sub(r'(\b(?:of|in)\s+)MAY\b', r'\1 ', t, flags=re.I)

    def counts(w):
        return is_rescene(w) or ((w['chId'] or w['ch'] or None) in user and len(members(month_free(w['title']))) == 1)
    R = [w for w in yt if counts(w) and (year is None or w['t'].year == year)]
    g = Counter(w['id'] for w in R if w['id'] not in NOFEAT)
    top3 = [c for _, c in sorted(g.items(), key=lambda kv: (-kv[1], kv[0]))[:3]]
    dawn = sum(1 for w in R if w['t'].hour < 5)
    days = sorted({w['t'].date().toordinal() for w in R})
    best = run = 0
    for i, d in enumerate(days):
        run = run + 1 if i and d == days[i - 1] + 1 else 1
        best = max(best, run)
    return dict(resceneCount=len(R), top3=top3, dawn=dawn, streak=best)


if __name__ == '__main__':
    zp = sys.argv[1]
    sp = ROOT / 'private' / 'real_stats.json'
    ws = read(zp)
    js = json.loads(sp.read_text('utf-8'))['stats']
    ok = True
    for period, year in (('2026', 2026), ('all', None)):
        py = compute(ws, year)
        s = js[period]
        jv = dict(resceneCount=s['resceneCount'], top3=[x['count'] for x in s['top3']],
                  dawn=(s['dawn'] or {}).get('count', 0), streak=(s['streak'] or {}).get('days', 0))
        print(f'-- {period}  (python watches parsed: {len(ws)})')
        for k in py:
            same = py[k] == jv[k]
            ok &= same
            print(f'  {k:13} js={jv[k]!s:18} py={py[k]!s:18} {"OK" if same else "MISMATCH"}')
    print('CROSSCHECK', 'EQUAL' if ok else 'DIFFERENT')
    sys.exit(0 if ok else 1)
