import assert from 'node:assert/strict';
import {repairGeoJSON, rectangleDrafts, validateGeoJSON} from '../integrations/geo-ai-geometry.js';

const feature = (coordinates) => ({type:'Feature', properties:{source:'synthetic'}, geometry:{type:'Polygon', coordinates:[coordinates]}});
const square = feature([[-81.7,30.2],[-81.6999,30.2],[-81.6999,30.2001],[-81.7,30.2001],[-81.7,30.2]]);
const good = validateGeoJSON(square);
assert.equal(good.ok, true);
assert.equal(good.status, 'REVIEW REQUIRED', 'valid imported polygons still require human review');
assert.equal(good.featureCollection.features[0].properties.draft, true);
assert.ok(good.featureCollection.features[0].properties.squareMeters > 0);

const bowtie = feature([[0,0],[1,1],[0,1],[1,0],[0,0]]);
const bad = validateGeoJSON(bowtie);
assert.equal(bad.ok, false);
assert.ok(bad.issues.some((x) => x.code === 'self-intersection'));
const fixed = repairGeoJSON(bowtie);
assert.equal(validateGeoJSON(fixed).ok, true, 'JSTS repair produces independently revalidated topology');
assert.equal(fixed.features[0].properties.reviewRequired, true);

const drafts = rectangleDrafts([{class:'roof', confidence:.91, bbox:{x:50,y:25,width:20,height:10}}],100,50);
assert.equal(drafts.features.length, 1);
assert.equal(drafts.features[0].properties.reviewRequired, true);
assert.equal(drafts.features[0].properties.confidence, .91);

await Promise.all(['ol','maplibre-gl','@turf/turf','jsts/org/locationtech/jts/io/GeoJSONReader.js','@tensorflow/tfjs','onnxruntime-web','geotiff','@deck.gl/core','@deck.gl/google-maps'].map((name) => import(name)));
assert.match(import.meta.resolve('inferencejs'), /inferencejs/, 'Roboflow browser package resolves; its worker-only bundle is exercised by the browser build');
console.log('ok OpenLayers, MapLibre, Turf, JSTS, TensorFlow, ONNX, GeoTIFF, deck.gl and Roboflow adapters');
