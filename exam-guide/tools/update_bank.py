"""Append a round's new questions to bank/bank_all.tsv. Usage: python3 tools/update_bank.py r1"""
import json, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R = sys.argv[1]
rows = json.load(open(os.path.join(ROOT, 'rounds', R, 'merged.json'), encoding='utf-8'))['rows']
p = os.path.join(ROOT, 'bank', 'bank_all.tsv')
have = {l.split('\t')[0] + l.split('\t')[3] for l in open(p, encoding='utf-8') if l.count('\t') >= 4}
clean = lambda x: str(x or '').replace('\t', ' ').replace('\n', ' ').strip()
n = 0
with open(p, 'a', encoding='utf-8') as f:
    for r in rows:
        if R + clean(r['q']) in have:
            continue
        f.write('\t'.join([R, clean(r.get('source')), clean(r.get('area')), clean(r['q']), clean(r['key'])]) + '\n'); n += 1
print('added', n, 'bank now', sum(1 for _ in open(p, encoding='utf-8')) - 1)
