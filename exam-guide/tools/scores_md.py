"""Rebuild SCORES.md from every rounds/*/merged.json. Usage: python3 tools/scores_md.py"""
import json, glob, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def runs(r):
    p = os.path.join(ROOT, 'ruflo_log.md')
    if not os.path.exists(p):
        return 0
    return sum(1 for l in open(p, encoding='utf-8') if re.match(rf'^\| [^|]+ \| {r}-', l) and '| ok |' in l)


NOTES = {
    'r2': ('After round 2 the owner set the book-only rule: nothing stays unless it comes from the 11 books or a '
           'Florida roofing exam deck confirms it. Checkers re-verified 482 flagged guide lines: 291 claims removed, '
           '165 re-cited to a book, 24 kept on Florida deck keys (FL key). Practice rows cut to Florida decks (199). '
           'The R2 guide (150 pages) is the cleaned one. Rounds 1 and 2 were scored on guides that still held '
           'non-book facts.'),
    'r4': ('From round 4 the owner allowed only Florida Certified Roofing Contractor trade exam banks: the R4 score '
           'counts only the Brainscape Pulice/J Williams trade decks and Open Exam Prep fl-roofing-contractor (107 '
           'questions; 609 rows from other banks set aside in rounds/r4/results_offbank). Florida-deck-only scores on '
           'earlier rounds: R1 87.8%, R2 79.5%, R3 83.8% as graded.'),
}


def main():
    out = ['# Scores by round', '',
           'All numbers are on NEW questions only, answered with the guide as it stood at the start of the round (score before fold-in).',
           'In-scope = answerable from the 11 Florida books, FBC (with HVHZ, RAS, TAS) and OSHA construction; disputed keys (class C, verifier confirmed) are left out.',
           'Guide-backed = found in the guide and right, no guessing. As graded = a guess counts only when choices were shown and elimination works. Strict = guesses at 25%.', '',
           '## Earlier rounds (before this repo, different grading)', '',
           '| Round | Agents | New q | Coverage | Right when covered | As graded |', '|---|---|---|---|---|---|',
           '| 1 | 4 | 479 | 43% | 92% | 66% |', '| 2 | 22 | 1,108 | 47.5% | 89% | 83% (inflated) |', '| 3 | 20 | 1,002 | 47.3% | 92% | 77% |', '',
           '## Rounds in this repo', '',
           '| Round | Agent runs | New q | In-scope | Coverage | Acc. when covered | Guide-backed | In-scope as graded | Strict | All q as graded | Off-scope share | Disputed (C) | Pages |',
           '|---|---|---|---|---|---|---|---|---|---|---|---|---|']
    areas = []
    notes = []
    for p in sorted(glob.glob(os.path.join(ROOT, 'rounds', 'r*', 'merged.json')), key=lambda x: int(re.search(r'/r(\d+)/', x).group(1))):
        S = json.load(open(p, encoding='utf-8'))['summary']
        if not S.get('new_questions'):
            continue
        r, s = S['round'], S['in_scope_scores']
        out.append(f"| {r} | {runs(r)} | {S['new_questions']} | {S['in_scope']} | {s['coverage']}% | {s['acc_when_covered']}% | {s['guide_backed']}% | "
                   f"**{s['as_graded']}%** | {s['strict']}% | {S['all_questions_as_graded']}% | {S['offscope_share']}% | {S['disputed_C']} | {S.get('pages') or ''} |")
        if NOTES.get(r):
            notes.append(f'- {r}: ' + NOTES[r])
        areas.append((r, S['by_area'], S.get('in_scope_weighted', {}) | {'audit': S.get('offscope_audit', {}), 'mc': S.get('miss_classes', {})}))
    if notes:
        out += ['', 'Pages = the guide built at the end of that round (the next round answers from it).'] + notes
    for r, ba, wt in areas:
        out += ['', f'### Round {r} by area (in-scope)', '',
                f"Blueprint-weighted: as graded {wt.get('as_graded')}%, guide-backed {wt.get('guide_backed')}%, strict {wt.get('strict')}%. "
                f"Miss classes: {wt.get('mc')}. Off-scope labels audited: {wt['audit'].get('audited')}, rejected (moved back in scope): {wt['audit'].get('rejected')}.", '',
                '| Area | n | Coverage | Guide-backed | As graded | Strict |', '|---|---|---|---|---|---|']
        for a, v in sorted(ba.items(), key=lambda kv: kv[1]['as_graded']):
            out.append(f"| {a} | {v['n']} | {v['coverage']}% | {v['guide_backed']}% | {v['as_graded']}% | {v['strict']}% |")
    open(os.path.join(ROOT, 'SCORES.md'), 'w', encoding='utf-8').write('\n'.join(out) + '\n')
    print('SCORES.md rows', len(areas))


if __name__ == '__main__':
    main()
