"""Collect keyed questions from Florida roofing exam decks (the only keys that may confirm a fact).

python3 tools/fl_keys.py  ->  rounds/cache/fl_keys.tsv (local only: id, source, url, area, q, key)
"""
import csv, glob, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from source_policy import is_fl_deck

_txt = lambda v: '; '.join(map(str, v)) if isinstance(v, list) else str(v or '')


def rows():
    for p in ('practice2/merged2.json', 'practice3/merged3.json'):
        d = json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
        for r in d['fresh'] + d['retake']:
            yield r
    for p in sorted(glob.glob(os.path.join(ROOT, 'rounds', 'r*', 'merged.json'))):
        for r in json.load(open(p, encoding='utf-8'))['rows']:
            yield r


def main():
    out = os.path.join(ROOT, 'rounds', 'cache', 'fl_keys.tsv')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    seen = set()
    n = 0
    with open(out, 'w', encoding='utf-8', newline='') as f:
        w = csv.writer(f, delimiter='\t')
        w.writerow(['id', 'source', 'url', 'area', 'q', 'key'])
        for r in rows():
            if not is_fl_deck(r.get('url'), r.get('source')):
                continue
            q, k = _txt(r.get('q')).strip(), _txt(r.get('key')).strip()
            if not q or not k or (q, k) in seen:
                continue
            seen.add((q, k))
            n += 1
            w.writerow([f'fl{n:04d}', r.get('source') or '', r.get('url') or '', r.get('area') or '', q.replace('\t', ' '),
                        k.replace('\t', ' ')])
    print(out, n)


if __name__ == '__main__':
    main()
