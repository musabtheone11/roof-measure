// Local case-record viewer. Reads window.AUDIT_DATA (written by tools/audit/audit-cache.mjs prepare); every value is
// rendered as text, never as markup. The page's CSP forbids any connection, so nothing here can reach the network.
(() => {
  'use strict';
  const data = window.AUDIT_DATA, $ = id => document.getElementById(id), SVG = 'http://www.w3.org/2000/svg';
  const make = (tag, text, attrs = {}) => { const el = document.createElement(tag); if (text != null) el.textContent = String(text); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
  const svg = (tag, attrs) => { const el = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
  const money = n => Number.isFinite(n) ? '$' + n.toFixed(6) : 'not reported';
  const value = v => v == null || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  const COLORS = { 'expected-edge': 'var(--expected)', 'traced-edge': 'var(--traced)', 'extra-edge': 'var(--extra)', footprint: 'var(--foot)' };
  const LABELS = { 'expected-edge': 'Expected edge (analytic roof)', 'traced-edge': 'Traced edge (engine output)', 'extra-edge': 'Extra traced segment', footprint: 'Roof footprint' };

  if (!data || !data.export || !Array.isArray(data.export.records)) {
    $('data-status').textContent = 'No prepared data. Run: node tools/audit/audit-cache.mjs prepare --export path/to/case-records.json, then open this file directly (file://).';
    $('data-status').className = 'warn'; return;
  }
  const expired = Date.now() > Date.parse(data.expiresAt);
  $('data-status').textContent = `Export ${data.exportFile} · ${data.export.records.length} case records · prepared ${data.builtAt} · crops expire by ${data.expiresAt} (retention ${data.maxAgeDays} days)` +
    (expired ? ' · EXPIRED: images are hidden; run prepare again.' : '');
  if (expired) $('data-status').className = 'warn';
  const records = data.export.records;

  function dl(rows) { const list = make('dl'); for (const [k, v, mono] of rows) { list.append(make('dt', k)); const dd = make('dd', value(v)); if (mono) dd.className = 'mono'; list.append(dd); } return list; }
  function table(head, rows) {
    const t = make('table'), tr = make('tr'); head.forEach(h => tr.append(make('th', h))); t.append(make('thead')); t.tHead.append(tr);
    const body = make('tbody'); for (const row of rows) { const r = make('tr'); row.forEach(c => r.append(make('td', value(c)))); body.append(r); } t.append(body); return t;
  }
  function section(title, ...children) { const box = make('div'); box.append(make('h3', title), ...children); return box; }

  function figure(record) {
    const crop = expired ? null : data.crops?.[record.caseId], wrap = make('div', null, { class: 'figure-wrap' });
    if (!crop) {
      wrap.append(make('p', record.source?.kind === 'synthetic' ? 'The synthetic source could not be regenerated for this case.' :
        'No local crop. Real-property imagery is never stored in a record; it is shown only from the local crop cache (audit-cache.mjs add-real), which deletes crops after at most 14 days.', { class: 'warn', id: 'no-crop' }));
      return wrap;
    }
    const [x0, y0, x1, y1] = crop.box, fig = make('figure'), img = make('img', null, { src: crop.dataURI, alt: `Source crop for ${record.caseId}`, width: x1 - x0, height: y1 - y0 });
    const overlay = svg('svg', { viewBox: `${x0} ${y0} ${x1 - x0} ${y1 - y0}`, preserveAspectRatio: 'none', 'aria-label': 'Region and proposal overlay', role: 'img' });
    const region = record.region;
    if (region?.polygon) overlay.append(svg('polygon', { points: region.polygon.map(p => p.join(',')).join(' '), fill: 'rgba(31,95,168,.08)', stroke: '#1f5fa8', 'stroke-width': 2, 'stroke-dasharray': '6 4', 'vector-effect': 'non-scaling-stroke', 'data-kind': 'region' }));
    for (const f of region?.features || []) {
      const attrs = { fill: 'none', stroke: COLORS[f.kind] || '#333', 'stroke-width': f.kind === 'footprint' ? 1.5 : 3, 'vector-effect': 'non-scaling-stroke', 'data-kind': f.kind, 'data-id': f.id };
      const shape = (extra) => f.line ? svg('polyline', { ...attrs, ...extra, points: f.line.map(p => p.join(',')).join(' ') }) : svg('polygon', { ...attrs, ...extra, points: f.polygon.map(p => p.join(',')).join(' ') });
      overlay.append(shape({ stroke: 'rgba(255,255,255,.85)', 'stroke-width': attrs['stroke-width'] + 3, 'data-kind': 'halo' }), shape({})); // white halo keeps each line visible on any background
    }
    fig.append(img, overlay);
    const proposal = record.proposal;
    if (proposal) {
      const callout = make('div', null, { class: 'callout', id: 'proposal-callout' });
      callout.append(make('strong', `Proposal · ${proposal.model} · ${proposal.decision ?? 'no decision'}`), make('div', proposal.payload?.hypothesis || proposal.summary || 'No proposal text recorded.'));
      fig.append(callout);
    }
    wrap.append(fig);
    const legend = make('div', null, { class: 'legend' }), kinds = new Set((region?.features || []).map(f => f.kind));
    legend.append(make('span', 'Dashed: region the proposal is about'));
    for (const kind of kinds) { const s = make('span'); const i = make('i'); i.style.background = COLORS[kind]; s.append(i, LABELS[kind] || kind); legend.append(s); }
    wrap.append(legend, make('p', crop.kind === 'synthetic-regenerated' ? `Regenerated from seed ${record.source?.seed} by bench/synth.mjs; ${crop.regeneratedMatches ? 'the raster hash matches the recorded source' : 'WARNING: the raster hash differs from the recorded source'}. Crop written ${crop.writtenAt}, deleted by ${crop.expiresAt}.` :
      `From the local crop cache; raster ${crop.sourceSha256}. Written ${crop.writtenAt}, deleted by ${crop.expiresAt}.`, { class: crop.regeneratedMatches === false ? 'warn' : 'note', id: 'crop-note' }));
    return wrap;
  }

  function show(caseId) {
    const record = records.find(r => r.caseId === caseId), host = $('case');
    document.querySelectorAll('#results tbody tr').forEach(tr => tr.setAttribute('aria-selected', String(tr.dataset.caseId === caseId)));
    host.replaceChildren();
    if (!record) { host.append(make('p', 'No case with this id in the loaded export.', { class: 'warn' })); return; }
    const outcome = record.outcome?.outcome ?? record.outcome;
    const head = make('h2'); head.append(make('code', record.caseId), ' ', make('span', record.category), ' ', make('span', outcome, { class: 'badge', 'data-outcome': outcome, id: 'case-outcome' }));
    host.append(head);
    if (!record.source) { // a real-property record exported with public fields only
      host.append(make('p', 'Real-property case: exported with public fields only. The full record stays in the local ledger (organization/case-record.mjs show).', { class: 'note' }), figure(record),
        dl([['Model', record.model, true], ['Prompt version', record.promptVersion, true], ['Run', record.run && `${record.run.runId} · attempt ${record.run.attempt} · ${record.run.workflow}`], ['Source revision', record.run?.sourceRevision, true],
          ['Settled', money(record.cost?.settledUsd)], ['Reserved', money(record.cost?.reservedUsd)], ['Unknown', money(record.cost?.unknownUsd)]]));
      return;
    }
    const p = record.proposal || {}, r = record.review, d = record.disagreement || { fields: [] }, run = record.runs?.at(-1) || {};
    host.append(figure(record));
    const grid = make('div', null, { class: 'grid2' });
    grid.append(
      section('Proposal', dl([['Author model', p.model, true], ['Route', p.route], ['Family', p.family], ['Decision', p.decision], ['Hypothesis', p.payload?.hypothesis], ['Predicted metric', p.payload?.predictedMetric],
        ['Summary', p.summary], ['Prompt template', p.promptTemplateId, true], ['Prompt SHA-256', p.renderedPromptSha256 || p.promptHashStatus, true], ['Contract', p.contract && `${p.contract.policyVersion} · ${p.contract.role} · schema ${p.contract.schemaVersion}`],
        ['Payload contract SHA-256', p.contract?.payloadContractSha256, true], ['Result SHA-256', p.resultSha256, true], ['Task', p.taskId, true]]),
        table(['Finding', 'Severity', 'Message'], (p.findings || []).map(f => [f.code, f.severity, f.message]))),
      section('Independent review', r ? dl([['Reviewer model', r.model, true], ['Family', r.family], ['Verdict on the proposal', r.peerReview?.decision], ['Reviewer findings', (r.peerReview?.findings || []).join(' · ')],
        ['Counterexamples', (r.payload?.counterexamples || []).join(' · ')], ['Recommendation', r.payload?.recommendation], ['Prompt template', r.promptTemplateId, true], ['Prompt SHA-256', r.renderedPromptSha256 || r.promptHashStatus, true], ['Task', r.taskId, true]]) :
        make('p', 'No independent review is recorded for this proposal.', { class: 'warn' })),
      section('Disagreement', make('p', d.status === 'agree' ? 'The reviewer and the checks agree with the proposal on every compared field.' : d.status === 'no-independent-review' ? 'No independent review to compare.' : `${d.fields.length} field(s) differ.`, { id: 'disagreement-status' }),
        table(['Field', 'Author', 'Reviewer or check'], d.fields.map(f => [f.field, f.author, f.reviewer ?? f.check]))),
      section('Deterministic checks', dl([['Diagnostic pass', record.checks?.diagnosticPass], ['Issue codes', (record.checks?.issueCodes || []).join(', ')], ['Policy', record.checks?.policyVersion], ['Oracle', record.checks?.oracleVersion],
        ['Proposal contract', record.checks?.proposalContract], ['Review contract', record.checks?.reviewContract], ['Source', record.checks?.sourceRegenerated]])),
      section('Human corrections', (record.humanCorrections || []).length ? table(['Who', 'When', 'What changed', 'Reason'], record.humanCorrections.map(c => [c.by, c.at, Object.entries(c.changes).map(([k, v]) => `${k}: ${value(v.from)} → ${value(v.to)}`).join('; '), c.reason])) :
        make('p', 'No human correction yet.', { class: 'note' })),
      section('Outcome and owner', dl([['Outcome', outcome], ['Reason', record.outcome?.reason], ['Decided by', record.outcome?.by], ['Assignee', record.owner?.assignee], ['Due', record.owner?.dueAt], ['First seen', record.firstSeenAt],
        ['Agent change branch', record.implementation?.allowedBranch, true], ['Released fix', record.implementation?.releasedFix]])),
      section('Source identity', dl([['Kind', record.source.kind], ['Fixture', record.source.fixtureId], ['Seed', record.source.seed], ['Batch seed', record.source.batchSeed], ['Generator', record.source.generatorVersion],
        ['Generator SHA-256', record.source.generatorSourceSha256, true], ['Raster SHA-256', record.source.rasterSha256 || record.source.imageSha256, true], ['Regenerated matches', record.source.regeneratedMatches],
        ['Imagery date', record.source.imageryDate], ['Grid', record.source.grid && `${record.source.grid.width}×${record.source.grid.height} px${record.source.grid.px ? ` at ${record.source.grid.px} m/px` : ''}`],
        ['Region box (px)', record.region?.box?.join(', ')], ['Region codes', (record.region?.issueCodes || []).join(', ')]])),
      section('Run and identifiers', dl([['Run', `${run.runId} · attempt ${run.attempt}`], ['Workflow', run.workflow], ['Repository', run.repository], ['Operator source', run.sourceRevision, true], ['Measurement source', run.measurementSourceRevision, true],
        ['Ledger workflow', run.ledgerWorkflowId, true], ['Work id', record.workId, true], ['Dedupe hash', record.dedupeHash, true], ['All runs', (record.runs || []).map(x => x.runId + '/' + x.attempt).join(', ')]])),
      section('Cost', dl([['Requests', record.cost?.requests], ['Settled (provider-reported)', money(record.cost?.settledUsd)], ['Reserved (not yet sent)', money(record.cost?.reservedUsd)], ['Unknown (sent, never reported)', money(record.cost?.unknownUsd)],
        ['Unknown requests', record.cost?.unknownRequests], ['Allowance units settled / reserved / unknown', record.cost?.allowanceUnits && `${record.cost.allowanceUnits.settled} / ${record.cost.allowanceUnits.reserved} / ${record.cost.allowanceUnits.unknown}`],
        ['Dollar status', record.cost?.status], ['Allowance status', record.cost?.allowanceStatus]])),
      section('Timeline', table(['When', 'Event', 'Task'], (record.timeline || []).map(e => [e.at, e.kind + (e.status ? ` (${e.status})` : '') + (e.by ? ` by ${e.by}` : ''), e.taskId]))),
      section('Retention', make('p', record.retention?.rule || data.export.retention?.rule, { class: 'note' })));
    host.append(grid);
  }

  const body = $('results').tBodies[0];
  for (const record of records) {
    const tr = make('tr', null, { 'data-case-id': record.caseId, tabindex: '0' }), link = make('a', record.caseId, { href: '#' + record.caseId });
    const outcome = record.outcome?.outcome ?? record.outcome, cell = make('td'); cell.append(link);
    tr.append(cell, make('td', record.category), make('td', record.proposal?.model ?? record.model ?? '—'), make('td', record.review?.peerReview?.decision ?? '—'));
    const o = make('td'); o.append(make('span', outcome, { class: 'badge', 'data-outcome': outcome })); tr.append(o);
    tr.addEventListener('click', event => { event.preventDefault(); location.hash = record.caseId; });
    tr.addEventListener('keydown', event => { if (event.key === 'Enter') location.hash = record.caseId; });
    body.append(tr);
  }
  const route = () => { const id = decodeURIComponent(location.hash.slice(1)); if (id) show(id); };
  addEventListener('hashchange', route); route();
})();
