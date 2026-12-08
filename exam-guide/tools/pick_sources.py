"""Aggregate scout output into sources_master.md and rounds/<r>/sources_open.json (one exam taker per entry).

Usage: python3 tools/pick_sources.py r1 [--max 60]
- keeps sources with access open and key_included yes, dedupes by URL against earlier rounds' picks;
- a source estimated at 90+ questions is split into parts (questions 1-45, 46-90, ...) so each taker gets 40 to 50;
- ranks Florida relevance high > med > low.
Also writes needs_musab.md from every round's needs/*.md and closed scout sources.
"""
import json, re, glob, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def norm_url(u):
    u = (u or '').strip().split('#')[0].rstrip('/')
    return re.sub(r'^https?://(www\.)?', '', u).lower()


def est(x):
    m = re.search(r'\d+', str(x.get('est_count') or ''))
    return int(m.group()) if m else 30


def main():
    r = sys.argv[1]
    mx = int(sys.argv[sys.argv.index('--max') + 1]) if '--max' in sys.argv else 60
    used = set()
    for p in glob.glob(os.path.join(ROOT, 'rounds', '*', 'sources_open.json')):
        if f'/rounds/{r}/' in p:
            continue
        for s in json.load(open(p, encoding='utf-8')):
            used |= {norm_url(u) for u in (s.get('bundle') or [s['url']])}
    known = open(os.path.join(ROOT, 'practice4', 'known_sources4.md'), encoding='utf-8').read().lower()
    allsrc, seen = [], set()
    rn = int(r[1:])
    scout_files = [f for f in glob.glob(os.path.join(ROOT, 'rounds', 'r*', 'scouts', '*.json')) if int(re.search(r'/r(\d+)/scouts', f).group(1)) <= rn]
    for f in sorted(scout_files, key=lambda f: (-int(re.search(r'/r(\d+)/scouts', f).group(1)), f)):
        try:
            for s in json.load(open(f, encoding='utf-8')):
                u = norm_url(s.get('url'))
                if not u or u in seen:
                    continue
                seen.add(u)
                s['scout'] = os.path.basename(f)[:-5]
                allsrc.append(s)
        except Exception as e:
            print('bad', f, e)
    ok = [s for s in allsrc if str(s.get('access', '')).lower() == 'open' and str(s.get('key_included', '')).lower().startswith('y')
          and norm_url(s['url']) not in used]
    rank = {'high': 0, 'med': 1, 'medium': 1, 'low': 2}
    KW = ('roof', 'osha', 'florida', 'fl-', 'waterproof', 'sheet-metal', 'sheet metal', 'nrca', 'iibec', 'shingle', 'membrane',
          'flashing', 'gutter', 'fall protection', 'scaffold', 'ladder', 'building code', 'fbc', 'hvhz', 'sealant', 'estimat')
    def relevant(s):
        txt = (s['url'] + ' ' + str(s.get('title', '')) + ' ' + ' '.join(s.get('areas') or [])).lower()
        if any(w in txt for w in ('business', 'depreciation', 'accou', 'financ', 'lien', 'payroll', 'aia-a', 'aia a')) and 'roof' not in txt:
            return False
        # round 3: these sources were 34% off-scope (aircraft sheet metal, HVAC duct, plumbing, pricing software,
        # insurance forms, home inspection, other trades and other countries)
        if re.search(r"\b(faa|airframe|aircraft|a&p|aviation|hvac|ductwork|duct|plumb\w*|xactimate|mitigation form|oir-b1|"
                     r"inspectors?|nhie|internachi|masonry specialty|structural steel|malaysia\w*|polytechnic|dpor|"
                     r"electrician|electrical exam|real estate|adjuster|mold|pest|pool|welding)\b", txt):
            return False
        # round 4: general contractor, remodeling, framing and tiling sets are mostly off the roofing exam
        if 'roof' not in txt and (str(s.get('fl_relevance', '')).lower() == 'low' or
                                  re.search(r"general-contractor|general contractor|remodel|wood-frame|framing|tiling|c20", txt)):
            return False
        return str(s.get('fl_relevance', '')).lower() == 'high' or any(w in txt for w in KW)
    dropped = [s for s in ok if not relevant(s)]
    ok = [s for s in ok if relevant(s)]
    print('dropped as not roofing-related:', len(dropped))
    ok.sort(key=lambda s: (rank.get(str(s.get('fl_relevance', 'low')).lower(), 2), -est(s)))
    picks, small = [], []
    for s in ok:
        n = est(s) or 20
        if n < 40:
            small.append(s)
            continue
        parts = max(1, min(4, n // 45))
        txt = (s['url'] + ' ' + str(s.get('title', ''))).lower()
        if not any(w in txt for w in ('roof', 'osha', 'florida', 'fl-', 'waterproof', 'sheet-metal', 'sheet metal', 'nrca', 'iibec')):
            parts = 1
        if 'brainscape' in txt:
            parts = 1  # public Brainscape pages show only the first 15 to 24 cards
        for i in range(parts):
            q = dict(s)
            if parts > 1:
                q['part'] = f'questions {i * 45 + 1} to {(i + 1) * 45} of this source (skip the others; another taker has them)'
            picks.append(q)
    # bundle small sources from the same site into ~45-question slots
    site = lambda s: norm_url(s['url']).split('/')[0]
    small.sort(key=lambda s: (site(s), rank.get(str(s.get('fl_relevance', 'low')).lower(), 2), norm_url(s['url'])))
    cur, tot = [], 0
    def flush():
        if cur:
            picks.append({'url': cur[0]['url'], 'title': f'bundle of {len(cur)} pages on {site(cur[0])}',
                          'notes': 'Take every keyed question from ALL of these pages: ' + ' ; '.join(x['url'] for x in cur)
                                   + '. Scout notes: ' + ' / '.join(str(x.get('notes', ''))[:120] for x in cur[:4]),
                          'areas': sorted({a for x in cur for a in (x.get('areas') or [])}),
                          'fl_relevance': cur[0].get('fl_relevance'), 'bundle': [x['url'] for x in cur]})
    for s in small:
        if cur and (site(s) != site(cur[0]) or tot >= 45):
            flush(); cur, tot = [], 0
        cur.append(s); tot += est(s) or 20
    flush()
    picks.sort(key=lambda s: rank.get(str(s.get('fl_relevance', 'low')).lower(), 2))
    picks = picks[:mx]
    json.dump(picks, open(os.path.join(ROOT, 'rounds', r, 'sources_open.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    sm = os.path.join(ROOT, 'sources_master.md')
    keep = [l for l in open(sm, encoding='utf-8').read().split('\n') if not l.startswith(f'| {r} |')]
    open(sm, 'w', encoding='utf-8').write('\n'.join(keep).rstrip('\n') + '\n')
    with open(sm, 'a', encoding='utf-8') as f:
        for s in ok:
            f.write(f"| {r} | {s['url']} | {str(s.get('title',''))[:60].replace('|','/')} | open | yes | {s.get('est_count','')} | {s.get('fl_relevance','')} | {', '.join(s.get('areas') or [])[:50]} |\n")
    closed = [s for s in allsrc if str(s.get('access', '')).lower() in ('login', 'paywall')]
    json.dump(closed, open(os.path.join(ROOT, 'rounds', r, 'sources_closed.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    print(f'scout sources {len(allsrc)}, new open+keyed {len(ok)}, already known in practice4 list: '
          f"{sum(1 for s in ok if norm_url(s['url']) in known)}, taker slots {len(picks)}, closed {len(closed)}")
    needs()


def needs():
    lines = ['# Needs Musab', '', 'Sources that need your login or are blocked, and decisions only you can make. Agents log these and move on.', '']
    lines += ['## Login or paywall sources', '']
    for p in sorted(glob.glob(os.path.join(ROOT, 'rounds', '*', 'sources_closed.json'))):
        for s in json.load(open(p, encoding='utf-8')):
            if str(s.get('fl_relevance', '')).lower() in ('high', 'med', 'medium'):
                lines.append(f"- {s.get('url')}: {str(s.get('title',''))[:70]} ({s.get('access')}, ~{s.get('est_count','?')} q, FL {s.get('fl_relevance')})")
    lines += ['', '## Notes from agents', '']
    seen = set()
    for p in sorted(glob.glob(os.path.join(ROOT, 'rounds', '*', 'needs', '*.md'))):
        for l in open(p, encoding='utf-8'):
            l = l.strip()
            if l and l not in seen:
                seen.add(l)
                lines.append(l if l.startswith('- ') else '- ' + l)
    manual = os.path.join(ROOT, 'rounds', 'manual_needs.md')
    if os.path.exists(manual):
        lines = lines[:4] + open(manual, encoding='utf-8').read().split('\n') + lines[4:]
    open(os.path.join(ROOT, 'needs_musab.md'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')


if __name__ == '__main__':
    if sys.argv[1] == 'needs':
        needs()
    else:
        main()
