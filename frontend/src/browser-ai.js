let worker;

export function generateOnDevice(messages, { signal, onProgress }) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const engine = worker ??= new Worker(new URL('./browser-ai.worker.js', import.meta.url), { type: 'module' });
    function cleanup() {
      signal.removeEventListener('abort', abort);
      engine.onmessage = null;
      engine.onerror = null;
    }
    function abort() {
      cleanup();
      engine.terminate();
      worker = undefined;
      reject(signal.reason);
    }
    signal.addEventListener('abort', abort, { once: true });
    engine.onerror = () => {
      cleanup();
      engine.terminate();
      worker = undefined;
      reject(new Error('This browser could not start the on-device model. Try another browser or choose Demo mode.'));
    };
    engine.onmessage = ({ data }) => {
      if (data.type === 'progress' || data.type === 'status') {
        onProgress(data);
        return;
      }
      cleanup();
      if (data.type === 'answer') resolve(data.answer);
      else reject(new Error(data.message));
    };
    engine.postMessage({ messages });
  });
}
