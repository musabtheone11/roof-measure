import * as stack from './geo-ai-core.js';

const $ = (s) => document.querySelector(s);
const S = {orthomosaic: null, geojson: null, validated: null, repaired: null, viewer: null, deck: null};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const status = (message, error = false) => { const el = $('#geoAiStatus'); if (el) { el.className = error ? 'err' : 'muted'; el.innerHTML = esc(message); } };

async function readJSON(file) { try { return JSON.parse(await file.text()); } catch (_) { throw new Error('The geometry file is not valid JSON.'); } }
function showValidation(result) {
  const out = $('#geoAiFindings');
  out.innerHTML = `<b>${result.ok ? 'Topology valid' : 'Review required'}</b> · ${result.featureCollection.features.length} polygon${result.featureCollection.features.length === 1 ? '' : 's'}${result.issues.length ? `<ul>${result.issues.slice(0,12).map((x) => `<li>${esc(x.id ? x.id + ': ' : '')}${esc(x.message)}</li>`).join('')}</ul>` : '<div class="muted small">Turf and JSTS agree that the supplied polygon topology is valid.</div>'}`;
  $('#geoAiImport').disabled = !result.ok;
  $('#geoAiRepair').disabled = result.ok || !result.featureCollection.features.length;
}

async function inspectOrthomosaic() {
  if (!S.orthomosaic) throw new Error('Choose a GeoTIFF first.');
  const info = await stack.inspectGeoTIFF(S.orthomosaic);
  status(`${info.width}×${info.height} GeoTIFF · ${info.georeferenced ? 'georeferenced' : 'no usable georeference; inspection only'}`);
  S.viewer?.dispose?.(); S.viewer = await stack.openOrthomosaic($('#geoAiMap'), S.orthomosaic, S.validated?.featureCollection || null);
}

function validateGeometry() {
  if (!S.geojson) throw new Error('Choose a GeoJSON polygon file first.');
  S.validated = stack.validateGeoJSON(S.geojson); showValidation(S.validated); return S.validated;
}

function importDrafts() {
  const result = S.validated || validateGeometry();
  if (!result.ok) throw new Error('Repair or edit the invalid polygons before importing them.');
  const bridge = window.rmGeoBridge; if (!bridge) throw new Error('The roof editor is not available.');
  let n = 0;
  for (const feature of result.featureCollection.features) {
    const polys = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    for (const poly of polys) {
      const ring = poly[0]; if (!ring || ring.length < 4) continue;
      bridge.addUnresolvedFacet(ring.slice(0,-1).map(([lng,lat]) => ({lat,lng})), 'Imported GeoJSON draft; geometry, scale and pitch require independent review.'); n++;
    }
  }
  bridge.recompute(); status(`${n} draft facet${n === 1 ? '' : 's'} imported as unresolved. Reports remain blocked until reviewed.`);
}

async function attachDeck() {
  const result = S.validated || validateGeometry();
  if (!result.featureCollection.features.length) throw new Error('No polygons are available to display.');
  const googleMap = window.rmGeoBridge?.getMap(); if (!googleMap) throw new Error('Load the property map before attaching the Deck.gl overlay.');
  S.deck?.setMap?.(null); S.deck = await stack.attachDeckOverlay(googleMap, result.featureCollection); status('Deck.gl review overlay attached to the property map.');
}

async function loadEngine() {
  const engine = $('#geoAiEngine').value;
  try { await stack.runDraftSegmentation(engine, {}); } catch (error) {
    if (/requires/.test(error.message)) { status(`${engine} loaded. Supply a reviewed model and its documented input schema through RMGeoAI.runDraftSegmentation().`); return; }
    throw error;
  }
}

function bind(id, fn) { const el = $(id); if (el) el.addEventListener('click', async () => { try { el.disabled = true; await fn(); } catch (e) { status(e.message || e, true); } finally { el.disabled = false; } }); }

window.RMGeoAI = Object.freeze({...stack, getState: () => ({...S})});
$('#geoAiOpen')?.addEventListener('click', () => { $('#geoAiPanel').hidden = false; });
$('#geoAiClose')?.addEventListener('click', () => { $('#geoAiPanel').hidden = true; });
$('#geoAiTiff')?.addEventListener('change', (e) => { S.orthomosaic = e.target.files[0] || null; });
$('#geoAiJson')?.addEventListener('change', async (e) => { try { S.geojson = e.target.files[0] ? await readJSON(e.target.files[0]) : null; S.validated = null; status(S.geojson ? 'Geometry loaded; run independent validation.' : ''); } catch (x) { status(x.message, true); } });
bind('#geoAiView', inspectOrthomosaic);
bind('#geoAiValidate', validateGeometry);
bind('#geoAiRepair', () => { S.geojson = stack.repairGeoJSON(S.geojson); S.repaired = S.geojson; S.validated = stack.validateGeoJSON(S.geojson); showValidation(S.validated); status('JSTS produced a repaired draft. Review the changed outline before importing.'); });
bind('#geoAiImport', importDrafts);
bind('#geoAiDeck', attachDeck);
bind('#geoAiLoadEngine', loadEngine);
status('Ready. Nothing is measured or imported until you explicitly validate it.');
