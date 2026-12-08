"""Merge one round: dedupe, apply verifier verdicts, classify misses, score.

Usage: python3 tools/merge.py r1 [--pages N]

Reads   rounds/<r>/results/*.json   exam takers (see agents/taker.md for the row format)
        rounds/<r>/verify/*.json    verifier verdicts {ref, kind, verdict, src_checked, note, corrected_fact}
        rounds/<r>/facts/*.json     miner facts {id, ch, section, fact, src, conflict, mm}
        bank/bank_all.tsv           every question used before this round
Writes  rounds/<r>/merged.json      rows + summary
        rounds/<r>/fold_input.json  confirmed facts (miners + A/B miss fixes) for fold_facts.py
        misses_<r>.md, disputed_keys.md (append), conflicts.md (append)

Scoring (rule 2 of the project brief):
  in-scope = in_scope true and not a verifier-confirmed disputed key (class C).
  coverage = basis sheet or reasoned; guide-backed = correct and basis sheet/reasoned;
  as graded = correct (a guess counts only when choices were shown); strict = guesses at 25%;
  all questions as graded = every new question, off-scope and disputed included, correct vs the key.
"""
import json, glob, re, collections, difflib, os, sys, argparse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from source_policy import classify, is_fl_deck

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W = {'BUR': 15, 'Shingles': 15, 'Single-ply': 15, 'Mod bit': 15, 'Metal': 10, 'Tile': 10,
     'Safety': 10, 'Waterproofing': 5, 'Drains/gutters': 5}
SEEN = 0.85


def norm(t):
    return re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9 ]', ' ', (t or '').lower())).strip()


def ratio(a, b):
    sm = difflib.SequenceMatcher(None, a, b)
    if sm.real_quick_ratio() < SEEN or sm.quick_ratio() < SEEN:
        return 0
    return sm.ratio()


def load_json_list(pattern):
    out = []
    for f in sorted(glob.glob(pattern)):
        try:
            d = json.load(open(f, encoding='utf-8'))
        except Exception as e:
            print('BAD JSON', f, e)
            continue
        agent = os.path.basename(f)[:-5]
        if isinstance(d, dict):
            d = d.get('rows') or d.get('questions') or d.get('facts') or []
        for r in d:
            if isinstance(r, dict):
                r.setdefault('agent', agent)
                out.append(r)
    return out


def truthy(v):
    return v is True or (isinstance(v, str) and v.strip().lower() in ('true', 'yes', '1'))


def clean_row(r):
    for k in ('q', 'key', 'answer'):
        if isinstance(r.get(k), list):
            r[k] = '; '.join(map(str, r[k]))
    r['basis'] = (r.get('basis') or 'guess').strip().lower()
    if r['basis'] not in ('sheet', 'reasoned', 'guess'):
        r['basis'] = 'guess'
    r['options_shown'] = truthy(r.get('options_shown')) or bool(r.get('choices'))
    r['correct'] = truthy(r.get('correct'))
    # Round 4 grading rule, enforced here for every agent: a guess on a flashcard is wrong.
    if r['basis'] == 'guess' and not r['options_shown']:
        r['correct'] = False
    r['in_scope'] = not (r.get('in_scope') is False or str(r.get('in_scope')).lower() == 'false')
    if not r['in_scope'] and not (r.get('offscope_source') or '').strip():
        r['in_scope'] = True  # rule 5: off-scope only when the agent names the non-Florida source
        r['offscope_unnamed'] = True
    mc = str(r.get('miss_class') or '').strip().upper()[:1]
    needs = (not r['correct']) or r['basis'] == 'guess'
    if not needs:
        mc = ''
    elif mc not in 'ABCD' or not mc:
        mc = 'D' if not r['in_scope'] else ('B' if r['basis'] == 'sheet' else 'A')
    if mc == 'D' and r['in_scope']:
        mc = 'A'
    if mc in ('A', 'B') and not r['in_scope']:
        mc = 'D'
    r['miss_class'] = mc
    return r


def pct(a, b):
    return round(100 * a / b, 1) if b else 0.0


def score(rs):
    n = len(rs)
    cov = [r for r in rs if r['basis'] in ('sheet', 'reasoned')]
    cc = sum(1 for r in cov if r['correct'])
    corr = sum(1 for r in rs if r['correct'])
    g = sum(1 for r in rs if r['basis'] == 'guess')
    strict = cc + 0.25 * g
    return {'n': n, 'coverage': pct(len(cov), n), 'acc_when_covered': pct(cc, len(cov)),
            'guide_backed': pct(cc, n), 'as_graded': pct(corr, n), 'strict': pct(strict, n),
            'guide_backed_80': round(80 * cc / n, 1) if n else 0}


def weighted(rs, key):
    base = score(rs)[key] / 100 if rs else 0
    tot = 0
    for a, w in W.items():
        sub = [r for r in rs if r.get('area') == a]
        s = score(sub) if sub else {key: 0, 'n': 0}
        val = s[key] / 100 * s['n']
        tot += w * (val + 5 * base) / (s['n'] + 5)
    return round(tot, 1)


def collect(root_name, part, head):
    parts = sorted(glob.glob(os.path.join(ROOT, 'rounds', '*', part)))
    extra = os.path.join(ROOT, 'rounds', f'manual_{part}')
    body = ''.join(open(p, encoding='utf-8').read() for p in parts)
    if os.path.exists(extra):
        body = open(extra, encoding='utf-8').read() + body
    open(os.path.join(ROOT, root_name), 'w', encoding='utf-8').write(head + body)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('round')
    ap.add_argument('--pages', type=int, default=0)
    a = ap.parse_args()
    R = a.round
    RD = os.path.join(ROOT, 'rounds', R)
    sys.path.insert(0, os.path.join(ROOT, 'tools'))
    from simq import Index
    bank = Index(norm(l.rstrip('\n').split('\t')[3]) for l in list(open(os.path.join(ROOT, 'bank', 'bank_all.tsv'), encoding='utf-8'))[1:] if l.count('\t') >= 4)

    raw = [clean_row(r) for r in load_json_list(os.path.join(RD, 'results', '*.json')) if r.get('q') and r.get('key')]
    rows, kept, d_old, d_dup = [], Index(), 0, 0
    for r in raw:
        n = norm(r['q'])
        if bank.best(n, SEEN) >= SEEN:
            d_old += 1
            continue
        if kept.best(n, SEEN) >= SEEN:
            d_dup += 1
            continue
        kept.add(n)
        rows.append(r)

    # verifier verdicts
    ver = {}
    for v in load_json_list(os.path.join(RD, 'verify', '*.json')):
        if v.get('ref'):
            ver[(str(v['ref']), (v.get('kind') or '').lower())] = v
    def verdict(ref, kind):
        v = ver.get((str(ref), kind))
        return (v or {}).get('verdict', '').lower(), v
    off_audit = {'audited': 0, 'rejected': 0}
    for r in rows:
        if not r['in_scope']:
            vd, v = verdict(r['id'], 'offscope')
            if vd:
                off_audit['audited'] += 1
            if vd == 'reject':
                off_audit['rejected'] += 1
                r['in_scope'] = True
                if r['miss_class'] == 'D':
                    r['miss_class'] = 'B' if r['basis'] == 'sheet' else 'A'
        if r['miss_class'] == 'C':
            vd, v = verdict(r['id'], 'dispute')
            r['dispute_verdict'] = vd or 'unverified'
            if vd != 'confirm':
                r['miss_class'] = 'B' if r['basis'] == 'sheet' else 'A'
        if r['miss_class'] in ('A', 'B'):
            vd, v = verdict(r['id'], 'fix')
            r['fix_verdict'] = vd or 'unverified'
            if vd == 'confirm' and isinstance(r.get('fix'), dict):
                fx = dict(r['fix'])
                if v and v.get('corrected_fact'):
                    fx['fact'] = v['corrected_fact']
                if v and v.get('src_checked'):
                    fx['src'] = v['src_checked'] if len(v['src_checked']) < 60 else fx.get('src')
                r['fold'] = fx

    ins = [r for r in rows if r['in_scope'] and r['miss_class'] != 'C']
    allq = rows
    S = {'round': R, 'agents': len({r['agent'] for r in raw}), 'raw_rows': len(raw), 'dropped_seen_before': d_old,
         'dropped_dup_in_round': d_dup, 'new_questions': len(rows), 'in_scope': len(ins),
         'disputed_C': sum(1 for r in rows if r['miss_class'] == 'C'),
         'offscope_D_rows': sum(1 for r in rows if not r['in_scope']),
         'offscope_share': pct(sum(1 for r in rows if not r['in_scope']), len(rows)),
         'offscope_audit': off_audit,
         'in_scope_scores': score(ins),
         'in_scope_weighted': {'as_graded': weighted(ins, 'as_graded'), 'strict': weighted(ins, 'strict'),
                               'guide_backed': weighted(ins, 'guide_backed')},
         'all_questions_as_graded': pct(sum(1 for r in allq if r['correct']), len(allq)),
         'miss_classes': dict(collections.Counter(r['miss_class'] for r in rows if r['miss_class'])),
         'pages': a.pages}
    S['by_area'] = {ar: score([r for r in ins if r.get('area') == ar]) for ar in sorted({r.get('area') or 'General' for r in ins})}
    S['by_agent'] = {ag: score([r for r in ins if r['agent'] == ag]) | {'all_n': sum(1 for r in rows if r['agent'] == ag)}
                     for ag in sorted({r['agent'] for r in raw})}
    json.dump({'summary': S, 'rows': rows}, open(os.path.join(RD, 'merged.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)

    # facts to fold: miner facts confirmed by a verifier + confirmed A/B miss fixes
    fold, conf = [], []
    for f in load_json_list(os.path.join(RD, 'facts', '*.json')):
        if not f.get('fact') or not f.get('src'):
            continue
        vd, v = verdict(f.get('id'), 'fact')
        f = dict(f)
        if v and v.get('corrected_fact'):
            f['fact'] = v['corrected_fact']
        if vd == 'confirm':
            fold.append(f | {'origin': 'miner'})
            if (f.get('conflict') or '').strip():
                conf.append(f | {'verdict': 'confirm (book wins, guide to be corrected)', 'note': (v or {}).get('note', '')})
        elif vd == 'conflict':
            conf.append(f | {'verdict': 'conflict', 'note': (v or {}).get('note', '')})
    for r in rows:
        if r.get('fold'):
            fx = r['fold']
            if fx.get('fact') and fx.get('src') and str(fx.get('ch', '')).isdigit():
                fold.append({'id': r['id'], 'ch': int(fx['ch']), 'section': fx.get('section', ''), 'fact': fx['fact'],
                             'src': fx['src'], 'conflict': '', 'origin': 'miss', 'mm': fx.get('mm')})
    # owner rule: only book sources, or a Florida roofing exam deck key, may go in the guide
    rowsrc = {r['id']: r for r in rows}
    kept, dropped = [], []
    for f in fold:
        c = classify(str(f.get('src', '')))
        r0 = rowsrc.get(f.get('id'), {})
        if c['verdict'] == 'book':
            kept.append(f)
        elif c['verdict'] == 'mixed':
            kept.append(f | {'src': ', '.join(dict.fromkeys(c['book']))[:60]})
        elif c['verdict'] == 'flkey' and is_fl_deck(r0.get('url'), r0.get('source')):
            kept.append(f | {'src': 'FL key'})
        else:
            dropped.append(f)
    print('fold gate: kept', len(kept), 'dropped (no book source)', len(dropped))
    json.dump(dropped, open(os.path.join(RD, 'fold_dropped_nonbook.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    fold = kept
    json.dump(fold, open(os.path.join(RD, 'fold_input.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)

    # reports
    def esc(x):
        return str(x or '').replace('|', '/').replace('\n', ' ')
    ms = [r for r in rows if r['miss_class']]
    with open(os.path.join(ROOT, f'misses_{R}.md'), 'w', encoding='utf-8') as f:
        f.write(f'# Misses, round {R}\n\nA = guide missing the fact, B = guide wrong, C = key wrong or disputed (verifier confirmed), '
                f'D = off-scope (names its non-Florida source). Fix verdict: confirm = folded into the guide.\n\n')
        for cls in 'ABCD':
            sub = [r for r in ms if r['miss_class'] == cls]
            f.write(f'\n## Class {cls} ({len(sub)})\n\n| Id | Area | Question | Key | Guide answer | Basis | Fix / note | Verdict |\n|---|---|---|---|---|---|---|---|\n')
            for r in sub:
                note = r.get('offscope_source') if cls == 'D' else (r.get('dispute_note') if cls == 'C' else (r.get('fix') or {}).get('fact', '') if isinstance(r.get('fix'), dict) else r.get('fix'))
                vd = r.get('fix_verdict') or r.get('dispute_verdict') or ''
                f.write(f"| {r['id']} | {esc(r.get('area'))} | {esc(r['q'])} | {esc(r['key'])} | {esc(r.get('answer'))} | {r['basis']} | {esc(note)} | {vd} |\n")
    dk = [r for r in rows if r['miss_class'] == 'C']
    for stale in ('disputed.md', 'conflicts.md'):
        if os.path.exists(os.path.join(RD, stale)):
            os.remove(os.path.join(RD, stale))
    if dk:
        with open(os.path.join(RD, 'disputed.md'), 'w', encoding='utf-8') as f:
            f.write(f'\n## Round {R} ({len(dk)} keys, verifier confirmed)\n\n| Id | Question | Key says | Florida rule | Source |\n|---|---|---|---|---|\n')
            for r in dk:
                f.write(f"| {r['id']} | {esc(r['q'])} | {esc(r['key'])} | {esc(r.get('dispute_note'))} | {esc(r.get('source'))} |\n")
    if conf:
        with open(os.path.join(RD, 'conflicts.md'), 'w', encoding='utf-8') as f:
            f.write(f'\n## Round {R} ({len(conf)})\n\n| Id | Ch | Fact (book or code) | Guide said | Source | Verdict | Note |\n|---|---|---|---|---|---|---|\n')
            for c in conf:
                f.write(f"| {c.get('id')} | {c.get('ch')} | {esc(c['fact'])} | {esc(c.get('conflict'))} | {esc(c['src'])} | {c['verdict']} | {esc(c.get('note'))} |\n")
    collect('disputed_keys.md', 'disputed.md', '# Disputed answer keys\n\nKeys that disagree with the Florida books or FBC. Not counted as misses. Florida books win.\n')
    collect('conflicts.md', 'conflicts.md', '# Book and code conflicts for review\n\nFacts where a source disagrees with the guide. "confirm" rows were applied (book wins); "conflict" rows need Musab to decide.\n')
    print(json.dumps({k: v for k, v in S.items() if k not in ('by_agent',)}, indent=1))
    print('fold_input', len(fold), 'conflicts', len(conf))


if __name__ == '__main__':
    main()
