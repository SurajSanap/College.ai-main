import './onnx-browser';
import { createEncoder } from './semantic-model';

self.onmessage = async ({ data: { texts } }) => {
  try {
    const encode = await createEncoder({ device: 'wasm' });
    self.postMessage({ type: 'status', message: 'Comparing your question with the document passages…' });
    self.postMessage({ type: 'result', vectors: await encode(texts) });
  } catch (error) {
    console.error('Semantic retrieval failed', error);
    self.postMessage({ type: 'error' });
  }
};
