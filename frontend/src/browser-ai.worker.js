import { env, pipeline } from '@huggingface/transformers';

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;
if (import.meta.env.MODE === 'hosted') {
  env.backends.onnx.wasm.wasmPaths = {
    wasm: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist/ort-wasm-simd-threaded.asyncify.wasm',
  };
}

const checkpoint = 'onnx-community/Qwen2.5-0.5B-Instruct';
let generator;

self.onmessage = async ({ data: { messages } }) => {
  try {
    if (!generator) {
      self.postMessage({ type: 'status', message: 'Preparing the on-device model…' });
      generator = await pipeline('text-generation', checkpoint, {
        device: 'wasm', dtype: 'q8', revision: '22942cb7d7ba4cc81bb4673549ca4d4614469b5e',
        progress_callback: ({ status, file, progress }) => {
          if (status === 'progress' && file?.endsWith('.onnx') && Number.isFinite(progress)) {
            self.postMessage({ type: 'progress', value: Math.round(progress) });
          }
        },
      });
    }
    self.postMessage({ type: 'status', message: 'Writing an answer on this device…' });
    const [output] = await generator(messages, { max_new_tokens: 192, do_sample: false, return_full_text: false });
    const generated = output.generated_text;
    const answer = typeof generated === 'string' ? generated : generated.at(-1)?.content;
    if (!answer?.trim()) throw new Error('The model returned an empty answer.');
    self.postMessage({ type: 'answer', answer: answer.trim() });
  } catch (error) {
    console.error('On-device inference failed', error);
    self.postMessage({ type: 'error', message: 'On-device AI could not finish. Check your connection and available memory, then retry or choose Demo mode.' });
  }
};
