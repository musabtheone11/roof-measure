"""Fold confirmed facts into the chapter sources.

Usage: python3 tools/fold_facts.py rounds/r1/fold_input.json [--dry]

Each fact: {id, ch, section, fact, src, item?, mm?: {item, min, max}, conflict?}
- Dedupe: against the chapter text (all number tokens present and most content words on one line)
  and against facts folded earlier in this run.
- Placement: the `## ` section of chapter `ch` that best matches `section`.
  * If the fact has an `item` label and that section has an `Item | Rule | Source` table, it becomes a row there.
  * Otherwise it is a bullet under `### Book and code facts` at the end of that section (created if missing).
  * No section matches: a `## Book and code facts` section at the end of the chapter.
- `mm` rows go into the chapter's block in guide/minmax.md (deduped on the item).
- Facts with a non-empty `conflict` are listed in rounds/<r>/fold_conflicts.md for the hand-correction step;
  they are still folded when a verifier confirmed them (the book wins).
Writes rounds/<r>/fold_report.json.
"""
import json, re, os, sys, glob, difflib, collections, functools
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from source_policy import classify

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GUIDE = os.path.join(ROOT, 'guide')
STOP = set('the a an and or of to in on for with at by from is are be as it its that this than then into per each any all not no must shall may can use used under over'.split())


@functools.lru_cache(maxsize=None)
def words(t):
    return {w for w in re.findall(r'[a-z][a-z\-]+', t.lower()) if w not in STOP and len(w) > 3}


@functools.lru_cache(maxsize=None)
def nums(t):
    return set(re.findall(r'\d+(?:[./]\d+)?', t))


def clean(t):
    t = str(t if t is not None else '').replace('—', ', ').replace('–', ' to ').replace('|', '/').replace('{', '(').replace('}', ')')
    return re.sub(r'\s+', ' ', t).strip()


def src_tag(s):
    s = clean(s).replace('(', '').replace(')', '')
    return '{' + s[:58] + '}' if s else ''


def load_sources():
    files = sorted(glob.glob(os.path.join(GUIDE, 'p[0-9].md')))
    return {f: open(f, encoding='utf-8').read().split('\n') for f in files}


def chapter_span(src, ch):
    for f, lines in src.items():
        for i, l in enumerate(lines):
            if re.match(rf'^# {ch}\.\s', l):
                j = next((k for k in range(i + 1, len(lines)) if lines[k].startswith('# ')), len(lines))
                return f, i, j
    raise KeyError(f'chapter {ch} not found')


def is_dup(fact, text_lines):
    fn, fw = nums(fact), words(fact)
    fw = set(fw)
    if not fw:
        return True
    for l in text_lines:
        if fn and not fn <= nums(l):
            continue
        lw = words(l)
        if fw and len(fw & lw) / len(fw) >= (0.6 if fn else 0.8):
            return True
    return False


def best_section(lines, i0, i1, section):
    heads = [(k, lines[k][3:].strip()) for k in range(i0, i1) if lines[k].startswith('## ')]
    if not heads or not section:
        return None
    sw = words(section)
    def sc(h):
        hw = words(h)
        ov = len(sw & hw) / max(1, len(sw)) if sw else 0
        return max(ov, difflib.SequenceMatcher(None, section.lower(), h.lower()).ratio())
    k, h = max(heads, key=lambda x: sc(x[1]))
    return k if sc(h) >= 0.5 else None


def section_end(lines, k, i1):
    return next((m for m in range(k + 1, i1) if lines[m].startswith('## ') or lines[m].startswith('# ')), i1)


def fold(facts, dry=False):
    src = load_sources()
    rep = collections.Counter()
    placed, conflicts, done_facts = [], [], []
    for f in facts:
        fact = clean(f.get('fact'))
        try:
            ch = int(f.get('ch'))
        except Exception:
            rep['bad_ch'] += 1
            continue
        if not fact or not f.get('src'):
            rep['no_source'] += 1
            continue
        try:
            path, i0, i1 = chapter_span(src, ch)
        except KeyError:
            rep['bad_ch'] += 1
            continue
        lines = src[path]
        if (f.get('conflict') or '').strip():
            conflicts.append(f)
        if is_dup(fact, lines[i0:i1]) or any(difflib.SequenceMatcher(None, fact.lower(), d).ratio() > 0.8 for d in done_facts):
            rep['dup'] += 1
            continue
        done_facts.append(fact.lower())
        tag = src_tag(f['src'])
        k = best_section(lines, i0, i1, f.get('section', ''))
        if k is None:
            k = next((m for m in range(i0, i1) if lines[m].strip() == '## Book and code facts'), None)
            if k is None:
                ins = i1
                while ins > i0 and not lines[ins - 1].strip():
                    ins -= 1
                lines[ins:ins] = ['', '## Book and code facts', '']
                i1 += 3
                k = ins + 1
        end = section_end(lines, k, i1)
        item = clean(f.get('item'))
        tbl = None
        if item:
            for m in range(k, end):
                if re.match(r'^\|\s*Item\s*\|\s*Rule\s*\|\s*Source\s*\|', lines[m]):
                    tbl = m
                    break
        if tbl is not None:
            m = tbl + 2
            while m < end and lines[m].startswith('|'):
                m += 1
            lines.insert(m, f"| {item} | {fact} | {clean(f['src'])} |")
            rep['table_row'] += 1
        else:
            sub = next((m for m in range(k, end) if lines[m].strip() == '### Book and code facts'), None)
            bullet = f'- {fact} {tag}'
            if sub is None:
                ins = end
                while ins > k and not lines[ins - 1].strip():
                    ins -= 1
                lines[ins:ins] = ['', '### Book and code facts', '', bullet, '']
                i1 += 4
            else:
                m = sub + 1
                while m < end and not lines[m].startswith('- ') and not lines[m].strip():
                    m += 1
                while m < end and lines[m].startswith('- '):
                    m += 1
                lines.insert(m, bullet)
            rep['bullet'] += 1
        i1 += 1
        placed.append({'id': f.get('id'), 'ch': ch, 'section': lines[k][3:].strip() if k < len(lines) else '', 'fact': fact})
        if f.get('mm') and isinstance(f['mm'], dict) and f['mm'].get('item'):
            add_mm(ch, f['mm'], f['src'], dry)
            rep['minmax_row'] += 1
    if not dry:
        for p, lines in src.items():
            txt = '\n'.join(lines)
            if txt != open(p, encoding='utf-8').read():
                open(p, 'w', encoding='utf-8').write(txt)
    return rep, placed, conflicts


def add_mm(ch, mm, srcv, dry):
    p = os.path.join(GUIDE, 'minmax.md')
    txt = open(p, encoding='utf-8').read()
    parts = re.split(r'(?m)^(@@ \d+)\n', txt)
    item = clean(mm['item'])
    row = f"| {item} | {clean(mm.get('min')) or '–'} | {clean(mm.get('max')) or '–'} | {clean(srcv)} |"
    out, found = [parts[0]], False
    for h, body in zip(parts[1::2], parts[2::2]):
        if h == f'@@ {ch}':
            found = True
            items = [l.split('|')[1].strip().lower() for l in body.split('\n') if l.startswith('|')]
            if not any(difflib.SequenceMatcher(None, item.lower(), x).ratio() > 0.85 for x in items):
                body = body.rstrip('\n') + '\n' + row + '\n\n'
        out += [h + '\n', body]
    if not found:
        out.append(f'@@ {ch}\n{row}\n\n')
    if not dry:
        open(p, 'w', encoding='utf-8').write(''.join(out))


def main():
    path = sys.argv[1]
    dry = '--dry' in sys.argv
    facts = json.load(open(path, encoding='utf-8'))
    # owner rule: only book sources or a Florida exam deck key ('FL key', set by merge.py after its deck check)
    ok = [f for f in facts if classify(str(f.get('src', ''))) ['verdict'] in ('book', 'flkey')]
    if len(ok) < len(facts):
        print('source gate: skipped', len(facts) - len(ok), 'facts without a book source')
    facts = ok
    rep, placed, conflicts = fold(facts, dry)
    rd = os.path.dirname(os.path.abspath(path))
    json.dump({'counts': rep, 'placed': placed}, open(os.path.join(rd, 'fold_report.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    if conflicts:
        with open(os.path.join(rd, 'fold_conflicts.md'), 'w', encoding='utf-8') as f:
            f.write('| Id | Ch | Fact | Guide said | Source |\n|---|---|---|---|---|\n')
            for c in conflicts:
                f.write(f"| {c.get('id')} | {c.get('ch')} | {clean(c.get('fact'))} | {clean(c.get('conflict'))} | {clean(c.get('src'))} |\n")
    print(dict(rep), 'placed', len(placed), 'conflicts', len(conflicts))


if __name__ == '__main__':
    main()
