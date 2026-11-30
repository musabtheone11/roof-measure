import {GoogleMapsOverlay} from '@deck.gl/google-maps';
import {GeoJsonLayer} from '@deck.gl/layers';

export function attach(map, geojson) {
  if (!map) throw new Error('A Google map is required.');
  const overlay = new GoogleMapsOverlay({layers: [new GeoJsonLayer({id: 'roof-draft-review', data: geojson, filled: true, stroked: true, getFillColor: [255,122,0,45], getLineColor: [255,122,0,230], getLineWidth: 3, lineWidthUnits: 'pixels', pickable: true})]});
  overlay.setMap(map); return overlay;
}
