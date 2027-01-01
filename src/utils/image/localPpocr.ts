import { t } from '../../../packages/tabitomo-core/src/i18n';
import type { OCRTextLocation } from './imageOcr';

interface LocalPpocrWorkerRequest {
  id: number;
  imageData: ImageData;
}

interface LocalPpocrWorkerResponse {
  id: number;
  result?: OCRTextLocation[];
  error?: string;
}

const pendingRequests = new Map<number, {
  resolve: (value: OCRTextLocation[]) => void;
  reject: (reason?: unknown) => void;
}>();

let worker: Worker | null = null;
let requestId = 0;

const rejectAllPending = (error: Error) => {
  for (const { reject } of pendingRequests.values()) {
    reject(error);
  }
  pendingRequests.clear();
};

const resetWorker = (source: Worker, error: Error) => {
  if (source !== worker) return;
  if (worker) {
    worker.terminate();
    worker = null;
  }
  rejectAllPending(error);
};

const getWorker = (): Worker => {
  if (worker) return worker;

  const source = worker = new Worker(new URL('./localPpocrWorker.ts', import.meta.url), {
    type: 'module',
  });

  worker.onmessage = (event: MessageEvent<LocalPpocrWorkerResponse>) => {
    const { id, result, error } = event.data;
    const pending = pendingRequests.get(id);
    if (!pending) return;

    pendingRequests.delete(id);

    if (error) {
      pending.reject(new Error(error));
      return;
    }

    pending.resolve(result || []);
  };

  worker.onerror = (event) => {
    resetWorker(source, new Error(event.message || t('Local PP-OCR worker failed')));
  };

  worker.onmessageerror = () => {
    resetWorker(source, new Error(t('Local PP-OCR worker message failed')));
  };

  return worker;
};

async function imageDataFromUrl(url: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const img = new Image();
  img.src = url;
  await img.decode();
  signal?.throwIfAborted();
  if (!img.naturalWidth || !img.naturalHeight) throw new Error(t('Unable to open this photo.'));
  // Downscale large camera originals before allocating a full RGBA bitmap.
  // The overlay also skips these large photos and retains the text result.
  const scale = Math.min(1, Math.sqrt(16_777_216 / (img.naturalWidth * img.naturalHeight)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.floor(img.naturalHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error(t('Failed to create image canvas'));
  context.drawImage(img, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

export async function performLocalPpocr(imageBase64: string, signal?: AbortSignal): Promise<OCRTextLocation[]> {
  const imageData = await imageDataFromUrl(imageBase64, signal);
  signal?.throwIfAborted();
  const current = getWorker();
  const id = ++requestId;
  let timer = 0;
  const cancel = (error: Error) => {
    const pending = pendingRequests.get(id);
    if (!pending) return;
    pendingRequests.delete(id);
    pending.reject(error);
    // End downloads and inference as well as discarding the result. A late
    // error from this worker cannot terminate a newer worker on retry.
    if (!pendingRequests.size) resetWorker(current, error);
  };
  const abort = () => cancel(new DOMException('Cancelled', 'AbortError'));
  try {
    return await new Promise<OCRTextLocation[]>((resolve, reject) => {
      signal?.addEventListener('abort', abort, { once: true });
      timer = window.setTimeout(() => cancel(new Error(t('Local OCR timed out. Check the model download and try again.'))), 120000);
      const message: LocalPpocrWorkerRequest = { id, imageData };
      current.postMessage(message, [imageData.data.buffer]);
      pendingRequests.set(id, { resolve, reject });
    });
  } finally {
    signal?.removeEventListener('abort', abort);
    window.clearTimeout(timer);
  }
}
