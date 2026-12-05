export function encodeInBrowser(texts, { signal, onProgress }) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./semantic.worker.js', import.meta.url), { type: 'module' });
    function finish() {
      signal.removeEventListener('abort', abort);
      worker.terminate();
    }
    function abort() {
      finish();
      reject(signal.reason);
    }
    function fail() {
      finish();
      reject(new Error('Hybrid search could not start. Retry or choose Keyword search.'));
    }
    signal.addEventListener('abort', abort, { once: true });
    onProgress({ type: 'status', message: 'Preparing the hybrid search model…' });
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      if (data.type === 'status') onProgress(data);
      else if (data.type === 'error') fail();
      else { finish(); resolve(data.vectors); }
    };
    worker.postMessage({ texts });
  });
}
