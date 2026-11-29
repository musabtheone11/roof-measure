#!/usr/bin/env python3
"""Answer key for roof accessories: the quantities insurer estimates print, per property and per estimate.

Usage: python3 -I bench/reference/accessories_refs.py <email dir> <txt dir> <out json> [--truth <dir>] [--hand <jsonl>]
  <email dir>  holds parsed.jsonl, properties.json and reviewed-*.jsonl (see parse_reports.py / build_refs.py)
  <txt dir>    holds <file>.txt for every PDF (pdftotext -layout)
  --truth      earlier hand-made truth files (<slug>.json with adjusterReport.lineItems), used for estimates
               that have no text file
  --hand       optional jsonl of estimates read by hand: {"file", "lines": [{"desc", "qty", "unit"}]}; a file listed
               here replaces what the script read from the text

Nothing is inferred. A category an estimate does not mention is null (unknown), never 0: adjusters leave out
items that are not being replaced.

COUNTING RULE (one physical item is counted once)
 1. A line item is "<number>. <description> <quantity> <unit>". Its action is read from the description:
      remove    "Remove X", "Tear out X"
      present   "R&R X", "X" (replace), "Replace X", "Detach & Reset X", "X - Detach & reset"
      install   "Install X";   material  "Material Only X"
      paint     "Prime & paint roof vent / roof jack", "Paint ..."      (the same vent, never another one)
      service   mastic / sealant around pipes, alignment only            (work on an item, not an item)
 2. The same line printed again (same item number, description, quantity: a continuation page, a second copy
    of the estimate in the PDF, a recap) is one line. When a PDF holds two versions of one estimate (the
    numbering starts again and many items return with the same quantity), each version is counted on its own and
    the last one printed is the estimate. Material and recap tables have no item number and are not read.
    Pages that print two estimates side by side (comparison reports) and sample "how to read" pages are
    skipped. A line printed with quantity 0 counts nothing.
 3. Within one section of the estimate and one item (description without its action words):
      count = max(sum of remove lines, sum of present lines, sum of install lines, sum of material lines)
    so "Remove X 3 EA" + "X 3 EA" is 3, "R&R X 2 EA" + "X - Detach & reset 1 EA" is 3.
 4. A category is the sum of its items over all sections, except where several line items describe one object:
      skylight        max(skylight units, flashing kits)        per section
      chimney         max(flashing, chase cover, flue cap, cricket) per section
      satellite_dish  max(detach & reset or R&R, alignment)     per section
      solar_panel     max(panels, mounting hardware)            per section
 5. Paint and service lines never add to a category. They are kept beside the counts (`painted`, `other`)
    because they show that at least that many items exist.
 6. Scope. An estimate is a whole-roof reference only when its shingle removal covers the roof: removal squares
    x 100 within 3% of the estimate's own roof sketch total (or of one sketch section when the totals disagree),
    or within 8% of a measurement report for the property; or a reviewer read it as whole-roof. Removal clearly
    smaller, or no removal line at all, is partial. Anything else is "unknown" and is not used as a reference.
 7. Per property, the reference for a category is the value in the latest-dated whole-roof estimate that
    mentions it; when whole-roof estimates disagree the range is kept and the category is flagged.
"""
import sys, os, re, json, glob, collections, datetime

CATS = ['pipe_jack', 'off_ridge_vent', 'turtle_vent', 'turbine', 'power_vent', 'exhaust_cap', 'ridge_vent_lf',
        'skylight', 'chimney', 'satellite_dish', 'solar_panel']
UNITS = r'(EA|LF|SF|SQ|SY|HR|DA|MO|WK|CF|CY|RM|BX|RL|GL|LB|TN|DY)'
START = re.compile(r'^\s*(?:([A-Z]\d{1,2})\s+)?(\d{1,4})([a-z]?)\.\s+(\S.*?)\s*$')
QTY_INLINE = re.compile(r'^(.*?\S)\s{2,}([\d,]+\.\d\d)\s+' + UNITS + r'\b')
QTY_LINE = re.compile(r'^\s*([\d,]+\.\d\d)\s+' + UNITS + r'\b')
TOTALS = re.compile(r'^\s*(?:Totals?:\s+(.+?)|(\S.{0,40}?)\s+Totals?:)(?:\s{2,}|$)')
# layouts without "N." numbering
BARE = re.compile(r'^\s{2,}(\S.*?\S)\s{2,}([\d,]+\.\d\d)\s+' + UNITS + r'\s+[\d,]+\.\d\d\b')                      # description, quantity, unit, price
TABLE = re.compile(r'^\s*(\d{1,4})\s+(\S.*?\S)\s{2,}(\S.*?\S)\s{2,}([\d,]+(?:\.\d+)?)\s+\$[\d,]+\.\d\d\s+' + UNITS + r'\b')  # no, description, coverage, quantity, $price, unit
SAMPLE = re.compile(r'guide to reading your adjuster summary|sample guide to your adjuster summary|Insured:\s+John Smith|Quantity x Unit Cost|The age of the item', re.I)
SIDE_BY_SIDE = re.compile(r'\bItem\s+Calc\b.*\bItem\s+Calc\b')
num = lambda s: float(s.replace(',', ''))


def read_lines(text):
    """Every numbered line item in the text: {n, cov, desc, more, qty, unit, section}."""
    items, pending, bare, pending_bare = [], [], [], []
    for pno, page in enumerate(text.split('\f')):
        if SAMPLE.search(page) or SIDE_BY_SIDE.search(page): continue
        L = page.split('\n')
        i = 0
        while i < len(L):
            l = L[i]
            t = TOTALS.match(l)
            if t:
                for it in pending + pending_bare: it['section'] = (t.group(1) or t.group(2)).strip()
                pending, pending_bare = [], []; i += 1; continue
            m = START.match(l)
            tb = TABLE.match(l) if not m else None
            if tb:
                more, j = [], i + 1
                while j < len(L) and len(more) < 2 and L[j].strip() and not TABLE.match(L[j]) and not re.search(r'\$|waste|^\s*Claim\b', L[j]): more.append(L[j].strip()); j += 1
                it = {'n': int(tb.group(1)), 'sub': '', 'cov': tb.group(3), 'desc': re.sub(r'\s+', ' ', tb.group(2) + (' ' + ' '.join(more) if more else '')).strip(), 'more': [], 'qty': num(tb.group(4)), 'unit': tb.group(5), 'section': None}
                items.append(it); pending.append(it); i = j; continue
            if not m:
                b = BARE.match(l)
                if b and not re.match(r'[\d,.$()\s-]+$', b.group(1)):
                    it = {'n': None, 'sub': '', 'cov': None, 'desc': re.sub(r'\s+', ' ', b.group(1)).strip(), 'more': [L[i + 1].strip()] if i + 1 < len(L) and L[i + 1].strip() and not BARE.match(L[i + 1]) else [], 'qty': num(b.group(2)), 'unit': b.group(3), 'section': None, 'page': pno}
                    bare.append(it); pending_bare.append(it)
                i += 1; continue
            cov, n, sub, rest = m.group(1), int(m.group(2)), m.group(3), m.group(4)
            rest = re.sub(r'^\*+[^*]{0,60}\*+\s*', '', rest)   # "***ORDINANCE & LAW***" style tags before the name
            q = QTY_INLINE.match(rest)
            desc, qty, unit, more, j = None, None, None, [], i + 1
            if q: desc, qty, unit = q.group(1), num(q.group(2)), q.group(3)
            else:
                # two-line layouts: the description alone, the quantity on one of the next three lines
                head = re.split(r'\s{3,}', rest)[0]
                for k in range(i + 1, min(i + 4, len(L))):
                    if START.match(L[k]) or TOTALS.match(L[k]): break
                    qm = QTY_LINE.match(L[k])
                    if qm: desc, qty, unit, j = head, num(qm.group(1)), qm.group(2), k + 1; break
                    if L[k].strip(): more.append(L[k].strip())
                if desc is None: i += 1; continue
            # wrapped description / notes: following lines until the next item, a blank line or a total
            while j < len(L) and len(more) < 3:
                s = L[j]
                if not s.strip() or START.match(s) or TOTALS.match(s) or QTY_LINE.match(s) or re.search(r'DESCRIPTION\s+(QUANTITY|QTY)', s): break
                more.append(s.strip()); j += 1
            it = {'n': n, 'sub': sub, 'cov': cov, 'desc': re.sub(r'\s+', ' ', desc).strip(), 'more': more, 'qty': qty, 'unit': unit, 'section': None}
            items.append(it); pending.append(it)
            i = j if j > i + 1 and not q else i + 1
    # rule 2: the same numbered line printed again is one line. An estimate printed without item numbers is read
    # only when the text has no numbered line at all; there a repeat is the same line at the same place on a page.
    if not items:
        occ = collections.Counter()
        for it in bare:
            k0 = (it['page'], it['desc'].lower(), it['qty'], it['unit']); occ[k0] += 1
            it['n'] = None; it['sub'] = str(occ[k0]); it['cov'] = it['section']; del it['page']
        items = bare
    full = lambda x: (x['cov'], x['n'], x['sub'], x['desc'].lower(), x['qty'], x['unit'])
    num_key = lambda x: (x['cov'], x['n'], x['sub'])
    if items and items[0]['n'] is None:                      # unnumbered layout: drop exact repeats
        seen, out = set(), []
        for it in items:
            if full(it) in seen: continue
            seen.add(full(it)); out.append(it)
        items = out
    # The numbering starting again means a repeat, a second version of the estimate, or another part of it:
    #   every line already printed            -> a repeat (second copy, continuation, recap): dropped
    #   many items return with their quantity -> a second version: counted on its own; the last one printed is the estimate
    #   otherwise                             -> another part with its own numbering: added, minus lines already printed
    copies, cur = [[]], set()
    for it in items:
        if it['n'] is not None and num_key(it) in cur: copies.append([]); cur = set()
        cur.add(num_key(it)); copies[-1].append(it)
    versions = [copies[0]]
    for c in copies[1:]:
        item = lambda x: (re.sub(r'[^a-z0-9]+', ' ', action_of(x['desc'], [])[1].lower())[:24], x['qty'], x['unit'])   # the item, whatever its number or action
        prev = {item(x) for x in versions[-1]}; had = {full(x) for x in versions[-1]}
        fresh = [x for x in c if full(x) not in had]
        same = sum(1 for x in c if item(x) in prev)
        if not fresh: continue
        if len(c) >= 5 and same >= 0.4 * min(len(c), len(versions[-1])): versions.append(c)
        else: versions[-1] = versions[-1] + fresh
    for v, c in enumerate(versions):
        for it in c: it['version'] = v
    return [it for c in versions for it in c]


def last_version(lines):
    """The lines of the last version printed (all of them when the text holds one estimate)."""
    nv = max(((x.get('version') or 0) for x in lines), default=0)
    return [x for x in lines if (x.get('version') or 0) == nv]


ACTIONS = [
    ('paint', re.compile(r'^(seal\s*&\s*paint|prime\s*&\s*paint|paint|seal/prime)\b', re.I)),
    ('remove', re.compile(r'^(remove|tear out|tear off)\b[\s:-]*', re.I)),
    ('present', re.compile(r'^(r\s*&\s*r;?|replace|detach\s*&\s*reset|reset|d\s*&\s*r)\b[\s:-]*', re.I)),
    ('install', re.compile(r'^install\b[\s:-]*', re.I)),
    ('material', re.compile(r'^material only\b[\s:-]*', re.I)),
]


def action_of(desc, more):
    d = desc.strip()
    d = re.sub(r'^[+\-]\s+', '', d)
    for a, rx in ACTIONS:
        m = rx.match(d)
        if m: return a, (d if a == 'paint' else d[m.end():].strip())
    full = d + ' ' + (more[0] if more else '')
    if re.search(r'detach\s*&\s*(reset)?\s*$', d, re.I) or re.search(r'-\s*detach\s*&\s*reset', full, re.I):
        return 'present', re.sub(r'\s*-?\s*detach\s*&.*$', '', d, flags=re.I).strip()
    return 'present', d


def classify(base, desc, more):
    """(category, sub-item) for a description, or (None, None) when it is not a roof accessory."""
    b = base.lower(); full = (desc + ' ' + ' '.join(more[:1])).lower()
    if re.search(r'labor minimum|\bminimum\b|per shingle|register|ceiling|bathroom|bath fan|kitchen|dryer vent cover|soffit vent|gable vent|foundation|crawl|window|door|attic insul|ductwork|range hood|light fixture|fluorescent|recessed', b): return None, None
    if re.search(r'mastic.*(vent|pipe)|sealant.*(vent|pipe)|caulk.*(vent|pipe)', b): return 'other', 'service'
    if re.search(r'alignment|calibrat', b) and re.search(r'satellite', b): return 'satellite_dish', 'align'
    if re.search(r'pipe jack|pipe boot|pipe flashing|vent boot|plumbing vent|pipe/vent|lead boot|split boot', b): return 'pipe_jack', 'jack'
    if re.search(r'ridge vent', b) and not re.search(r'off ridge', b): return 'ridge_vent_lf', 'ridge'
    if re.search(r'off[- ]ridge', b): return 'off_ridge_vent', 'offridge'
    if re.search(r'turbine', b): return 'turbine', 'turbine'
    if re.search(r'power attic vent|attic fan|power vent|powered attic', b): return 'power_vent', 'power'
    if re.search(r'turtle|box vent|static vent|roof louver|louver', b) and re.search(r'vent|louver', b): return 'turtle_vent', 'turtle'
    if re.search(r'exhaust cap|exhaust vent|gooseneck|goose neck', b): return 'exhaust_cap', 'cap'
    if re.search(r'skylight|sun tunnel|light tube|solar tube|tubular', b):
        if re.search(r'well|drywall|shaft|blind|shade|trim', b): return None, None
        return 'skylight', ('kit' if re.search(r'flashing', b) else 'unit')
    if re.search(r'chimney|chase cover|flue cap|saddle or cricket|cricket', b):
        if re.search(r'clean|sweep|inspect|masonry|brick|tuck|mortar|stucco|liner', b): return 'other', 'chimney work'
        return 'chimney', ('flash' if re.search(r'flashing', b) else 'cricket' if re.search(r'cricket', b) else 'flue cap' if re.search(r'flue', b) else 'cover')
    if re.search(r'satellite', b): return 'satellite_dish', 'dish'
    if re.search(r'pool heater', b) and re.search(r'solar', b): return 'other', 'solar pool heater'
    if re.search(r'solar|photovoltaic', b):
        if re.search(r'mounting|hardware|rack', full): return 'solar_panel', 'mount'
        if re.search(r'panel|module', b): return 'solar_panel', 'panel'
        return 'other', 'solar'
    if re.search(r'antenna|lightning|rain cap|roof hatch|evaporative|swamp cooler|weather ?vane|cupola|roof vent|attic vent|roof jack|heat tape|snow guard|a/c unit|condens', b) and not re.search(r'cornice', b): return 'other', 'other'
    return None, None


def count(lines):
    """lines: [{desc, more, qty, unit, section}] -> (counts by category, other, painted, annotated lines)."""
    groups = collections.defaultdict(lambda: collections.defaultdict(float))   # (section, cat, sub, base) -> action -> qty
    other, painted, ann = [], [], []
    for it in lines:
        if not it['qty']: continue                      # a line printed with quantity 0 counts nothing
        act, base = action_of(it['desc'], it.get('more') or [])
        if act == 'paint':
            if re.search(r'roof vent|roof jack|pipe jack|vent|flue|stack|turbine|exhaust', base, re.I) and not re.search(r'soffit|gable|door|wall|ceiling|trim|register|foundation', base, re.I):
                painted.append({'desc': it['desc'], 'qty': it['qty'], 'unit': it['unit'], 'section': it.get('section')})
                ann.append(dict(it, action='paint', category='painted'))
            continue
        cat, sub = classify(base, it['desc'], it.get('more') or [])
        if cat is None: continue
        if cat == 'ridge_vent_lf' and it['unit'] != 'LF': cat, sub = 'other', 'other'
        if cat not in ('ridge_vent_lf', 'other') and it['unit'] != 'EA': cat, sub = 'other', sub
        ann.append(dict(it, action=act, category=cat))
        if cat == 'other':
            other.append({'desc': it['desc'], 'qty': it['qty'], 'unit': it['unit'], 'action': act, 'section': it.get('section')}); continue
        key = re.sub(r'[^a-z0-9]+', ' ', base.lower()).strip()
        groups[(it.get('section'), cat, sub, key)][act] += it['qty']
    per = collections.defaultdict(lambda: collections.defaultdict(float))        # (section, cat) -> sub -> qty
    for (sec, cat, sub, key), a in groups.items():
        per[(sec, cat)][sub] += max(a.values())                                   # rule 3
    counts = {c: None for c in CATS}
    for (sec, cat), subs in per.items():
        v = max(subs.values()) if cat in ('skylight', 'chimney', 'satellite_dish', 'solar_panel') else sum(subs.values())   # rule 4
        counts[cat] = round((counts[cat] or 0) + v, 2)
    for c in CATS:
        if counts[c] is not None and c != 'ridge_vent_lf' and counts[c] == int(counts[c]): counts[c] = int(counts[c])
    return counts, other, painted, ann


def scope_of(tear_sq, grand, sections, measured, reviewer=None, has_roof_lines=True):
    """(scope, basis): 'whole', 'partial' or 'unknown' (rule 6)."""
    if reviewer in ('whole-roof', 'whole'): return 'whole', 'reviewer'
    if reviewer in ('partial', 'repair-only', 'no-roof-scope'): return 'partial', 'reviewer'
    sk = [x for x in ([grand] + list(sections or [])) if x and x > 100]
    parts = []                                               # sketch sections other than the grand total itself
    for x in sections or []:
        if x and x > 100 and not (grand and abs(x - grand) < 0.6) and not any(abs(x - y) < 0.6 for y in parts): parts.append(x)
    if len(parts) > 1: sk.append(sum(parts))
    ms = [x for x in (measured or []) if x and x > 100]
    if not tear_sq:
        return ('partial', 'no removal line') if has_roof_lines and (sk or ms) else ('unknown', 'no removal line read')
    t = tear_sq * 100
    if any(abs(t - x) <= 0.03 * x for x in sk): return 'whole', 'removal matches the sketch'
    if any(abs(t - x) <= 0.08 * x for x in ms): return 'whole', 'removal matches a measurement report'
    refs = sk + ms
    if refs and all(t < 0.9 * x for x in refs): return 'partial', 'removal is less than the roof'
    return 'unknown', 'removal and roof totals disagree'


TEAR = re.compile(r'(tear off|tear out|remove|r\s*&\s*r)\b.*?(shingle|rfg|roofing|tile|slate|shake)', re.I)
NOT_AREA = re.compile(r'additional charge|steep|high roof|felt|underlayment|starter|ridge|\bhip\b|drip|valley|flashing|\bice\b|membrane|barrier|sheathing|\bdeck|per shingle', re.I)


def removal_squares(lines):
    """Shingle removal in squares from the lines read here, for layouts the first parser does not read."""
    t = sum(x['qty'] for x in lines or [] if x['unit'] == 'SQ' and TEAR.search(x['desc']) and not NOT_AREA.search(x['desc']))
    return round(t, 2) or None


def date_key(s):
    m = re.match(r'(\d{1,2})/(\d{1,2})/(\d{4})', s or '')
    return (int(m.group(3)), int(m.group(1)), int(m.group(2))) if m else (0, 0, 0)


def main():
    a = sys.argv[1:]
    opt = {}
    for flag in ('--truth', '--hand'):
        if flag in a: k = a.index(flag); opt[flag] = a[k + 1]; del a[k:k + 2]
    E, TXT, OUT = a[0], a[1], a[2]
    parsed = {}
    for l in open(os.path.join(E, 'parsed.jsonl')):
        r = json.loads(l); parsed[r['file']] = r
    reviewed = {}
    for f in sorted(glob.glob(os.path.join(E, 'reviewed-*.jsonl'))):
        for l in open(f):
            l = l.strip()
            if not l.startswith('{'): continue
            try: r = json.loads(l)
            except Exception: continue
            reviewed[r.get('file')] = r
    hand = {}
    if opt.get('--hand') and os.path.exists(opt['--hand']):
        for l in open(opt['--hand']):
            l = l.strip()
            if l.startswith('{'): r = json.loads(l); hand[r['file']] = r
    props = json.load(open(os.path.join(E, 'properties.json')))
    out, tally = [], collections.Counter()
    for p in props:
        if not p.get('adjuster'): continue
        measured = []
        for m in p.get('measure') or []: measured += [m.get('areaSqft'), m.get('mainAreaSqft')]
        ests = []
        for e in p['adjuster']:
            rec = {'src': e.get('src'), 'file': e.get('file'), 'estimateDate': e.get('estimateDate'), 'areaScope': e.get('scope')}
            lines, basis = None, None
            if e.get('file') in hand:
                lines = [dict(x, more=x.get('more') or [], section=x.get('section')) for x in hand[e['file']]['lines']]; basis = 'read by hand'
            elif e.get('file'):
                path = os.path.join(TXT, e['file'] + '.txt')
                if os.path.exists(path):
                    lines = read_lines(open(path, errors='replace').read()); basis = 'text'
            elif e.get('src') == 'drive' and opt.get('--truth') and p.get('driveSlug'):
                path = os.path.join(opt['--truth'], p['driveSlug'] + '.json')
                if os.path.exists(path):
                    ad = json.load(open(path)).get('adjusterReport') or {}
                    lines = [{'n': k, 'desc': re.sub(r'\s+', ' ', x.get('description') or ''), 'more': [], 'qty': x.get('qty'), 'unit': x.get('unit'), 'section': None}
                             for k, x in enumerate(ad.get('lineItems') or []) if isinstance(x.get('qty'), (int, float))]
                    basis = 'earlier transcription'
            rec['basis'] = basis
            rec['lineItemsRead'] = len(lines) if lines is not None else None
            rv = reviewed.get(e.get('file')) or {}
            if e.get('src') == 'drive':
                sc = ('whole', 'earlier transcription') if e.get('scope') == 'whole' else ('partial', 'earlier transcription')
            else:
                sc = scope_of(e.get('tearOffSq') or removal_squares(lines), e.get('grandTotalSf'), e.get('sections'), measured, rv.get('scope'), bool(lines))
            rec['scope'], rec['scopeBasis'] = sc
            # a scan whose text has almost no line items cannot say what the estimate lists
            # ... and the earlier transcriptions kept the measurement lines only (they miss the accessories that the
            # same properties' estimates print), so they are not a reference for counts either
            rec['readable'] = bool(lines) and basis != 'earlier transcription' and (basis != 'text' or len(lines) >= 5)
            if lines:
                nv = max((x.get('version') or 0) for x in lines) + 1
                if nv > 1:
                    rec['versions'] = [count([x for x in lines if (x.get('version') or 0) == v])[0] for v in range(nv)]
                    lines = last_version(lines)
                c, other, painted, ann = count(lines)
                rec['counts'], rec['other'], rec['painted'] = c, other, painted
                rec['lines'] = [{'n': x.get('n'), 'section': x.get('section'), 'action': x['action'], 'category': x['category'], 'desc': x['desc'], 'qty': x['qty'], 'unit': x['unit']} for x in ann]
            else:
                rec['counts'], rec['other'], rec['painted'], rec['lines'] = {c: None for c in CATS}, [], [], []
            ests.append(rec)
        whole = [x for x in ests if x['scope'] == 'whole' and x['readable']]
        ref, flags = {c: None for c in CATS}, {}
        for c in CATS:
            vals = [(date_key(x['estimateDate']), x['counts'][c]) for x in whole if x['counts'][c] is not None]
            if not vals: continue
            vals.sort(key=lambda v: v[0]); ref[c] = vals[-1][1]
            if len(set(v for _, v in vals)) > 1: flags[c] = sorted(set(v for _, v in vals))
        o = {'slug': p.get('slug'), 'estimates': [x for x in ests if x['scope'] == 'whole'], 'partial': [x for x in ests if x['scope'] == 'partial'],
             'unknownScope': [x for x in ests if x['scope'] == 'unknown'], 'reference': ref if whole else None, 'disagree': flags}
        out.append(o)
        tally['properties'] += 1; tally['with a whole-roof estimate'] += bool(whole)
        for x in ests: tally['estimates: ' + x['scope']] += 1; tally['unreadable'] += (not x['readable'])
        if whole:
            for c in CATS: tally['ref ' + c] += ref[c] is not None
            tally['disagreements'] += len(flags)
    os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
    json.dump({'categories': CATS, 'generated': datetime.date.today().isoformat(), 'properties': out}, open(OUT, 'w'), indent=1)
    for k in sorted(tally): print(f'{k}: {tally[k]}')


if __name__ == '__main__':
    main()
