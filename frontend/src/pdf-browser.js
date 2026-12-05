const maxScannedPages = 12;
let pdfLibrary;

async function createOcr(language, options) {
  const [{ createWorker, OEM }, { default: workerPath }] = await Promise.all([
    import('tesseract.js'), import('tesseract.js/dist/worker.min.js?url'),
  ]);
  const signal = AbortSignal.any([options.signal, AbortSignal.timeout(90_000)]);
  signal.throwIfAborted();
  const startup = new Promise((resolve, reject) => {
    createWorker(language, OEM.LSTM_ONLY, { workerPath, workerBlobURL: false, errorHandler: reject }).then(async (worker) => {
      if (signal.aborted) await worker.terminate();
      else resolve(worker);
    }, reject).catch(reject);
  });
  return untilAbort(startup, signal);
}

function untilAbort(task, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    task.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

function clean(text) {
  return text.replace(/[^\S\r\n]+/g, ' ').replace(/\s*\r?\n\s*/g, '\n').trim().slice(0, 24_000);
}

export async function readPdf(file, options) {
  const { signal, ocrLanguage = 'eng', onProgress } = options;
  const { getDocument, GlobalWorkerOptions, OPS } = await (pdfLibrary ??= import('pdfjs-dist'));
  const { default: workerSrc } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  GlobalWorkerOptions.workerSrc = workerSrc;
  const bytes = await file.arrayBuffer();
  signal.throwIfAborted();
  const task = getDocument({ data: bytes, isEvalSupported: false, stopAtErrors: true, maxImageSize: 20_000_000 });
  const imageOperators = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject]);
  let ocr;
  let scannedPages = 0;
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 60) throw new Error('Upload a PDF with 60 pages or fewer.');
    const pages = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      signal.throwIfAborted();
      const page = await pdf.getPage(number);
      const contents = await page.getTextContent();
      let text = clean(contents.items.map((item) => (item.str ?? '') + (item.hasEOL ? '\n' : ' ')).join(''));
      if (text.length < 35 && (await page.getOperatorList()).fnArray.some((operator) => imageOperators.has(operator))) {
        scannedPages++;
        if (scannedPages > maxScannedPages) throw new Error(`Upload at most ${maxScannedPages} scanned pages at a time. Split a longer scan into smaller PDFs.`);
        onProgress({ type: 'status', message: `Reading scanned page ${number} of ${pdf.numPages}…` });
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(3, 2200 / Math.max(base.width, base.height)) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        try {
          ocr ??= await createOcr(ocrLanguage, options);
          const render = page.render({ canvas, viewport });
          const cancelRender = () => render.cancel();
          signal.addEventListener('abort', cancelRender, { once: true });
          try { await render.promise; } finally { signal.removeEventListener('abort', cancelRender); }
          signal.throwIfAborted();
          const result = await untilAbort(ocr.recognize(canvas), signal);
          text = clean(result.data.text) || text;
        } catch (error) {
          if (signal.aborted) throw signal.reason;
          throw new Error('Scan reading failed. Check your connection for the OCR download, or upload a searchable PDF.');
        } finally {
          canvas.width = canvas.height = 0;
        }
      }
      if (text) pages.push({ page: number, text });
    }
    if (!pages.length) throw new Error('No text could be read. Try a clearer scan or paste the content.');
    return pages;
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    if (error.name === 'PasswordException') throw new Error('Unlock the PDF before uploading it.');
    if (error.name === 'InvalidPDFException') throw new Error('The PDF could not be read. Try another PDF or paste its text.');
    throw error;
  } finally {
    try { await ocr?.terminate(); } finally { await task.destroy(); }
  }
}
