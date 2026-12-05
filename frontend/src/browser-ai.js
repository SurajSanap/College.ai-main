let worker;
let preparation;
let generation;
let snapshot = { phase: 'idle' };
const listeners = new Set();

export function subscribeModelSetup(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function modelSetupSnapshot() {
  return snapshot;
}

function setSetup(state) {
  snapshot = state;
  listeners.forEach((listener) => listener());
}

function stopWorker() {
  worker?.terminate();
  worker = undefined;
}

function dispatch({ data }) {
  if (preparation) {
    if (data.type === 'progress') {
      setSetup({ phase: 'downloading', value: data.value });
      return;
    }
    const request = preparation;
    preparation = undefined;
    if (data.type === 'ready') {
      setSetup({ phase: 'ready' });
      request.resolve();
    } else {
      stopWorker();
      setSetup({ phase: 'idle' });
      request.reject(new Error(data.message));
    }
  } else if (generation) {
    if (data.type === 'status') generation.onProgress?.(data);
    else if (data.type === 'chunk') generation.onChunk?.(data.text);
    else if (data.type === 'answer') generation.resolve(data.answer);
    else generation.reject(new Error(data.message));
  }
}

function prepare() {
  if (snapshot.phase === 'ready') return Promise.resolve();
  if (preparation) return preparation.promise;

  const engine = new Worker(new URL('./browser-ai.worker.js', import.meta.url), { type: 'module' });
  worker = engine;
  engine.onmessage = dispatch;
  engine.onerror = () => {
    const failure = new Error('This browser could not start the on-device model. Try another browser or choose Demo mode.');
    const request = preparation;
    preparation = undefined;
    stopWorker();
    setSetup({ phase: 'idle' });
    request?.reject(failure);
    generation?.reject(failure);
  };
  const request = {};
  request.promise = new Promise((resolve, reject) => Object.assign(request, { resolve, reject }));
  preparation = request;
  setSetup({ phase: 'preparing' });
  engine.postMessage({ type: 'prepare' });
  return request.promise;
}

export function cancelModelSetup() {
  if (!preparation) return;
  const request = preparation;
  preparation = undefined;
  stopWorker();
  setSetup({ phase: 'idle' });
  request.reject(new Error('Model setup was canceled. Send a request to start again.'));
}

async function waitForSetup(signal) {
  signal.throwIfAborted();
  let abort;
  const interrupted = new Promise((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
  });
  try {
    await Promise.race([prepare(), interrupted]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

export async function generateOnDevice(messages, { signal, onProgress, onChunk, maxTokens }) {
  await waitForSetup(signal);
  if (generation?.interrupted) await generation.done;
  if (snapshot.phase !== 'ready') await waitForSetup(signal);
  signal.throwIfAborted();
  if (generation) throw new Error('On-device AI is answering another request. Try again when it finishes.');

  return new Promise((resolve, reject) => {
    let finish;
    const done = new Promise((settled) => { finish = settled; });
    function clear() {
      signal.removeEventListener('abort', abort);
      generation = undefined;
      finish();
    }
    function abort() {
      signal.removeEventListener('abort', abort);
      generation = { done, interrupted: true, resolve: clear, reject: clear };
      worker.postMessage({ type: 'interrupt' });
      reject(signal.reason);
    }
    generation = {
      onProgress, onChunk,
      resolve: (answer) => { clear(); resolve(answer); },
      reject: (error) => { clear(); reject(error); },
    };
    signal.addEventListener('abort', abort, { once: true });
    worker.postMessage({ type: 'generate', messages, stream: Boolean(onChunk), maxTokens });
  });
}
