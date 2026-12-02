// CompanyCam from the browser (companycam.js): project by address, photos, plain errors; the token goes only into the
// Authorization header of api.companycam.com requests and never into a returned object or an error. Fake fetch.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const TOKEN = 'cc-test-token-0123456789';
const store = new Map();
const calls = [];
let mode = 'ok';
const fetch = async (url, init = {}) => {
  calls.push({ url: String(url), auth: init.headers && init.headers.Authorization });
  if (mode === '401') return { ok: false, status: 401, json: async () => ({ errors: ['unauthorized'] }) };
  if (mode === '500') return { ok: false, status: 500, json: async () => ({}) };
  const u = new URL(url);
  if (mode === 'streets' && u.pathname === '/v2/projects') return { ok: true, status: 200, json: async () => [
    { id: '31', name: 'Nassau job', address: { street_address_1: '123 Nassau Rd' } }, { id: '33', name: 'Main job', address: { street_address_1: '123 N Main St' } }] };
  if (mode === 'badphotos') return { ok: true, status: 200, json: async () => [
    { id: 'p1', uris: [{ type: 'thumbnail', uri: 'javascript:alert(1)' }, { type: 'web', uri: 'javascript:alert(1)' }] },
    { id: 'p2', uris: [{ type: 'thumbnail', uri: 'https://img.example/p2.jpg' }, { type: 'web', uri: 'http://img.example/p2-plain.jpg' }] }] };
  if (u.pathname === '/v2/projects') return { ok: true, status: 200, json: async () => (mode === 'none' ? [] : [
    { id: '11', name: 'Other job', address: { street_address_1: '12 Fixture Lane', city: 'Testville', state: 'FL' } },
    { id: '22', name: 'Example job', address: { street_address_1: '1 Fixture Lane', city: 'Testville', state: 'FL' } }]) };
  if (u.pathname === '/v2/projects/22/photos') return { ok: true, status: 200, json: async () => [
    { id: 'p1', captured_at: 1790000000, uris: [{ type: 'thumbnail', uri: 'https://img.example/p1-t.jpg' }, { type: 'web', uri: 'https://img.example/p1-w.jpg' }, { type: 'original', uri: 'https://img.example/p1.jpg' }], tags: [{ display_value: 'Roof' }] }] };
  return { ok: false, status: 404, json: async () => ({}) };
};
const ctx = vm.createContext({ fetch, URL, URLSearchParams, localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } });
vm.runInContext(fs.readFileSync(new URL('../companycam.js', import.meta.url), 'utf8'), ctx);
const plain = (x) => JSON.parse(JSON.stringify(x));
const code = async (p) => { try { await p; return null; } catch (e) { assert.ok(!String(e.message).includes(TOKEN), 'token leaked into an error'); return e.code; } };
// no token yet
assert.equal(await code(ctx.ccFindProject('1 Fixture Lane, Testville, FL 30000')), 'CC_NO_TOKEN');
ctx.ccSetToken(TOKEN); assert.equal(ctx.ccToken(), TOKEN); assert.equal(store.get('rm.companycam'), TOKEN);
// the project with the same house number and street
const pr = plain(await ctx.ccFindProject('1 Fixture Lane, Testville, FL 30000'));
assert.deepEqual(pr, { id: '22', name: 'Example job', address: '1 Fixture Lane, Testville, FL' });
assert.ok(calls.every((c) => c.url.startsWith('https://api.companycam.com/v2/') && c.auth === 'Bearer ' + TOKEN));
assert.match(calls[0].url, /query=1(\+|%20)Fixture(\+|%20)Lane/);
const ph = plain(await ctx.ccPhotos('22'));
assert.deepEqual(ph, [{ id: 'p1', thumb: 'https://img.example/p1-t.jpg', large: 'https://img.example/p1-w.jpg', capturedAt: '2026-09-21', tags: ['Roof'] }]);
assert.match(calls[calls.length - 1].url, /\/v2\/projects\/22\/photos\?per_page=50&page=1/);
assert.ok(!JSON.stringify([pr, ph]).includes(TOKEN));
mode = 'none'; assert.equal(await ctx.ccFindProject('1 Fixture Lane, Testville, FL'), null);
mode = '401'; assert.equal(await code(ctx.ccFindProject('1 Fixture Lane')), 'CC_UNAUTHORIZED');
mode = '500'; assert.equal(await code(ctx.ccPhotos('22')), 'CC_HTTP');
// H1: the whole street must match ("123 N Main St" is not "123 Nassau Rd"); a directional or suffix may differ
mode = 'streets';
assert.equal(plain(await ctx.ccFindProject('123 N Main St, Testville, FL')).id, '33');   // not Nassau Rd (same first letter)
assert.equal(await ctx.ccFindProject('123 Maple St, Testville, FL'), null);
assert.equal(plain(await ctx.ccFindProject('123 Main Street, Testville, FL')).id, '33');
// security M1: only https photo links are kept
mode = 'badphotos';
assert.deepEqual(plain(await ctx.ccPhotos('22')).map((x) => x.id), ['p2']);
console.log('companycam: token header only, project by house number and street, photos, no-project null, 401 and HTTP errors without the token');
