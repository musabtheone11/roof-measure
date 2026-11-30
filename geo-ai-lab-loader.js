(function () {
  'use strict';
  const button = document.getElementById('geoAiOpen');
  if (!button) return;
  let loading = null;
  button.addEventListener('click', async () => {
    if (window.RMGeoAI) { document.getElementById('geoAiPanel').hidden = false; return; }
    button.disabled = true; button.textContent = 'Loading GIS / AI…';
    try { loading = loading || import('./vendor/geo-ai/geo-ai-lab.js'); await loading; document.getElementById('geoAiPanel').hidden = false; }
    catch (e) { console.error(e); alert('The GIS / AI lab could not load: ' + (e.message || e)); loading = null; }
    finally { button.disabled = false; button.textContent = 'Drone & AI lab'; }
  });
})();
