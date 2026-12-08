"""Check candidate questions against the bank of questions already used.

Usage: python3 tools/seen.py <candidates.json>
candidates.json: JSON list of objects with at least "q" (question paraphrase).
Writes back the same file with "seen": true/false and "seen_ratio" on each item,
and prints how many are new. Seen = difflib ratio >= 0.85 on the normalized question
against bank/bank_all.tsv (every question used in earlier rounds).
"""
import json, re, sys, difflib, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TH = 0.85


def norm(t):
    return re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9 ]', ' ', (t or '').lower())).strip()


def load_bank():
    rows = [l.rstrip('\n').split('\t') for l in open(os.path.join(ROOT, 'bank', 'bank_all.tsv'), encoding='utf-8')][1:]
    return [norm(r[3]) for r in rows if len(r) > 3]


def best(n, bank):
    b, sm = 0.0, difflib.SequenceMatcher(None, n, '')
    sm.set_seq2(n)
    for o in bank:
        sm.set_seq1(o)
        if sm.real_quick_ratio() < TH or sm.quick_ratio() < TH:
            continue
        r = sm.ratio()
        if r > b:
            b = r
    return b


def main():
    path = sys.argv[1]
    cands = json.load(open(path, encoding='utf-8'))
    sys.path.insert(0, os.path.join(ROOT, 'tools'))
    from simq import Index
    bank = Index(load_bank())
    new = 0
    for c in cands:
        r = bank.best(norm(c.get('q')), TH)
        c['seen_ratio'] = round(r, 3)
        c['seen'] = r >= TH
        new += not c['seen']
    json.dump(cands, open(path, 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    print(f'{len(cands)} candidates, {new} new, {len(cands) - new} seen')


if __name__ == '__main__':
    main()
