import re, sys
_ARGV = sys.argv[:]
sys.argv = ['x']
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
__file__ = os.path.join(ROOT, 'guide', 'build3.py')
src = open(ROOT + '/guide/build3.py', encoding='utf-8').read().split('chs = chapters()')[0]
exec(src)  # brings in chapters(), minmax_md(), pt_markdown()

OUT = _ARGV[1] if len(_ARGV) > 1 else ROOT + '/out/guide.txt'
SRC_COLS = {'Source', 'Cite', 'Section', 'Page', 'Where'}
LABEL = {'hvhz': '[HVHZ ONLY]', 'trap': '[TRAP]', 'safety': '[OSHA]', 'note': '[NOTE]'}


def clean(t):
    t = t.replace('<!--SVG-->', 'Picture: run 12 in, rise 6 in, rafter 13.42 in. Slope factor = rafter ÷ run = 13.42 ÷ 12 = 1.118.')
    t = re.sub(r'\{([^{}\n]{1,60})\}', r'[\1]', t)
    t = t.replace('**', '')
    t = re.sub(r'(?<!\w)`([^`]+)`', r'\1', t)
    return t.strip()


def cells(line):
    return [c.strip() for c in line.strip().strip('|').split('|')]


def table_lines(rows):
    head = cells(rows[0])
    body = [cells(r) for r in rows[2:]]
    out = []
    for r in body:
        r = r + [''] * (len(head) - len(r))
        src = [r[i] for i, h in enumerate(head) if h in SRC_COLS and r[i] and r[i] != '–']
        tag = f" [{'; '.join(src)}]" if src else ''
        if head[:3] == ['Item', 'Minimum', 'Maximum']:
            parts = []
            if r[1] and r[1] != '–':
                parts.append(f'MIN {r[1]}')
            if r[2] and r[2] != '–':
                parts.append(f'MAX {r[2]}')
            out.append(f"- {r[0]}: {' | '.join(parts)}{tag}")
        elif head[:3] == ['Question', 'Answer', 'Where']:
            out.append(f"- {r[0]} -> {r[1]}{tag}")
        else:
            vals = [(h, r[i]) for i, h in enumerate(head) if h not in SRC_COLS]
            if len(vals) == 2:
                out.append(f"- {vals[0][1]}: {vals[1][1]}{tag}")
            else:
                rest = '; '.join(f"{h} = {v}" for h, v in vals[1:] if v and v != '–')
                out.append(f"- {vals[0][1]}: {rest}{tag}")
    return [clean(x) for x in out]


def body_lines(md):
    lines, out, i = md.split('\n'), [], 0
    while i < len(lines):
        ln = lines[i]
        if ln.startswith(':::'):
            kind = ln[3:].strip()
            j = i + 1
            buf = []
            while j < len(lines) and lines[j].strip() != ':::':
                buf.append(lines[j]); j += 1
            out += ['', f"{LABEL.get(kind, '[' + kind.upper() + ']')} {clean(' '.join(x.strip() for x in buf if x.strip()))}", '']
            i = j + 1
            continue
        if ln.startswith('|'):
            j = i
            rows = []
            while j < len(lines) and lines[j].startswith('|'):
                rows.append(lines[j]); j += 1
            out += table_lines(rows)
            i = j
            continue
        if ln.startswith('### '):
            out += ['', f'>> {clean(ln[4:])}']
        elif ln.startswith('## '):
            t = clean(ln[3:])
            out += ['', t.upper(), '-' * len(t)]
        elif ln.strip():
            out.append(clean(ln))
        else:
            if out and out[-1] != '':
                out.append('')
        i += 1
    return out


chs = chapters()
o = ['FLORIDA ROOFING TRADE EXAM GUIDE, BY ROOF TYPE', 'Musab Alraddad · Dec 8, 2026', '',
     'Plain-text copy of the PDF guide. Search it with Find (Ctrl+F / Cmd+F).',
     'Every roof chapter opens with MINIMUMS AND MAXIMUMS and ends with PRACTICE-TEST QUESTIONS.',
     '[HVHZ ONLY] = Miami-Dade and Broward only. [TRAP] = trap or book conflict. [OSHA] = OSHA rule for that work.',
     'Square brackets = book and page. "FL key" = confirmed by a Florida roofing exam practice deck, no book page found yet. Every other fact comes from the 11 books; if a key disagrees with a book, the book wins.',
     '', 'CONTENTS', '========']
for c in chs:
    secs = [s for s in c['secs'] if not s.startswith('Practice-test') and s != 'Minimums and maximums']
    o.append(f"{c['n']:>2}. {c['t']}  ({c['weight']})")
    o.append('    ' + ' · '.join(secs))
for c in chs:
    title = f"{c['n']}. {c['t'].upper()}"
    o += ['', '', '=' * 78, title, f"Exam weight: {c['weight']}", f"Books: {c['books']}", '=' * 78]
    o += body_lines(c['body'])
txt = '\n'.join(o)
txt = re.sub(r'\n{3,}', '\n\n\n', txt).strip() + '\n'
open(OUT, 'w', encoding='utf-8').write(txt)
print(len(txt), 'chars', txt.count('\n'), 'lines', 'emdash', txt.count('—'), 'braces', txt.count('{'))
