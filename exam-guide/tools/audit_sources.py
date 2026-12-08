"""Audit every claim in the guide sources against the source policy.

python3 tools/audit_sources.py [--out rounds/audit.json] [--orig e8593a8]

A claim is a prose segment closed by a {tag}, a table row (its Source cell plus any {tags}), or a minmax row.
Each claim gets the policy verdict (book, mixed, nonbook, flkey, none) and whether the line was in the original
guide (the import commit). Prints counts by file and verdict.
"""
import json, os, re, subprocess, sys, collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from source_policy import classify

CONTEXT = re.compile(r'^\s*(?:pp?\. ?\d|\(\w{1,4}\)|sec\. ?\d|Table|Fig)')
FILES = ['p1.md', 'p2.md', 'p3.md', 'p4.md', 'p5.md', 'p6.md', 'minmax.md']
TAG = re.compile(r'\{([^{}]{1,160})\}')


def original_lines(commit, f):
    try:
        txt = subprocess.run(['git', 'show', f'{commit}:exam-guide/guide/{f}'], cwd=ROOT, capture_output=True, text=True).stdout
    except Exception:
        txt = ''
    return set(l.strip() for l in txt.splitlines() if l.strip())


def table_source_col(header):
    cells = [c.strip().lower() for c in header.strip().strip('|').split('|')]
    for i, c in enumerate(cells):
        if c in ('source', 'sources', 'cite', 'ref'):
            return i
    return None


def claims_in_file(f, orig):
    path = os.path.join(ROOT, 'guide', f)
    lines = open(path, encoding='utf-8').read().split('\n')
    out = []
    src_col = None
    in_mm = f == 'minmax.md'
    for i, line in enumerate(lines, 1):
        s = line.strip()
        if not s or s.startswith('#') or s.startswith('@@') or s.startswith('<!--'):
            src_col = None if not s.startswith('|') else src_col
            continue
        is_orig = s in orig
        if s.startswith('|'):
            if re.match(r'^\|[\s:|-]+\|$', s):
                continue
            cells = [c.strip() for c in s.strip('|').split('|')]
            if in_mm and len(cells) >= 4:
                src = cells[-1]
                out.append(dict(file=f, line=i, kind='mm', text=s, src=src, orig=is_orig, **classify(src)))
                continue
            col = table_source_col(s)
            if col is not None:
                src_col = col
                continue
            tags = TAG.findall(s)
            src = ''
            if src_col is not None and src_col < len(cells):
                src = cells[src_col]
            src = '; '.join([x for x in [src] + tags if x])
            out.append(dict(file=f, line=i, kind='row', text=s, src=src, orig=is_orig, **classify(src)))
            continue
        src_col = None
        # prose: split into segments closed by tags
        pos = 0
        segs = []
        for m in TAG.finditer(line):
            segs.append((pos, m.start(), m.end(), m.group(1)))
            pos = m.end()
        tail = line[pos:].strip()
        if not segs:
            out.append(dict(file=f, line=i, kind='untagged', text=s, src='', orig=is_orig, **classify('')))
            continue
        last_book = ''
        for k, (a, b, e, tag) in enumerate(segs):
            c = classify(tag)
            if c['verdict'] == 'none' and CONTEXT.match(tag):
                ctx = classify(line[:a] + ' ' + last_book)
                if ctx['book']:
                    c = {'verdict': 'book', 'book': ctx['book'][-1:], 'nonbook': []}
            if c['verdict'] == 'book':
                last_book = tag
            out.append(dict(file=f, line=i, kind='seg', text=line[a:b].strip(), src=tag, orig=is_orig, span=[a, b, e], **c))
        if len(tail) > 25:
            out.append(dict(file=f, line=i, kind='tail', text=tail, src='', orig=is_orig, span=[pos, len(line), len(line)],
                            **classify('')))
    return out


def main():
    args = sys.argv[1:]
    out_path = os.path.join(ROOT, 'rounds', 'audit.json')
    commit = 'e8593a8'
    if '--out' in args:
        out_path = os.path.join(ROOT, args[args.index('--out') + 1])
    if '--orig' in args:
        commit = args[args.index('--orig') + 1]
    allc = []
    for f in FILES:
        allc += claims_in_file(f, original_lines(commit, f))
    seen = collections.Counter()
    for x in allc:
        k = f"{x['file']}:{x['line']}"
        x['id'] = f"{k}:{seen[k]}"
        seen[k] += 1
    json.dump(allc, open(out_path, 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    c = collections.Counter((x['file'], x['verdict'], 'orig' if x['orig'] else 'new') for x in allc)
    tot = collections.Counter((x['verdict'], 'orig' if x['orig'] else 'new') for x in allc)
    print('claims', len(allc))
    for k, v in sorted(tot.items()):
        print(f'  {k[0]:8} {k[1]:4} {v}')
    for f in FILES:
        print(f, {f'{k[1]}/{k[2]}': v for k, v in sorted(c.items()) if k[0] == f})


if __name__ == '__main__':
    main()
