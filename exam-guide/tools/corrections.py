"""Write rounds/<r>/corrections_pN.md for the chapter editors from verified conflicts.

Usage: python3 tools/corrections.py r1
A correction = a confirmed fact (fold_input.json) whose `conflict` says what the guide currently states differently.
Rows a verifier marked "conflict" are NOT corrections: they stay in conflicts.md for Musab.
"""
import json, os, re, sys, glob, collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def chapter_files():
    m = {}
    for p in sorted(glob.glob(os.path.join(ROOT, 'guide', 'p[0-9].md'))):
        for l in open(p, encoding='utf-8'):
            g = re.match(r'^# (\d+)\.', l)
            if g:
                m[int(g.group(1))] = os.path.basename(p)[:-3]
    return m


def main():
    r = sys.argv[1]
    rd = os.path.join(ROOT, 'rounds', r)
    facts = json.load(open(os.path.join(rd, 'fold_input.json'), encoding='utf-8'))
    cf = chapter_files()
    by = collections.defaultdict(list)
    for f in facts:
        c = (f.get('conflict') or '').strip()
        if not c:
            continue
        try:
            by[cf[int(f['ch'])]].append(f)
        except Exception:
            continue
    for b, fs in by.items():
        with open(os.path.join(rd, f'corrections_{b}.md'), 'w', encoding='utf-8') as o:
            o.write(f'# Verified corrections for guide/{b}.md (round {r})\n\nEach item: what the guide says now, then the verified rule. The book or code wins. '
                    'Change the guide text (keep or update its source tag). If the guide already states the verified rule, leave it.\n\n')
            for f in fs:
                o.write(f"- Ch {f['ch']}, {f.get('section','')}: guide says \"{f['conflict']}\". Verified: {f['fact']} {{{f['src']}}}\n")
    print({b: len(v) for b, v in by.items()})


if __name__ == '__main__':
    main()
