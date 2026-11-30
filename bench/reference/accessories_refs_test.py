#!/usr/bin/env python3
"""Checks the accessory counting rule on made-up estimate text (no customer data).
Run: python3 -I bench/reference/accessories_refs_test.py"""
import importlib.util, os, sys
here = os.path.dirname(os.path.abspath(__file__))
sp = importlib.util.spec_from_file_location('accessories_refs', os.path.join(here, 'accessories_refs.py'))
ar = importlib.util.module_from_spec(sp); sp.loader.exec_module(ar)
fails = 0


def check(name, text, want, other=None, painted=None):
    global fails
    counts, oth, pnt, _ = ar.count(ar.last_version(ar.read_lines(text)))
    got = {k: v for k, v in counts.items() if v is not None}
    ok = got == want and (other is None or len(oth) == other) and (painted is None or sum(p['qty'] for p in pnt) == painted)
    print(('ok   ' if ok else 'FAIL ') + name + ('' if ok else f'  got {got} other {len(oth)} painted {[p["qty"] for p in pnt]}  want {want}'))
    fails += not ok


HEAD = '     DESCRIPTION                                  QUANTITY UNIT PRICE        TAX        RCV\n'
L = lambda n, d, q, u='EA': f'     {n}. {d:<48}{q:>9.2f} {u}        10.00       1.00      11.00\n'

check('R&R, replace, detach and reset, paint and mastic', HEAD +
      L(1, 'Tear off, haul and dispose of comp. shingles', 30.0, 'SQ') + L(2, 'R&R Flashing - pipe jack', 4) + L(3, 'Prime & paint roof jack', 4) +
      L(4, "Roof vent - off ridge type - 4'", 2) + L(5, "Detach & Reset Roof vent - off ridge type - 6'", 1) +
      L(6, 'Digital satellite system - Detach & reset', 1) + L(7, 'Apply mastic around vent pipes to repair leakage', 6) +
      L(8, 'Continuous ridge vent - shingle-over style', 40.5, 'LF') + '     Totals: Roof                                   1.00      11.00\n',
      {'pipe_jack': 4, 'off_ridge_vent': 3, 'satellite_dish': 1, 'ridge_vent_lf': 40.5}, other=1, painted=4)

check('remove + replace of the same item is one item', HEAD +
      L(1, 'Remove Roof vent - turtle type - Metal', 3) + L(2, 'Roof vent - turtle type - Metal', 3) +
      L(3, 'Remove Continuous ridge vent - shingle-over style', 32, 'LF') + L(4, 'Continuous ridge vent - shingle-over style', 32, 'LF'),
      {'turtle_vent': 3, 'ridge_vent_lf': 32.0})

check('a line repeated on a continuation page is one line', HEAD + L(1, 'Flashing - pipe jack - lead', 5) + L(2, 'Exhaust cap - through roof - 6" to 8"', 1) +
      '\f     CONTINUED - Roof\n' + HEAD + L(2, 'Exhaust cap - through roof - 6" to 8"', 1) + L(3, 'R&R Roof mount power attic vent', 1),
      {'pipe_jack': 5, 'exhaust_cap': 1, 'power_vent': 1})

check('the same item in two sections is two items', HEAD + L(1, 'Flashing - pipe jack', 3) + '     Totals: House Roof     1.00  2.00\n' +
      HEAD + L(2, 'Flashing - pipe jack', 1) + '     Totals: Garage Roof    1.00  2.00\n', {'pipe_jack': 4})

check('one chimney, one skylight however many lines describe them', HEAD +
      L(1, 'R&R Chimney flashing - average (32" x 36")', 1) + L(2, 'R&R Saddle or cricket - up to 25 SF', 1) + L(3, 'R&R Flue cap', 1) +
      L(4, 'R&R Fireplace - chimney chase cover - sheet metal', 1) + L(5, 'R&R Skylight flashing kit - dome', 2) + L(6, 'Skylight labor minimum', 1) +
      L(7, 'Solar electric panel - Detach & reset', 20) + L(8, 'Solar panel- mounting hardware- Detach & reset', 20),
      {'chimney': 1, 'skylight': 2, 'solar_panel': 20})

check('description on one line, quantity on the next', '       DESCRIPTION            QUANTITY  UNIT PRICE   TAX   RCV\n' +
      '       6. Flashing - pipe jack\n                               7.00 EA          54.22         31.31\n' +
      '       7. R&R Continuous ridge vent - shingle-over style\n                             36.00 LF           11.70         34.75\n' +
      "       8. Detach & Reset Roof vent - turbine type\n                               2.00 EA          81.49          0.10\n",
      {'pipe_jack': 7, 'ridge_vent_lf': 36.0, 'turbine': 2})

check('table layout: number, tear out / replace, coverage, quantity, price, unit',
      'Description                               Coverage     Quantity   Unit Price   Per   RC\n' +
      '      12 Tear Out - Roof Vent, Off-Ridge, 72"      Coverage A            2                $48.42    EA           $96.84\n' +
      '      13 Replace - Roof Vent, Off-Ridge, 72"       Coverage A            2              $177.89     EA          $355.78\n' +
      '      14 Tear Out - Flashing, Pipe Jack, Lead      Coverage A            3                $11.99    EA           $35.97\n' +
      '      15 Replace - Flashing, Pipe Jack, Lead       Coverage A            3              $101.87     EA          $305.61\n',
      {'off_ridge_vent': 2, 'pipe_jack': 3})

check('two versions in one file: the last one printed is the estimate',
      HEAD + L(1, 'Tear off, haul and dispose of comp. shingles', 30, 'SQ') + L(2, 'Drip edge', 250, 'LF') + L(3, 'Flashing - pipe jack', 4) + L(4, "Roof vent - off ridge type - 4'", 2) + L(5, 'Chimney flashing - small (24" x 24")', 1) + L(6, 'Roofing felt - 30 lb.', 30, 'SQ') +
      '\f' + HEAD + L(1, 'Tear off, haul and dispose of comp. shingles', 30, 'SQ') + L(2, 'R&R Drip edge', 250, 'LF') + L(3, 'Flashing - pipe jack', 4) + L(4, "R&R Roof vent - off ridge type - 4'", 2) + L(5, 'Chimney flashing - average (32" x 36")', 1) + L(6, 'Roofing felt - 30 lb.', 30, 'SQ'),
      {'pipe_jack': 4, 'off_ridge_vent': 2, 'chimney': 1})

check('nothing printed stays unknown; material tables and zero quantities are not counts', HEAD + L(1, 'Laminated - comp. shingle rfg. - w/out felt', 33, 'SQ') + L(2, 'Digital satellite system - Detach & reset', 0) +
      '      RFGPFLASH            Flashing - pipe jack - galvanized or plastic - up to 4"     4.00 EA   @        15.370      61.47\n' +
      L(3, 'Heat/AC register - Mechanically attached - Detach & reset', 2) + L(4, 'Bathroom ventilation fan cover - Detach & reset', 1), {})

sc = ar.scope_of
for name, got, want in [
    ('scope: removal matches the sketch', sc(30.0, 3010.0, [3010.0], [])[0], 'whole'),
    ('scope: removal matches the sketch sections without the grand total', sc(26.8, 2927.0, [2061.5, 618.4, 2927.0], [])[0], 'whole'),
    ('scope: removal matches a measurement report', sc(30.0, None, [], [2900.0])[0], 'whole'),
    ('scope: removal smaller than the roof', sc(11.0, 3480.0, [3480.0], [])[0], 'partial'),
    ('scope: repair with no removal line', sc(None, 3480.0, [3480.0], [])[0], 'partial'),
    ('scope: removal with nothing to compare stays unknown', sc(36.7, None, [], [])[0], 'unknown')]:
    ok = got == want; fails += not ok; print(('ok   ' if ok else 'FAIL ') + name + ('' if ok else f'  got {got}'))
print('\n%d failed' % fails)
sys.exit(1 if fails else 0)
