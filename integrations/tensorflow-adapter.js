import * as tf from '@tensorflow/tfjs';

export async function run({modelUrl, input}) {
  if (!modelUrl || input == null) throw new Error('TensorFlow segmentation requires a model URL and input tensor.');
  const model = await tf.loadGraphModel(modelUrl);
  const tensor = input instanceof tf.Tensor ? input : tf.tensor(input);
  const output = await model.executeAsync(tensor);
  return {engine: 'tensorflow.js', status: 'REVIEW REQUIRED', draftOnly: true, output, dispose() { tensor.dispose(); tf.dispose(output); model.dispose?.(); }};
}
