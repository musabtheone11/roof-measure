import * as ort from 'onnxruntime-web';

export async function run({modelUrl, feeds, executionProviders = ['webgpu', 'wasm']}) {
  if (!modelUrl || !feeds) throw new Error('ONNX segmentation requires a model URL and named tensor feeds.');
  // Keep the optional 45 MB WebAssembly runtime out of the normal site
  // artifact. The JS adapter is pinned locally; its matching WASM is fetched
  // only when ONNX is selected.
  ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
  const session = await ort.InferenceSession.create(modelUrl, {executionProviders});
  const output = await session.run(feeds);
  return {engine: 'onnxruntime-web', status: 'REVIEW REQUIRED', draftOnly: true, output};
}
