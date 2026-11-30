import {CVImage, InferenceEngine} from 'inferencejs';

export async function run({modelId, publishableKey, image}) {
  if (!modelId || !publishableKey || !image) throw new Error('Roboflow requires a model ID, publishable key and image.');
  const engine = new InferenceEngine(), workerId = await engine.startWorkerByModelId(modelId, publishableKey);
  const cv = image instanceof CVImage ? image : new CVImage(image);
  try { return {engine: 'roboflow-inferencejs', status: 'REVIEW REQUIRED', draftOnly: true, predictions: await engine.infer(workerId, cv)}; }
  finally { cv.dispose?.(); await engine.stopWorker(workerId); }
}
