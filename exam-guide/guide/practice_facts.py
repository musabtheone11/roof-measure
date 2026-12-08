"""Turn every round 2 question the sheet missed or didn't cover into lookup rows,
routed to the right roof chapter and sub-topic. Output: /home/claude/guide/pt.json"""
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import json, re, difflib, collections

d = json.load(open(ROOT + '/practice2/merged2.json'))
d3 = json.load(open(ROOT + '/practice3/merged3.json'))
rows = [r for r in d['fresh'] + d['retake'] + d3['fresh'] + d3['retake'] if r.get('basis') == 'guess' or r.get('correct') is not True]
# rounds run in this repo: only A/B misses whose fix a verifier confirmed (rule 6), with the verified source
import glob as _glob
# Rounds in this repo: questions the guide missed (A/B) become practice rows. The Florida-deck filter below keeps
# only rows from Florida roofing exam decks (owner rule: their key confirms the fact).
INCLUDE_ROUNDS = True
for _p in (sorted(_glob.glob(ROOT + '/rounds/r*/merged.json')) if INCLUDE_ROUNDS else []):
    for _r in json.load(open(_p, encoding='utf-8'))['rows']:
        if _r.get('miss_class') in ('A', 'B') and _r.get('correct') is not True and _r.get('in_scope') is not False:
            rows.append(_r)
_txt = lambda v: '; '.join(map(str, v)) if isinstance(v, list) else str(v or '')
# Owner rule (round 2): nothing goes in unless it comes from the 11 books or a practice test made for the Florida
# roofing contractor exam confirms it. Practice rows therefore come only from Florida roofing exam decks, and never
# from a key the Florida books dispute.
import sys as _sys
_sys.path.insert(0, ROOT + '/tools')
from source_policy import is_fl_deck, classify as _classify
_n0 = len(rows)
rows = [r for r in rows if is_fl_deck(r.get('url'), r.get('source')) and not r.get('key_disputed')]
print('practice rows from Florida roofing exam decks:', len(rows), 'of', _n0)
for r in rows:
    r['q'] = _txt(r.get('q'))
    r['key'] = _txt(r.get('key'))


def norm(t):
    return re.sub(r'[^a-z0-9 ]', '', (t or '').lower())


# dedupe near-identical questions with the same answer
kept = []
def dup(n, k, x):
    qs = difflib.SequenceMatcher(None, n, x[0]).ratio()
    ks = difflib.SequenceMatcher(None, k, x[1]).ratio()
    if qs > 0.82 and ks > 0.5:
        return True
    if len(k) > 3 and ks > 0.85 and qs > 0.5:
        return True
    return False
for r in rows:
    n, k = norm(r['q']), norm(r['key'])
    if any(dup(n, k, x) for x in kept):
        continue
    kept.append((n, k, r))
rows = [x[2] for x in kept]

BOOK_PAT = re.compile(r"(RC&E(?: p\. ?\d+| ch\. ?\d+)?|R1[56]\d(?: p\. ?\d+)?|R95|R46|R38|R20[01]|NRCA|FBC (?:Table )?\d{3,4}(?:\.\d+)*|FBC|RAS \d+|TAS \d+|SMACNA|1926\.\d+|1904\.\d+|1910\.\d+|Walker's|IRC [A-Z]?\d+(?:\.\d+)*|IBC|ASTM [A-Z]\d+|IIBEC|CERTA|SPFA|BCSI|FRSA/TRI|UL \d+)")


def book(r):
    for txt in (r['q'], (r.get('miss_fact') or '')[:32]):
        m = BOOK_PAT.findall(txt)
        if m:
            seen = []
            for x in m:
                if x not in seen:
                    seen.append(x)
            return ', '.join(seen[:2])
    s = (r.get('source') or '').lower()
    if 'j williams' in s or 'pulice' in s or 'florida' in s:
        return 'FL key'
    if 'osha' in s or 'harwood' in s:
        return 'OSHA quiz'
    if 'iibec' in s:
        return 'IIBEC'
    if 'nc ' in s or 'tony' in s or 'hito' in s:
        return 'NC key'
    if 'cslb' in s or 'california' in s:
        return 'CA key'
    if 'nachi' in s or 'nhie' in s or 'inspect' in s:
        return 'inspector key'
    if 'walker' in s or 'easy notecards' in s:
        return "Walker's key"
    return 'key'


def has(t, *words):
    return any(re.search(w, t) for w in words)


def route(r):
    a = r['area']
    t = (r['q'] + ' ' + r['key']).lower()
    if a == 'Safety':
        return 14
    if a == 'Code/HVHZ':
        return 15
    if a == 'Math/estimating':
        return 1
    if a == 'Drains/gutters':
        return 12
    if a == 'Waterproofing':
        return 13
    if a == 'Tile':
        return 4
    if a == 'BUR':
        return 6
    if a == 'Mod bit':
        return 7
    if a == 'Single-ply':
        return 9 if has(t, r'\bspf\b') else 8
    if a == 'Metal':
        if has(t, r'\bspf\b', 'foam', 'coating', 'polyurethane'):
            return 9
        if has(t, 'gutter', 'downspout', 'conductor', 'scupper', 'drain'):
            return 12
        if has(t, 'flashing', 'coping', 'counterflash', 'reglet', 'raggle', 'gravel stop', 'edge', 'cleat', 'pitch pan', 'expansion joint',
               'fascia', 'drip', 'parapet', 'through-wall', 'termite', 'masonry', 'curb', 'penetration'):
            return 11
        return 10
    if a == 'Shingles':
        if has(t, 'wood', 'shake', 'cedar', 'slate', 'fiber-cement', 'fiber cement', 'taper-sawn', 'hand-split'):
            return 3
        return 2
    # General
    if has(t, r'\bspf\b', 'foam', 'coating', 'acrylic', 'silicone', 'urethane', 'd6083'):
        return 9
    if has(t, 'slate'):
        return 3
    if has(t, 'penny', r'\bnail', 'dressed', 'blueprint', 'purlin', 'late start', 'dimension line', 'headless'):
        return 16
    if has(t, "walker", 'equipment', 'truss', 'bond', 'drawing', 'scale', r'\bbid', 'contract', 'schedul', r'\bcpm\b', 'pert', 'backhoe', 'truck',
           'bucket', 'tamper', 'rental', 'metric', 'beam', 'angle', 'lumber', 'joist', 'rafter', 'framing', 'markup', 'concrete mix', 'vermiculite concrete',
           'projection', 'gantt', 'float', 'specification', 'csi'):
        return 16
    if has(t, r'\bspf\b', 'foam', 'coating', 'acrylic', 'silicone', 'urethane'):
        return 9
    return 5


SUB = {
    2: [('Drip edge and eaves', ['drip edge', 'eave', 'starter', 'rake', 'overhang']),
        ('Deck and sheathing', ['deck', 'sheathing', 'plywood', 'osb', 'board', 'live load', 'sag']),
        ('Underlayment and ice dams', ['underlayment', 'felt', 'ice', 'interlayment', 'd226', 'd4869', 'd1970', 'synthetic']),
        ('Nails and fastening', ['nail', 'staple', 'fasten']),
        ('Valleys', ['valley']),
        ('Flashing', ['flashing', 'chimney', 'cricket', 'saddle', 'skylight', 'vent pipe', 'penetration', 'wall', 'kickout', 'boot']),
        ('Roll roofing', ['roll roofing', 'selvage', 'mineral-surfaced', 'double-coverage', 'concealed-nail', 'exposed nail']),
        ('Ventilation and attics', ['vent', 'attic', 'soffit', 'ridge vent', 'condensation']),
        ('Shingle types, application and exposure', ['shingle', 'exposure', 'course', 'tab', 'laminated', 'pattern', 'offset', 'granule', 'wind', 'impact', 'class']),
        ('Reroofing, inspection and repair', ['reroof', 'tear', 'inspect', 'repair', 'layer', 'leak'])],
    3: [('Wood shingles and shakes', ['wood', 'shake', 'cedar', 'taper', 'hand-split']), ('Slate', ['slate']), ('Fiber-cement', ['fiber'])],
    4: [('Slope, deck and underlayment', ['slope', 'deck', 'underlayment', 'felt', 'pitch']),
        ('Battens and fastening', ['batten', 'nail', 'fasten', 'clip', 'wire', 'screw', 'uplift', 'adhesive', 'foam']),
        ('Valleys, hips, ridges and flashing', ['valley', 'hip', 'ridge', 'flashing', 'rake', 'wall', 'diverter']),
        ('Mortar', ['mortar']),
        ('Tile types and weights', ['clay', 'concrete', 'mission', 'pan', 'weight', 'psf', 'type', 'barrel', 's-tile', 'absorption']),
        ('Estimating and inspection', ['labor', 'manhour', 'inspect', 'walk', 'estimat'])],
    5: [('Decks', ['deck', 'concrete', 'steel', 'gypsum', 'plywood', 'lwic', 'lightweight', 'wood fiber', 'cementitious', 'slab', 'weld', 'channel', 'sheathing', 'span']),
        ('Insulation', ['insulation', 'polyiso', 'eps', 'xps', 'perlite', 'fiberboard', 'cellular glass', 'r-value', 'batt', 'tapered', 'board', 'cover board', 'r-']),
        ('Vapor and air retarders', ['vapor', 'retarder', 'perm', 'air barrier', 'condensation', 'dew', 'humidity']),
        ('Drainage, inspection and general', ['drain', 'slope', 'pond', 'inspect', 'leak', 'moisture', 'roof'])],
    6: [('Asphalt, coal tar and the kettle', ['asphalt', 'coal tar', 'pitch', 'bitumen', 'kettle', 'heat', 'temperature', 'evt', 'flash point', 'softening', 'd312', 'type i', 'type ii', 'type iii', 'type iv', 'mop']),
        ('Felts, plies and base sheets', ['felt', 'ply', 'plies', 'base sheet', 'cap sheet', 'glass', 'organic', 'd2178', 'd4601', 'nailed', 'nailing']),
        ('Surfacing and coatings', ['gravel', 'aggregate', 'surfac', 'slag', 'granule', 'coating', 'emulsion', 'aluminum']),
        ('Decks, insulation and vapor retarders', ['deck', 'insulation', 'vapor', 'gypsum', 'concrete', 'steel', 'plywood']),
        ('Flashing, blisters, splits and repairs', ['flashing', 'cant', 'blister', 'split', 'ridge', 'repair', 'test cut', 'fishmouth', 'expansion'])],
    7: [('Mod bit', [''])],
    8: [('EPDM', ['epdm', 'thermoset']), ('Thermoplastics: TPO, PVC, KEE', ['tpo', 'pvc', 'kee', 'thermoplastic', 'weld']),
        ('Ballast, attachment and adhesives', ['ballast', 'paver', 'fasten', 'adhes', 'attach', 'plate', 'cement'])],
    9: [('Spray foam', ['spf', 'foam', 'polyurethane', 'isocyanate']), ('Coatings', [''])],
    10: [('Metals, gauges and galvanic action', ['copper', 'zinc', 'aluminum', 'galvan', 'lead', 'terne', 'stainless', 'gauge', 'thickness', 'tensile', 'solder', 'galvalume', 'metal']),
         ('Panels and metal shingles', ['panel', 'seam', 'shingle', 'oil canning', 'clip', 'fastener'])],
    11: [('Copings, gravel stops and edge metal', ['coping', 'gravel stop', 'edge', 'fascia', 'drip', 'cleat']),
         ('Counterflashing, reglets and masonry', ['counterflash', 'reglet', 'raggle', 'masonry', 'mortar', 'brick', 'through-wall', 'anchor']),
         ('Penetrations, curbs and expansion joints', ['penetration', 'pitch pan', 'curb', 'expansion', 'pipe', 'skylight']),
         ('Other flashing', [''])],
    12: [('Gutters and downspouts', ['gutter', 'downspout', 'conductor', 'outlet', 'leader', 'hanger', 'strap']),
         ('Drains and scuppers', [''])],
    13: [('Waterproofing systems and materials', ['bentonite', 'crystalline', 'epdm', 'pvc', 'fluid', 'sheet', 'membrane', 'built-up', 'dampproofing', 'coating', 'cementitious', 'asphalt']),
         ('Sealants, joints and waterstops', ['sealant', 'joint', 'waterstop', 'backer', 'caulk', 'grout']),
         ('Plaza, vegetated and below-grade', ['plaza', 'vegetat', 'garden', 'foundation', 'drain', 'below', 'grade', 'parking', 'topping', 'soil', 'gravel']),
         ('Testing and job rules', [''])],
    14: [('Fall protection', ['fall', 'guardrail', 'net', 'harness', 'lanyard', 'anchor', 'warning line', 'monitor', 'hole', 'cover', 'toeboard', 'midrail', 'leading edge', 'lifeline', 'd-ring', 'snaphook', 'roof']),
         ('Ladders and stairs', ['ladder', 'stair', 'rung', 'step']),
         ('Scaffolds', ['scaffold', 'plank', 'platform', 'outrigger']),
         ('Fire, hot work and flammables', ['fire', 'extinguish', 'flammable', 'kettle', 'torch', 'propane', 'cylinder', 'oxygen', 'heater', 'gas', 'lp']),
         ('Tools, rigging and electrical', ['tool', 'sling', 'rope', 'crane', 'hoist', 'rigging', 'pneumatic', 'powder', 'nail', 'gfci', 'electric', 'cord', 'ground', 'volt', 'power line', 'saw', 'guard']),
         ('PPE, health and hazard communication', ['noise', 'hearing', 'db', 'respir', 'eye', 'hard hat', 'ppe', 'lead', 'asbestos', 'silica', 'first aid', 'hazard', 'sds', 'msds', 'chemical', 'glove', 'heat stress', 'sanitation', 'water']),
         ('Excavation and material storage', ['trench', 'excavat', 'soil', 'shoring', 'spoil', 'storage', 'stack', 'brick', 'lumber', 'material']),
         ('Records, training and OSHA rules', [''])],
    15: [('HVHZ, RAS and TAS', ['hvhz', 'ras', 'tas', 'miami', 'broward', 'noa', 'approval', 'high-velocity']),
         ('Permits and administration', ['permit', 'inspection', 'notice', 'owner', 'contractor', 'license']),
         ('Other code rules', [''])],
    16: [('Equipment and labor', ['equipment', 'backhoe', 'truck', 'bucket', 'tamper', 'rental', 'tire', 'fuel', 'hp', 'labor', 'crew', 'manhour']),
         ('Trusses and framing', ['truss', 'rafter', 'joist', 'framing', 'brace', 'bracing', 'nail', 'lumber', 'beam', 'angle', 'steel']),
         ('Drawings, scheduling and contracts', ['drawing', 'scale', 'projection', 'schedul', 'cpm', 'pert', 'gantt', 'float', 'bond', 'bid', 'contract', 'specification', 'csi', 'addend', 'change order']),
         ('Other estimating facts', [''])],
    1: [('Calculations and estimating numbers', [''])],
}


def subtopic(ch, r):
    t = (r['q'] + ' ' + r['key']).lower()
    for name, words in SUB[ch]:
        if any(w == '' or w in t for w in words):
            return name
    return 'Other'


out = collections.defaultdict(lambda: collections.defaultdict(list))
for r in rows:
    ch = int(r['fold']['ch']) if r.get('fold') and str(r['fold'].get('ch', '')).isdigit() and 1 <= int(r['fold']['ch']) <= 16 else route(r)
    st = subtopic(ch, r)
    q = r['q'].strip()
    q = re.sub(r'^(RC&E|NRCA|SMACNA|FBC|OSHA|Walker\'s)\s*:\s*', lambda m: m.group(0), q)
    b = book(r)
    if _classify(b)['verdict'] != 'book':
        b = 'FL key'
    if r.get('fold') and r['fold'].get('src'):
        b = str(r['fold']['src'])[:40]
    if r.get('id') == 'R2-54':
        b = 'RC&E p. 41 (FBC says 2 in)'
    _nd = lambda t: t.replace('\u2014', ', ').replace('\u2013', ' to ')
    out[ch][st].append({'q': _nd(q), 'a': _nd(r['key'].strip()), 'b': _nd(b), 'id': r['id']})

def dd(rs):
    keep = []
    for r in rs:
        nq, na = norm(r['q']), norm(r['a'])
        dq = set(re.findall(r'\d+', r['q']))
        hit = False
        for k in keep:
            if set(re.findall(r'\d+', k['q'])) != dq:
                continue
            qs = difflib.SequenceMatcher(None, nq, norm(k['q'])).ratio()
            ka = norm(k['a'])
            same_a = na == ka or (len(na) > 1 and len(ka) > 1 and (na in ka or ka in na))
            if qs > 0.75 or (same_a and qs > 0.45):
                hit = True
                break
        if not hit:
            keep.append(r)
    return keep


res = {ch: {st: dd(v) for st, v in subs.items()} for ch, subs in out.items()}

# drop practice rows the chapter rules (or min/max rows) already state: same numbers and most of the words on one line
_STOP = set('the a an and or of to in on for with at by from is are be as it its that this than then into per each any all not no must shall may can use used under over what which how when where who does do required minimum maximum'.split())
_W = lambda t: {w for w in re.findall(r'[a-z][a-z\-]+', t.lower()) if w not in _STOP and len(w) > 3}
_N = lambda t: set(re.findall(r'\d+(?:[./]\d+)?', t))
import glob as _g2
_md = '\n'.join(open(p, encoding='utf-8').read() for p in sorted(_g2.glob(ROOT + '/guide/p[0-9].md'))) + open(ROOT + '/guide/minmax.md', encoding='utf-8').read()
_LW = [(_W(l), _N(l)) for l in _md.split('\n') if l.strip()]
def _stated(r):
    aw, an, qw = _W(r['a']), _N(r['a']), _W(r['q'])
    if not (aw or an):
        return False
    for lw, ln in _LW:
        if an and not an <= ln:
            continue
        if aw and len(aw & lw) / len(aw) < 0.7:
            continue
        if qw and len(qw & lw) / len(qw) < 0.5:
            continue
        return True
    return False
_before = sum(len(v) for subs in res.values() for v in subs.values())
_OFFSRC = re.compile(r'inspector|IRC|CA key|NC key|\bIBC\b')  # keys from non-Florida sources: Florida books win
res = {ch: {st: [r for r in v if not _stated(r) and not _OFFSRC.search(r['b'])] for st, v in subs.items()} for ch, subs in res.items()}
print('practice rows already stated in the rules, dropped:', _before - sum(len(v) for subs in res.values() for v in subs.values()))
json.dump(res, open(ROOT + '/guide/pt.json', 'w'), indent=1)
tot = 0
for ch in sorted(res):
    n = sum(len(v) for v in res[ch].values()); tot += n
    print(ch, n, {k: len(v) for k, v in res[ch].items()})
print('total', tot, 'from', len(rows))
