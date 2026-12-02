'use strict';
/* supplement.js - the supplement path's rules: the carrier's estimate (EstimateReader.readCarrierEstimate) against the
 * measured roof -> S lines, each with a reason in the company's supplement style (what the carrier wrote, what the
 * measurement or the code shows, the arithmetic). Rules from docs/superpowers/specs/2026-12-01-three-paths-supplement-design.md.
 * Never a made-up price or quantity: carrier, price list, measured roof, or a price the owner typed (supPrice).
 * An S line adds only the difference over the carrier's line. */
(function (root) {
  const r2 = (x) => Math.round((x + 1e-9) * 100) / 100;
  const ceil3 = (x) => r2(Math.ceil(x * 3 - 1e-6) / 3);          // up to the bundle (1/3 SQ)
  const f2 = (x) => r2(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const lf = (x) => f2(x) + ' LF';
  // descriptions when the price table is not loaded (tests); the app uses XM_PRICE_ITEMS
  const SUP_DESC = {
    drip: 'Drip edge', starter: 'Asphalt starter - universal starter course', sealant: 'Apply roofing sealant/cement - per LF',
    renail: 'Re-nailing of roof sheathing - complete re-nail', mb_rem: 'Remove Modified bitumen roof', mb: 'Modified bitumen roof',
    paint_jack: 'Prime & paint roof jack', paint_vent: 'Prime & paint roof vent', tape: 'Water barrier joint taping - Mod. bitumen - 4" seam tape',
    haul: 'Haul debris - per pickup truck load - including dump fees', ridgecap: 'Hip / Ridge cap - Standard profile - composition shingles',
    ridgecap3: 'Hip / Ridge cap - cut from 3 tab - composition shingles', valley: 'Valley metal', step: 'Step flashing',
    wallflash: 'R&R Aluminum sidewall/endwall flashing - color finish', steep79: 'Additional charge for steep roof - 7/12 to 9/12 slope',
    steep1012: 'Additional charge for steep roof - 10/12 - 12/12 slope', steep12: 'Additional charge for steep roof greater than 12/12 slope',
    high: 'Additional charge for high roof (2 stories or greater)',
  };
  const descOf = (key) => (typeof XM_PRICE_ITEMS !== 'undefined' && XM_PRICE_ITEMS[key] ? XM_PRICE_ITEMS[key][0] : SUP_DESC[key] || key);
  const unitOf = (key) => (typeof XM_PRICE_ITEMS !== 'undefined' && XM_PRICE_ITEMS[key] ? XM_PRICE_ITEMS[key][1] : null);

  // ------------------------------------------------------------------ trades (for the O&P rule)
  const NOT_A_TRADE = /tear off|tear-off|\bremove\b|haul|dumpster|debris|clean(ing)?\b|contents?\b|content manipulation|permit|fees\b|taxes|mask and prep|floor protection|containment|labor minimum|supervision/i;
  const TRADES = [
    ['roofing', /shingle|roof|felt|drip edge|flashing|ridge|starter|bitumen|underlayment|vent|jack|sheathing|valley|water barrier|ice (&|and) water|re-?nail/i],
    ['drywall', /drywall|sheetrock|gypsum|tape(,| and)? float/i], ['insulation', /insulation|\bbatt\b|blown-in/i],
    ['ceiling', /acoustic|popcorn|ceiling tile|suspended ceiling|ceiling grid/i], ['painting', /\bpaint|primer|\bpva\b|stain\b|seal(er)? .*(surface|ceiling|wall)/i],
    ['flooring', /carpet|vinyl|laminate floor|hardwood|tile floor|floor(ing)?\b(?!.*protection)/i], ['electrical', /light fixture|ceiling fan|outlet|switch|electric|smoke detector/i],
    ['hvac', /hvac|heat\/ac register|register|duct|a\/c\b/i], ['plumbing', /plumb|toilet|sink|faucet|supply line|water heater/i],
    ['framing', /framing|joist|rafter|\bstud/i], ['gutters', /gutter|downspout/i], ['windows & doors', /window|door\b|skylight/i],
  ];
  function supTrades(lines) {
    const out = [];
    for (const l of lines || []) {
      const d = String(l.description || ''); if (!d || NOT_A_TRADE.test(d)) continue;
      const t = TRADES.find(([, re]) => re.test(d)); if (t && !out.includes(t[0])) out.push(t[0]);
    }
    return out;
  }

  // ------------------------------------------------------------------ the rules
  function supFind(carrier, m, opts = {}) {
    const list = (carrier && carrier.meta && carrier.meta.priceList) || opts.priceList || null;
    const priceFn = opts.price || (typeof xmListPrice === 'function' ? xmListPrice : () => ({ price: null }));
    const areas = (carrier && carrier.areas) || [];
    const all = areas.flatMap((a) => a.lines.map((l) => ({ ...l, area: a.name })));
    const mainArea = (areas.find((a) => a.lines.some((l) => /shingle|roof/i.test(l.description))) || areas[0] || { name: 'Roof' }).name;
    const sLines = [], handCheck = [];
    const has = (re, not) => all.filter((l) => re.test(l.description) && !(not && not.test(l.description)));
    const fromList = (key, quantity, unit, reason, extra = {}) => {
      const p = priceFn(key, list) || {}; const typed = typeof supPrice === 'function' ? supPrice(descOf(key), unit) : null;
      const unitPrice = p.price != null ? p.price : typed; const priceSource = p.price != null ? (p.fallback ? 'list-other-month' : 'list') : typed != null ? 'typed' : null;
      sLines.push({ key, area: mainArea, section: 'dwelling', description: descOf(key), quantity: r2(quantity), unit: unitOf(key) || unit, unitPrice, priceSource, priceFrom: p.from || null, reason, ...extra });
    };
    const fromCarrier = (key, line, quantity, reason, extra = {}) => sLines.push({ key, area: line.area || mainArea, section: 'dwelling', description: line.description, quantity: r2(quantity), unit: line.unit, unitPrice: line.unitPrice, priceSource: 'carrier', priceFrom: list, reason, carrierLine: line.n, ...extra });
    if (!m) { const tr = supTrades([...all, ...(opts.extra || [])]); return { sLines, handCheck, trades: tr, op: opts.opOverride != null ? !!opts.opOverride : tr.length >= 2, waiting: true }; }

    // shingles: like kind (the carrier's own line), waste by roof shape
    const shingles = has(/comp\. shingle roofing|shingle rfg|laminated - comp|3 tab - 25 yr/i, /remove|tear off|haul|starter|ridge|hip \//i);
    const tab3 = shingles.some((l) => /3 tab/i.test(l.description));
    if (shingles.length) {
      if (shingles.some((l) => l.unit !== 'SQ')) handCheck.push({ description: 'Shingles (carrier line ' + shingles.map((l) => l.n).join(', ') + ')', why: 'The carrier prices the shingles in ' + shingles[0].unit + ', not SQ; check the waste by hand.' });
      else {
        const C = r2(shingles.reduce((s, l) => s + l.quantity, 0)); const SQ = r2(m.SQ);
        const edge = (m.hips || 0) + (m.ridges || 0) + (m.rakes || 0); const hip = edge > 0 && (m.hips || 0) / edge > 0.5;
        const w = Math.max(Number.isFinite(m.recWaste) ? m.recWaste : 10, hip ? 15 : 0);
        const x = r2(SQ * (1 + w / 100)), need = ceil3(SQ * (1 + w / 100)), diff = r2(need - C);
        if (diff > 0.004) {
          const ln = shingles[0]; const pct = SQ ? Math.round((C / SQ - 1) * 1000) / 10 : 0;
          fromCarrier('shingle_waste', ln, diff, `Carrier line ${ln.n} allows ${f2(C)} SQ on the measured ${f2(SQ)} SQ, about ${pct}% waste. ` +
            (hip ? `The roof has ${lf(m.hips)} of hips, more than half of its hip, ridge and rake length, so it cuts at 15%` : `The roof report's waste for this roof is ${w}%`) +
            `: ${f2(SQ)} SQ x ${(1 + w / 100).toFixed(2)} = ${f2(x)} SQ, rounded up to the bundle = ${f2(need)} SQ, less the carrier's ${f2(C)} SQ = ${f2(diff)} SQ additional.`,
            { description: `${ln.description} (additional waste to ${w}%${hip ? ', hip roof' : ''})` });
        }
      }
    }

    // tear-off and underlayment: the measured squares
    for (const [re, not, what] of [[/tear off|remove .*shingle/i, /bitumen/i, 'tear-off'], [/roofing felt|underlayment/i, /water barrier|ice (&|and) water/i, 'underlayment']]) {
      const ls = has(re, not); if (!ls.length) continue;
      if (ls.some((l) => l.unit !== 'SQ')) { handCheck.push({ description: `${what} (carrier line ${ls.map((l) => l.n).join(', ')})`, why: `The carrier uses ${ls[0].unit}; check by hand.` }); continue; }
      const C = r2(ls.reduce((s, l) => s + l.quantity, 0)), d = r2(r2(m.SQ) - C);
      if (d > 0.05) fromCarrier(what === 'tear-off' ? 'tearoff' : 'felt', ls[0], d, `Carrier line ${ls[0].n} allows ${f2(C)} SQ; the measured roof is ${f2(m.SQ)} SQ, ${f2(d)} SQ more.`);
    }

    // lengths along the roof edges and intersections
    const er = (m.eaves || 0) + (m.rakes || 0);
    const edgeRules = [
      ['drip', /drip edge/i, null, er, `eaves and rakes (${lf(m.eaves || 0)} + ${lf(m.rakes || 0)})`, true],
      ['starter', /starter/i, null, er, `eaves and rakes (${lf(m.eaves || 0)} + ${lf(m.rakes || 0)})`, !tab3],
      [tab3 ? 'ridgecap3' : 'ridgecap', /ridge cap|hip \/ ridge/i, /vent/i, (m.hips || 0) + (m.ridges || 0), `hips and ridges (${lf(m.hips || 0)} + ${lf(m.ridges || 0)})`, true],
      ['valley', /valley/i, /ice|water/i, m.valleys || 0, 'valleys', true],
      ['step', /step flashing/i, null, m.step || 0, 'step flashing (roof to wall)', true],
      ['wallflash', /counter|apron|sidewall|endwall|wall flashing/i, null, m.wall || 0, 'wall flashing (roof to wall, head)', true],
    ];
    let dripAfter = 0;
    for (const [key, re, not, M, what, addIfMissing] of edgeRules) {
      const ls = has(re, not); const C = r2(ls.reduce((s, l) => s + l.quantity, 0));
      if (key === 'drip') dripAfter = Math.max(C, r2(M));
      if (M < 0.5) continue;
      if (ls.some((l) => l.unit !== 'LF')) { handCheck.push({ description: `${ls[0].description} (carrier line ${ls.map((l) => l.n).join(', ')})`, why: `The carrier uses ${ls[0].unit}; the roof measures ${lf(M)} of ${what}.` }); continue; }
      if (!ls.length) { if (addIfMissing) fromList(key, M, 'LF', `The carrier has no line for this. The roof measures ${lf(M)} of ${what}.`); continue; }
      const d = r2(M - C);
      if (d > Math.max(1, 0.02 * M)) fromCarrier(key, ls[0], d, `Carrier line ${ls[0].n} allows ${lf(C)}; the roof measures ${lf(M)} of ${what}, ${lf(d)} more.`);
    }

    // roofing cement where the drip edge meets the underlayment and shingles
    if (!has(/roofing (sealant|cement)|sealant\/cement|roof cement/i).length && dripAfter > 0.5)
      fromList('sealant', dripAfter, 'LF', `FBC R905.2.8.5 requires roofing cement where the drip edge meets the underlayment and shingles. The quantity matches the drip edge length (${lf(dripAfter)}).`);

    // sealed roof deck (FBC R905.1.1.1) when the carrier has no secondary water barrier
    if (!has(/water barrier|seam tape|self-adhering|ice (&|and) water.*(entire|deck)|sealed (roof )?deck/i).length && m.area > 1)
      fromList('tape', m.area, 'SF', `FBC R905.1.1.1 requires a sealed roof deck (secondary water barrier) when the roof covering is replaced. The quantity is the measured roof area of ${f2(m.area)} SF.`);

    // code re-nailing of the deck (houses permitted before 2002, or year unknown)
    const oldHouse = m.yearBuilt == null || +m.yearBuilt < 2002;
    const renailed = has(/re-?nail/i).length > 0;
    if (!renailed && oldHouse && m.area > 1)
      fromList('renail', m.area, 'SF', `FBC Existing Building 706.7.1 requires the roof deck to be re-nailed to current fastening when the roof covering is removed${has(/tear off/i).length ? ', and the carrier tears off the roof on line ' + has(/tear off/i)[0].n : ''}. This is code-required re-fastening of the existing deck, not decking. The quantity is the measured roof area of ${f2(m.area)} SF.`, { section: 'ol' });

    // a measured low-slope section the carrier did not scope
    if ((m.flat || 0) > 1 && !has(/modified bitumen|roll roofing|membrane roof|built-up|low slope/i).length) {
      const FA = 'Flat Roof (Low Slope)', q = r2(m.flat / 100);
      fromList('mb_rem', q, 'SQ', `The roof report measures ${f2(m.flat)} SF of low-slope roof that the carrier did not scope. Tearing off the shingles breaks the membrane's tie-in at the eaves, so it cannot be re-tied watertight without replacing it.`, { area: FA });
      fromList('mb', q, 'SQ', `Replaces the ${f2(m.flat)} SF low-slope section the carrier measured nothing for; the shingle tie-in cannot be made watertight against the old membrane.`, { area: FA });
      if (oldHouse && !renailed) fromList('renail', m.flat, 'SF', `The FBC Existing Building 706.7.1 re-nailing requirement applies to this section once its covering is removed. The quantity is the measured flat area of ${f2(m.flat)} SF.`, { area: FA, section: 'ol' });
    }

    // new metal jacks and vents are primed and painted to match the roof
    const jacks = has(/pipe jack|roof jack|flashing - pipe/i, /paint/i).filter((l) => l.unit === 'EA'); const nj = jacks.reduce((s, l) => s + l.quantity, 0);
    if (nj > 0 && !has(/paint.*jack/i).length) fromList('paint_jack', nj, 'EA', `The carrier installs ${nj} new pipe jack${nj > 1 ? 's' : ''} (line ${jacks.map((l) => l.n).join(', ')}). They are primed and painted to match the roof, as on the original installation.`);
    const vents = has(/roof vent|turtle|off ridge|exhaust cap|power attic/i, /paint|ridge vent/i).filter((l) => l.unit === 'EA'); const nv = vents.reduce((s, l) => s + l.quantity, 0);
    if (nv > 0 && !has(/paint.*vent/i).length) fromList('paint_vent', nv, 'EA', `The carrier replaces ${nv} roof vent${nv > 1 ? 's' : ''} (line ${vents.map((l) => l.n).join(', ')}). New metal vents are primed and painted to match the roof and resist corrosion.`);

    // steep and high charges when the carrier left them out
    if (!has(/steep/i).length) for (const [k, q, band] of [['steep79', m.steep79, '7/12 to 9/12'], ['steep1012', m.steep1012, '10/12 to 12/12'], ['steep12', m.steep12, 'over 12/12']])
      if ((q || 0) > 0.05) fromList(k, q, 'SQ', `The roof report measures ${f2(q)} SQ of roof at ${band}; the carrier has no steep charge.`);
    if (!has(/high roof|2 stories/i).length && (m.twoStorySQ || 0) > 0.05) fromList('high', m.twoStorySQ, 'SQ', `The roof report measures ${f2(m.twoStorySQ)} SQ of roof two or more stories up; the carrier has no high-roof charge.`);

    // debris haul-off
    if (!has(/haul|dumpster/i).length) fromList('haul', 1, 'EA', 'The carrier has no haul-off for the roofing tear-off.');

    const trades = supTrades([...all, ...sLines, ...(opts.extra || [])]);
    return { sLines, handCheck, trades, op: opts.opOverride != null ? !!opts.opOverride : trades.length >= 2, waiting: false };
  }

  // ------------------------------------------------------------------ prices the owner typed (kept in this browser)
  const PKEY = 'rm.supPrices';
  const pkey = (desc, unit) => String(desc || '').toLowerCase().replace(/\s+/g, ' ').trim() + '|' + String(unit || '').toUpperCase();
  const pread = () => { try { return JSON.parse(localStorage.getItem(PKEY) || '{}') || {}; } catch (_) { return {}; } };
  function supPrice(desc, unit) { const v = pread()[pkey(desc, unit)]; return Number.isFinite(v) ? v : null; }
  function supSetPrice(desc, unit, price) { const all = pread(); if (price == null || !isFinite(price)) delete all[pkey(desc, unit)]; else all[pkey(desc, unit)] = +price; try { localStorage.setItem(PKEY, JSON.stringify(all)); } catch (_) { /* storage blocked */ } }

  // ------------------------------------------------------------------ Claude reviews the CompanyCam photos
  // The packet is plain text: no token, no photo bytes. Claude opens the CompanyCam project with its own connector.
  function supPacket(job) {
    const c = job.carrier || { meta: {}, areas: [] }; const lines = c.areas.flatMap((a) => a.lines.map((l) => ({ ...l, area: a.name })));
    const m = job.measured || {}; const sup = job.sup || { sLines: [] };
    const out = [
      'Supplement review for Diversity Contracting LLC (use the diversity-supplement skill and the CompanyCam connector).',
      `Property: ${job.address || ''}`,
      job.project ? `CompanyCam project ${job.project.id} (${job.project.name || ''}): review every roof and interior photo.` : 'No CompanyCam project was found for this address; ask the owner for photos.',
      `Carrier estimate: ${c.meta.carrier || 'carrier'}, price list ${c.meta.priceList || 'not stated'}, dated ${c.meta.estimateDate || 'not stated'}, RCV ${c.meta.rcv != null ? c.meta.rcv : 'not stated'}; ${lines.length} carrier lines:`,
      ...lines.map((l) => `  ${l.area} | ${l.n}. ${l.description} | ${l.quantity} ${l.unit} @ ${l.unitPrice}`),
      `Measured roof: ${r2(m.SQ || 0)} SQ, ${r2(m.area || 0)} SF; eaves ${r2(m.eaves || 0)} LF, rakes ${r2(m.rakes || 0)} LF, hips ${r2(m.hips || 0)} LF, ridges ${r2(m.ridges || 0)} LF, valleys ${r2(m.valleys || 0)} LF, step ${r2(m.step || 0)} LF, wall ${r2(m.wall || 0)} LF, flat ${r2(m.flat || 0)} SF.`,
      `Already added by the app (${sup.sLines.length}):`, ...sup.sLines.map((s) => `  S ${s.area} | ${s.description} | ${s.quantity} ${s.unit}`),
      'Add only what the photos show and the carrier and the app have not covered (interior rooms, damage, accessories). Never repeat a carrier line or an app line.',
      'Reply with one JSON array only, one object per item: {"description": Xactimate wording, "quantity": number, "unit": "SF|LF|SQ|EA|SY", "area": room or roof area as named above (new rooms allowed), "section": "dwelling" or "ol", "reason": one to three sentences naming the photo, "photoIds": [CompanyCam photo ids]}.',
    ];
    return out.join('\n');
  }
  const CLAUDE_MAX = 7000;
  function supClaudeURL(packet) { return packet.length <= CLAUDE_MAX ? 'https://claude.ai/new?q=' + encodeURIComponent(packet) : 'https://claude.ai/new'; }
  // Claude's JSON reply -> S lines (prices from the list, the owner's typed prices, or typed in the panel)
  const UNIT_OK = /^[A-Z]{2}$/;
  let claudeSeq = 0;
  // SUP_DESC as [description, unit] rows when the price table is not loaded (tests)
  const SUP_DESC_ITEMS = () => Object.fromEntries(Object.entries(SUP_DESC).map(([k, d]) => [k, [d, null]]));
  const nd = (x) => (typeof EstimateReader !== 'undefined' ? EstimateReader.normDesc(x) : String(x || '').toLowerCase().replace(/\s+/g, ' ').trim());
  function supImportClaude(text, opts = {}) {
    const errors = [], items = [];
    let raw = String(text || '').trim(); const fence = /```(?:json)?\s*([\s\S]*?)```/.exec(raw); if (fence) raw = fence[1].trim();
    let arr; try { arr = JSON.parse(raw); } catch (_) { return { items, errors: ['That is not the JSON list Claude was asked for. Paste only the JSON array.'] }; }
    if (!Array.isArray(arr)) arr = [arr];
    arr.forEach((o, i) => {
      if (!o || typeof o !== 'object') { errors.push(`Item ${i + 1} left out: it is not an item.`); return; }
      const q = +o.quantity; const ok = o && typeof o.description === 'string' && o.description.trim() && isFinite(q) && q > 0 && typeof o.unit === 'string' && typeof o.reason === 'string' && o.reason.trim();
      if (!ok) { errors.push(`Item ${i + 1} left out: it needs a description, a quantity above zero, a unit and a reason.`); return; }
      const unit = o.unit.trim().toUpperCase();
      if (!UNIT_OK.test(unit)) { errors.push(`Item ${i + 1} left out: "${unit.slice(0, 12)}" is not an Xactimate unit (SF, LF, SQ, EA, SY ...).`); return; }
      // the price: the carrier's line with the same description and unit, then the price list, then a price the owner
      // typed; a price written by Claude is never used (spec: no price from anywhere else)
      const want = nd(o.description); let unitPrice = null, priceSource = null, key = 'claude';
      const cl = opts.carrier ? opts.carrier.areas.flatMap((a) => a.lines).find((l) => nd(l.description) === want && l.unit === unit) : null;
      if (cl) { unitPrice = cl.unitPrice; priceSource = 'carrier'; }
      else {
        const items0 = typeof XM_PRICE_ITEMS !== 'undefined' ? XM_PRICE_ITEMS : SUP_DESC_ITEMS();
        const k = Object.keys(items0).find((kk) => nd(items0[kk][0]) === want && (!items0[kk][1] || items0[kk][1] === unit));
        const pf = opts.price || (typeof xmListPrice === 'function' ? xmListPrice : null);
        const lp = k && pf ? pf(k, opts.carrier && opts.carrier.meta ? opts.carrier.meta.priceList : null) : null;
        if (lp && lp.price != null) { unitPrice = lp.price; priceSource = lp.fallback ? 'list-other-month' : 'list'; key = k; }
        else { const typed = supPrice(o.description, unit); if (typed != null) { unitPrice = typed; priceSource = 'typed'; } }
      }
      items.push({ key, id: 'c' + (++claudeSeq), area: String(o.area || 'Roof').trim(), section: o.section === 'ol' ? 'ol' : 'dwelling', description: o.description.trim(), quantity: r2(q), unit,
        unitPrice, priceSource, reason: o.reason.trim(), photoIds: Array.isArray(o.photoIds) ? o.photoIds.map(String) : [] });
    });
    return { items, errors };
  }

  Object.assign(root, { supFind, supTrades, SUP_DESC, supPrice, supSetPrice, supPacket, supClaudeURL, supImportClaude });
})(typeof globalThis !== 'undefined' ? globalThis : this);
