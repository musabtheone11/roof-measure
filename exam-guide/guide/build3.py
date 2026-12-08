import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import re, sys, html, glob
import markdown, pypdf
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else ROOT + '/out/guide.pdf'
SRC = sorted(glob.glob(ROOT + '/guide/p[0-9].md'))
TODAY = 'Dec 8, 2026'
PASS = os.path.join(ROOT, 'out', '_pass.pdf')
os.makedirs(os.path.dirname(PASS), exist_ok=True)

COLORS = {0: '#1f3a5f', 1: '#2f5d8a', 2: '#9a4a1f', 3: '#7a5a2a', 4: '#a0392f', 5: '#3f5f6f',
          6: '#2f6b4f', 7: '#3f7a3a', 8: '#1f6f6a', 9: '#6a5a1f', 10: '#5a4a8a', 11: '#4a3f7a',
          12: '#2f6b78', 13: '#2a5a8a', 14: '#8a2f2f', 15: '#7a2a4a', 16: '#5a5a5a', 17: '#444444'}

SVG = """<figure class="fig"><svg viewBox="0 0 285 150" xmlns="http://www.w3.org/2000/svg" font-family="Fira Sans" font-size="13">
<polygon points="20,120 220,120 220,20" fill="#e9f0f7" stroke="#2f5d8a" stroke-width="2"/>
<rect x="210" y="110" width="10" height="10" fill="none" stroke="#2f5d8a"/>
<text x="120" y="137" text-anchor="middle" fill="#111">run = 12 in</text>
<text x="227" y="68" fill="#111">rise</text><text x="227" y="82" fill="#111">= 6 in</text>
<text x="108" y="50" text-anchor="middle" fill="#9a2f2f" font-weight="600" transform="rotate(-26.6 108 50)">rafter = 13.42 in</text>
<text x="70" y="114" fill="#2f5d8a">6:12</text>
</svg><figcaption>Slope factor = rafter ÷ run = 13.42 ÷ 12 = <b>1.118</b>. Every foot of flat run becomes 1.118 ft of roof.</figcaption></figure>"""

BOX_LABEL = {'hvhz': 'HVHZ only', 'trap': 'Trap', 'safety': 'OSHA', 'note': 'Note'}



MM_PAT = re.compile(r"\b(min(imum)?|max(imum)?|at least|at most|no more than|not exceed|smallest|largest|highest|lowest|steepest|thinnest|thickest|farthest|closest)\b", re.I)


def _mm_sections():
    txt = open(ROOT + '/guide/minmax.md', encoding='utf-8').read()
    out = {}
    for part in re.split(r'(?m)^@@ ', txt)[1:]:
        n, _, rows = part.partition('\n')
        out[int(n)] = rows.strip()
    return out


def minmax_md(n):
    import json
    secs = _mm_sections()
    pt = json.load(open(ROOT + '/guide/pt.json')).get(str(n), {})
    prs = [r for v in pt.values() for r in v if MM_PAT.search(r['q'])]
    if n not in secs and not prs:
        return ''
    def esc(x):
        return x.replace('|', '/').replace('{', '(').replace('}', ')').replace('*', '×').strip()
    out = ['## Minimums and maximums', '']
    if n in secs:
        out += ['| Item | Minimum | Maximum | Source |', '| --- | --- | --- | --- |', secs[n], '']
    if prs:
        out += ['### Min and max from the practice keys', '', '| Question | Answer | Where |', '| --- | --- | --- |']
        out += [f"| {esc(r['q'])} | {esc(r['a'])} | {esc(r['b'])} |" for r in prs]
        out.append('')
    return '\n'.join(out) + '\n'


PT_INTRO = ("Questions from Florida roofing exam practice decks (Tim Pulice Florida pack, J Williams pack, Open Exam Prep Florida) "
            "that the rules above don't state, with the deck's answer. **Where** names the book when the question cites one; "
            "otherwise FL key. If a key disagrees with the Florida book rule above, the book wins.")


def pt_markdown(n):
    import json
    pt = json.load(open(ROOT + '/guide/pt.json'))
    subs = pt.get(str(n))
    if not subs:
        return ''
    subs = {k: [r for r in v if not MM_PAT.search(r['q'])] for k, v in subs.items()}
    subs = {k: v for k, v in subs.items() if v}
    if not subs:
        return ''
    def esc(x):
        return x.replace('|', '/').replace('{', '(').replace('}', ')').replace('*', '×').strip()
    out = ['', f'## Practice-test questions ({sum(len(v) for v in subs.values())})', '', PT_INTRO, '']
    order = sorted(subs, key=lambda k: (k in ('Other', 'Other flashing', 'Other code rules', 'Other estimating facts'), k))
    for st in order:
        out += [f'### {st}', '', '| Question | Answer | Where |', '| --- | --- | --- |']
        out += [f"| {esc(r['q'])} | {esc(r['a'])} | {esc(r['b'])} |" for r in subs[st]]
        out.append('')
    return '\n'.join(out)


def chapters():
    md = '\n'.join(open(f, encoding='utf-8').read() for f in SRC)
    out = []
    for part in re.split(r'(?m)^# ', md)[1:]:
        title, _, body = part.partition('\n')
        n, t = re.match(r'(\d+)\.\s*(.*)', title.strip()).groups()
        weight = re.search(r'(?m)^@weight:\s*(.*)$', body).group(1).strip()
        books = re.search(r'(?m)^@books:\s*(.*)$', body).group(1).strip()
        body = re.sub(r'(?m)^@(weight|books):.*\n', '', body)
        body = body.rstrip() + '\n' + pt_markdown(int(n)) + '\n'
        if int(n) > 0:
            body = '\n' + minmax_md(int(n)) + '\n' + body.lstrip('\n')
        secs = re.findall(r'(?m)^## (.*)$', body)
        out.append({'n': int(n), 't': t, 'weight': weight, 'books': books, 'body': body, 'secs': secs})
    return out


def render_body(md):
    md = re.sub(r'(?ms)^:::(\w+)\n(.*?)\n:::\s*$',
                lambda m: f'<div class="box {m.group(1)}" markdown="1">\n<span class="tag">{BOX_LABEL.get(m.group(1), "")}</span>\n\n{m.group(2)}\n\n</div>', md)
    md = md.replace('<!--SVG-->', SVG)
    md = re.sub(r'\{([^{}\n]{1,60})\}', lambda m: f'<span class="src">{html.escape(m.group(1))}</span>', md)
    h = markdown.markdown(md, extensions=['tables', 'sane_lists', 'md_in_html'])
    soup = BeautifulSoup(h, 'html.parser')
    for h3 in soup.find_all('h3'):
        if h3.get_text(strip=True) == 'Book and code facts':
            h3['class'] = h3.get('class', []) + ['bcfh']
            nxt = h3.find_next_sibling()
            if nxt is not None and nxt.name == 'ul':
                nxt['class'] = nxt.get('class', []) + ['bcf']
    for tb in soup.find_all('table'):
        ths = [th.get_text(strip=True) for th in tb.find_all('th')]
        for i, t in enumerate(ths):
            if t in ('Source', 'Cite', 'Section', 'Page', 'Where'):
                for tr in tb.find_all('tr'):
                    cells = tr.find_all(['td', 'th'])
                    if i < len(cells):
                        cells[i]['class'] = cells[i].get('class', []) + ['srccol']
        if ths[:3] == ['Item', 'Minimum', 'Maximum']:
            tb['class'] = tb.get('class', []) + ['mm']
        if ths[:3] == ['Question', 'Answer', 'Where']:
            tb['class'] = tb.get('class', []) + ['pt']
            continue
        if len(ths) >= 2:
            for tr in tb.find_all('tr'):
                cells = tr.find_all('td')
                if cells:
                    cells[0]['class'] = cells[0].get('class', []) + ['k']
    return str(soup)


CSS = """
@page { size: Letter; margin: 0.55in 0.65in 0.7in 0.65in; }
* { box-sizing: border-box; }
body { font-family: 'Fira Sans','Inter',sans-serif; font-size: 10.8pt; line-height: 1.34; color:#1b1b1b; margin:0;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; font-variant-ligatures: none; font-feature-settings: 'liga' 0, 'calt' 0; }
.chap { break-before: auto; margin-top: 16pt; }
.chap.newpage { break-before: page; margin-top: 0; }
.books { break-after: avoid; }
.band { display:flex; align-items:center; gap:10pt; background: var(--acc); color:#fff; border-radius:6pt; padding:7pt 12pt; margin:0 0 5pt; break-after: avoid; }
.band .num { font: 700 22pt/1 'Inter'; font-feature-settings: 'calt' 0; min-width: 24pt; }
.band .ttl { font: 700 15pt/1.15 'Inter'; font-feature-settings: 'calt' 0, 'case' 0; flex:1; }
.band .chip { font: 600 8pt 'Inter'; text-transform: uppercase; letter-spacing:.05em; background: rgba(255,255,255,.2); padding:3pt 8pt; border-radius:10pt; white-space:nowrap; }
.books { font-size: 9pt; color:#444; background: color-mix(in srgb, var(--acc) 8%, white); border-left: 3pt solid var(--acc); padding: 3pt 8pt; margin: 0 0 6pt; border-radius: 0 4pt 4pt 0; }
.books b { color: var(--acc); }
h2 { font: 700 12pt/1.2 'Inter'; font-feature-settings: 'calt' 0, 'case' 0; color: var(--acc); margin: 10pt 0 4pt; padding: 2pt 0 2pt 7pt; border-left: 4pt solid var(--acc); break-after: avoid; }
p { margin: 3pt 0 4pt; }
h3 { font: 700 10.6pt/1.2 'Inter'; font-feature-settings: 'calt' 0, 'case' 0; color:#333; margin: 7pt 0 2pt; break-after: avoid; }
h3::before { content: ''; display:inline-block; width: 7pt; height: 7pt; border-radius: 2pt; background: var(--acc); margin-right: 5pt; vertical-align: 0; }
ul, ol { margin: 2pt 0 5pt; padding-left: 15pt; }
li { margin: 1.6pt 0; }
li::marker { color: var(--acc); }
ul.bcf { columns: 2; column-gap: 14pt; font-size: 9.3pt; line-height: 1.22; margin-top: 1pt; }
ul.bcf li { break-inside: avoid; margin: 0 0 1.6pt; }
h3.bcfh { font-size: 9.8pt; color:#555; margin-top: 5pt; }
strong { font-weight: 600; color:#000; }
table { width:100%; border-collapse: collapse; margin: 3pt 0 6pt; font-size: 10pt; line-height: 1.28; }
thead th { background: color-mix(in srgb, var(--acc) 15%, white); font-weight:600; text-align:left; border-bottom:1.5px solid var(--acc); }
th, td { padding: 2.4pt 5pt; vertical-align: top; text-align:left; }
td.k { font-weight: 600; color:#111; }
table.pt { table-layout: fixed; }
table.mm th:nth-child(2), table.mm th:nth-child(3) { color:#000; }
table.mm td:nth-child(2) { color:#14532d; } table.mm td:nth-child(3) { color:#7f1d1d; }
table.mm thead th:nth-child(2) { background:#dcefe2; } table.mm thead th:nth-child(3) { background:#f6dddd; }
table.pt th:nth-child(1) { width: 53%; } table.pt th:nth-child(2) { width: 34%; } table.pt th:nth-child(3) { width: 13%; }
table.pt td:nth-child(2) { font-weight: 600; color:#000; }
table.pt td, table.pt th { padding: 1.8pt 5pt; }
tbody tr:nth-child(even) td { background:#f6f6f3; }
td { border-bottom: .5px solid #e2e2de; }
tr { break-inside: avoid; }
td.srccol, th.srccol { color:#666; font-size: 8.6pt; white-space: nowrap; }
.src { color:#777; font-size: 8.4pt; background:#f1f1ee; border-radius:3pt; padding: 0 3pt; white-space: nowrap; }
.box { border-radius: 5pt; padding: 4pt 9pt 3pt; margin: 6pt 0 7pt; break-inside: avoid; border: 1px solid; }
.box p { margin: 2pt 0 3pt; }
.box .tag { float:left; font: 700 7.5pt 'Inter'; text-transform: uppercase; letter-spacing: .06em; color:#fff; padding: 1.5pt 5pt; border-radius: 3pt; margin: 2pt 6pt 0 0; }
.box.hvhz { background:#fbeeee; border-color:#e3b8b8; } .box.hvhz .tag { background:#a0392f; }
.box.trap { background:#fdf5e4; border-color:#ead39b; } .box.trap .tag { background:#b07a12; }
.box.safety { background:#ecf6ee; border-color:#b8dcc0; } .box.safety .tag { background:#2f7a45; }
.box .src { background: rgba(255,255,255,.7); }
.fig { float:right; width:2.5in; margin:0 0 4pt 10pt; padding:5pt 6pt 4pt; border:1px solid #d8e2ec; border-radius:5pt; background:#fbfcfe; }
.fig svg { width:100%; height:auto; display:block; }
.fig figcaption { font-size:8.8pt; line-height:1.3; color:#333; margin-top:2pt; }
.cover { border-bottom: 2px solid #1f3a5f; padding-bottom: 8pt; margin-bottom: 10pt; }
.kicker { font: 600 9pt 'Inter'; letter-spacing:.08em; text-transform:uppercase; color:#2f5d8a; }
.doctitle { font: 800 24pt/1.1 'Inter'; color:#111; margin: 3pt 0 4pt; }
.meta { font-size: 9.5pt; color:#555; }
.legend { margin-top: 5pt; font-size: 8.8pt; color:#444; }
.lg { font: 700 7.5pt 'Inter'; text-transform: uppercase; letter-spacing:.05em; color:#fff; padding: 1.5pt 5pt; border-radius: 3pt; margin-right: 5pt; }
.lg.hv { background:#a0392f; } .lg.tr { background:#b07a12; } .lg.sf { background:#2f7a45; }
.toc { width:100%; border-collapse: collapse; font-size: 10pt; }
.toc td { padding: 2pt 5pt; border-bottom: .5px solid #e2e2de; vertical-align: top; }
.toc .cn { font: 700 13pt 'Inter'; color:#fff; text-align:center; width: 26pt; border-radius: 4pt; }
.toc .ct { font-weight: 700; font-size: 10.6pt; }
.toc .cs { color:#555; font-size: 8.2pt; line-height: 1.26; }
.toc .cs b { color:#1f3a5f; font-weight: 600; }
.toc .pg { text-align:right; font: 700 12pt 'Inter'; color:#1f3a5f; width: 30pt; }
.toc .cw { font: 600 7.5pt 'Inter'; color:#666; text-transform: uppercase; letter-spacing:.04em; margin-left: 4pt; }
.tgroup { margin-top: 10pt; }
.thead { display:flex; align-items:center; gap:7pt; border-bottom: 2.5pt solid var(--acc); padding-bottom: 2pt; margin-bottom: 4pt; break-after: avoid; }
.thead .tn { background: var(--acc); color:#fff; font: 700 11pt 'Inter'; padding: 1pt 6pt; border-radius: 3pt; }
.thead .tt { font: 700 12.5pt 'Inter'; font-feature-settings: 'calt' 0, 'case' 0; color: var(--acc); }
.thead .tl { font: 600 8pt 'Inter'; text-transform: uppercase; letter-spacing:.06em; color:#777; }
.tblock { margin: 3pt 0 6pt; }
.tblock table { font-size: 9.2pt; line-height: 1.22; }
.tblock th, .tblock td { padding: 1.6pt 4pt; }
.tblock table thead { display: table-header-group; }
.tcap { font: 600 9.6pt 'Inter'; font-feature-settings: 'calt' 0, 'case' 0; color:#222; margin: 0 0 1pt; break-after: avoid; }
.tcap .tno { color: var(--acc); font-weight: 700; margin-right: 3pt; }
.tcap .tsee { float:right; font: 600 8pt 'Inter'; color:#fff; background: var(--acc); padding: 0.5pt 5pt; border-radius: 8pt; }
.tblock table { margin-top: 1pt; }
.idx { columns: 5; column-gap: 10pt; font-size: 9pt; line-height: 1.26; }
.idx div { break-inside: avoid; }
.idx b { font-weight:600; }
.idx .p { color:#1f3a5f; font-weight:700; }
.idx .L { font: 700 9pt 'Inter'; color:#fff; background:#1f3a5f; display:inline-block; padding:0 5pt; border-radius:3pt; margin:3pt 0 0; }
"""

FOOT = ("<div style='font-family:Inter,sans-serif;font-size:8px;color:#666;width:100%;padding:0 0.65in;display:flex;justify-content:space-between;'>"
        f"<span>Florida Roofing Trade Exam Guide · by roof type · {TODAY}</span><span>Page <span class='pageNumber'></span> of <span class='totalPages'></span></span></div>")


def front(chs, cpages, spages, tstart=None, tgroups=None):
    rows = ''
    for c in [c for c in chs if c['n'] != 0]:
        acc = COLORS.get(c['n'], '#333')
        secs = ' · '.join(f"{html.escape(s)} <b>{spages.get((c['n'], s), '00')}</b>" for s in c['secs'] if not (s.startswith('Practice-test') or s == 'Minimums and maximums'))
        rows += (f"<tr><td class='cn' style='background:{acc}'>{c['n']}</td><td><div class='ct'>{html.escape(c['t'])} <span class='cw'>{html.escape(c['weight'])}</span></div>"
                 f"<div class='cs'>{secs}</div></td><td class='pg'>{cpages.get(c['n'], '00')}</td></tr>")
    if tgroups is not None:
        SHORT = {1: 'Math', 2: 'Shingles', 3: 'Wood, slate', 4: 'Tile', 5: 'Low-slope basics', 6: 'BUR', 7: 'Mod bit', 8: 'Single-ply', 9: 'SPF',
                 10: 'Metal roofing', 11: 'Flashing', 12: 'Gutters', 13: 'Waterproofing', 14: 'OSHA', 15: 'Code', 16: "Walker's"}
        secs = ' · '.join(f"{SHORT.get(n, t)} <b>{p}</b>" for n, t, p in tgroups)
        rows += (f"<tr><td class='cn' style='background:#1f3a5f'>T</td><td><div class='ct'>Quick lookup tables <span class='cw'>every table, by roof type</span></div>"
                 f"<div class='cs'>{secs}</div></td><td class='pg'>{tstart or '00'}</td></tr>")
    return (f"<section style='--acc:#1f3a5f'><div class='cover'><div class='kicker'>Florida Certified Roofing Contractor · Trade Knowledge Exam</div>"
            f"<div class='doctitle'>Exam Guide by Roof Type</div>"
            f"<div class='meta'>Musab Alraddad · {TODAY} · Every fact sits under its roof type: code, HVHZ, NRCA, RC&amp;E, math and OSHA together. "
            f"Start on page 2. Bold numbers = page. <b>Every roof chapter opens with its Minimums and maximums and ends with its Practice-test questions.</b> A to Z word index at the back.</div>"
            f"<div class='legend'><span class='lg hv'>HVHZ only</span><span class='lg tr'>Trap or book conflict</span><span class='lg sf'>OSHA for that work</span>"
            f"<span class='src'>R159 p. 64</span> = book and page &nbsp; <span class='src'>FL key</span> = confirmed by a Florida roofing exam practice deck, no book page found yet. Every other fact comes from the 11 books</div></div>"
            f"<table class='toc'><tbody>{rows}</tbody></table></section>")


def body(chs):
    out = ''
    for c in chs:
        acc = COLORS.get(c['n'], '#333')
        books = re.sub(r'(R\d+)', r'<b>\1</b>', html.escape(c['books']))
        cls = 'chap newpage' if c['n'] == 0 else 'chap'
        out += (f"<section class='{cls}' id='c{c['n']}' style='--acc:{acc}'><div class='band'><span class='num'>{c['n']}</span>"
                f"<span class='ttl'>{html.escape(c['t'])}</span><span class='chip'>{html.escape(c['weight'])}</span></div>"
                f"<div class='books'>Books: {books}</div>{render_body(c['body'])}</section>")
    return out



def collect_tables(chs):
    out = []
    for c in chs:
        if c['n'] == 0:
            continue
        soup = BeautifulSoup(render_body(c['body']), 'html.parser')
        cur, k, seen = '', 0, {}
        for el in soup.find_all(['h2', 'table']):
            if el.name == 'h2':
                cur = el.get_text(strip=True)
                continue
            if cur.startswith('Practice-test') or cur == 'Minimums and maximums' or 'pt' in (el.get('class') or []):
                continue
            if el.find_parent('div', class_='box'):
                continue
            k += 1
            seen[cur] = seen.get(cur, 0) + 1
            title = cur if seen[cur] == 1 else f"{cur} (part {seen[cur]})"
            for cell in el.find_all(['td', 'th'], class_='srccol'):
                cell.decompose()
            out.append({'n': c['n'], 'ct': c['t'], 'k': k, 'h2': cur, 'title': title, 'html': str(el)})
    return out


def tables_section(chs, tabs, spages, tpages):
    h = ("<section class='chap newpage tsec' id='tables' style='--acc:#1f3a5f'><div class='band'><span class='num'>T</span>"
         "<span class='ttl'>Quick lookup tables</span><span class='chip'>Every rule table, by roof type</span></div>"
         "<div class='books'>Each table keeps its chapter number. <b>See p.</b> = where it sits in its chapter, with the notes around it. Min/max tables open each chapter.</div>")
    last = None
    for t in tabs:
        acc = COLORS.get(t['n'], '#333')
        if t['n'] != last:
            if last is not None:
                h += "</div>"
            h += (f"<div class='tgroup' style='--acc:{acc}'><div class='thead'><span class='tn'>{t['n']}</span>"
                  f"<span class='tt'>{html.escape(t['ct'])}</span><span class='tl'>tables</span></div>")
            last = t['n']
        pg = spages.get((t['n'], t['h2']), '00')
        h += (f"<div class='tblock'><div class='tcap'><span class='tno'>Table {t['n']}.{t['k']}</span> {html.escape(t['title'])}"
              f"<span class='tsee'>see p. {pg}</span></div>{t['html']}</div>")
    if last is not None:
        h += "</div>"
    return h + "</section>"


def index_html(index):
    items, last = '', ''
    for k, pgs in index:
        head = ''
        if k[0].upper() != last:
            last = k[0].upper(); head = f"<span class='L'>{last}</span><br>"
        items += f"<div>{head}<b>{html.escape(k)}</b> <span class='p'>{', '.join(map(str, pgs))}</span></div>"
    return (f"<section class='chap newpage' style='--acc:#1f3a5f'><div class='band'><span class='num'>A–Z</span><span class='ttl'>Word index: look up a word, go to the page</span>"
            f"<span class='chip'>Pages at the bottom</span></div><div class='idx'>{items}</div></section>")


def wrap(inner):
    return f"<!doctype html><html><head><meta charset='utf-8'><style>{CSS}</style></head><body>{inner}</body></html>"


def render(doc, path):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
        pg = b.new_page()
        pg.set_content(doc, wait_until='load')
        pg.emulate_media(media='print')
        pg.wait_for_timeout(300)
        pg.pdf(path=path, format='Letter', print_background=True, prefer_css_page_size=True,
               display_header_footer=True, header_template='<div></div>', footer_template=FOOT)
        b.close()


def texts(path):
    return [re.sub(r'[-]', ' ', (p.extract_text() or '')) for p in pypdf.PdfReader(path).pages]


def norm(s):
    return re.sub(r'[^a-z0-9]', '', s.lower().replace('ﬁ', 'fi').replace('ﬂ', 'fl'))


KW = """2A|10B|1:150|1:300|AIA A305|air retarder|aluminum|aluminum coating|APP|apron|asbestos|AWPA|back nailing|backer rod|ballast|base flashing|base sheet|battens|bentonite|bid bond|blind-side|blisters|board feet|bond break|bundles|butyl|C1167|C1225|C1289|C1492|C920|C981|camber|cant|cap sheet|cellular glass|CERTA|chimney|cleat|closed-cut|coal tar|competent person|concrete tile|conductor head|coping|copper|counter-batten|counterflashing|cover board|CPM|cricket|crystalline|cutback|D226|D312|D450|D1863|D1970|D2178|D3462|D4434|D4601|D4637|D4869|D6083|D6134|D6162|D6222|D6754|D6878|D7158|dampproofing|dead load|debris chute|deflection|downspout|drip edge|E1592|efflorescence|EPDM|EPS|ES-1|EVT|expansion joint|exposure|fall arrest|fascia|felt|fiber-cement|Fink|fire class|fire wall|fire watch|flash point|FreedomGray|FUTA|FX-1|Galvalume|galvanized|Gantt|gauge|GFCI|gravel|gravel stop|guardrail|gutter|gypsum|head lap|hip factor|hole|HVHZ|insulation|interlayment|KEE|kettle|ladder|lead|live load|LWIC|maintenance bond|metal shingles|midrail|Mission|mod bit|mortar|nails|negative side|nesting|nets|noise|oil canning|OSB|overflow|overhead|oxygen|parapet|penthouse|perlite|perm|permit|PERT|pitch|pitch pan|plaza|plywood|polyiso|ponding|positive side|profit|propane|PVC|R-value|RAS 109|RAS 111|RAS 113|RAS 115|RAS 117|RAS 118|RAS 119|RAS 120|RAS 130|RAS 133|RAS 137|RAS 150|raggle|reglet|reroof|resaturant|retainage|ridge|rosin paper|safety monitor|scaffold|scupper|sealant|selvage|SBS|self-adhered|shakes|single-ply|skylight|slate|slings|slip sheet|slope factor|SMACNA|SPF|square|stairs|staples|steel deck|step flashing|storm clips|sump|TAS 102|TAS 105|TAS 106|tapered|tear-off|termination bar|test cut|tin caps|toeboard|TPO|trench|truss|UL 2218|UL 790|underlayment|unit price|valley|vapor retarder|venting|warning line|waste|waterproofing|waterstop|wood shingles|woodblocking|XPS""".split('|')


def build_index(tx, first, last):
    idx = []
    KEEP_ONLY = None
    DROP = ['APP', 'AWPA', 'C1167', 'C1289', 'C1492', 'D2178', 'D3462', 'D4434', 'D4637', 'D6162', 'D6222', 'D7158', 'E1592', 'EPDM', 'EPS', 'FUTA', 'Fink', 'GFCI', 'Gantt', 'HVHZ', 'KEE', 'LWIC', 'Mission', 'OSB', 'PERT', 'PVC', 'R-value', 'SBS', 'SPF', 'TPO', 'XPS', 'aluminum', 'apron', 'ballast', 'base sheet', 'bundles', 'butyl', 'camber', 'cant', 'cap sheet', 'chimney', 'cleat', 'concrete tile', 'conductor head', 'copper', 'cover board', 'dead load', 'debris chute', 'deflection', 'efflorescence', 'exposure', 'fascia', 'felt', 'fire class', 'galvanized', 'gravel', 'gutter', 'gypsum', 'hip factor', 'hole', 'insulation', 'kettle', 'ladder', 'lead', 'live load', 'metal shingles', 'midrail', 'mod bit', 'mortar', 'nails', 'nesting', 'nets', 'noise', 'overflow', 'overhead', 'oxygen', 'perlite', 'perm', 'pitch', 'pitch pan', 'plywood', 'polyiso', 'ponding', 'profit', 'propane', 'raggle', 'retainage', 'ridge', 'scupper', 'sealant', 'selvage', 'shakes', 'single-ply', 'skylight', 'slate', 'slings', 'square', 'stairs', 'staples', 'steel deck', 'sump', 'tapered', 'toeboard', 'trench', 'truss', 'underlayment', 'unit price', 'valley', 'waste', 'waterproofing', 'wood shingles']
    for k in sorted(set(KW) - set(DROP), key=str.lower):
        pass
    for k in sorted(set(KW) - set(DROP), key=str.lower):
        pat = re.compile(r'(?<![A-Za-z0-9])' + re.escape(k) + r'(?![a-z])', 0 if k.isupper() else re.I)
        hits = [(len(pat.findall(t.replace('\n', ' '))), i + 1) for i, t in enumerate(tx) if first <= i + 1 <= last]
        hits = [h for h in hits if h[0]]
        if hits:
            idx.append((k, sorted(p for _, p in sorted(hits, key=lambda h: (-h[0], h[1]))[:4])))
    return idx


chs = chapters()
tabs = collect_tables(chs)
cpages, spages, tstart, tg = {}, {}, None, None
for it in range(5):
    render(wrap(front(chs, cpages, spages, tstart, tg) + body(chs) + tables_section(chs, tabs, spages, tg)), PASS)
    tx = texts(PASS)
    nt = [norm(t) for t in tx]
    newc, news, start = {}, {}, 1
    for c in chs:
        key = norm(c['t'])[:26]
        cp = next(i + 1 for i in range(start, len(nt)) if key in nt[i])
        newc[c['n']] = cp
        s0 = cp
        for s in c['secs']:
            sk = norm(s)[:22]
            sp = next((i + 1 for i in range(s0 - 1, len(nt)) if sk in nt[i]), s0)
            news[(c['n'], s)] = sp
            s0 = sp
        start = cp - 1
    nts = next(i + 1 for i in range(max(newc.values()) - 1, len(nt)) if 'quicklookuptables' in nt[i])
    groups, s0 = [], nts
    for n in sorted({t['n'] for t in tabs}):
        ct = next(c['t'] for c in chs if c['n'] == n)
        key = norm(ct) + 'tables'
        gp = next((i + 1 for i in range(s0 - 1, len(nt)) if key in nt[i]), s0)
        groups.append((n, ct, gp)); s0 = gp
    stable = (newc == cpages and news == spages and nts == tstart and groups == tg)
    cpages, spages, tstart, tg = newc, news, nts, groups
    print('pass', it, 'pages', len(tx), 'tables at', tstart, 'stable', stable)
    if stable:
        break
index = build_index(tx, cpages[min(cpages)], tstart - 1)
render(wrap(front(chs, cpages, spages, tstart, tg) + body(chs) + tables_section(chs, tabs, spages, tg) + index_html(index)), OUT)
ft = texts(OUT)
bad = [(k, p) for k, pgs in index for p in pgs if k.lower() not in ft[p - 1].replace('\n', ' ').lower()]
seebad = [t['title'] for t in tabs if norm(t['h2'])[:22] not in norm(ft[spages[(t['n'], t['h2'])] - 1])]
print('final pages', len(ft), 'tables', len(tabs), 'tables start', tstart, 'groups', tg)
print('index entries', len(index), 'bad refs', bad[:10], 'bad see-p', seebad)
