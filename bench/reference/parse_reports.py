#!/usr/bin/env python3
"""Read every PDF under RAW, turn it into text, classify it and pull out the roof quantities it prints.
Usage: python3 -I parse.py <raw dir> <txt dir> <out jsonl>
Nothing is inferred: a value that is not printed stays null."""
import sys, os, re, json, hashlib, subprocess, glob

RAW, TXT, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(TXT, exist_ok=True)
num = lambda s: float(s.replace(',', '')) if s is not None else None
ADDR = re.compile(r"(\d{1,6} [A-Za-z0-9 .'#-]{3,60}?),\s*([A-Za-z .'-]{2,40}),\s*([A-Z]{2})\s+(\d{5})")

def ftin(s):
    m = re.search(r'(\d[\d,]*)\s*ft\s*(\d+)\s*in', s)
    return round(num(m.group(1)) + int(m.group(2)) / 12, 2) if m else None

def first_addr(t):
    m = ADDR.search(t)
    return (m.group(0), m) if m else (None, None)

def parse_roofr(t):
    d = {'vendor': 'Roofr'}
    d['address'] = first_addr(t)[0]
    g = lambda pat: (re.search(pat, t) or [None, None])[1]
    d['areaSqft'] = num(g(r'Total roof area:?\s+([\d,]+)\s*sqft'))
    d['pitchedSqft'] = num(g(r'(?:Pitched roof area:|Total pitched area)\s+([\d,]+)\s*sqft'))
    d['flatSqft'] = num(g(r'(?:Flat roof area:|Total flat area)\s+([\d,]+)\s*sqft'))
    d['facets'] = num(g(r'(?:Total roof facets\s+)?(\d+)\s+facets'))
    p = g(r'Predominant pitch:?\s+(\d+)\s*/\s*12'); d['predominantPitch'] = int(p) if p is not None else None
    ft = {}
    for key, lab in [('eave', 'Eaves'), ('valley', 'Valleys'), ('hip', 'Hips'), ('ridge', 'Ridges'), ('rake', 'Rakes'), ('wall', 'Wall flashing'), ('step', 'Step flashing'), ('transition', 'Transitions'), ('parapet', 'Parapet wall'), ('unspecified', 'Unspecified')]:
        m = re.search(lab + r':\s+(\d[\d,]*ft\s*\d+in)', t); ft[key] = ftin(m.group(1)) if m else None
    d['ft'] = ft
    # a report on several buildings prints one summary per structure after the combined totals
    st = []
    for m in re.finditer(r'Structure #\s*(\d+) summary(.{0,600})', t, re.S):
        a = re.search(r'Total roof area\s+([\d,]+)\s*sqft', m.group(2))
        if a and int(m.group(1)) == len(st) + 1: st.append(num(a.group(1)))
    d['structuresSqft'] = st if len(st) > 1 else None
    return d

def parse_gaf(t):
    d = {'vendor': 'GAF QuickMeasure'}
    d['address'] = first_addr(t)[0]
    g = lambda pat: (re.search(pat, t) or [None, None])[1]
    d['areaSqft'] = num(g(r'Roof Area\s+([\d,]+)\s*sq ft'))
    d['facets'] = num(g(r'Roof Facets\s+(\d+)'))
    p = g(r'Predominant Pitch\s+(\d+)\s*/\s*12'); d['predominantPitch'] = int(p) if p is not None else None
    d['ft'] = {'ridgeHip': num(g(r'Ridges/Hips\s+([\d,]+)\s*ft')), 'rake': num(g(r'Rakes\s+([\d,]+)\s*ft')), 'eave': num(g(r'Eaves\s+([\d,]+)\s*ft')), 'valley': num(g(r'Valleys\s+([\d,]+)\s*ft'))}
    m = re.search(r'(January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}', t); d['reportDate'] = m.group(0) if m else None
    m = re.search(r'^\s*(20\d\d-\d\d-\d\d)\s*$', t, re.M); d['imageryDate'] = m.group(1) if m else None
    return d

def parse_ev(t):
    d = {'vendor': 'EagleView'}
    d['address'] = first_addr(t)[0]
    g = lambda pat: (re.search(pat, t) or [None, None])[1]
    d['areaSqft'] = num(g(r'Total Roof Area\s*=\s*([\d,]+)\s*sq ft')) or num(g(r'Total Area \(All Pitches\)\s*=\s*([\d,]+)\s*sq ft'))
    d['facets'] = num(g(r'Total Roof Facets\s*=\s*(\d+)'))
    p = g(r'Predominant Pitch\s*=\s*(\d+)\s*/\s*12'); d['predominantPitch'] = int(p) if p is not None else None
    d['ft'] = {k: num(g(lab + r'\s*=\s*([\d,]+)\s*ft')) for k, lab in [('ridge', r'\bRidges'), ('hip', r'(?<!/)\bHips'), ('valley', r'\bValleys'), ('rake', r'\bRakes†?'), ('eave', r'Eaves(?:/Starter)?‡?'), ('wall', r'\bFlashing'), ('step', r'Step flashing')]}
    la, lo = g(r'Latitude\s*=\s*(-?\d+\.\d+)'), g(r'Longitude\s*=\s*(-?\d+\.\d+)')
    d['latlng'] = [float(la), float(lo)] if la and lo else None
    return d

TEAR = re.compile(r'(Tear off|Remove|R&R)\b.*?(shingle|rfg|roofing|tile|slate|shake)', re.I)
NOT_AREA = re.compile(r'Additional charge|steep|high roof|^\s*(R&R |Remove )?(Roofing )?felt|underlayment|starter|ridge|\bhip\b|drip|valley|flashing|\bice\b|membrane|barrier|sheathing|\bdeck', re.I)
INSTALL = re.compile(r'(comp\. shingle rfg|shingle roofing|Laminated|3 tab|Metal roofing|Tile roofing|Modified bitumen|Built-up|Membrane roofing)', re.I)
ITEM = re.compile(r'^\s*\d+[a-z]?\.\s+(.*?)\s{2,}([\d,]+\.\d\d)\s+(SQ|SF|LF|EA)\b')

def parse_xact(t):
    d = {}
    t = '\f'.join(pg for pg in t.split('\f') if not re.search(r'guide to reading your adjuster summary|sample guide to your adjuster summary|Insured:\s+John Smith', pg, re.I))
    L = t.split('\n')
    head = '\n'.join(L[:60])
    d['contractor'] = bool(re.search(r'DIVERSITY (ROOFING|CONTRACTING)', '\n'.join(L[:8]))) or bool(re.search(r'Estimator:\s+Diversity', t, re.I)) or len(re.findall(r'^\s*DIVERSITY (?:ROOFING|CONTRACTING)(?: LLC)?\s*$', t, re.M)) >= 2
    for i, l in enumerate(L[:80]):
        m = re.search(r'Property:\s+(.+?)(?:\s{2,}|$)', l)
        if m and not d.get('address'):
            street = m.group(1).strip(); city = ''
            if not re.match(r'\d', street) or street.endswith(':'): continue
            for j in range(i + 1, min(i + 4, len(L))):
                c = re.search(r'([A-Za-z .\'-]{2,40}),\s*([A-Z]{2})\s+(\d{5})', L[j])
                if c: city = c.group(0); break
            d['address'] = (street + ', ' + city) if city else street
    if not d.get('address'):
        for i in range(1, min(60, len(L))):
            c = re.search(r"([A-Za-z .'-]{2,40}),\s*([A-Z]{2})\s+(\d{5})", L[i])
            if not c: continue
            col = c.start(); prev = L[i - 1]
            st = re.search(r"(\d{1,6} [A-Za-z0-9 .'#-]{3,50}?)(?:\s{2,}|$)", prev[max(0, col - 6):])
            if st and not re.search(r'P\.?\s*O\.?\s*Box|Suite|Ste\b', st.group(1), re.I):
                d['address'] = st.group(1).strip() + ', ' + c.group(0).strip(); d['addressFallback'] = True; break
    if d.get('address'): d['address'] = re.sub(r'\s+', ' ', d['address']).strip()
    g = lambda pat, src=head: (re.search(pat, src) or [None, None])[1]
    d['insured'] = None  # names are not kept
    d['carrier'] = (g(r'Insurance Company:\s+(.+?)(?:\s{2,}|$)') or g(r'Company:\s+(.+?)(?:\s{2,}|$)') or '').strip() or None
    d['claimPrinted'] = bool(re.search(r'Claim Number', head))
    d['estimateDate'] = g(r'Date Est\. Completed:\s+(\d{1,2}/\d{1,2}/\d{4})') or g(r'Date Entered:\s+(\d{1,2}/\d{1,2}/\d{4})')
    d['source'] = g(r'Source\s*-\s*([A-Za-z ]+?)(?:\s{2,}|\(|$)', t)
    # sketch totals: the Grand Total Areas block when present, else the sum of the per-section sketch lines
    gt = re.search(r'Grand Total Areas:(.{0,1500})', t, re.S)
    sk = {}
    blk = gt.group(1) if gt else ''
    for key, lab in [('surfaceAreaSf', 'Surface Area'), ('squares', 'Number of Squares'), ('perimeterLf', 'Total Perimeter Length'), ('ridgeLf', 'Total Ridge Length'), ('hipLf', 'Total Hip Length')]:
        m = re.search(r'([\d,]+\.\d\d)\s+' + lab, blk); sk[key] = num(m.group(1)) if m else None
    sections = [num(x) for x in re.findall(r'([\d,]+\.\d\d)\s+Surface Area\s+[\d,]+\.\d\d\s+Number of Squares', t)]
    d['sketch'] = sk; d['sketchFromGrandTotal'] = bool(gt and sk.get('surfaceAreaSf') is not None)
    d['sketchSectionsSf'] = sections
    tear, inst, items = [], [], 0
    QTY = re.compile(r'^\s*([\d,]+\.\d\d)\s+(SQ|SF|LF|EA)\b')
    HEADL = re.compile(r'^\s*\d+[a-z]?\.\s+(\S.*?)\s*$')
    for i, l in enumerate(L):
        m = ITEM.match(l); first = q = u = None; nxt = ''
        if m:
            first, q, u = m.group(1), num(m.group(2)), m.group(3)
            nxt = L[i + 1].strip() if i + 1 < len(L) and not ITEM.match(L[i + 1]) else ''
        else:
            h = HEADL.match(l)
            if h:   # description on one line, quantity on one of the next two (Allstate / two-line layouts)
                for j in (i + 1, i + 2):
                    if j < len(L):
                        qm = QTY.match(L[j])
                        if qm: first, q, u = h.group(1), num(qm.group(1)), qm.group(2); break
                        if HEADL.match(L[j]) or ITEM.match(L[j]): break
                        nxt += ' ' + L[j].strip()
        if first is None: continue
        items += 1
        if u != 'SQ': continue
        desc = first + ' ' + nxt
        if re.search(r'per SHINGLE', desc, re.I): continue
        if TEAR.search(desc) and not NOT_AREA.search(first): tear.append({'desc': first[:70], 'sq': q})
        elif INSTALL.search(desc) and not NOT_AREA.search(first) and not re.search(r'Tear off|Remove', first, re.I): inst.append({'desc': first[:70], 'sq': q})
    d['tearOff'] = tear; d['install'] = inst; d['lineItems'] = items
    d['tearOffSq'] = round(sum(x['sq'] for x in tear), 2) if tear else None
    d['installSq'] = round(sum(x['sq'] for x in inst), 2) if inst else None
    return d

def kind_of(t):
    if len(t.strip()) < 200: return 'no-text'
    if re.search(r'Length measurement report', t) and re.search(r'Total roof area', t): return 'roofr'
    if re.search(r'DESCRIPTION\s+(QUANTITY|QTY)|Number of Squares|Grand Total Areas', t): return 'xact'
    if re.search(r'Total Roof Area\s*=', t) and 'Eagle View' in t or 'EagleView' in t and re.search(r'Total Roof Facets\s*=', t): return 'eagleview'
    if re.search(r'Prepared For:', t) and re.search(r'Roof Area\s+[\d,]+\s*sq ft', t): return 'gaf'
    if re.search(r'Prepared For:', t) and re.search(r'Top View|Side Views', t): return 'gaf-partial'
    return 'other'

seen = {}
with open(OUT, 'w') as out:
    for f in sorted(glob.glob(os.path.join(RAW, '*.pdf'))):
        b = open(f, 'rb').read(); h = hashlib.sha256(b).hexdigest()[:16]
        base = os.path.basename(f)[:-4]; tp = os.path.join(TXT, base + '.txt')
        rec = {'file': base, 'sha': h, 'bytes': len(b)}
        if h in seen: rec.update(kind='duplicate', of=seen[h]); out.write(json.dumps(rec) + '\n'); continue
        seen[h] = base
        if not os.path.exists(tp):
            subprocess.run(['pdftotext', '-layout', f, tp], stderr=subprocess.DEVNULL, timeout=120)
        t = open(tp, errors='ignore').read() if os.path.exists(tp) else ''
        k = kind_of(t); rec['kind'] = k
        try:
            if k == 'roofr': rec.update(parse_roofr(t))
            elif k == 'gaf': rec.update(parse_gaf(t))
            elif k == 'eagleview': rec.update(parse_ev(t))
            elif k == 'xact': rec.update(parse_xact(t))
            elif k in ('other', 'gaf-partial'): rec['address'] = first_addr(t[:3000])[0]; rec['head'] = ' / '.join(x.strip() for x in t.split('\n') if x.strip())[:160]
        except Exception as e:
            rec['parseError'] = str(e)[:200]
        out.write(json.dumps(rec) + '\n')
