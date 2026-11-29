'use strict';
// The company map: every model team as a department around one hub, with movement drawn only from published records.
// agents.js loads and validates the public journals and hands them over in a 'roof:journals' event; this file makes no
// network requests. Recorded peer-review hand-offs are replayed (and labelled as a replay of that run); pipeline
// heartbeats, finished batches and new journal records animate when they are first seen.
(() => {
  const DEPTS = [
    { role: 'engineering', n: '01', name: 'Roof engineering', color: '#ff8a3d', area: 'a', side: 'top' },
    { role: 'verification', n: '02', name: 'Real-case testing', color: '#ff5d73', area: 'b', side: 'top' },
    { role: 'reporting', n: '03', name: 'Reporting', color: '#a78bfa', area: 'c', side: 'top' },
    { role: 'extraction', n: '04', name: 'Extraction', color: '#38bdf8', area: 'd', side: 'left' },
    { role: 'operations', n: '05', name: 'Operations', color: '#2dd4bf', area: 'e', side: 'right' },
    { role: 'reference', n: '06', name: 'Reference data', color: '#60a5fa', area: 'f', side: 'bottom' },
    { role: 'critique', n: '07', name: 'Independent critique', color: '#fbbf24', area: 'g', side: 'bottom' },
    { role: 'ceo', n: '08', name: 'Executive review', color: '#f472b6', area: 'h', side: 'bottom' },
  ];
  // the report plant (numeric batches, no model calls): generate -> compare -> PDF readback -> publish
  const PLANT = { generate: 'engineering', compare: 'verification', pdf: 'reporting', publish: 'operations' };
  const SVGNS = 'http://www.w3.org/2000/svg';
  const $ = (id) => document.getElementById(id);
  const root = $('company-map');
  if (!root) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const short = (id) => String(id || '').replace(/^free\//, '');
  const famColor = (id) => { const s = short(id); return /^claude/.test(s) ? '#f59e6b' : /^gpt/.test(s) ? '#74d3ae' : /^gemini/.test(s) ? '#7aa2ff' : /^deepseek/.test(s) ? '#6ea8fe' : /^glm/.test(s) ? '#c4a1ff' : /^grok/.test(s) ? '#e5e7eb' : /^kimi/.test(s) ? '#fca5a5' : '#94a3b8'; };
  const initials = (id) => short(id).split(/[-.]/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  const clock = (t) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
  const statusOf = (row) => row.status === 'complete' ? 'ok' : row.status === 'needs-human' ? 'human' : row.status === 'failed' ? 'fail' : row.status === 'running' || row.status === 'in_progress' ? 'run' : 'idle';
  const STATUS_LABEL = { ok: 'Complete', human: 'Needs a person', fail: 'Failed', run: 'Running', idle: 'Blocked or not run' };
  const reviewOf = (row) => typeof row.reviewStatus === 'string' ? row.reviewStatus : row.reviewStatus?.status || 'pending';
  // published roles are the eight department keys; an unfamiliar or renamed role joins the closest department
  const ROLE_HINTS = [[/ceo|exec|lead|supervis/i, 'ceo'], [/critiq|challenge|audit/i, 'critique'], [/verif|test|qa|check/i, 'verification'],
    [/extract|intake|document/i, 'extraction'], [/refer|knowledge|data/i, 'reference'], [/report|design|brand|typograph|layout/i, 'reporting'],
    [/engineer|geometr|measure|trace/i, 'engineering'], [/oper|deploy|reliab|ops/i, 'operations'], [/review/i, 'critique']];
  const deptKey = (role) => DEPTS.some((d) => d.role === role) ? role : (ROLE_HINTS.find(([re]) => re.test(String(role || '')))?.[1] || 'operations');

  // ---------- static frame ----------
  const svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('class', 'cm-wires'); svg.setAttribute('aria-hidden', 'true');
  const defs = document.createElementNS(SVGNS, 'defs');
  defs.innerHTML = '<filter id="cm-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>';
  svg.append(defs);
  const wireLayer = document.createElementNS(SVGNS, 'g'), nodeLayer = document.createElementNS(SVGNS, 'g'), packetLayer = document.createElementNS(SVGNS, 'g');
  svg.append(wireLayer, nodeLayer, packetLayer);
  const board = root.querySelector('.cm-board'); board.prepend(svg);
  const cards = new Map(); // role -> {card, list, count, foot}
  for (const d of DEPTS) {
    const card = el('article', 'cm-dept'); card.style.gridArea = d.area; card.style.setProperty('--dept', d.color); card.dataset.role = d.role;
    card.setAttribute('aria-labelledby', `cm-h-${d.role}`);
    const head = el('header', 'cm-dept-head');
    const badge = el('span', 'cm-num', d.n); badge.setAttribute('aria-hidden', 'true');
    const h = el('h3', 'cm-dept-name', d.name); h.id = `cm-h-${d.role}`;
    const faces = el('span', 'cm-faces'); faces.setAttribute('aria-hidden', 'true');
    const count = el('span', 'cm-count', '—');
    head.append(badge, h, faces, count);
    const task = el('p', 'cm-task', 'Waiting for the published roster…');
    const list = el('ul', 'cm-agents'); list.setAttribute('aria-label', `${d.name} models`);
    const foot = el('p', 'cm-foot', '');
    card.append(head, task, list, foot);
    board.append(card);
    cards.set(d.role, { card, list, count, foot, task, faces, d });
  }
  const hub = root.querySelector('.cm-hub');

  // ---------- geometry ----------
  let wires = new Map(); // role -> {path, length, node}
  function centerOf(r, box) { return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 }; }
  function layoutWires() {
    wireLayer.textContent = ''; nodeLayer.textContent = ''; wires = new Map();
    if (getComputedStyle(svg).display === 'none') return;
    const box = board.getBoundingClientRect(); svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`); svg.setAttribute('width', box.width); svg.setAttribute('height', box.height);
    const hr = hub.getBoundingClientRect(), H = { l: hr.left - box.left, r: hr.right - box.left, t: hr.top - box.top, b: hr.bottom - box.top }, hc = centerOf(hr, box);
    const topRow = DEPTS.filter((d) => d.side === 'top'), botRow = DEPTS.filter((d) => d.side === 'bottom');
    for (const d of DEPTS) {
      const c = cards.get(d.role).card.getBoundingClientRect(), C = { l: c.left - box.left, r: c.right - box.left, t: c.top - box.top, b: c.bottom - box.top };
      let pts;
      if (d.side === 'top' || d.side === 'bottom') {
        const row = d.side === 'top' ? topRow : botRow, i = row.indexOf(d), hx = H.l + (H.r - H.l) * (0.22 + 0.28 * i);
        const sx = (C.l + C.r) / 2, sy = d.side === 'top' ? C.b : C.t, ey = d.side === 'top' ? H.t : H.b, my = (sy + ey) / 2;
        pts = [[sx, sy], [sx, my], [hx, my], [hx, ey]];
      } else {
        const sy = (C.t + C.b) / 2, sx = d.side === 'left' ? C.r : C.l, ex = d.side === 'left' ? H.l : H.r, ey = hc.y + (d.side === 'left' ? -14 : 14), mx = (sx + ex) / 2;
        pts = [[sx, sy], [mx, sy], [mx, ey], [ex, ey]];
      }
      const dstr = 'M' + pts.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(' L');
      const glow = document.createElementNS(SVGNS, 'path'); glow.setAttribute('d', dstr); glow.setAttribute('class', 'cm-wire-glow'); glow.style.stroke = d.color;
      const path = document.createElementNS(SVGNS, 'path'); path.setAttribute('d', dstr); path.setAttribute('class', 'cm-wire'); path.style.stroke = d.color;
      wireLayer.append(glow, path);
      const knee = pts[2], node = document.createElementNS(SVGNS, 'g'); node.setAttribute('class', 'cm-node'); node.setAttribute('transform', `translate(${knee[0]} ${knee[1]})`);
      node.innerHTML = `<circle r="9" style="stroke:${d.color}"/><text dy="3.2">${d.n}</text>`;
      nodeLayer.append(node);
      wires.set(d.role, { path, glow, length: path.getTotalLength(), node });
    }
  }

  // ---------- packets ----------
  const packets = [];
  let raf = 0;
  function launch(route, color, { onArrive, dwell = 0, speed = 0.32 } = {}) {
    // route: list of [role, 'in'|'out'] legs; 'in' = card -> hub along the wire, 'out' = hub -> card
    if (reduced.matches || !wires.size || document.visibilityState !== 'visible') { onArrive?.(); return; }
    const legs = route.map(([role, dir]) => ({ wire: wires.get(role), dir })).filter((l) => l.wire);
    if (!legs.length) { onArrive?.(); return; }
    const g = document.createElementNS(SVGNS, 'g'); g.setAttribute('class', 'cm-packet');
    const halo = document.createElementNS(SVGNS, 'circle'); halo.setAttribute('r', '9'); halo.setAttribute('fill', color); halo.setAttribute('opacity', '0.18');
    const trail = [0, 1, 2].map((k) => { const t = document.createElementNS(SVGNS, 'circle'); t.setAttribute('r', String(2.6 - k * 0.7)); t.setAttribute('fill', color); t.setAttribute('opacity', String(0.5 - k * 0.14)); return t; });
    const dot = document.createElementNS(SVGNS, 'circle'); dot.setAttribute('r', '3.4'); dot.setAttribute('fill', '#fff'); dot.setAttribute('stroke', color); dot.setAttribute('stroke-width', '1.6');
    g.append(halo, ...trail, dot); packetLayer.append(g);
    packets.push({ g, halo, trail, dot, legs, leg: 0, s: -dwell, speed, hist: [], onArrive });
    for (const l of legs) { l.wire.path.classList.add('hot'); l.wire.glow.classList.add('hot'); }
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }
  let last = 0;
  function tick(now) {
    const dt = Math.min(64, now - last); last = now;
    for (let i = packets.length - 1; i >= 0; i--) {
      const p = packets[i], leg = p.legs[p.leg];
      p.s += dt * p.speed;
      if (p.s < 0) continue;
      const L = leg.wire.length, s = Math.min(L, p.s), at = leg.dir === 'in' ? s : L - s;
      const pt = leg.wire.path.getPointAtLength(at);
      p.hist.unshift([pt.x, pt.y]); p.hist.length = Math.min(p.hist.length, 10);
      for (const c of [p.halo, p.dot]) { c.setAttribute('cx', pt.x); c.setAttribute('cy', pt.y); }
      p.trail.forEach((c, k) => { const h = p.hist[(k + 1) * 3] || p.hist.at(-1); c.setAttribute('cx', h[0]); c.setAttribute('cy', h[1]); });
      if (p.s >= L) {
        p.leg++; p.s = 0;
        if (p.leg >= p.legs.length) {
          p.g.remove(); packets.splice(i, 1);
          for (const l of p.legs) if (!packets.some((q) => q.legs.some((m) => m.wire === l.wire))) { l.wire.path.classList.remove('hot'); l.wire.glow.classList.remove('hot'); }
          p.onArrive?.();
        }
      }
    }
    raf = packets.length ? requestAnimationFrame(tick) : 0;
  }
  function flash(node, cls = 'cm-flash') { if (!node) return; node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); setTimeout(() => node.classList.remove(cls), 1400); }

  // ---------- state from journals ----------
  let data = null, roster = [], handoffs = [], replayIndex = 0, replayTimer = 0;
  const seen = new Set(); let firstLoad = true;
  const feed = $('cm-feed'), feedLive = $('cm-feed-live'), calls = $('cm-calls'), always = $('cm-always');
  function deptOf(model) { const r = roster.find((m) => m.model === model); return r && cards.has(r.role) ? r.role : null; }

  function renderDepartments() {
    for (const [role, c] of cards) {
      const rows = roster.filter((m) => m.role === role);
      c.list.textContent = ''; c.faces.textContent = '';
      c.count.textContent = rows.length ? `${rows.length} ${rows.length === 1 ? 'model' : 'models'}` : '0';
      if (!rows.length) { c.task.textContent = data?.snapshot ? 'No model assigned in the latest roster.' : 'Waiting for the published roster…'; c.foot.textContent = ''; continue; }
      const t = rows[0].task || '';
      c.task.textContent = t.split(':')[0] || t;
      for (const m of rows.slice(0, 3)) { const f = el('span', 'cm-face', initials(m.model)); f.style.background = famColor(m.model); c.faces.append(f); }
      const shown = rows.slice(0, 6);
      for (const m of shown) {
        const li = el('li', 'cm-agent'); li.dataset.model = m.model; const st = statusOf(m); li.dataset.state = st;
        const dot = el('span', 'cm-dot'); dot.title = STATUS_LABEL[st];
        const name = el('span', 'cm-model', short(m.model)); if (m.model.startsWith('free/')) name.append(el('small', 'cm-free', ' sub'));
        const bar = el('span', 'cm-bar'); bar.setAttribute('aria-hidden', 'true'); const fill = el('i'); fill.style.width = st === 'ok' ? '100%' : st === 'human' ? '78%' : st === 'run' ? '45%' : st === 'fail' ? '22%' : '8%'; bar.append(fill);
        const rv = reviewOf(m);
        const rev = el('span', 'cm-rev', m.reviewerModel ? `→ ${short(m.reviewerModel)}` : ''); rev.dataset.review = rv; rev.title = m.reviewerModel ? `Reviewer ${m.reviewerModel}: review ${rv}` : '';
        const sr = el('span', 'visually-hidden', `${STATUS_LABEL[st]}${m.reviewerModel ? `, reviewed by ${m.reviewerModel}: ${rv}` : ''}`);
        li.append(dot, name, bar, rev, sr); c.list.append(li);
      }
      if (rows.length > shown.length) { const more = el('li', 'cm-more'); const a = el('a', '', `+${rows.length - shown.length} more in model teams`); a.href = '#team-heading'; more.append(a); c.list.append(more); }
      const ok = rows.filter((m) => m.contributionValidated === true).length, human = rows.filter((m) => m.status === 'needs-human').length, blocked = rows.filter((m) => ['blocked', 'failed', 'disabled'].includes(m.status)).length;
      const usd = rows.reduce((s, m) => s + (typeof m.reportedUsd === 'number' ? m.reportedUsd : 0), 0);
      c.foot.textContent = `${ok} valid · ${human} awaiting a person · ${blocked} blocked or failed${usd ? ` · $${usd.toFixed(4)} reported` : ''}`;
    }
  }

  function renderHub() {
    const s = data?.snapshot, total = roster.length;
    $('cm-total').textContent = total ? String(total) : '—';
    $('cm-hub-sub').textContent = total ? `${roster.filter((m) => m.attempted).length} attempted · ${roster.filter((m) => m.contributionValidated === true).length} valid · ${roster.filter((m) => reviewOf(m) === 'complete').length} independently reviewed` : 'No roster published yet';
    const p = data?.pipeline, live = p && p.status === 'running' && !p.final && Date.now() - Date.parse(p.generatedAt) < 10 * 60000;
    const tag = $('cm-hub-mode'); tag.textContent = live ? 'Live run' : 'Recorded'; tag.dataset.live = live ? 'true' : 'false';
    $('cm-hub-source').textContent = s ? `Roster run #${s.run?.id || '—'} · published ${clock(Date.parse(s.generatedAt))} (${ago(Date.parse(s.generatedAt))})` : '';
    const teams = new Set(roster.map((m) => m.team)).size;
    $('cm-stat-dept').textContent = String(new Set(roster.map((m) => m.role)).size || DEPTS.length);
    $('cm-stat-teams').textContent = teams ? String(teams) : '—';
    $('cm-stat-models').textContent = total ? String(total) : '—';
    $('cm-stat-tasks').textContent = total ? String(roster.filter((m) => m.task).length + roster.filter((m) => m.reviewerModel).length) : '—';
    const valid = roster.filter((m) => m.contributionValidated === true).length;
    $('cm-chip-valid').textContent = total ? `${valid} of ${total} models valid` : 'Roster not published';
    const times = ['snapshot', 'work', 'qualification', 'recovery', 'pipeline', 'monitor'].map((k) => Date.parse(data?.[k]?.generatedAt || '')).filter(Number.isFinite);
    $('cm-chip-sync').textContent = times.length ? `Last record ${clock(Math.max(...times))}` : 'No record yet';
    $('cm-rev').textContent = s?.sourceRevision ? `Source ${s.sourceRevision.slice(0, 7)}` : 'Source —';
  }

  function renderCalls() {
    calls.textContent = '';
    const waiting = roster.filter((m) => m.status === 'needs-human');
    const mon = data?.monitor?.evaluation;
    $('cm-calls-count').textContent = String(waiting.length + (mon && Number.isInteger(mon.attempted) && Number.isInteger(mon.diagnosticPasses) ? 1 : 0));
    if (mon && Number.isInteger(mon.attempted) && Number.isInteger(mon.diagnosticPasses)) {
      const li = el('li', 'cm-call'); li.append(el('span', 'cm-call-icon', '⌂'));
      const body = el('div'); body.append(el('strong', '', `${mon.attempted - mon.diagnosticPasses} of ${mon.attempted} test reports need measurement review`), el('small', '', `Numeric batch · run #${data.monitor.run?.id || '—'}`));
      li.append(body, el('span', 'cm-call-tag', 'Review')); calls.append(li);
    }
    for (const m of waiting.slice(0, 4)) {
      const li = el('li', 'cm-call'); const f = el('span', 'cm-face', initials(m.model)); f.style.background = famColor(m.model);
      const body = el('div'); body.append(el('strong', '', `${(m.task || '').split(':')[0] || 'Proposal'}`), el('small', '', `${short(m.model)} · ${m.team}${m.decision ? ` · ${m.decision}` : ''}`));
      li.append(f, body, el('span', 'cm-call-tag', 'Decide')); calls.append(li);
    }
    if (waiting.length > 4) { const li = el('li', 'cm-call cm-call-more'); const a = el('a', '', `${waiting.length - 4} more proposals await a person`); a.href = '#team-heading'; li.append(a); calls.append(li); }
    if (!calls.children.length) calls.append(el('li', 'cm-call cm-empty', 'Nothing is waiting for a person in the published records.'));
  }

  function renderAlways() {
    always.textContent = '';
    const p = data?.pipeline, mon = data?.monitor, s = data?.snapshot, w = data?.work;
    const rows = [
      ['Report monitor', 'GitHub Actions · every 5 min', p?.run?.startedAt || mon?.generatedAt, p ? (p.status === 'running' && !p.final ? 'running' : 'idle') : 'unknown'],
      ['Model laboratory', 'GitHub Actions · every 6 h', w?.generatedAt || s?.generatedAt, w || s ? 'idle' : 'unknown'],
      ['APINEX model gateway', `${roster.filter((m) => m.attempted).length || '—'} models reached in the roster run`, s?.generatedAt, s ? 'idle' : 'unknown'],
      ['Status journal', 'roof-cloud-status branch', Math.max(...['snapshot', 'work', 'pipeline', 'monitor'].map((k) => Date.parse(data?.[k]?.generatedAt || '')).filter(Number.isFinite)), 'idle'],
      ['This portal', 'GitHub Pages · reads every 60 s', data?.checkedAt, 'running'],
    ];
    for (const [name, what, t, state] of rows) {
      const time = typeof t === 'number' ? t : Date.parse(t || '');
      const li = el('li', 'cm-sys'); li.dataset.state = Number.isFinite(time) ? state : 'unknown';
      li.append(el('span', 'cm-sys-dot'), el('strong', '', name), el('small', '', what), el('time', '', Number.isFinite(time) ? ago(time) : 'not published'));
      always.append(li);
    }
  }

  // ---------- activity: real records only ----------
  function events() {
    const out = [], d = data || {};
    const p = d.pipeline;
    if (p?.stages) for (const st of p.stages) {
      const t = Date.parse(st.updatedAt || p.generatedAt || ''); if (!Number.isFinite(t)) continue;
      if (st.status === 'skipped') continue; // nothing happened in a skipped stage
      const total = Number.isInteger(st.total) ? `/${st.total}` : '';
      const ev = d.monitor?.run?.id === p.run?.id ? d.monitor.evaluation : p.evaluation;
      if (st.code === 'DIAGNOSTIC_REVIEW_REQUIRED' && Number.isInteger(ev?.diagnosticPasses) && Number.isInteger(ev?.attempted)) {
        out.push({ key: `p:${p.run?.id}:${st.id}:${st.status}:${st.completed}`, t, role: PLANT[st.id] || 'operations', kind: 'plant', stage: st.id,
          text: `Run #${p.run?.id} · compared ${ev.attempted} reports: ${ev.diagnosticPasses} passed, ${ev.attempted - ev.diagnosticPasses} need measurement review` });
        continue;
      }
      out.push({ key: `p:${p.run?.id}:${st.id}:${st.status}:${st.completed}`, t, role: PLANT[st.id] || 'operations', kind: 'plant', stage: st.id,
        text: `Run #${p.run?.id} · ${st.id}: ${st.status}${Number.isInteger(st.completed) ? ` (${st.completed}${total} ${st.unit || ''})`.replace(' )', ')') : ''}` });
    }
    const m = d.monitor;
    if (m?.evaluation && m.generatedAt) {
      const e = m.evaluation;
      out.push({ key: `m:${m.run?.id}:${m.generatedAt}`, t: Date.parse(m.generatedAt), role: 'operations', kind: 'batch',
        text: `Batch published: ${e.generatedCustomerPDFs ?? e.attempted} reports · ${e.diagnosticPasses}/${e.attempted} measurement checks passed · ${e.pdfFailed ?? 0} PDF failures` });
    }
    const w = d.work;
    if (w?.models && w.generatedAt) for (const x of w.models) out.push({ key: `w:${w.generatedAt}:${x.model}`, t: Date.parse(w.generatedAt), role: deptOf(x.model) || 'engineering', kind: 'work', model: x.model,
      text: `${short(x.model)} worked ${x.taskCount} task${x.taskCount === 1 ? '' : 's'}, ${x.validatedTaskCount} validated` });
    const s = d.snapshot;
    if (s?.models && s.generatedAt) {
      const t = Date.parse(s.generatedAt);
      for (const r of s.models) if (r.reviewerModel && reviewOf(r) === 'complete') out.push({ key: `s:${s.generatedAt}:${r.model}`, t, role: r.role, kind: 'review', model: r.model,
        text: `${short(r.reviewerModel)} reviewed ${short(r.model)} (${r.team})${r.decision ? `: ${r.decision}` : ''}` });
    }
    return out.filter((x) => Number.isFinite(x.t)).sort((a, b) => b.t - a.t);
  }
  function renderFeed() {
    const list = events(), fresh = [];
    feed.textContent = '';
    for (const e of list.slice(0, 9)) {
      const li = el('li', 'cm-event'); li.style.setProperty('--dept', DEPTS.find((d) => d.role === e.role)?.color || '#94a3b8');
      li.append(el('time', '', clock(e.t)), el('span', 'cm-event-dot'), el('span', 'cm-event-text', e.text));
      if (!seen.has(e.key) && !firstLoad) li.classList.add('cm-new');
      feed.append(li);
    }
    for (const e of list) if (!seen.has(e.key)) { seen.add(e.key); if (!firstLoad) fresh.push(e); }
    $('cm-feed-count').textContent = list.length ? `${list.length} recorded events` : 'No events published';
    return fresh;
  }

  // movement for records that appeared since the last refresh (real, first seen now)
  function animateFresh(fresh) {
    const order = ['generate', 'compare', 'pdf', 'publish'];
    fresh.sort((a, b) => a.t - b.t).slice(-12).forEach((e, i) => {
      setTimeout(() => {
        const color = DEPTS.find((d) => d.role === e.role)?.color || '#fff';
        if (e.kind === 'plant') {
          const k = order.indexOf(e.stage), next = order[k + 1];
          launch([[PLANT[e.stage] || 'operations', 'in'], [PLANT[next] || 'operations', 'out']], color, { onArrive: () => flash(cards.get(PLANT[next] || 'operations')?.card) });
        } else if (e.kind === 'batch') launch([['operations', 'in'], ['reporting', 'out']], color, { onArrive: () => flash(cards.get('reporting')?.card) });
        else launch([[e.role, 'in'], [deptOf(roster.find((r) => r.model === e.model)?.reviewerModel) || 'critique', 'out']], color);
        const live = el('li', 'cm-live-line', e.text); feedLive.prepend(live); while (feedLive.children.length > 3) feedLive.lastChild.remove();
      }, i * 900);
    });
  }

  // a running pipeline: continuous flow through the plant while the published heartbeat says it is running
  let flowTimer = 0;
  function flow() {
    clearInterval(flowTimer); flowTimer = 0;
    const p = data?.pipeline, live = p && p.status === 'running' && !p.final && Date.now() - Date.parse(p.generatedAt) < 10 * 60000;
    if (!live || reduced.matches) return;
    let k = 0; const hops = [['engineering', 'verification'], ['verification', 'reporting'], ['reporting', 'operations']];
    flowTimer = setInterval(() => { const [a, b] = hops[k++ % hops.length]; launch([[a, 'in'], [b, 'out']], DEPTS.find((d) => d.role === a).color, { speed: 0.42 }); }, 1100);
  }

  // recorded hand-offs: author's department -> hub -> reviewer's department, labelled as a replay of that run
  function buildHandoffs() {
    handoffs = roster.filter((m) => m.reviewerModel && cards.has(m.role) && deptOf(m.reviewerModel)).map((m) => ({ from: m.role, to: deptOf(m.reviewerModel), m }));
    replayIndex = 0;
    const s = data?.snapshot;
    $('cm-replay').textContent = handoffs.length ? `Replaying the ${handoffs.length} reviewer hand-offs recorded in run #${s?.run?.id || '—'} (published ${clock(Date.parse(s?.generatedAt))}). Pacing is for display; live heartbeats move as they are published.` : 'No reviewer hand-offs in the published roster.';
  }
  function replayStep() {
    clearTimeout(replayTimer);
    if (!handoffs.length || reduced.matches || document.visibilityState !== 'visible') { replayTimer = setTimeout(replayStep, 4000); return; }
    const h = handoffs[replayIndex % handoffs.length]; replayIndex++;
    const color = DEPTS.find((d) => d.role === h.from).color, rv = reviewOf(h.m);
    const fromRow = cards.get(h.from).list.querySelector(`[data-model="${CSS.escape(h.m.model)}"]`);
    flash(fromRow, 'cm-send');
    launch([[h.from, 'in'], [h.to, 'out']], color, {
      speed: 0.36,
      onArrive: () => {
        const card = cards.get(h.to); flash(card.list.querySelector(`[data-model="${CSS.escape(h.m.reviewerModel)}"]`), rv === 'complete' ? 'cm-recv' : 'cm-blocked'); flash(card.card, rv === 'complete' ? 'cm-flash' : 'cm-flash-bad');
      },
    });
    replayTimer = setTimeout(replayStep, replayIndex % handoffs.length === 0 ? 4200 : 1300);
  }

  function update(detail) {
    data = detail; roster = Array.isArray(detail?.snapshot?.models) ? detail.snapshot.models.filter((m) => m && typeof m.model === 'string').map((m) => ({ ...m, role: deptKey(m.role), publishedRole: m.role })) : [];
    renderDepartments(); renderHub(); renderCalls(); renderAlways();
    const fresh = renderFeed();
    requestAnimationFrame(() => {
      layoutWires();
      const sig = `${detail?.snapshot?.generatedAt}|${roster.length}`;
      if (sig !== update.sig) { update.sig = sig; buildHandoffs(); if (!replayTimer) replayTimer = setTimeout(replayStep, 900); }
      animateFresh(fresh); flow();
    });
    firstLoad = false;
    root.setAttribute('aria-busy', 'false');
  }

  document.addEventListener('roof:journals', (e) => update(e.detail));
  let resizeTimer = 0;
  addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(layoutWires, 150); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !replayTimer) replayTimer = setTimeout(replayStep, 600); });
  reduced.addEventListener?.('change', () => { flow(); });
})();
