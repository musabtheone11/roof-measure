'use strict';
/* cashquote.js - the cash Roof Replacement Proposal, made in the app (no other platform): cover, introduction,
 * measurements, the option with the all-in price, financing, scope and materials, agreement. Laid out like the
 * company's proposal template. Every quantity comes from the measured roof or a count the owner typed; the price is the
 * price the owner typed (per installed square plus extras, or one all-in figure). Nothing is priced from anywhere else. */
(function (root) {
  const r2 = (x) => Math.round(x * 100) / 100;
  const num = (v) => { const n = typeof v === 'string' ? parseFloat(v.replace(/[$,\s]/g, '')) : +v; return isFinite(n) ? n : NaN; };
  const PRODUCTS = {
    'oc-duration': { name: 'Owens Corning TruDefinition Duration', maker: 'Owens Corning' },
    'gaf-hdz': { name: 'GAF Timberline HDZ', maker: 'GAF' },
    'ct-landmark': { name: 'CertainTeed Landmark', maker: 'CertainTeed' },
  };
  const EXISTING = { lam: 'Laminated (architectural) shingle', tab3: '3 tab shingle' };
  const f2 = (x) => x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const plural = (n, one, many) => (n === 1 ? one : many);

  // measured roof totals (computeTotals) + the owner's entries -> everything the proposal prints
  function cqQuote(t, inp) {
    const errors = [];
    const len = (k) => r2((t && t.byType && t.byType[k] && t.byType[k].true) || 0);
    const area = r2((t && t.sloped) || 0);
    if (!(area > 0)) errors.push('Measure the roof first.');
    const waste = isFinite(num(inp.waste)) && num(inp.waste) >= 0 ? num(inp.waste) : 10;
    const squares = r2(area / 100), installed = r2(squares * (1 + waste / 100));
    const lengths = { eave: len('eave'), rake: len('rake'), ridge: len('ridge'), hip: len('hip'), valley: len('valley') };
    lengths.cap = r2(lengths.ridge + lengths.hip);
    const style = lengths.hip > 0 && lengths.rake > 0 ? 'Hip and gable' : lengths.hip > 0 ? 'Hip' : lengths.rake > 0 ? 'Gable' : 'Not determined';
    const p = PRODUCTS[inp.product] || PRODUCTS['oc-duration'];
    const cnt = (v) => { const n = Math.floor(num(v)); return n > 0 ? n : 0; };
    const pipes = cnt(inp.pipes), boxVents = cnt(inp.boxVents), chimney = !!inp.chimney, ridgeVent = !!inp.ridgeVent && lengths.ridge > 0;
    // price: only what the owner typed
    let price = null;
    const allIn = num(inp.allIn), per = num(inp.perSquare), extras = isFinite(num(inp.extras)) ? num(inp.extras) : 0;
    const total = allIn > 0 ? r2(allIn) : per > 0 && installed > 0 ? r2(per * installed + Math.max(0, extras)) : null;
    if (total == null) errors.push('Type the price: per installed square, or the all-in price.');
    else { const half = Math.floor(total * 100 / 2) / 100; price = { total, perSquare: allIn > 0 ? null : per, extras: allIn > 0 ? 0 : Math.max(0, extras), schedule: [{ label: 'At signing', amount: 0 }, { label: 'On material delivery (50%)', amount: half }, { label: 'On completion (50%)', amount: r2(total - half) }] }; }
    const edges = lengths.rake > 0 ? 'eaves and rakes' : 'eaves';
    const include = ['Tear off the existing shingle roof to the deck', 'Re-nail the roof deck to current code', 'Synthetic underlayment over the full deck', `New drip edge at all ${edges}, sealed per code`, 'Starter course at eaves', p.name + ' shingles'];
    if (lengths.cap > 0) include.push('Hip and ridge cap shingles');
    if (lengths.valley > 0) include.push(`New valley metal, ${Math.ceil(lengths.valley)} LF`);
    if (ridgeVent) include.push(`Shingle-over ridge vent, ${Math.ceil(lengths.ridge)} LF`);
    if (pipes) include.push(`${pipes} new lead pipe ${plural(pipes, 'flashing', 'flashings')}`);
    if (chimney) include.push('New chimney flashing');
    if (boxVents) include.push(boxVents === 1 ? 'New box vent' : `${boxVents} new box vents`);
    include.push('Permit, Notice of Commencement, inspections', 'Daily cleanup, magnet sweep, debris haul-off', '10-year workmanship warranty');
    const LF = (x) => f2(x) + ' LF';
    const materials = [{ material: 'Field shingles', product: p.name, qty: f2(installed) + ' SQ' }];
    if (lengths.cap > 0) materials.push({ material: 'Hip and ridge cap', product: p.maker + ' hip and ridge shingles', qty: LF(lengths.cap) });
    materials.push({ material: 'Starter course', product: p.maker + ' starter strip', qty: LF(lengths.eave) }, { material: 'Underlayment', product: 'Synthetic underlayment', qty: f2(squares) + ' SQ' }, { material: 'Drip edge', product: 'Aluminum drip edge', qty: LF(r2(lengths.eave + lengths.rake)) });
    if (lengths.valley > 0) materials.push({ material: 'Valley metal', product: 'Pre-formed valley metal', qty: LF(lengths.valley) });
    if (ridgeVent) materials.push({ material: 'Ridge vent', product: 'Shingle-over ridge vent', qty: LF(lengths.ridge) });
    if (pipes) materials.push({ material: 'Pipe flashings', product: 'Lead pipe boots', qty: pipes + ' EA' });
    if (chimney) materials.push({ material: 'Chimney flashing', product: 'Step and counter flashing', qty: '1 EA' });
    if (boxVents) materials.push({ material: 'Box vent', product: 'Metal roof vent', qty: boxVents + ' EA' });
    const deckSheet = num(inp.deckSheet) > 0 ? r2(num(inp.deckSheet)) : null;
    return { errors, area, squares, installed, waste, lengths, style, productName: p.name, maker: p.maker, existingText: EXISTING[inp.existing] || EXISTING.lam,
      pipes, boxVents, chimney, ridgeVent, edges, include, materials, price, deckSheet };
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { cqQuote, PRODUCTS }; return; }
  root.cqQuote = cqQuote;

  // ---------------------------------------------------------------- the proposal pages
  const e = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const usd = (x) => '$' + f2(x);
  const longDate = (iso) => { const d = iso ? new Date(iso + 'T12:00:00') : new Date(); return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }); };
  const CQ_CSS = `
.cq { font-family: "Liberation Sans", Arial, Helvetica, sans-serif; color: #1d2a36; }
.cq .xm-page { box-sizing: border-box; width: 8.5in; height: 11in; margin: 0 auto; background: #fff; display: flex; flex-direction: column; overflow: hidden; position: relative; padding: .55in .6in .45in; font-size: 9.5pt; line-height: 1.42; }
.cq .xm-page.cover { padding: 0; }
.cq .ph { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1.5px solid #c9a35e; padding-bottom: 8px; margin-bottom: 18px; }
.cq .ph img { height: .48in; } .cq .ph .r { text-align: right; } .cq .kick { color: #c9a35e; font-size: 7pt; letter-spacing: .06em; text-transform: uppercase; font-weight: bold; }
.cq .ph h1 { margin: 2px 0 0; font-size: 16pt; color: #1f4566; font-weight: bold; }
.cq .pf { margin-top: auto; border-top: 1px solid #c8d3df; padding-top: 6px; display: flex; justify-content: space-between; font-size: 6.5pt; color: #5b6b7a; }
.cq h3 { color: #c9a35e; font-size: 7pt; letter-spacing: .06em; text-transform: uppercase; margin: 16px 0 8px; }
.cq p { margin: 0 0 9px; }
.cq .ck { position: relative; padding-left: 16px; } .cq .ck::before { content: ""; position: absolute; left: 2px; top: 2px; width: 4px; height: 8px; border: solid #c9a35e; border-width: 0 1.8px 1.8px 0; transform: rotate(40deg); }
.cq .tiles { display: flex; gap: 8px; } .cq .tile { flex: 1; background: #eef2f6; border-radius: 4px; padding: 12px 10px; } .cq .tile b { display: block; font-size: 13pt; color: #1f4566; } .cq .tile span { font-size: 6.5pt; color: #5b6b7a; }
.cq .why div { margin-bottom: 9px; } .cq .why b { color: #1f4566; display: block; }
.cq table.kv { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 8.5pt; } .cq table.kv th { background: #1f4566; color: #fff; text-align: left; font-size: 7.5pt; padding: 4px 6px; letter-spacing: .03em; }
.cq table.kv td { padding: 3.5px 6px; } .cq table.kv tr:nth-child(even) td { background: #f1f4f7; } .cq table.kv td.v { text-align: right; font-weight: bold; }
.cq .opt { border: 1.5px solid #1f4566; border-radius: 6px; overflow: hidden; } .cq .opt .hd { background: #1f4566; color: #fff; padding: 10px 14px; } .cq .opt .hd b { font-size: 11pt; text-transform: uppercase; display: block; } .cq .opt .hd span { font-size: 7.5pt; color: #c8d3df; }
.cq .opt .bd { padding: 12px 14px; } .cq .inc { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 16px; font-size: 8pt; padding-bottom: 12px; border-bottom: 1px solid #c8d3df; }
.cq .pr { display: flex; justify-content: space-between; margin-top: 12px; } .cq .big { font-size: 25pt; font-weight: bold; color: #1f4566; line-height: 1.1; }
.cq .sch { font-size: 7.5pt; text-align: right; } .cq .sch td { padding: 1px 0 1px 18px; } .cq .sch td.v { font-weight: bold; }
.cq .acc { border: 1.2px dashed #c9a35e; border-radius: 4px; padding: 10px 14px; display: flex; justify-content: space-between; align-items: center; margin: 14px 0; font-size: 8pt; }
.cq .acc .box { display: inline-block; width: 10px; height: 10px; border: 1.5px solid #1f4566; margin-right: 8px; vertical-align: -1px; } .cq .acc b { color: #1f4566; }
.cq ul.dash { margin: 0 0 8px; padding: 0; list-style: none; font-size: 8pt; } .cq ul.dash li { position: relative; padding-left: 10px; margin-bottom: 4px; } .cq ul.dash li::before { content: "-"; position: absolute; left: 0; color: #c9a35e; }
.cq .note { font-style: italic; color: #5b6b7a; font-size: 7.5pt; }
.cq .fin { display: flex; gap: 18px; } .cq .qr { width: 2.3in; background: #eef2f6; border-radius: 4px; padding: 14px; text-align: center; font-size: 7pt; color: #5b6b7a; } .cq .qr img { width: 1.9in; height: 1.9in; } .cq .qr b { display: block; color: #1f4566; font-size: 8pt; margin-top: 6px; }
.cq .steps { flex: 1; } .cq .st { display: flex; gap: 8px; margin-bottom: 9px; font-size: 8pt; } .cq .st i { flex: none; width: 15px; height: 15px; border-radius: 50%; background: #1f4566; color: #fff; font-style: normal; font-size: 7pt; text-align: center; line-height: 15px; } .cq .st b { color: #1f4566; display: block; }
.cq .apply { border: 1.2px solid #c9a35e; border-radius: 4px; padding: 8px 10px; margin: 14px 0; } .cq .apply b { color: #1f4566; font-size: 8.5pt; }
.cq .sc { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 22px; margin-bottom: 18px; } .cq .sc div { display: flex; gap: 10px; font-size: 8pt; } .cq .sc i { font-style: normal; color: #c9a35e; font-size: 12pt; width: 20px; flex: none; } .cq .sc b { color: #1f4566; display: block; }
.cq .sig { display: flex; gap: 18px; margin-top: 20px; } .cq .sig > div { flex: 1; border: 1.5px solid #1f4566; border-radius: 6px; padding: 10px 12px 8px; font-size: 8pt; } .cq .sig .ln { border-bottom: 1px solid #1f4566; height: 30px; } .cq .sig small { color: #5b6b7a; font-size: 6.5pt; }
.cq .cover { padding: 0; } .cq .cover .photo { height: 5in; background: #1f4566 center / cover no-repeat; border-bottom: 3px solid #c9a35e; } .cq .cover .in { padding: .3in .6in 0; }
.cq .cover h2 { font-size: 24pt; color: #1f4566; margin: 4px 0 2px; } .cq .cover .city { font-size: 11pt; color: #5b6b7a; margin-bottom: 18px; }
.cq .meta { display: flex; border-top: 1px solid #c8d3df; border-bottom: 1px solid #c8d3df; padding: 10px 0; } .cq .meta div { flex: 1; font-size: 8pt; font-weight: bold; padding-right: 8px; } .cq .meta span { display: block; color: #c9a35e; font-size: 6.5pt; font-weight: bold; text-transform: uppercase; }
.cq .band { margin-top: auto; background: #1f4566; color: #fff; padding: 16px .6in; display: flex; justify-content: space-between; font-size: 7.5pt; } .cq .band b { font-size: 10pt; display: block; } .cq .band .tag { color: #c9a35e; font-size: 6.5pt; letter-spacing: .05em; } .cq .band .r { text-align: right; }`;

  function cqCompany() {
    const c = typeof company === 'undefined' ? {} : company; const nm = (c.name || 'Diversity Contracting').trim().replace(/ LLC$/, '');
    const div = /^Diversity Contracting$/.test(nm);
    return { name: nm, phone: c.phone || (div ? '(904) 979-0556' : ''), email: c.email || (div ? 'jacksonville@diversity-roofing.com' : ''), address: c.address || '', web: c.website || (div ? 'diversity-roofing.com' : ''), tag: div ? 'PROTECTING HOMES. RESPECTING PEOPLE.' : '' };
  }

  // q: cqQuote result; j: { street, city, preparedFor, rep, repTitle, date (ISO), inspected (ISO or ''), number, photo (data URL or '') }
  function cqBuildHTML(q, j) {
    const C = cqCompany(); const logo = (() => { const s = typeof localStorage !== 'undefined' && localStorage.getItem('rm.logo'); return s && /^data:image\//.test(s) ? s : 'assets/logo-black.png'; })();
    let n = 0; const foot = () => `<div class="pf"><span>${e(C.name)} &nbsp;|&nbsp; ${e(C.phone)} &nbsp;|&nbsp; ${e(C.email)}</span><span>${e(j.street)} &nbsp;|&nbsp; Page ${n}</span></div>`;
    const page = (kick, title, inner) => { n++; return `<section class="xm-page"><div class="ph"><img src="${e(logo)}" alt=""><div class="r"><div class="kick">${e(kick)}</div><h1>${e(title)}</h1></div></div>${inner}${foot()}</section>`; };
    const P = q.price; const repLine = [j.rep, j.repTitle].filter(Boolean).join(', ');
    const sheet = q.deckSheet ? `at ${usd(q.deckSheet)} per 4x8 sheet` : 'at a per-sheet price you approve';
    n++;
    const cover = `<section class="xm-page cover"><div class="photo"${j.photo ? ` style="background-image:url('${e(j.photo)}')"` : ''}></div><div class="in"><img src="${e(logo)}" alt="" style="height:.75in"><div class="kick" style="margin-top:14px">Roof Replacement Proposal</div><h2>${e(j.street)}</h2><div class="city">${e(j.city)}</div>
      <div class="meta"><div><span>Prepared for</span>${e(j.preparedFor)}</div><div><span>Prepared by</span>${e(repLine)}</div><div><span>Date</span>${e(longDate(j.date))}</div><div><span>Proposal no.</span>${e(j.number)}</div></div></div>
      <div class="band"><div><b>${e(C.name)}</b><span class="tag">${e(C.tag)}</span></div><div class="r">${e(C.phone)} &nbsp;|&nbsp; ${e(C.email)}<br>${e([C.address, C.web].filter(Boolean).join(' | '))}</div></div></section>`;
    const extrasText = [q.ridgeVent ? 'ridge ventilation' : '', q.pipes ? 'pipe flashings' : '', q.chimney ? 'chimney flashing' : ''].filter(Boolean);
    const sys = 'new edge metal' + (extrasText.length ? ', ' + extrasText.slice(0, -1).join(', ') + (extrasText.length > 1 ? ' and ' : '') + extrasText[extrasText.length - 1] : '');
    const intro = page('Introduction', 'Your Roof, Done Right', `<p><b>Dear ${e(j.preparedFor)},</b></p>
      <p>Thank you for the opportunity to look at your roof. This proposal covers a complete replacement of the shingle roof at ${e(j.street)} for one all-in cash price. There is no material and labor breakdown to decode: the price on the option page is the price you pay.</p>
      <p>The roof was measured at ${f2(q.squares)} squares. We tear off the existing roof down to the deck, bring the deck attachment and underlayment up to the current Florida Building Code, and install an ${e(q.productName)} architectural shingle system with ${e(sys)}.</p>
      <p>We pull the permit, file the Notice of Commencement, meet the inspector and clean the property when we are done. Our workmanship is backed by a 10-year labor warranty. If you would rather pay monthly, the financing page explains how to see your options in a few minutes.</p>
      <p style="margin-top:14px"><b>${e(j.rep)}</b><br><span class="note" style="font-style:normal">${e([j.repTitle, C.name].filter(Boolean).join(', '))}</span></p>
      <h3>At a glance</h3><div class="tiles"><div class="tile"><b>${f2(q.squares)}</b><span>roof squares measured</span></div><div class="tile"><b>${f2(q.installed)}</b><span>squares installed with waste</span></div><div class="tile"><b>${usd(P.total)}</b><span>all-in cash price</span></div><div class="tile"><b>10 yr</b><span>workmanship warranty</span></div></div>
      <h3>Why homeowners pick us</h3><div class="why">
      <div class="ck"><b>Owens Corning Platinum Preferred</b>The top contractor tier Owens Corning offers, with access to its strongest system warranties.</div>
      <div class="ck"><b>One price, no surprises</b>The only possible add is rotted decking, at a set price per sheet that you approve before we replace it.</div>
      <div class="ck"><b>Nothing due at signing</b>You pay half when materials land on your driveway and half when the roof is complete.</div>
      <div class="ck"><b>Local and accountable</b>Jacksonville office, permitted work, city inspections and a crew lead on site every day.</div></div>`);
    const rows = (pairs) => pairs.map(([k, v]) => `<tr><td>${e(k)}</td><td class="v">${e(v)}</td></tr>`).join('');
    const L = q.lengths; const lenRows = [['Eave perimeter', L.eave], ['Rakes', L.rake], ['Ridges', L.ridge], ['Hips', L.hip], ['Valleys', L.valley], ['Hip and ridge cap', L.cap]].filter(([, v]) => v > 0).map(([k, v]) => [k, f2(v) + ' LF']);
    const detail = [['Roof style', q.style], ['Existing covering', q.existingText]];
    if (q.pipes) detail.push(['Pipe flashings', String(q.pipes)]); if (q.chimney) detail.push(['Chimney', '1']); if (q.boxVents) detail.push(['Box vent', String(q.boxVents)]); if (q.ridgeVent) detail.push(['Ridge vent', f2(L.ridge) + ' LF']);
    const src = j.inspected ? `recorded at the ${e(longDate(j.inspected))} inspection of the property` : 'measured from aerial imagery of the property';
    const meas = page('Measurement report', 'Roof Measurements', `<p class="note" style="font-style:normal;font-size:8.5pt">Measurements below are the roof dimensions ${src}. The price is built on the installed squares.</p>
      <table class="kv"><tr><th colspan="2">ROOF AREA</th></tr>${rows([['Roof surface area', f2(q.area) + ' SF'], ['Roof squares (1 square = 100 SF)', f2(q.squares) + ' SQ'], ['Waste factor', q.waste + '%'], ['Installed (put-back) squares', f2(q.installed) + ' SQ']])}</table>
      <table class="kv"><tr><th colspan="2">LENGTHS</th></tr>${rows(lenRows)}</table>
      <table class="kv"><tr><th colspan="2">ROOF DETAILS</th></tr>${rows(detail)}</table>`);
    const option = page('Proposal', 'Your Roof Replacement Option', `<div class="opt"><div class="hd"><b>${e(q.productName)}</b><span>Complete roof replacement, turnkey</span></div><div class="bd">
      <div class="inc">${q.include.map((s) => `<div class="ck">${e(s)}</div>`).join('')}</div>
      <div class="pr"><div><div class="kick">All-in cash price</div><div class="big">${usd(P.total)}</div></div><div><div class="kick" style="text-align:right">Payment schedule</div><table class="sch">${P.schedule.map((s) => `<tr><td>${e(s.label)}</td><td class="v">${usd(s.amount)}</td></tr>`).join('')}</table></div></div>
      <p class="note" style="margin-top:8px">Prefer monthly payments? See the financing page.</p>
      <div class="acc"><span><span class="box"></span><b>I accept this option</b></span><span>Initials: ____________ &nbsp;&nbsp; Date: ____________</span></div>
      <h3 style="margin-top:4px">What is not included</h3><ul class="dash"><li>Replacement of rotted or damaged roof decking. If found, it is replaced ${sheet} after you approve the count.</li><li>Gutters, fascia, soffit, skylights, solar equipment, satellite dishes and interior repairs.</li><li>Any work not listed on this page.</li></ul>
      <div class="note">Price valid for 30 days from the proposal date.</div></div></div>`);
    const HEARTH = 'https://app.gethearth.com/partners/diversity-contracting/diversity/apply';
    const step = (i, t, d) => `<div class="st"><i>${i}</i><div><b>${t}</b>${d}</div></div>`;
    const fin = page('Financing', 'Pay Monthly With Financing', `<p>If you would rather keep your cash and pay over time, financing is available through Hearth, our financing partner. You can see monthly payment options for this project in a few minutes from your phone.</p>
      <div class="fin"><div class="qr"><img src="assets/hearth-qr.png" alt=""><b>Scan with your phone camera</b>${e(C.name)} financing application</div><div class="steps"><h3 style="margin-top:0">How it works</h3>
      ${step(1, 'Scan the code', 'Point your phone camera at the code, or type the link below into any browser.')}${step(2, 'Answer a few questions', 'Tell Hearth about the project amount and yourself. Checking your options does not affect your credit score.')}${step(3, 'Compare your options', 'Hearth shows the monthly payment options you pre-qualify for from its lending partners.')}${step(4, 'Choose and apply', 'Pick the option that fits and complete the application with that lender.')}${step(5, 'Tell us you are approved', 'Once your loan is approved, call the office and we put your roof on the schedule.')}</div></div>
      <div class="apply"><div class="kick">Apply online</div><b>${HEARTH}</b></div>
      <h3>Good to know</h3><div class="why"><div class="ck">Project amount to enter: ${usd(P.total)}. You may also finance a smaller amount and pay the rest by check.</div><div class="ck">Financing does not change the price or the scope of this proposal.</div><div class="ck">Questions about the application? Call our office at ${e(C.phone)} and we will walk you through it.</div></div>
      <p class="note" style="margin-top:14px">Loans are made by Hearth's lending partners and are subject to credit approval. ${e(C.name)} is not a lender. Rates, terms and monthly payments are set by the lender you choose.</p>`);
    const vent = [q.ridgeVent ? 'Ridge vent' : '', q.boxVents ? plural(q.boxVents, 'box vent', q.boxVents + ' box vents') : '', q.pipes ? `${q.pipes} lead pipe ${plural(q.pipes, 'flashing', 'flashings')}` : '', q.chimney ? 'new chimney flashing' : ''].filter(Boolean);
    const ventText = vent.length ? vent.slice(0, -1).join(', ') + (vent.length > 1 ? ' and ' : '') + vent[vent.length - 1] + '.' : 'Flashings at walls and penetrations replaced as needed.';
    const sc = [['Protect the property', 'Tarps over landscaping, AC unit and driveway before tear-off begins.'], ['Tear off', 'Remove the existing shingles and underlayment down to the wood deck.'], ['Inspect the deck', 'Check every sheet. Rotted decking is shown to you and replaced at the set per-sheet price.'], ['Re-nail the deck', 'Deck fastening brought up to current Florida Building Code.'],
      ['Underlayment', 'Synthetic underlayment over the full deck.'], ['Edge metal', `New drip edge at the ${q.edges}, sealed with roof cement per code.`], ['Shingles', `Starter course, ${q.productName} field shingles${q.lengths.cap > 0 ? ', hip and ridge cap' : ''}.`], ['Ventilation and flashings', ventText.charAt(0).toUpperCase() + ventText.slice(1)],
      ['Cleanup', 'Debris hauled off, grounds raked and magnet-swept for nails.'], ['Final inspection', 'We meet the city inspector and send you the closed permit.']];
    const scope = page('Scope', 'Scope of Work and Materials', `<div class="sc">${sc.map(([t, d], i) => `<div><i>${String(i + 1).padStart(2, '0')}</i><span><b>${e(t)}</b>${e(d)}</span></div>`).join('')}</div>
      <table class="kv"><tr><th>MATERIAL</th><th>PRODUCT</th><th style="text-align:right">QUANTITY</th></tr>${q.materials.map((m) => `<tr><td>${e(m.material)}</td><td>${e(m.product)}</td><td class="v">${e(m.qty)}</td></tr>`).join('')}</table>
      <p class="note">Shingle color is chosen by the owner before materials are ordered.</p>`);
    const agree = page('Agreement', 'Warranty, Next Steps and Acceptance', `<h3 style="margin-top:0">Warranty and code</h3><ul class="dash"><li>10-year labor and workmanship warranty from ${e(C.name)}, transferable once to a new owner.</li><li>${e(q.maker)} manufacturer warranty on the shingle system, registered after completion.</li><li>All work is permitted and installed to the current Florida Building Code and passes city inspection.</li></ul>
      <h3>Next steps</h3><ul class="dash"><li>Check the acceptance box on the option page and sign below.</li><li>Choose your shingle color. We order materials and pull the permit.</li><li>Materials are delivered and the first 50% is due. Most roofs this size are completed in one to two days, weather permitting.</li><li>Final inspection, walkthrough and the remaining 50%.</li></ul>
      <h3>Terms</h3><ul class="dash"><li>Total price ${usd(P.total)}. Nothing due at signing, 50% on material delivery, 50% on completion.</li><li>Rotted decking, if found, is replaced ${sheet} with the owner's approval.</li><li>This proposal is valid for 30 days from the proposal date.</li></ul>
      <div class="sig"><div><div class="kick">Owner</div><b>${e(j.preparedFor)}</b><div class="ln"></div><small>Signature</small><div class="ln"></div><small>Date</small></div><div><div class="kick">${e(C.name)}</div><b>${e(repLine)}</b><div class="ln"></div><small>Signature</small><div class="ln"></div><small>Date</small></div></div>`);
    return `<style>${CQ_CSS}</style><div class="cq">${cover}${intro}${meas}${option}${fin}${scope}${agree}</div>`;
  }
  root.cqBuildHTML = cqBuildHTML;

  // ---------------------------------------------------------------- the panel
  const KEY = 'rm.cashQuote';   // the rep, title, price per square and deck sheet price, kept in this browser
  const $ = (id) => document.getElementById(id);
  const saved = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const val = (id) => { const x = $(id); return x ? (x.type === 'checkbox' ? x.checked : x.value) : ''; };
  let photo = '';
  function inputs() { return { waste: val('cq_waste'), product: val('cq_product'), existing: val('cq_existing'), pipes: val('cq_pipes'), chimney: val('cq_chimney'), boxVents: val('cq_box'), ridgeVent: val('cq_ridgeVent'), perSquare: val('cq_perSq'), extras: val('cq_extras'), allIn: val('cq_allIn'), deckSheet: val('cq_deck') }; }
  function addrParts() { const a = String((typeof state !== 'undefined' && state.address) || '').split(',').map((x) => x.trim()).filter(Boolean); return { street: a[0] || '', city: a.slice(1).filter((x) => !/^(USA|United States)$/i.test(x)).join(', ') }; }
  function refresh() {
    const out = $('cqSummary'); if (!out) return;
    if (typeof state === 'undefined' || !state.facets.length) { out.textContent = 'Measure the roof first.'; return; }
    const q = cqQuote(computeTotals(), inputs());
    out.textContent = `${f2(q.squares)} SQ measured, ${f2(q.installed)} SQ installed with ${q.waste}% waste.` + (q.price ? ` All-in price ${usd(q.price.total)}.` : ' ' + q.errors.join(' '));
  }
  // first open: the counts and names already typed for the insurance estimate, the rep and prices from last time
  function prefill() {
    const s = saved(); const set = (id, v) => { const x = $(id); if (x && x.value === '' && v != null && v !== '') x.value = v; };
    set('cq_rep', s.rep); set('cq_title', s.title || 'Sales Representative'); set('cq_perSq', s.perSquare); set('cq_deck', s.deckSheet != null ? s.deckSheet : 85);
    set('cq_for', (val('xm_insured') || (typeof state !== 'undefined' && state.jobName) || '').trim());
    set('cq_waste', val('xm_waste') || 10);
    const lead = +val('xm_pipeLead') || 0, plastic = +val('xm_pipe') || 0; if (lead + plastic) set('cq_pipes', lead + plastic);
    set('cq_box', val('xm_turtle'));
    if ($('cq_existing') && val('xm_shingle') === 'tab3') $('cq_existing').value = 'tab3';
    if ($('cq_chimney') && val('xm_chimney') && val('xm_chimney') !== 'none') $('cq_chimney').checked = true;
    if ($('cq_ridgeVent') && val('xm_ridgeVent')) $('cq_ridgeVent').checked = true;
    if ($('cq_date') && !$('cq_date').value) { const d = new Date(); $('cq_date').value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
    refresh();
  }
  async function aerialPhoto() {   // the color satellite view of the house when no photo was added
    try {
      const c = state.location; if (!c || !state.key) return '';
      const u = `https://maps.googleapis.com/maps/api/staticmap?center=${(+c.lat).toFixed(7)},${(+c.lng).toFixed(7)}&zoom=20&size=640x400&scale=2&maptype=satellite&key=${encodeURIComponent(state.key)}`;
      const r = await fetch(u); if (!r.ok) return ''; const b = await r.blob();
      return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => res(''); fr.readAsDataURL(b); });
    } catch (_) { return ''; }
  }
  function readPhoto(file) {   // the cover photo, scaled to at most 1600 px wide so the PDF stays small
    return new Promise((res) => {
      if (!file || !/^image\//.test(file.type)) { res(''); return; }
      const img = new Image(); const url = URL.createObjectURL(file);
      img.onload = () => { const k = Math.min(1, 1600 / img.naturalWidth); const cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); res(cv.toDataURL('image/jpeg', 0.85)); };
      img.onerror = () => { URL.revokeObjectURL(url); res(''); }; img.src = url;
    });
  }
  async function download() {
    const msg = $('cqMsg'); msg.textContent = '';
    if (typeof xmEnsureRoof === 'function') { if (!await xmEnsureRoof()) return; } else if (!state.facets.length) { msg.textContent = 'Measure the roof first.'; return; }
    if (typeof window.rmExportGate === 'function' && !window.rmExportGate()) return;
    const q = cqQuote(computeTotals(), inputs());
    if (q.errors.length) { msg.textContent = q.errors.join(' '); return; }
    const for_ = String(val('cq_for')).trim(), rep = String(val('cq_rep')).trim();
    if (!for_ || !rep) { msg.textContent = 'Type the customer name and your name.'; return; }
    try { localStorage.setItem(KEY, JSON.stringify({ rep, title: val('cq_title'), perSquare: val('cq_perSq'), deckSheet: val('cq_deck') })); } catch (_) { /* storage blocked */ }
    const { street, city } = addrParts(); const date = val('cq_date');
    const j = { street: street || 'Roof replacement', city, preparedFor: for_, rep, repTitle: String(val('cq_title')).trim(), date, inspected: val('cq_inspected'), number: `DC-${date.replace(/-/g, '')}-${String(val('cq_seq') || '01').padStart(2, '0')}`, photo: photo || await aerialPhoto() };
    const b = $('cqPDF'); b.disabled = true;
    try { const pdf = await htmlToPDF(cqBuildHTML(q, j), 'Roof Replacement Proposal - ' + j.street); pdf.save(`${date} - ${j.street} - Roof Replacement Proposal.pdf`); msg.textContent = 'Proposal saved.'; }
    catch (err) { msg.textContent = 'The proposal could not be made: ' + ((err && err.message) || err); }
    finally { b.disabled = false; }
  }
  function openPanel() { const p = $('panelCash'); if (!p) return; for (let d = p; d; d = d.parentElement && d.parentElement.closest('details')) d.open = true; prefill(); p.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  root.rmOpenCashQuote = openPanel;
  function wire() {
    const p = $('panelCash'); if (!p) return;
    p.addEventListener('input', refresh); p.addEventListener('change', refresh); p.addEventListener('toggle', () => { if (p.open) prefill(); });
    $('cq_photo').addEventListener('change', async (ev) => { photo = await readPhoto(ev.target.files[0]); $('cqMsg').textContent = photo ? 'Cover photo added.' : 'That file is not a photo.'; });
    $('cqPDF').onclick = download;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})(typeof window !== 'undefined' ? window : globalThis);
