'use strict';
// The company map: every model team as a department around one hub. Everything shown comes from the published journals
// that agents.js loads and validates, handed over in a 'roof:journals' event. This file makes no network requests.
// Movement, and what each kind stands for:
// - completed independent reviews in the published roster are replayed, from the author's department to the
//   reviewer's, and the page labels them as a replay of that run; a replay step only runs while one of those
//   labels (the hub line or the caption under the board) is fully on screen;
// - a model work record first seen on this page travels from its department to the hub;
// - report-plant heartbeats and finished test batches pulse the hub (the plant makes no model calls, so nothing
//   moves between departments for them);
// - "Live run" shows only while a successfully read, fresh heartbeat says a run is in progress.
(() => {
  // department colours stay clear of the status colours (green, amber, red, blue)
  const DEPTS = [
    { role: 'engineering', n: '01', name: 'Roof engineering', color: '#ff8a3d', area: 'a', side: 'top' },
    { role: 'verification', n: '02', name: 'Real-case testing', color: '#e879f9', area: 'b', side: 'top' },
    { role: 'reporting', n: '03', name: 'Reporting', color: '#a78bfa', area: 'c', side: 'top' },
    { role: 'extraction', n: '04', name: 'Extraction', color: '#38bdf8', area: 'd', side: 'left' },
    { role: 'operations', n: '05', name: 'Operations', color: '#2dd4bf', area: 'e', side: 'right' },
    { role: 'reference', n: '06', name: 'Reference data', color: '#818cf8', area: 'f', side: 'bottom' },
    { role: 'critique', n: '07', name: 'Independent critique', color: '#cbd5e1', area: 'g', side: 'bottom' },
    { role: 'ceo', n: '08', name: 'Executive review', color: '#f472b6', area: 'h', side: 'bottom' },
  ];
  const SVGNS = 'http://www.w3.org/2000/svg', LIVE_MS = 5 * 60000, ROWS = 5;
  const $ = (id) => document.getElementById(id);
  const root = $('company-map');
  if (!root) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const str = (v, max = 300) => typeof v === 'string' ? v.slice(0, max) : '';
  const int = (v) => Number.isSafeInteger(v) && v >= 0;
  const finite = Number.isFinite;
  const time = (v) => typeof v === 'number' ? v : Date.parse(str(v));
  const short = (id) => str(id).replace(/^free\//, '');
  const colorOf = (role) => DEPTS.find((d) => d.role === role)?.color || '#94a3b8';
  const famColor = (id) => { const s = short(id); return /^claude/.test(s) ? '#f59e6b' : /^gpt/.test(s) ? '#74d3ae' : /^gemini/.test(s) ? '#7aa2ff' : /^deepseek/.test(s) ? '#6ea8fe' : /^glm/.test(s) ? '#c4a1ff' : /^grok/.test(s) ? '#e5e7eb' : /^kimi/.test(s) ? '#fca5a5' : '#94a3b8'; };
  const initials = (id) => short(id).split(/[-.]/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  const stamp = (t) => !finite(t) ? 'not published' : new Date(t).toDateString() === new Date().toDateString()
    ? new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const ago = (t) => { if (!finite(t)) return 'not published'; const m = Math.max(0, Math.floor((Date.now() - t) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`; };
  const STATE = { complete: 'ok', completed: 'ok', 'needs-human': 'human', rejected: 'human', failed: 'fail', running: 'run', in_progress: 'run' };
  const WORD = { complete: 'complete', completed: 'complete', 'needs-human': 'needs you', rejected: 'rejected', failed: 'failed', running: 'running', in_progress: 'running', blocked: 'blocked', deferred: 'deferred', disabled: 'disabled', pending: 'pending', queued: 'queued' };
  const stateOf = (row) => STATE[row.status] || 'idle';
  // A validated answer that waits for a person is a working model, so the row says so first. Both facts are in the record.
  const wordOf = (row) => row.status === 'needs-human' && row.contributionValidated === true ? 'valid · your review' : WORD[row.status] || 'unreported';
  const reviewOf = (row) => typeof row.reviewStatus === 'string' ? row.reviewStatus : str(row.reviewStatus?.status) || 'pending';
  // published roles are the eight department keys; an unfamiliar or renamed role joins the closest department
  const ROLE_HINTS = [[/ceo|exec|lead|supervis/i, 'ceo'], [/critiq|challenge|audit/i, 'critique'], [/verif|test|qa|check/i, 'verification'],
    [/extract|intake|document/i, 'extraction'], [/refer|knowledge|data/i, 'reference'], [/report|design|brand|typograph|layout/i, 'reporting'],
    [/engineer|geometr|measure|trace/i, 'engineering'], [/oper|deploy|reliab|ops/i, 'operations'], [/review/i, 'critique']];
  const deptKey = (role) => DEPTS.some((d) => d.role === role) ? role : (ROLE_HINTS.find(([re]) => re.test(str(role)))?.[1] || 'operations');

  // ---------- static frame ----------
  const svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('class', 'cm-wires'); svg.setAttribute('aria-hidden', 'true');
  const defs = document.createElementNS(SVGNS, 'defs');
  defs.innerHTML = '<filter id="cm-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>';
  svg.append(defs);
  const wireLayer = document.createElementNS(SVGNS, 'g'), nodeLayer = document.createElementNS(SVGNS, 'g'), packetLayer = document.createElementNS(SVGNS, 'g');
  svg.append(wireLayer, nodeLayer, packetLayer);
  const board = root.querySelector('.cm-board'); board.prepend(svg);
  const cards = new Map(); // role -> card parts
  for (const d of DEPTS) {
    const card = el('article', 'cm-dept'); card.style.gridArea = d.area; card.style.setProperty('--dept', d.color); card.dataset.role = d.role;
    card.setAttribute('aria-labelledby', `cm-h-${d.role}`);
    const head = el('header', 'cm-dept-head');
    const badge = el('span', 'cm-num', d.n); badge.setAttribute('aria-hidden', 'true');
    const h = el('h3', 'cm-dept-name', d.name); h.id = `cm-h-${d.role}`;
    const faces = el('span', 'cm-faces'); faces.setAttribute('aria-hidden', 'true');
    const count = el('span', 'cm-count', '—');
    head.append(badge, h, faces, count);
    const list = el('ul', 'cm-agents'); list.setAttribute('aria-label', `${d.name} models`);
    const flow = el('p', 'cm-flow', ''), foot = el('p', 'cm-foot', '');
    card.append(head, list, flow, foot);
    board.append(card);
    cards.set(d.role, { card, list, count, flow, foot, faces, d });
  }
  const hub = root.querySelector('.cm-hub');

  // ---------- movement gate ----------
  let paused = false, inView = true;
  const canMove = () => !paused && inView && !reduced.matches && document.visibilityState === 'visible';
  const pause = $('cm-pause');
  if (pause) pause.addEventListener('click', () => {
    paused = !paused; pause.setAttribute('aria-pressed', String(paused)); pause.textContent = paused ? 'Resume movement' : 'Pause movement';
    root.classList.toggle('cm-paused', paused); if (paused) clearPackets();
  });
  if ('IntersectionObserver' in window) new IntersectionObserver((entries) => { inView = entries.some((e) => e.isIntersecting); }).observe(root);
  // a replay may only move while words on screen say it is a replay
  const onScreen = (node) => { if (!node || !node.textContent.trim()) return false; const r = node.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; };
  const replayLabelled = () => onScreen($('cm-ticker')) || onScreen($('cm-replay'));

  // ---------- geometry ----------
  let wires = new Map(); // role -> {path, glow, label, length}
  const svgEl = (tag, cls) => { const e = document.createElementNS(SVGNS, tag); if (cls) e.setAttribute('class', cls); return e; };
  const hot = (wire, on) => { for (const part of [wire.path, wire.glow, wire.label]) part?.classList.toggle('hot', on); };
  function centerOf(r, box) { return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 }; }
  function layoutWires() {
    clearPackets(); wireLayer.textContent = ''; nodeLayer.textContent = ''; wires = new Map();
    if (getComputedStyle(svg).display === 'none') return;
    const box = board.getBoundingClientRect(); svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`); svg.setAttribute('width', box.width); svg.setAttribute('height', box.height);
    const hr = hub.getBoundingClientRect(), H = { l: hr.left - box.left, r: hr.right - box.left, t: hr.top - box.top, b: hr.bottom - box.top }, hc = centerOf(hr, box);
    const topRow = DEPTS.filter((d) => d.side === 'top'), botRow = DEPTS.filter((d) => d.side === 'bottom');
    for (const d of DEPTS) {
      const c = cards.get(d.role).card.getBoundingClientRect(), C = { l: c.left - box.left, r: c.right - box.left, t: c.top - box.top, b: c.bottom - box.top };
      let pts, at; // at: where the wire's label sits, [x, y, turned]
      const flowText = flowOf(d.role).short;
      if (d.side === 'top' || d.side === 'bottom') {
        const row = d.side === 'top' ? topRow : botRow, i = row.indexOf(d), hx = H.l + (H.r - H.l) * (0.22 + 0.28 * i);
        const sx = (C.l + C.r) / 2, sy = d.side === 'top' ? C.b : C.t, ey = d.side === 'top' ? H.t : H.b, my = (sy + ey) / 2;
        pts = [[sx, sy], [sx, my], [hx, my], [hx, ey]];
        at = Math.abs(sx - hx) > 150 ? [(sx + hx) / 2, my, false] : [hx + 16, my, false, 'start'];
      } else {
        const sx = d.side === 'left' ? C.r : C.l, ex = d.side === 'left' ? H.l : H.r, y = Math.min(Math.max(hc.y, C.t + 12), C.b - 12);
        pts = [[sx, y], [(sx + ex) / 2, y], [ex, y]];
        at = [(sx + ex) / 2, y - 16, true, 'start'];
      }
      const dstr = 'M' + pts.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(' L');
      const glow = document.createElementNS(SVGNS, 'path'); glow.setAttribute('d', dstr); glow.setAttribute('class', 'cm-wire-glow'); glow.style.stroke = d.color;
      const path = document.createElementNS(SVGNS, 'path'); path.setAttribute('d', dstr); path.setAttribute('class', 'cm-wire'); path.style.stroke = d.color;
      wireLayer.append(glow, path);
      const knee = pts[pts.length - 2], node = document.createElementNS(SVGNS, 'g'); node.setAttribute('class', 'cm-node'); node.setAttribute('transform', `translate(${knee[0]} ${knee[1]})`);
      node.innerHTML = `<circle r="10" style="stroke:${d.color}"/><text dy="3.2">${d.n}</text>`;
      nodeLayer.append(node);
      let label = null;
      if (flowText) {
        label = svgEl('g', 'cm-wire-label'); const plate = svgEl('rect'), words = svgEl('text'); words.textContent = flowText; words.setAttribute('dy', '3.1');
        label.append(plate, words); nodeLayer.append(label);
        const w = words.getComputedTextLength() + 14, cx = at[3] === 'start' ? w / 2 : 0;
        plate.setAttribute('x', cx - w / 2); plate.setAttribute('y', -8); plate.setAttribute('width', w); plate.setAttribute('height', 16); plate.setAttribute('rx', 8); plate.style.stroke = d.color;
        words.setAttribute('x', cx);
        label.setAttribute('transform', `translate(${at[0].toFixed(1)} ${at[1].toFixed(1)})${at[2] ? ' rotate(-90)' : ''}`);
      }
      wires.set(d.role, { path, glow, label, length: path.getTotalLength() });
    }
  }

  // ---------- packets ----------
  const packets = [];
  let raf = 0, last = 0;
  function clearPackets() {
    for (const p of packets) p.g.remove(); packets.length = 0;
    for (const w of wires.values()) hot(w, false);
  }
  function launch(route, color, { onArrive, speed = 0.34 } = {}) {
    // route: [role, 'in' | 'out'] legs; 'in' runs from the card to the hub along its wire, 'out' from the hub to the card
    const legs = route.map(([role, dir]) => ({ wire: wires.get(role), dir })).filter((l) => l.wire);
    if (!canMove() || !legs.length) { onArrive?.(); return; }
    const g = document.createElementNS(SVGNS, 'g'); g.setAttribute('class', 'cm-packet');
    const halo = document.createElementNS(SVGNS, 'circle'); halo.setAttribute('r', '9'); halo.setAttribute('fill', color); halo.setAttribute('opacity', '0.18');
    const trail = [0, 1, 2].map((k) => { const t = document.createElementNS(SVGNS, 'circle'); t.setAttribute('r', String(2.6 - k * 0.7)); t.setAttribute('fill', color); t.setAttribute('opacity', String(0.5 - k * 0.14)); return t; });
    const dot = document.createElementNS(SVGNS, 'circle'); dot.setAttribute('r', '3.4'); dot.setAttribute('fill', '#fff'); dot.setAttribute('stroke', color); dot.setAttribute('stroke-width', '1.6');
    g.append(halo, ...trail, dot); packetLayer.append(g);
    packets.push({ g, halo, trail, dot, legs, leg: 0, s: 0, speed, hist: [], onArrive });
    for (const l of legs) hot(l.wire, true);
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }
  function tick(now) {
    const dt = Math.min(64, now - last); last = now;
    for (let i = packets.length - 1; i >= 0; i--) {
      const p = packets[i], leg = p.legs[p.leg];
      p.s += dt * p.speed;
      const L = leg.wire.length, s = Math.min(L, p.s), at = leg.dir === 'in' ? s : L - s;
      const pt = leg.wire.path.getPointAtLength(at);
      p.hist.unshift([pt.x, pt.y]); p.hist.length = Math.min(p.hist.length, 10);
      for (const c of [p.halo, p.dot]) { c.setAttribute('cx', pt.x); c.setAttribute('cy', pt.y); }
      p.trail.forEach((c, k) => { const h = p.hist[(k + 1) * 3] || p.hist.at(-1); c.setAttribute('cx', h[0]); c.setAttribute('cy', h[1]); });
      if (p.s >= L) {
        p.leg++; p.s = 0;
        if (p.leg >= p.legs.length) {
          p.g.remove(); packets.splice(i, 1);
          for (const l of p.legs) if (!packets.some((q) => q.legs.some((m) => m.wire === l.wire))) hot(l.wire, false);
          p.onArrive?.();
        }
      }
    }
    raf = packets.length ? requestAnimationFrame(tick) : 0;
  }
  function flash(node, cls = 'cm-flash') { if (!node || !canMove()) return; node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); setTimeout(() => node.classList.remove(cls), 1500); }
  const pulseHub = () => flash(hub, 'cm-hub-pulse');

  // ---------- state from journals ----------
  let data = null, roster = [], current = [], unavailable = new Set(), handoffs = [], replayIndex = 0, replayTimer = 0, liveTimer = 0, rosterSig = '';
  const seen = new Set(), primed = new Set();
  const feed = $('cm-feed'), feedLive = $('cm-feed-live'), calls = $('cm-calls'), always = $('cm-always'), ticker = $('cm-ticker');
  const deptOf = (model) => roster.find((m) => m.model === model)?.role || null;
  const latest = (...keys) => { const ts = keys.map((k) => time(data?.[k]?.generatedAt)).filter(finite); return ts.length ? Math.max(...ts) : NaN; };
  const newest = (keys, has = () => true) => keys.map((key) => ({ key, t: time(data?.[key]?.generatedAt) })).filter((x) => finite(x.t) && has(data[x.key], x.key)).sort((a, b) => b.t - a.t)[0] || null;
  const failedRead = (key) => unavailable.has(key === 'snapshot' ? 'status' : key); // agents.js calls the roster journal 'status'
  const runId = (j) => str(j?.run?.id, 30) || '—';
  // completed reviews that left a department (its work, reviewed) and came in to it (reviews its models completed)
  const flowOf = (role) => {
    const sent = handoffs.filter((h) => h.from === role).length, recv = handoffs.filter((h) => h.to === role).length;
    return { short: handoffs.length ? `${sent} out · ${recv} in` : '',
      long: handoffs.length ? `Completed reviews in this roster run: ${sent} of this department's contributions reviewed (out) · ${recv} done by its models (in).` : '' };
  };
  // ---------- each model's newest published record ----------
  // The full-roster journal names every model and its department. The subscription and recovery journals publish newer
  // rows for some of the same model ids. For the header counts, the card counts and each row's state, the journal with
  // the newest publication time wins per model id; every row says which run its state comes from.
  const SOURCES = [['snapshot', 'full run', 'full-roster'], ['qualification', 'subscription run', 'subscription'], ['recovery', 'recovery run', 'recovery']];
  const dated = (t) => finite(t) ? new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'an unpublished time';
  function mergeLatest() {
    const picked = new Map();
    for (const [key, label] of SOURCES) {
      const j = data?.[key], published = time(j?.generatedAt), t = finite(published) ? published : key === 'snapshot' ? -Infinity : NaN;
      if (!j || !Array.isArray(j.models) || Number.isNaN(t)) continue;
      for (const row of j.models) {
        if (!row || typeof row !== 'object' || !str(row.model)) continue;
        const had = picked.get(row.model); // one record per model id: within one journal the first row stands
        if (!had || t > had.src.t) picked.set(row.model, { row, src: { key, label, t: published, run: runId(j) } });
      }
    }
    return [...picked].map(([model, { row, src }]) => {
      const base = roster.find((m) => m.model === model);
      // a newer scoped row carries its own state; the reviewer, task and recommendation of the older full run are not carried over
      return src.key === 'snapshot' ? { ...base, src } : { model, role: base?.role || null, team: base?.team, status: row.status, attempted: row.attempted,
        contributionValidated: row.contributionValidated, reviewStatus: row.reviewStatus, code: row.code, src };
    });
  }
  // the work journal counts tasks, not contributions, so it never replaces a row's state; a newer one is added as a note
  function workNote(m) {
    const w = data?.work, t = time(w?.generatedAt), row = Array.isArray(w?.models) ? w.models.find((r) => r && r.model === m.model) : null;
    if (!row || !finite(t) || !(t > m.src.t) || !int(row.taskCount) || !int(row.validatedTaskCount)) return null;
    return { text: `Later work run, ${stamp(t)}: ${row.taskCount} task${row.taskCount === 1 ? '' : 's'}, ${row.validatedTaskCount} validated`,
      title: `Work run #${runId(w)}, published ${dated(t)}${failedRead('work') ? ' (last loaded record; the latest read failed)' : ''}` };
  }
  // where the header numbers come from, in words, computed from the journals' own times and rows
  function basisText() {
    if (!current.length) return '';
    const valid = current.filter((m) => m.contributionValidated === true).length, parts = [];
    for (const [key, label] of SOURCES) {
      const rows = current.filter((m) => m.src.key === key); if (!rows.length) continue;
      const when = dated(rows[0].src.t);
      if (key !== 'snapshot') { parts.push(`${rows.length} from the ${label} of ${when}`); continue; }
      const sub = rows.filter((m) => m.model.startsWith('free/')).length;
      parts.push(current.length === rows.length ? `all from the full run of ${when}` : `${rows.length} have nothing newer than the full run of ${when} (${rows.length - sub} paid, ${sub} subscription)`);
    }
    const missing = SOURCES.filter(([key]) => !data?.[key]).map(([key, , name]) => `The ${name} journal ${Array.isArray(data?.notPublished) && data.notPublished.includes(key === 'snapshot' ? 'status' : key) ? 'is not published' : 'could not be read'}, so its results are not included.`);
    const kept = SOURCES.filter(([key]) => data?.[key] && failedRead(key)).map(([, , name]) => `The latest read of the ${name} journal failed; its last loaded record is used.`);
    const unplaced = current.filter((m) => !m.role).length;
    return [`${valid} of ${current.length} valid in each model's latest record · ${parts.join(' · ')}.`, ...missing, ...kept,
      unplaced ? `${unplaced} of these model${unplaced === 1 ? ' is' : 's are'} not in a full-roster record, so ${unplaced === 1 ? 'it has' : 'they have'} no department here.` : ''].filter(Boolean).join(' ');
  }
  const liveNow = () => { const p = data?.pipeline; return !!p && !unavailable.has('pipeline') && p.status === 'running' && p.final !== true && Date.now() - time(p.generatedAt) < LIVE_MS; };

  function renderDepartments() {
    for (const [role, c] of cards) {
      const rows = current.filter((m) => m.role === role);
      c.list.textContent = ''; c.faces.textContent = '';
      c.count.textContent = rows.length === 1 ? '1 model' : `${rows.length} models`;
      if (!rows.length) { c.flow.textContent = ''; c.foot.textContent = !data?.snapshot && current.length ? 'Departments come from the full-roster journal, which is missing.' : unavailable.has('status') && !data?.snapshot ? 'The roster could not be read.' : data?.snapshot ? 'No model assigned in the published roster.' : 'Waiting for the published roster…'; continue; }
      for (const m of rows.slice(0, 3)) { const f = el('span', 'cm-face', initials(m.model)); f.style.background = famColor(m.model); c.faces.append(f); }
      const shown = rows.slice(0, ROWS);
      for (const m of shown) {
        const li = el('li', 'cm-agent'); li.dataset.model = m.model; li.dataset.state = m.status === 'needs-human' && m.contributionValidated === true ? 'valid' : stateOf(m);
        const dot = el('span', 'cm-dot'); dot.setAttribute('aria-hidden', 'true');
        const name = el('span', 'cm-model', short(m.model)); name.title = m.model;
        if (m.model.startsWith('free/')) { const sub = el('small', 'cm-free', ' sub'); sub.title = 'Runs on the subscription allowance'; name.append(sub); }
        const word = el('span', 'cm-word', wordOf(m));
        // line two: which run this state comes from, then the review that run records
        const from = el('span', 'cm-from'), src = el('span', 'cm-src', `${m.src.label} · ${stamp(m.src.t)}`); src.title = `State from ${m.src.label} #${m.src.run}, published ${dated(m.src.t)}`;
        from.append(src);
        if (reviewOf(m) === 'complete') {
          const rev = el('span', 'cm-rev'), tick = el('span', '', '✓ '); tick.setAttribute('aria-hidden', 'true');
          if (str(m.reviewerModel)) { rev.append(tick, `reviewed by ${short(m.reviewerModel)}`); rev.title = `Independently reviewed by ${m.reviewerModel}`; }
          else { rev.append(tick, 'review complete'); rev.title = `The ${m.src.label} records a completed review; that journal does not name the reviewer`; }
          from.append(rev);
        }
        li.append(dot, name, word, from);
        const later = workNote(m);
        if (later) { const note = el('span', 'cm-later', later.text); note.title = later.title; li.append(note); }
        if (rows.length <= 2) { // a department with one or two models has room for what the record says about each
          const called = m.attempted === true ? `Called in the ${m.src.label}` : m.attempted === false ? `Not called in the ${m.src.label}` : '';
          const why = [called, str(m.code, 100) ? `recorded reason ${str(m.code, 100)}` : ''].filter(Boolean).join(' · ');
          if (why) li.append(el('span', 'cm-detail', why));
          if (str(m.task, 600)) li.append(el('span', 'cm-detail', `Task: ${str(m.task, 600)}`));
        }
        c.list.append(li);
      }
      if (rows.length > shown.length) { const more = el('li', 'cm-more'); const a = el('a', '', `+${rows.length - shown.length} more in model teams`); a.href = '#team-heading'; more.append(a); c.list.append(more); }
      const n = (test) => rows.filter(test).length;
      const parts = [[n((m) => m.contributionValidated === true), 'valid'], [n((m) => reviewOf(m) === 'complete'), 'reviewed'], [n((m) => m.status === 'failed'), 'failed'],
        [n((m) => ['blocked', 'deferred', 'disabled'].includes(m.status)), 'blocked']].filter(([v, label]) => v > 0 || label === 'valid');
      c.foot.textContent = parts.map(([v, label]) => `${v} ${label}`).join(' · ');
    }
  }
  function renderFlows() { for (const [role, c] of cards) c.flow.textContent = current.some((m) => m.role === role) ? flowOf(role).long : ''; }

  // The test-batch verdict is the page's own (agents.js renderProductionStatus), so the map and the plant cannot disagree.
  // Green only for a batch the page calls recorded or running; overdue, failed, retained or unverified is amber, in words.
  function batchVerdict() {
    const v = data?.batch, kind = str(v?.kind, 20), at = time(v?.at);
    const state = !v ? 'unknown' : kind === 'complete' || kind === 'running' ? (finite(at) || kind === 'running' ? 'ok' : 'unknown') : kind === 'failed' || kind === 'review' ? 'late' : 'unknown';
    const word = state === 'ok' ? (kind === 'running' ? 'running' : 'on time') : state === 'unknown' ? 'no batch yet' : v.state === 'overdue' ? 'overdue' : kind === 'failed' ? 'failed' : /retained/i.test(str(v.label, 60)) ? 'retained baseline' : 'unverified';
    return { state, at, word, running: kind === 'running', label: str(v?.label, 60) || 'Batch status unknown' };
  }
  function setChip(id, text, state) { const node = $(id); if (!node) return; node.textContent = text; const dot = node.previousElementSibling; if (dot) dot.dataset.state = state; }
  function renderHub() {
    const s = data?.snapshot, total = current.length;
    const valid = current.filter((m) => m.contributionValidated === true).length, reviewed = current.filter((m) => reviewOf(m) === 'complete').length;
    $('cm-total').textContent = total ? String(total) : '—';
    $('cm-hub-sub').textContent = total ? `${current.filter((m) => m.attempted === true).length} attempted · ${valid} valid · ${reviewed} reviews complete, by each model's latest record` : unavailable.has('status') ? 'The roster could not be read' : 'No roster published yet';
    const basis = $('cm-basis'); if (basis) basis.textContent = basisText();
    const live = liveNow(), tag = $('cm-hub-mode'); tag.textContent = live ? 'Live run' : 'Recorded'; tag.dataset.live = String(live);
    const published = time(s?.generatedAt);
    const src = $('cm-hub-source'); src.textContent = s ? `Roster and departments from full run #${runId(s)} · published ${stamp(published)} ` : '';
    if (s) {
      const age = el('span', 'cm-nowrap', `(${ago(published)})`); src.append(age);
      // the roster shown is the last one read successfully; say so when the latest read failed or the record is old
      const notes = [unavailable.has('status') ? 'the latest read failed, so this is the last loaded roster' : '', finite(published) && Date.now() - published > 36 * 3600000 ? 'older than 36 h' : ''].filter(Boolean);
      if (notes.length) src.append(` · ${notes.join(' · ')}`);
    }
    $('cm-stat-dept').textContent = String(new Set(roster.map((m) => m.role)).size || DEPTS.length);
    // "N of M valid": both numbers count models by their latest record; the line under the chips says which runs those are
    $('cm-stat-teams').textContent = total ? String(new Set(roster.map((m) => str(m.team))).size) : '—';
    $('cm-stat-models').textContent = total ? String(total) : '—';
    $('cm-stat-reviews').textContent = total ? String(reviewed) : '—';
    setChip('cm-chip-valid', total ? `${valid} of ${total} valid in latest records` : 'Roster not published', 'info');
    const b = batchVerdict();
    setChip('cm-chip-batch', b.state === 'ok' ? (b.running ? `Test batch running${finite(b.at) ? ` · last ${ago(b.at)}` : ''}` : `Last test batch ${ago(b.at)}`) : b.state === 'late' ? `${b.label}${finite(b.at) ? ` · last good ${ago(b.at)}` : ''}` : 'No test batch recorded', b.state);
    const record = latest('snapshot', 'work', 'qualification', 'recovery', 'pipeline', 'monitor');
    setChip('cm-chip-sync', `${unavailable.size ? `${unavailable.size} of 6 journal reads failed · ` : ''}${finite(record) ? `${unavailable.size ? 'last' : 'Last'} record ${stamp(record)}` : unavailable.size ? 'no record' : 'No record yet'}`, unavailable.size ? 'late' : finite(record) ? 'info' : 'unknown');
    $('cm-rev').textContent = /^[a-f0-9]{40}$/.test(str(s?.sourceRevision)) ? `source ${s.sourceRevision.slice(0, 7)}` : 'source not published';
  }

  function focusModel(model) { const search = $('search'); if (!search) return; search.value = model; search.dispatchEvent(new Event('input', { bubbles: true })); }
  function callRow(icon, title, detail, tag, model, href = '#team-heading') {
    const a = el('a', 'cm-call'); a.href = href; if (model) a.addEventListener('click', () => focusModel(model));
    const body = el('span', 'cm-call-body'); body.append(el('strong', '', title), el('small', '', detail));
    a.append(icon, body, el('span', 'cm-call-tag', tag)); const li = el('li'); li.append(a); return li;
  }
  function renderCalls() {
    calls.textContent = '';
    // The page's own review rule (agents.js needsReview) is applied by agents.js to every journal's rows. A model is
    // listed when the rule flags its latest record, so this panel agrees with the rows above.
    const list = (v) => new Set(Array.isArray(v) ? v : []);
    const flaggedBy = { snapshot: list(data?.reviewModels), qualification: list(data?.scopedReview?.qualification), recovery: list(data?.scopedReview?.recovery) };
    const flagged = current.filter((m) => flaggedBy[m.src.key].has(m.model)), own = flagged.filter((m) => m.src.key === 'snapshot');
    const decide = own.filter((m) => m.status === 'needs-human' || ['needs-human', 'revise', 'reject'].includes(m.decision));
    const waiting = own.filter((m) => !decide.includes(m));
    const e = data?.monitor?.evaluation, needs = e && int(e.attempted) && int(e.diagnosticPasses) && e.diagnosticPasses <= e.attempted ? e.attempted - e.diagnosticPasses : 0;
    // models whose latest record is a scoped run are grouped under that run: it publishes no task or recommendation per row
    const scoped = [['qualification', 'Subscription run', '#qualification'], ['recovery', 'Recovery run', '#recovery']]
      .map(([key, name, href]) => ({ key, name, href, j: data?.[key], n: flagged.filter((m) => m.src.key === key).length, of: current.filter((m) => m.src.key === key).length })).filter((x) => x.n > 0);
    $('cm-calls-count').textContent = String(flagged.length + (needs > 0 ? 1 : 0));
    for (const x of scoped) {
      const icon = el('span', 'cm-call-icon cm-call-run', '↻'); icon.setAttribute('aria-hidden', 'true');
      calls.append(callRow(icon, `${x.n} of ${x.of} model${x.of === 1 ? '' : 's'} need review in the ${x.name.toLowerCase()}`, `Their latest record · ${x.name} #${runId(x.j)} · published ${stamp(time(x.j?.generatedAt))}${failedRead(x.key) ? ' · last loaded record, the latest read failed' : ''}`, 'Review', null, x.href));
    }
    if (needs > 0) { const icon = el('span', 'cm-call-icon', '⌂'); icon.setAttribute('aria-hidden', 'true'); calls.prepend(callRow(icon, `${needs} of ${e.attempted} test roofs need measurement review`, `Latest test batch · run #${runId(data.monitor)}${unavailable.has('monitor') ? ' · last loaded record, the latest read failed' : ''}`, 'Review', null, '#report-plant')); }
    for (const m of decide.slice(0, 3)) {
      const f = el('span', 'cm-face', initials(m.model)); f.style.background = famColor(m.model); f.setAttribute('aria-hidden', 'true');
      calls.append(callRow(f, str(m.task).split(':')[0] || 'Proposal', `${short(m.model)} · ${str(m.team, 60)}${str(m.decision) ? ` · says ${m.decision}` : ''}`, 'Decide', m.model));
    }
    const rest = decide.length - Math.min(3, decide.length);
    if (rest > 0 || waiting.length) {
      const li = el('li', 'cm-call-more'); const a = el('a', '', [rest > 0 ? `${rest} more proposals await your decision` : '', waiting.length ? `${waiting.length} delivered work without a completed independent review` : ''].filter(Boolean).join(' · ')); a.href = '#team-heading';
      li.append(a); calls.append(li);
    }
    if (!calls.children.length) calls.append(el('li', 'cm-empty', 'Nothing is waiting for you in the published records.'));
    else calls.append(el('li', 'cm-call-note', 'Counted from each model’s latest record, plus the latest test batch.'));
  }

  function renderAlways() {
    always.textContent = '';
    const row = (name, what, t, state, word, when = ago(t)) => {
      const li = el('li', 'cm-sys'); li.dataset.state = state;
      const dot = el('span', 'cm-sys-dot'); dot.setAttribute('aria-hidden', 'true');
      const cell = el('span', 'cm-sys-time', when); cell.append(el('small', 'cm-sys-word', word));
      li.append(dot, el('strong', '', name), el('small', '', what), cell); always.append(li);
    };
    // green needs a record that was read on the last check and is inside its window; kept-over data is never green
    const judged = (name, what, src, freshMinutes) => {
      const failed = !!src && failedRead(src.key), state = !src ? 'unknown' : failed || Date.now() - src.t > freshMinutes * 60000 ? 'late' : 'ok';
      row(name, what, src ? src.t : NaN, state, !src ? 'no record' : failed ? 'read failed' : state === 'ok' ? 'on time' : 'late');
    };
    const b = batchVerdict();
    row('Report monitor', `${b.label} · test-roof batches on GitHub Actions`, b.at, b.state, b.word, finite(b.at) ? ago(b.at) : 'no good batch read');
    judged('Model laboratory', 'Model work on GitHub Actions', newest(['work', 'snapshot', 'qualification', 'recovery']), 7 * 60);
    // the gateway row describes the newest run that records a model call, with that same run's counts and time
    const called = newest(['snapshot', 'qualification', 'recovery', 'work'], (j, key) => key === 'snapshot' ? roster.some((m) => m.attempted === true)
      : key === 'work' ? int(j.summary?.dispatchedTasks) && j.summary.dispatchedTasks > 0 : int(j.summary?.attemptedCount) && j.summary.attemptedCount > 0);
    const j = called && data[called.key], sum = j?.summary;
    const calledText = !called ? 'No run with a model call is published'
      : called.key === 'snapshot' ? `Roster run: ${roster.filter((m) => m.attempted === true).length} attempted, ${roster.filter((m) => m.attempted === true && m.status === 'failed').length} failed`
      : called.key === 'work' ? `Work run: ${int(sum.uniqueModels) ? `${sum.uniqueModels} models, ` : ''}${sum.dispatchedTasks} tasks${int(sum.failed) ? `, ${sum.failed} failed` : ''}`
      : `${called.key === 'recovery' ? 'Recovery' : 'Subscription'} run: ${sum.attemptedCount} attempted${int(sum.validCount) ? `, ${sum.validCount} valid` : ''}`;
    judged('APINEX model gateway', calledText, called, 7 * 60);
    row('This portal', unavailable.size ? `${unavailable.size} of 6 journal reads failed on the last check` : 'Reads the six journals every 60 s while open', time(data?.checkedAt),
      !finite(time(data?.checkedAt)) ? 'unknown' : unavailable.size ? 'late' : 'ok', !finite(time(data?.checkedAt)) ? 'not checked' : unavailable.size ? 'reads failed' : 'all six read');
    // one row per journal: when its record was published and whether the last read worked; no health verdict here
    for (const [key, name, file] of [['snapshot', 'Roster journal', 'latest-status.json'], ['work', 'Work journal', 'latest-work.json'], ['monitor', 'Test-batch journal', 'latest-monitor.json'],
      ['pipeline', 'Run heartbeat journal', 'latest-pipeline.json'], ['qualification', 'Subscription journal', 'latest-qualification.json'], ['recovery', 'Recovery journal', 'latest-recovery.json']]) {
      const t = time(data?.[key]?.generatedAt), failed = failedRead(key);
      row(name, file, t, failed ? (finite(t) ? 'late' : 'unknown') : finite(t) ? 'info' : 'unknown', failed ? (finite(t) ? 'read failed · last loaded' : 'not read') : finite(t) ? 'read' : 'not published');
    }
  }

  // ---------- activity: published records only ----------
  function events() {
    const out = [], d = data || {}, p = d.pipeline, run = (j) => str(j?.run?.id, 30);
    if (p && Array.isArray(p.stages)) for (const st of p.stages) {
      if (!st || !['complete', 'completed', 'failed', 'running'].includes(st.status)) continue; // skipped and waiting stages did nothing
      const t = finite(time(st.updatedAt)) ? time(st.updatedAt) : time(p.generatedAt);
      const ev = run(d.monitor) && run(d.monitor) === run(p) ? d.monitor.evaluation : p.evaluation;
      const kind = p.workflow === 'roof-monitor.yml' ? 'Test batch' : 'Lab run';
      let text = `${kind} · ${str(st.id, 30)}: ${st.status}${int(st.completed) && int(st.total) ? ` (${st.completed}/${st.total} ${st.id === 'compare' ? 'checks processed' : str(st.unit, 20)})` : ''}`;
      if (st.code === 'DIAGNOSTIC_REVIEW_REQUIRED' && int(ev?.attempted) && int(ev?.diagnosticPasses) && ev.diagnosticPasses <= ev.attempted)
        text = `${kind} · compared ${ev.attempted} test roofs: ${ev.diagnosticPasses} passed, ${ev.attempted - ev.diagnosticPasses} need measurement review`;
      out.push({ key: `p:${run(p)}:${st.id}:${st.status}:${st.completed}`, t, src: 'pipeline', role: null, text, title: `Run #${run(p)}` });
    }
    const m = d.monitor, e = m?.evaluation;
    if (e && int(e.generatedCustomerPDFs) && int(e.pdfFailed)) out.push({ key: `m:${run(m)}:${m.generatedAt}`, t: time(m.generatedAt), src: 'monitor', role: null,
      text: `Test batch published: ${e.generatedCustomerPDFs} reports, ${e.pdfFailed} PDF failures`, title: `Run #${run(m)}` });
    const w = d.work;
    if (w && Array.isArray(w.models)) for (const x of w.models) if (x && str(x.model) && int(x.taskCount) && int(x.validatedTaskCount))
      out.push({ key: `w:${w.generatedAt}:${x.model}`, t: time(w.generatedAt), src: 'work', role: deptOf(x.model), model: x.model,
        text: `${short(x.model)} worked ${x.taskCount} task${x.taskCount === 1 ? '' : 's'}, ${x.validatedTaskCount} validated`, title: `Run #${run(w)}` });
    // scoped runs: one event each, from the run's own validated summary; they pulse the hub and move nothing between departments
    for (const [key, name] of [['qualification', 'Subscription run'], ['recovery', 'Recovery run']]) {
      const q = d[key], c = q?.summary;
      if (q && c && int(c.attemptedCount) && int(c.validCount) && int(c.reviewedCount)) out.push({ key: `${key[0]}:${run(q)}:${q.generatedAt}`, t: time(q.generatedAt), src: key, role: null,
        text: `${name} · ${c.attemptedCount} attempted, ${c.validCount} valid, ${c.reviewedCount} reviews completed`, title: `Run #${run(q)}` });
    }
    const s = d.snapshot;
    if (s) for (const r of roster) if (reviewOf(r) === 'complete' && str(r.reviewerModel))
      out.push({ key: `s:${s.generatedAt}:${r.model}`, t: time(s.generatedAt), src: 'snapshot', role: r.role, model: r.model,
        text: `${short(r.reviewerModel)} reviewed ${short(r.model)}'s work`, title: `Roster run #${run(s)}` });
    return out.filter((x) => finite(x.t)).sort((a, b) => b.t - a.t);
  }
  function renderFeed() {
    const list = events(), fresh = list.filter((e) => !seen.has(e.key) && primed.has(e.src));
    feed.textContent = '';
    for (const e of list.slice(0, 20)) {
      const li = el('li', 'cm-event'), dept = DEPTS.find((x) => x.role === e.role); li.title = e.title;
      // the department is named by its number tag (and in words for screen readers), not by a colour alone
      const tag = el('span', 'cm-event-tag', dept ? dept.n : '—'); tag.setAttribute('aria-hidden', 'true'); if (dept) { tag.style.setProperty('--dept', dept.color); tag.title = dept.name; }
      li.append(el('span', 'cm-event-time', stamp(e.t)), tag);
      if (dept) li.append(el('span', 'visually-hidden', `${dept.name}: `));
      li.append(el('span', 'cm-event-text', e.text));
      if (fresh.includes(e)) li.classList.add('cm-new');
      feed.append(li);
    }
    for (const e of list) seen.add(e.key);
    // a journal read for the first time is the baseline: its records are not new arrivals
    for (const k of ['pipeline', 'monitor', 'work', 'snapshot', 'qualification', 'recovery']) if (data?.[k]) primed.add(k);
    $('cm-feed-count').textContent = list.length ? `${list.length} published events` : 'No events published';
    return fresh;
  }
  function animateFresh(fresh) {
    fresh.filter((e) => e.src !== 'snapshot').sort((a, b) => a.t - b.t).slice(-8).forEach((e, i) => setTimeout(() => {
      if (e.src === 'work' && e.role) launch([[e.role, 'in']], colorOf(e.role), { onArrive: pulseHub }); else pulseHub();
      const line = el('li', 'cm-live-line', e.text); feedLive.prepend(line); while (feedLive.children.length > 2) feedLive.lastChild.remove();
    }, i * 900));
  }
  function liveBeat() {
    clearInterval(liveTimer); liveTimer = 0;
    if (liveNow()) liveTimer = setInterval(() => { if (liveNow()) pulseHub(); else { clearInterval(liveTimer); liveTimer = 0; renderHub(); } }, 2500);
  }

  // completed reviews, replayed: author's department -> hub -> reviewer's department
  function buildHandoffs() {
    handoffs = roster.filter((m) => reviewOf(m) === 'complete' && str(m.reviewerModel) && deptOf(m.reviewerModel)).map((m) => ({ from: m.role, to: deptOf(m.reviewerModel), m }));
    replayIndex = 0; if (ticker) ticker.textContent = '';
    const s = data?.snapshot, published = time(s?.generatedAt);
    $('cm-replay').textContent = handoffs.length
      ? `Replay of the ${handoffs.length} completed review${handoffs.length === 1 ? '' : 's'} recorded in roster run #${runId(s)}, published ${stamp(published)} (${ago(published)}). The pacing is for display, and it only moves while this line or the hub's replay line is on screen. Counts beside each department: out = its contributions reviewed, in = reviews its models completed.`
      : 'The published roster has no completed reviews to replay.';
    renderFlows();
    if (pause) pause.hidden = !handoffs.length;
  }
  function replayStep() {
    clearTimeout(replayTimer); replayTimer = 0;
    if (!handoffs.length) return;
    if (ticker && !ticker.textContent && canMove()) ticker.textContent = 'Replay of recorded reviews'; // names what is about to move here, before it moves
    if (!canMove() || !replayLabelled()) { replayTimer = setTimeout(replayStep, 1000); return; }
    const h = handoffs[replayIndex % handoffs.length]; replayIndex++;
    if (ticker) ticker.textContent = `Replay: ${short(h.m.reviewerModel)} reviewed ${short(h.m.model)}`;
    flash(cards.get(h.from).list.querySelector(`[data-model="${CSS.escape(h.m.model)}"]`), 'cm-send');
    launch([[h.from, 'in'], [h.to, 'out']], colorOf(h.from), { onArrive: () => {
      if (!replayLabelled()) return; // the reader scrolled away from the replay label while the packet travelled
      const card = cards.get(h.to); flash(card.list.querySelector(`[data-model="${CSS.escape(h.m.reviewerModel)}"]`), 'cm-send'); flash(card.card);
    } });
    replayTimer = setTimeout(replayStep, replayIndex % handoffs.length === 0 ? 6000 : 1500);
  }

  function update(detail) {
    try {
      data = detail && typeof detail === 'object' ? detail : {};
      unavailable = new Set(Array.isArray(data.unavailable) ? data.unavailable.filter((k) => typeof k === 'string') : []);
      roster = Array.isArray(data.snapshot?.models) ? data.snapshot.models.filter((m) => m && typeof m === 'object' && str(m.model)).map((m) => ({ ...m, role: deptKey(m.role) })) : [];
      current = mergeLatest();
      renderDepartments(); renderHub(); renderCalls(); renderAlways();
      const fresh = renderFeed();
      requestAnimationFrame(() => {
        try {
          const sig = `${str(data.snapshot?.generatedAt, 40)}|${roster.length}`; // the replay is of the full run's own named reviews
          if (sig !== rosterSig) { rosterSig = sig; buildHandoffs(); }
          layoutWires();
          if (handoffs.length && !replayTimer) replayTimer = setTimeout(replayStep, 900);
          animateFresh(fresh); liveBeat();
        } catch (error) { console.warn('Company map movement skipped', error); }
      });
    } catch (error) { console.warn('Company map update failed', error); }
    finally { root.setAttribute('aria-busy', 'false'); }
  }

  document.addEventListener('roof:journals', (e) => update(e.detail));
  let resizeTimer = 0;
  addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { try { layoutWires(); } catch (_) { /* layout only */ } }, 150); });
})();
