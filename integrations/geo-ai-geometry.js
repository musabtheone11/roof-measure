import {area, bbox, booleanValid, featureCollection, kinks, polygon} from '@turf/turf';
import GeoJSONReader from 'jsts/org/locationtech/jts/io/GeoJSONReader.js';
import GeoJSONWriter from 'jsts/org/locationtech/jts/io/GeoJSONWriter.js';
import IsValidOp from 'jsts/org/locationtech/jts/operation/valid/IsValidOp.js';
import BufferOp from 'jsts/org/locationtech/jts/operation/buffer/BufferOp.js';

const polygonFeatures = (input) => {
  const features = input?.type === 'FeatureCollection' ? input.features : input?.type === 'Feature' ? [input] : [{type: 'Feature', properties: {}, geometry: input}];
  return features.filter((f) => ['Polygon', 'MultiPolygon'].includes(f?.geometry?.type));
};

export function validateGeoJSON(input) {
  const features = polygonFeatures(input), issues = [], accepted = [];
  if (!features.length) issues.push({code: 'no-polygons', message: 'No Polygon or MultiPolygon features were found.'});
  for (let i = 0; i < features.length; i++) {
    const feature = features[i], id = feature.id || feature.properties?.id || `F${i + 1}`;
    if (!booleanValid(feature)) issues.push({code: 'turf-invalid', id, message: 'Turf found invalid polygon topology.'});
    const crossings = kinks(feature).features.length;
    if (crossings) issues.push({code: 'self-intersection', id, message: `${crossings} self-intersection${crossings === 1 ? '' : 's'} found.`});
    let jstsValid = false;
    try { jstsValid = new IsValidOp(new GeoJSONReader().read(feature.geometry)).isValid(); } catch (_) { /* issue below */ }
    if (!jstsValid) issues.push({code: 'jsts-invalid', id, message: 'JSTS could not validate this polygon.'});
    let squareMeters = null;
    try { squareMeters = area(feature); } catch (_) { /* coordinate system may not be geographic */ }
    accepted.push({...feature, id, properties: {...feature.properties, id, draft: true, reviewRequired: true, squareMeters}});
  }
  return {ok: features.length > 0 && issues.length === 0, status: 'REVIEW REQUIRED', issues,
    featureCollection: featureCollection(accepted), bbox: accepted.length ? bbox(featureCollection(accepted)) : null};
}

export function repairGeoJSON(input) {
  const reader = new GeoJSONReader(), writer = new GeoJSONWriter(), repaired = [];
  for (const feature of polygonFeatures(input)) {
    const geometry = reader.read(feature.geometry);
    const fixed = new IsValidOp(geometry).isValid() ? geometry : BufferOp.bufferOp(geometry, 0);
    repaired.push({...feature, properties: {...feature.properties, repairedBy: 'JSTS buffer(0)', draft: true, reviewRequired: true}, geometry: writer.write(fixed)});
  }
  return featureCollection(repaired);
}

export function rectangleDrafts(predictions, width, height) {
  const features = (predictions || []).flatMap((p, i) => {
    const b = p.bbox || p; if (![b.x, b.y, b.width, b.height].every(Number.isFinite)) return [];
    const x0 = (b.x - b.width / 2) / width, x1 = (b.x + b.width / 2) / width, y0 = (b.y - b.height / 2) / height, y1 = (b.y + b.height / 2) / height;
    return [polygon([[[x0,y0],[x1,y0],[x1,y1],[x0,y1],[x0,y0]]], {id: `AI${i + 1}`, class: p.class || 'roof', confidence: p.confidence ?? null, draft: true, reviewRequired: true})];
  });
  return featureCollection(features);
}
