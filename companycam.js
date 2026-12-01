'use strict';
/* companycam.js - the CompanyCam photos for a job, straight from the browser (api.companycam.com answers browser
 * requests). The owner's access token is kept in this browser only (localStorage 'rm.companycam', like the Google key)
 * and is sent only in the Authorization header of api.companycam.com requests: never in a PDF, a packet for Claude, a
 * log line or an error message. Read only: nothing is written to CompanyCam. */
(function (root) {
  const API = 'https://api.companycam.com/v2';
  const KEY = 'rm.companycam';
  const err = (code, message) => Object.assign(new Error(message), { code });
  function ccToken() { try { return localStorage.getItem(KEY) || ''; } catch (_) { return ''; } }
  function ccSetToken(t) { try { if (t) localStorage.setItem(KEY, String(t).trim()); else localStorage.removeItem(KEY); } catch (_) { /* storage blocked */ } }
  async function ccGet(path) {
    const t = ccToken(); if (!t) throw err('CC_NO_TOKEN', 'Add your CompanyCam access token to see the photos.');
    let r; try { r = await fetch(API + path, { headers: { Authorization: 'Bearer ' + t, Accept: 'application/json' } }); } catch (_) { throw err('CC_HTTP', 'CompanyCam could not be reached.'); }
    if (r.status === 401 || r.status === 403) throw err('CC_UNAUTHORIZED', 'CompanyCam did not accept the token. Check it in CompanyCam (Settings, Access Tokens).');
    if (!r.ok) throw err('CC_HTTP', 'CompanyCam answered with an error (' + r.status + ').');
    return r.json();
  }
  // "1 Fixture Lane, Testville, FL 30000" -> { num: '1', street: 'fixture lane' }
  const streetOf = (s) => { const first = String(s || '').split(',')[0].trim().toLowerCase().replace(/\s+/g, ' '); const m = /^(\d+[a-z]?)\s+(.*)$/.exec(first); return m ? { num: m[1], street: m[2].replace(/\b(drive|dr|street|st|lane|ln|road|rd|court|ct|avenue|ave|boulevard|blvd|circle|cir|way|place|pl|terrace|ter|trail|trl)\.?$/, '').trim(), line: first } : { num: null, street: first, line: first }; };
  const addrText = (a) => (a ? [a.street_address_1, a.city, a.state].filter(Boolean).join(', ') : '');
  // the project at this address: same house number and street name; null when there is none
  async function ccFindProject(address) {
    const want = streetOf(address); const q = String(address || '').split(',')[0].trim();
    const list = await ccGet('/projects?' + new URLSearchParams({ query: q, per_page: '25' }).toString());
    const hit = (Array.isArray(list) ? list : []).find((p) => { const s = streetOf(p.address && p.address.street_address_1); return want.num && s.num === want.num && s.street.startsWith(want.street.split(' ')[0]); });
    return hit ? { id: String(hit.id), name: hit.name || '', address: addrText(hit.address) } : null;
  }
  async function ccPhotos(projectId, page = 1) {
    const list = await ccGet(`/projects/${encodeURIComponent(projectId)}/photos?per_page=50&page=${page}`);
    const uri = (p, type) => { const u = (p.uris || []).find((x) => x.type === type); return u ? u.uri : null; };
    return (Array.isArray(list) ? list : []).map((p) => ({ id: String(p.id), thumb: uri(p, 'thumbnail') || uri(p, 'web'), large: uri(p, 'web') || uri(p, 'original'),
      capturedAt: p.captured_at ? new Date(p.captured_at * 1000).toISOString().slice(0, 10) : null, tags: (p.tags || []).map((t) => t.display_value || t.value || '').filter(Boolean) }));
  }
  Object.assign(root, { ccToken, ccSetToken, ccFindProject, ccPhotos });
})(typeof globalThis !== 'undefined' ? globalThis : this);
