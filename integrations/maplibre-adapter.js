import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

export default function create(container, {imageUrl, bounds, geojson, center, zoom = 19}) {
  if (!container || !Array.isArray(bounds) || bounds.length !== 4) throw new Error('MapLibre preview requires a container and [west,south,east,north] bounds.');
  const map = new maplibregl.Map({container, style: {version: 8, sources: {}, layers: []}, center: center || [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2], zoom});
  map.on('load', () => {
    if (imageUrl) { map.addSource('orthomosaic', {type: 'image', url: imageUrl, coordinates: [[bounds[0],bounds[3]],[bounds[2],bounds[3]],[bounds[2],bounds[1]],[bounds[0],bounds[1]]]}); map.addLayer({id: 'orthomosaic', type: 'raster', source: 'orthomosaic'}); }
    if (geojson) { map.addSource('roof-drafts', {type: 'geojson', data: geojson}); map.addLayer({id: 'roof-draft-fill', type: 'fill', source: 'roof-drafts', paint: {'fill-color':'#ff7a00','fill-opacity':.15}}); map.addLayer({id: 'roof-draft-line', type: 'line', source: 'roof-drafts', paint: {'line-color':'#ff7a00','line-width':3}}); }
  });
  return map;
}
