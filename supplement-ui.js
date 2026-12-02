'use strict';
/* supplement-ui.js - the three paths at the top of the property panel and the Supplement panel.
 * Every text that comes from the carrier's PDF, CompanyCam or Claude is escaped before it is shown (esc). The CompanyCam
 * token is never written into the page. */
(function () {
  const $ = (id) => document.getElementById(id);
  const S = (window.supState = { carrier: null, sup: null, extra: [], removed: new Set(), project: null, photos: [] });
  const r2 = (x) => Math.round((x + 1e-9) * 100) / 100;
  const money2 = (x) => (x == null ? '' : Number(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

  // ---------------------------------------------------------------- the three paths
  function choose(which) {
    for (const [id, w] of [['pathCash', 'cash'], ['pathInsurance', 'insurance'], ['pathSupplement', 'supplement']]) { const b = $(id); if (b) b.classList.toggle('on', w === which); }
    try { localStorage.setItem('rm.path', which); } catch (_) { /* storage blocked */ }
  }
  function openSupplement() { const p = $('panelSup'); if (!p) return; p.open = true; p.scrollIntoView({ behavior: 'smooth', block: 'start' }); }

  // ---------------------------------------------------------------- the measured roof, as the rules read it
  function measured() {
    if (!state.facets || !state.facets.length) return null;
    const t = computeTotals(); const bt = t.byType || {}; const L = (k) => (bt[k] ? bt[k].true : 0); const g = t.pitchGroups || {};
    const sqAt = (lo, hi) => Object.keys(g).map(Number).filter((p) => p >= lo && p <= hi).reduce((s, p) => s + Math.max(0, g[p]), 0) / 100;
    const yb = typeof permit !== 'undefined' && permit.data && permit.data.yearBuilt ? +permit.data.yearBuilt : null;
    return { SQ: t.pitched / 100, area: t.pitched, flat: t.flat || 0, eaves: L('eave'), rakes: L('rake'), hips: L('hip'), ridges: L('ridge'), valleys: L('valley'), step: L('step'), wall: L('wall'),
      recWaste: t.recWaste, yearBuilt: yb, steep79: sqAt(7, 9.49), steep1012: sqAt(9.5, 12.49), steep12: sqAt(12.5, 99), twoStorySQ: (t.twoStory || 0) / 100 };
  }
  const opChoice = () => { const v = $('supOP') ? $('supOP').value : 'auto'; return v === 'on' ? true : v === 'off' ? false : null; };
  const lid = (l) => l.id || [l.key, l.area, l.section, l.description].join('|');   // stable across re-runs of the rules
  const allLines = () => [...((S.sup && S.sup.sLines) || []), ...S.extra].filter((l) => !S.removed.has(lid(l)));

  // ---------------------------------------------------------------- render
  function refresh() {
    if (!S.carrier) return;
    const m = measured();
    S.sup = supFind(S.carrier, m, { opOverride: opChoice(), extra: S.extra });   // Claude's items count as trades too
    // Claude's items take the owner's typed price as soon as one exists
    for (const it of S.extra) if (it.unitPrice == null) { const p = supPrice(it.description, it.unit); if (p != null) { it.unitPrice = p; it.priceSource = 'typed'; } }
    $('supStatus').textContent = m ? 'Compared with the measured roof.' : 'Measure the roof to compare (Go, then Generate roof report).';
    const rows = [];
    const row = (l, id) => `<tr class="sline"><td><b>${esc(l.description)}</b><div class="why">${esc(l.area)}${l.section === 'ol' ? ' / Ordinance and Law' : ''}. ${esc(l.reason || '')}</div></td>
      <td class="q">${money2(l.quantity)} ${esc(l.unit)}</td>
      <td class="q">${l.priceSource === 'carrier' || l.priceSource === 'list' || l.priceSource === 'list-other-month' ? '$' + money2(l.unitPrice) : `<input data-price="${id}" type="number" step="0.01" min="0" inputmode="decimal" aria-label="Unit price for ${esc(l.description)}" value="${l.unitPrice == null ? '' : l.unitPrice}" placeholder="price">`}</td>
      <td><button class="ghost small" data-remove="${id}" type="button" aria-label="Remove ${esc(l.description)}">Remove</button></td></tr>`;
    const shown = allLines(); shown.forEach((l, i) => rows.push(row(l, i)));
    $('supLines').innerHTML = rows.length ? `<table class="sup">${rows.join('')}</table>` : `<span class="muted small">${m ? 'Nothing missing against the measured roof.' : ''}</span>`;
    const unpriced = allLines().filter((l) => l.unitPrice == null).length;
    $('supHand').innerHTML = [unpriced ? `${unpriced} line${unpriced > 1 ? 's have' : ' has'} no price yet: type it once and the app remembers it. Lines without a price are left out of the PDF.` : '',
      ...(S.sup.handCheck || []).map((h) => 'Check by hand: ' + esc(h.description) + '. ' + esc(h.why))].filter(Boolean).map((x) => `<div>${x}</div>`).join('');
    $('supTrades').textContent = `Trades: ${(S.sup.trades || []).join(', ') || 'none found'}. O&P ${S.sup.op ? 'on' : 'off'}.`;
    $('supLines').querySelectorAll('input[data-price]').forEach((inp) => inp.addEventListener('change', () => {
      const l = shown[+inp.dataset.price]; const v = inp.value === '' ? null : +inp.value;
      if (!l || (v != null && !(v >= 0))) return; supSetPrice(l.description, l.unit, v); l.unitPrice = v; l.priceSource = v == null ? null : 'typed';
      setTimeout(refresh, 0);   // not inside the change event: redrawing removes the focused box, whose blur would re-enter here
    }));
    $('supLines').querySelectorAll('button[data-remove]').forEach((b) => b.addEventListener('click', () => { const l = shown[+b.dataset.remove]; if (l) S.removed.add(lid(l)); refresh(); }));
  }
  // C1: the lines read must add up to the carrier's printed total before the supplement states a requested amount
  function rcvNote(k) {
    if (k && k.ok) return `<div class="muted small">The lines read add up to the carrier's total ($${money2(k.printed)}).</div>`;
    const got = '$' + money2(k ? k.linesRcv : 0);
    const want = k && k.printed != null ? "not the carrier's total of $" + money2(k.printed) : "and the carrier's total was not found";
    return `<div class="small" style="color:#e5484d">The lines read add up to ${got}, ${want}. The supplement will not state a requested amount until this is checked against the PDF.</div>`;
  }
  function showCarrier() {
    const c = S.carrier; const n = c.areas.reduce((s, a) => s + a.lines.length, 0);
    $('supCarrier').innerHTML = `<div class="kv"><span>Carrier</span><b>${esc(c.meta.carrier || 'not named')}</b></div><div class="kv"><span>Claim</span><b>${esc(c.meta.claim || '')}</b></div>
      <div class="kv"><span>Price list</span><b>${esc(c.meta.priceList || 'not stated')}</b></div><div class="kv"><span>Carrier RCV</span><b>${c.meta.rcv != null ? '$' + money2(c.meta.rcv) : 'not stated'}</b></div>
      <div class="kv"><span>Read</span><b>${n} lines in ${c.areas.length} area${c.areas.length > 1 ? 's' : ''}</b></div>` + rcvNote(c.meta.rcvCheck);
  }

  // ---------------------------------------------------------------- upload
  async function onFile(file) {
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') { $('supStatus').textContent = 'Choose the carrier estimate as a PDF file.'; return; }
    $('supStatus').textContent = 'Reading the carrier estimate...';
    try {
      const { pdfToLayoutText } = await import('./pdf-text.mjs');
      const c = EstimateReader.readCarrierEstimate(await pdfToLayoutText(file));
      if (!c.areas.length) { S.carrier = null; $('supCarrier').innerHTML = ''; $('supStatus').textContent = 'No Xactimate line items were found in this PDF. Upload the carrier\'s estimate.'; return; }
      // a new carrier estimate is a new job: nothing from the previous one carries over
      S.carrier = c; S.removed = new Set(); S.extra = []; S.project = null; S.photos = []; $('supPhotos').innerHTML = ''; $('supCCMsg').textContent = ''; $('supClaudeMsg').textContent = '';
      showCarrier(); refresh(); loadPhotos(false);
    } catch (e) { S.carrier = null; $('supCarrier').innerHTML = ''; $('supStatus').textContent = (e && e.message) || 'The PDF could not be read.'; }
  }

  // ---------------------------------------------------------------- CompanyCam
  async function loadPhotos(fromButton) {
    const msg = $('supCCMsg'); if (!ccToken()) { if (fromButton) msg.textContent = 'Add your CompanyCam access token first.'; return; }
    if (!state.address) { msg.textContent = 'Enter the property address first.'; return; }
    msg.textContent = 'Looking for the CompanyCam project...'; $('supPhotos').innerHTML = '';
    try {
      const pr = await ccFindProject(state.address); S.project = pr;
      if (!pr) { msg.textContent = 'No CompanyCam project at this address.'; return; }
      const ph = await ccPhotos(pr.id); S.photos = ph;
      msg.textContent = `${pr.name} (${pr.address}): ${ph.length} photo${ph.length === 1 ? '' : 's'}.`;
      $('supPhotos').innerHTML = ph.map((x) => `<a href="${esc(x.large || x.thumb || '')}" target="_blank" rel="noopener noreferrer"><img src="${esc(x.thumb || '')}" alt="Photo ${esc(x.id)}${x.capturedAt ? ', ' + esc(x.capturedAt) : ''}" loading="lazy"></a>`).join('');
    } catch (e) { S.project = null; msg.textContent = (e && e.message) || 'CompanyCam could not be reached.'; }
  }

  // ---------------------------------------------------------------- Claude
  async function toClaude() {
    if (!S.carrier) { $('supClaudeMsg').textContent = 'Upload the carrier estimate first.'; return; }
    const packet = supPacket({ address: state.address, project: S.project, carrier: S.carrier, measured: measured(), sup: { sLines: allLines() } });
    const url = supClaudeURL(packet);
    if (url === 'https://claude.ai/new') { try { await navigator.clipboard.writeText(packet); $('supClaudeMsg').textContent = 'The job is copied: paste it into Claude, then paste Claude\'s JSON reply here.'; } catch (_) { $('supClaudeMsg').textContent = 'Copy failed; the job is too long to send in the link.'; } }
    else $('supClaudeMsg').textContent = 'Claude opened with this job. Paste its JSON reply here.';
    window.open(url, '_blank', 'noopener');
  }
  function fromClaude() {
    const { items, errors } = supImportClaude($('supClaudeIn').value, { carrier: S.carrier });
    S.extra.push(...items); refresh();
    $('supClaudeMsg').textContent = `${items.length} item${items.length === 1 ? '' : 's'} added.` + (errors.length ? ` ${errors.length} left out: ${errors.join(' ')}` : '');
  }

  async function download() {
    if (!S.carrier) { $('supStatus').textContent = 'Upload the carrier estimate first.'; return; }
    refresh();   // the latest roof, year built and settings
    if (S.sup.waiting) { $('supStatus').textContent = 'Measure the roof first: the supplement compares the carrier estimate with it.'; return; }
    const priced = allLines().filter((l) => l.unitPrice != null);
    const b = $('supPDF'); b.disabled = true;
    try { await xmSupplementPDF(S.carrier, { sLines: priced, op: S.sup.op, trades: S.sup.trades, handCheck: S.sup.handCheck }); }
    catch (e) { $('supStatus').textContent = 'The PDF could not be made: ' + ((e && e.message) || 'error'); }
    finally { b.disabled = false; }
  }

  function wire() {
    if (!$('panelSup')) return;
    $('pathCash').onclick = async () => { choose('cash'); if (window.rmOpenCash) { try { await window.rmOpenCash(); } catch (e) { toast('Could not open the cash estimate: ' + e.message, true); } } };
    $('pathInsurance').onclick = () => { choose('insurance'); if (window.rmOpenInsurance) window.rmOpenInsurance(); };
    $('pathSupplement').onclick = () => { choose('supplement'); openSupplement(); };
    try { const w = localStorage.getItem('rm.path'); if (w) choose(w); } catch (_) { /* storage blocked */ }
    $('supFile').addEventListener('change', (e) => { onFile(e.target.files[0]); e.target.value = ''; });
    $('supOP').addEventListener('change', refresh);
    $('supCCSave').onclick = () => { const v = $('supCCToken').value.trim(); if (v) ccSetToken(v); $('supCCToken').value = ''; $('supCCToken').placeholder = ccToken() ? 'Token saved in this browser' : 'CompanyCam access token'; loadPhotos(true); };
    if (ccToken()) $('supCCToken').placeholder = 'Token saved in this browser';
    $('supClaude').onclick = toClaude; $('supClaudeAdd').onclick = fromClaude; $('supPDF').onclick = download;
    // the comparison follows the roof as it is measured or edited
    if (typeof recompute === 'function') { const prev = recompute; recompute = function () { const r = prev.apply(this, arguments); try { if (S.carrier) refresh(); } catch (_) { /* panel not ready */ } return r; }; }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
