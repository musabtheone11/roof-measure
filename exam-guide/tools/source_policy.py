"""Source policy: what may back a fact in the guide.

Owner rule (round 2): nothing goes in unless it comes straight from the 11 DBPR books, or a practice test made for
the Florida roofing contractor exam confirms it.

Books: R46 OSHA (29 CFR 1926 plus the 1903, 1904 and 1910 parts the NSC book prints), R95 SMACNA, R116 RC&E,
R157 to R161 NRCA manuals, R200 FBC Building 2023, R201 FBC Test Protocols (RAS, TAS), R38 Walker's.
Florida keys: Brainscape Tim Pulice Florida Exams pack (trade decks), Brainscape J Williams Roofing pack,
Open Exam Prep fl-roofing-contractor pages.

classify(text) -> {'verdict': book|mixed|nonbook|flkey|none, 'book': [...], 'nonbook': [...]}
is_fl_deck(url, label) -> True for a Florida roofing exam deck.
"""
import re

BOOK_CODES = r'(?:46|95|116|157|158|159|160|161|200|201|38)'
OSHA_1910_IN_BOOK = r'(?:12|134|147|1020|1200)'

BOOK_PATS = [
    rf'\bR{BOOK_CODES}\b',
    r'RC&E', r'\bNRCA\b', r'\bSMACNA\b', r"\bWalker(?:'s|s)?(?![\w'])(?! key)",
    # FBC Building only: not FBC-P, FBCEB, FBCR, FBC Residential, Existing, Plumbing, Energy, Mechanical, Fuel Gas
    r'\bFBC(?![- ]?(?:EB|P|R|E|M|FG)\b)(?! ?(?:Existing|Plumbing|Residential|Energy|Mechanical|Fuel|Accessib))\b',
    r'\bRAS ?\d', r'\bTAS ?\d', r'\bHVHZ\b(?= ?\d)',
    r'(?<![\d.])1926\.\d', r'(?<![\d.])190[34]\.\d', rf'(?<![\d.])1910\.{OSHA_1910_IN_BOOK}(?![\d])',
    r'29 CFR (?:Part )?19(?:26|03|04)\b', r'\bSubpart [A-Z]{1,2}\b',
    r'\bTable D-\d\b', r'\bTable E-\d\b', r'\bOSHA (?:book|NSC)\b', r'\bW \d{2,3}\b',
]
NONBOOK_PATS = [
    r'\bFBC ?-? ?EB\b', r'\bFBCEB\b', r'\bFBC[- ]?Existing', r'\bExisting Building\b',
    r'\bFBC[- ]?P\b', r'\bFBC[- ]?Plumbing', r'\bFPC\b', r'\bIPC\b', r'\bPlumbing Code\b',
    r'\bFBCR\b', r'\bFBC[- ]?R\b', r'\bFBC[- ]?Residential', r'\bFBC[- ]?E(?:nergy)?\b', r'\bFBC[- ]?M(?:echanical)?\b',
    r'\bIRC\b', r'\bIBC\b', r'\bIFC\b', r'\bIECC\b', r'\bNFPA\b', r'\bFFPC\b', r'\bFire Prevention Code\b',
    r'\b61G20\b', r'\bF\.S\.', r'\bFla\. ?Stat', r'\bFlorida Statutes?\b', r'\bs\. ?(?:489|553)\b', r'\bch\. ?(?:489|553)\b',
    r'\bASTM\b', r'\bANSI\b', r'\bUL ?\d', r'\bFM ?\d', r'\bFM Global\b', r'\bFRSA', r'\bTRI\b', r'\bIIBEC\b', r'\bCERTA\b',
    r'\bSPFA\b', r'\bBCSI\b', r'\bARMA\b', r'\bICC-ES\b', r'\bRCI\b', r'\bNIOSH\b', r'\bMiami-Dade\b(?! County)',
    r'\bOSHA (?:3\d{3}|fact sheet|publication|quiz|training)', r'(?<![\d.])1910\.(?!' + OSHA_1910_IN_BOOK + r'(?![\d]))\d+',
    r'(?<![\d.])191[5-9]\.\d', r'\binspector\b', r'\b(?:CA|NC|AZ|LA|UT|NV|TX|IL|MI) key\b', r'\bOSHA quiz\b',
    r"\bWalker'?s key\b", r'^\s*key\s*$', r'\bkey\b(?! FL)(?<!FL key)',
    r'osha\.gov', r'\bOSHA (?:Focus Four|eTool|Recommended|Inspections|FOM|Top 10|trench|Protective|PPE|silica|cold|heat|'
    r'water|fall|SHIB|CPL|construction eTool|PIT)', r'\bOSH Act\b', r'\b29 USC\b', r'\b29 CFR 1902', r'\b40 CFR\b', r'\bCPL\b',
    r'\bFOM\b', r'\bBLS\b', r'bls\.gov', r'\bFS-\d', r'\bfact sheet\b', r'\bsearch\b', r'cdc\.gov', r'\bDOL\b', r'\bEHSO\b',
    r'Oregon OSHA', r'\bTDI\b', r'Penn State', r'Pecora', r'data sheet', r'nrca\.net', r'\bFRC\b', r'up\.codes summary',
    r'Cornell', r'\bLII\b', r'\bEPA\b', r'\b(?:Tremco|Sika|GAF|Carlisle|Firestone|Holcim|Johns Manville|Owens Corning|'
    r'CertainTeed|Polyglass|Siplast|Soprema|Karnak|Gardner|Towers)\b', r'\bmanufacturer', r'wikipedia', r'\bHSEBlog\b',
    r'\bExamzify\b', r'\bBrainscape\b', r'\bQuizlet\b', r'\bInterNACHI\b', r'\bNACHI\b', r'\bCSLB\b',
]
FLKEY_PAT = re.compile(r'\bFL key\b')
_book = [re.compile(p) for p in BOOK_PATS]
_non = [re.compile(p, re.I if p.startswith(r'\bOSHA') else 0) for p in NONBOOK_PATS]
# a bare section number such as {1507.2.9.3} or {1926.500b} names the FBC Building or the OSHA book
_bare_fbc = re.compile(r'^\s*(?:Table )?(?:1[0-9]|2[0-9]|[1-9])?\d{2}(?:\.\d+)*[a-z]?(?:,? ?(?:Exc\.?|Exception|item|note|Table)[\w .()]*)?\s*$')
_bare_osha = re.compile(r'^\s*19(?:26|03|04)\.\d+[a-z0-9]*\s*$')


def _hits(pats, text):
    out = []
    for p in pats:
        for m in p.finditer(text):
            out.append(m.group(0))
    return out


# standards the books themselves name (FBC, RAS and TAS cite ASTM, ANSI, UL and FM): fine next to a book cite
SOFT = re.compile(r'^(?:ASTM|ANSI|UL ?\d|FM ?\d|FM Global|Miami-Dade)', re.I)


MATH_PAT = re.compile(r"^\s*(?:math|arithmetic(?: check)?|Ohm'?s law arithmetic)\s*$", re.I)


def classify(text):
    t = (text or '').strip()
    if not t:
        return {'verdict': 'none', 'book': [], 'nonbook': []}
    if MATH_PAT.match(t):
        return {'verdict': 'math', 'book': [], 'nonbook': []}
    if FLKEY_PAT.search(t):
        rest = FLKEY_PAT.sub('', t)
        b = _hits(_book, rest)
        return {'verdict': 'flkey' if not b else 'book', 'book': b, 'nonbook': []}
    b = _hits(_book, t)
    n = _hits(_non, t)
    if not b and not n and (_bare_fbc.match(t) or _bare_osha.match(t)):
        b = [t]
    if b and n and all(SOFT.match(x) for x in n):
        n = []
    if b and n:
        v = 'mixed'
    elif b:
        v = 'book'
    elif n:
        v = 'nonbook'
    else:
        v = 'none'
    return {'verdict': v, 'book': b, 'nonbook': n}


FL_PACKS = ('packs/22724045', 'packs/23095312')
_BUSINESS = re.compile(r'contractors-manual|business|finance|lien|payroll|tax-|statute-489|employment|insurance|dbpr|'
                       r'dispute|contract-requirements|financial|entity|continuing-education|environmental', re.I)


_BANKS = None


def _approved_banks():
    """Extra Florida roofing trade exam banks the builder approved after checking them (rounds/fl_banks.json)."""
    global _BANKS
    if _BANKS is None:
        import json, os
        p = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'rounds', 'fl_banks.json')
        try:
            _BANKS = tuple(b['url'].lower() for b in json.load(open(p, encoding='utf-8')) if b.get('approved'))
        except (OSError, ValueError):
            _BANKS = ()
    return _BANKS


def is_fl_deck(url='', label=''):
    u = (url or '').lower()
    s = (label or '').lower()
    if _BUSINESS.search(u) or 'contractors manual' in s:
        return False
    if any(p in u for p in FL_PACKS) or 'fl-roofing-contractor' in u:
        return True
    if u and any(u.startswith(b) for b in _approved_banks()):
        return True
    if not u and ('j williams' in s or 'pulice' in s):
        return True
    return False


if __name__ == '__main__':
    import sys
    for a in sys.argv[1:]:
        print(a, classify(a))
