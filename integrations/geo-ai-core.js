import Map from 'ol/Map.js';
import 'ol/ol.css';
import View from 'ol/View.js';
import WebGLTileLayer from 'ol/layer/WebGLTile.js';
import VectorLayer from 'ol/layer/Vector.js';
import GeoTIFFSource from 'ol/source/GeoTIFF.js';
import VectorSource from 'ol/source/Vector.js';
import GeoJSON from 'ol/format/GeoJSON.js';
import {Fill, Stroke, Style} from 'ol/style.js';
import {fromArrayBuffer} from 'geotiff';
export {validateGeoJSON, repairGeoJSON, rectangleDrafts} from './geo-ai-geometry.js';

export async function inspectGeoTIFF(file) {
  const tiff = await fromArrayBuffer(await file.arrayBuffer());
  const image = await tiff.getImage();
  const keys = image.getGeoKeys?.() || {};
  let origin = null, resolution = null;
  try { origin = image.getOrigin(); resolution = image.getResolution(); } catch (_) { /* explicitly reported below */ }
  return {width: image.getWidth(), height: image.getHeight(), origin, resolution, geoKeys: keys,
    georeferenced: Array.isArray(origin) && Array.isArray(resolution) && resolution.every(Number.isFinite)};
}

export async function openOrthomosaic(container, file, overlay = null) {
  const url = URL.createObjectURL(file), source = new GeoTIFFSource({sources: [{url}], normalize: true});
  const layers = [new WebGLTileLayer({source})];
  if (overlay) layers.push(new VectorLayer({source: new VectorSource({features: new GeoJSON().readFeatures(overlay, {featureProjection: 'EPSG:3857'})}),
    style: new Style({stroke: new Stroke({color: '#ff7a00', width: 3}), fill: new Fill({color: 'rgba(255,122,0,.14)'})})}));
  const map = new Map({target: container, layers, view: new View({center: [0, 0], zoom: 2})});
  try { map.setView(await source.getView()); } catch (_) { /* unreferenced images stay inspection-only */ }
  return {map, dispose() { map.setTarget(undefined); URL.revokeObjectURL(url); }};
}

export async function createMapLibrePreview(container, options) {
  const {default: maplibregl} = await import('./maplibre-adapter.js');
  return maplibregl(container, options);
}

export async function attachDeckOverlay(googleMap, geojson) {
  const {attach} = await import('./deck-adapter.js');
  return attach(googleMap, geojson);
}

export async function runDraftSegmentation(engine, options) {
  if (engine === 'onnx') return (await import('./onnx-adapter.js')).run(options);
  if (engine === 'tensorflow') return (await import('./tensorflow-adapter.js')).run(options);
  if (engine === 'roboflow') return (await import('./roboflow-adapter.js')).run(options);
  throw new Error(`Unsupported segmentation engine: ${engine}`);
}

