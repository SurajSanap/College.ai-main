import './onnx-browser';
import { InterruptableStoppingCriteria, pipeline, TextStreamer } from '@huggingface/transformers';

const checkpoint = 'onnx-community/Qwen2.5-0.5B-Instruct';
let generator;
let stopping;

self.onmessage = async ({ data: { type, messages, stream, maxTokens = 192 } }) => {
  if (type === 'interrupt') {
    stopping?.interrupt();
    return;
  }
  try {
    if (type === 'prepare') {
      generator = await pipeline('text-generation', checkpoint, {
        device: 'wasm', dtype: 'q8', revision: '22942cb7d7ba4cc81bb4673549ca4d4614469b5e',
        progress_callback: ({ status, file, progress }) => {
          if (status === 'progress' && file?.endsWith('.onnx') && Number.isFinite(progress)) {
            self.postMessage({ type: 'progress', value: Math.round(progress) });
          }
        },
      });
      self.postMessage({ type: 'ready' });
      return;
    }
    self.postMessage({ type: 'status', message: 'Writing an answer on this device…' });
    stopping = new InterruptableStoppingCriteria();
    const streamer = stream ? new TextStreamer(generator.tokenizer, {
      skip_prompt: true, skip_special_tokens: true,
      callback_function: (text) => { if (text) self.postMessage({ type: 'chunk', text }); },
    }) : undefined;
    const [output] = await generator(messages, {
      max_new_tokens: maxTokens, do_sample: false, repetition_penalty: 1.1,
      return_full_text: false, stopping_criteria: stopping, streamer,
    });
    const generated = output.generated_text;
    const answer = typeof generated === 'string' ? generated : generated.at(-1)?.content;
    if (!answer?.trim()) throw new Error('The model returned an empty answer.');
    self.postMessage({ type: 'answer', answer: answer.trim() });
  } catch (error) {
    console.error('On-device inference failed', error);
    self.postMessage({ type: 'error', message: 'On-device AI could not finish. Check your connection and available memory, then retry or choose Demo mode.' });
  } finally {
    stopping = undefined;
  }
};
