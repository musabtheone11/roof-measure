# Drone, GIS and draft-segmentation stack

The optional **Drone & AI lab** is lazy-loaded from the map toolbar. The normal address, trace and report path does not download this bundle.

## Responsibilities

- **GeoTIFF.js** reads and inspects orthomosaic metadata.
- **OpenLayers** displays georeferenced GeoTIFFs and reviewed vector overlays.
- **MapLibre GL JS** provides an image/GeoJSON preview adapter for applications that use explicit geographic bounds.
- **Turf.js** performs the first GeoJSON validity, kink, extent and area pass.
- **JSTS** independently validates topology and can propose a `buffer(0)` repair. A repair remains a draft and is validated again.
- **deck.gl** displays large draft polygon sets over the existing Google map without changing measurements.
- **ONNX Runtime Web**, **TensorFlow.js** and Roboflow **inferencejs** are optional inference adapters. A model must define its own normalization, tensor names, output decoding and coordinate conversion.

No model is bundled and no confidence score is accepted as measurement evidence. AI results are `REVIEW REQUIRED`. GeoJSON imported into the editor becomes unresolved facets; the ordinary geometry, provenance and report gates still apply.

## Build and test

```bash
npm ci
npm run test:geo-ai
npm run build:geo-ai
```

The build writes browser chunks to `vendor/geo-ai`. The version-matched ONNX WebAssembly runtime is fetched from jsDelivr only when ONNX is selected; other large inference engines are also loaded only when selected.

The Roboflow adapter accepts only a browser publishable key. Never place a private API key in source code, a report or committed configuration.
