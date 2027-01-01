import { msg } from '../../../packages/tabitomo-core/src/i18n';
import './localPpocrWorkerDom';
import { PaddleOCR, type OcrResultItem } from '@paddleocr/paddleocr-js';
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

type PaddleOCRInstance = Awaited<ReturnType<typeof PaddleOCR.create>>;

let ocrPromise: Promise<PaddleOCRInstance> | null = null;
let requestQueue: Promise<void> = Promise.resolve();

// These two official archives contain the very same ONNX files as the
// pinned iOS pack. Verify before use, including after an offline restart.
const archives = {
  'PP-OCRv6_small_det_onnx_infer.tar': 'd218f6fbf0f1c23d2161bd6ac7f5eaa6104fa89955c09290497e31008e2618e4',
  'PP-OCRv6_small_rec_onnx_infer.tar': 'd267ab077a44a0eedb1ea8f8c542d263f211de8e9d7a029bf9fcfff7e5a88fb1',
};
const modelFetch: typeof fetch = async input => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const name = url.pathname.split('/').pop() as keyof typeof archives;
  if (url.origin !== 'https://paddle-model-ecology.bj.bcebos.com' || !Object.prototype.hasOwnProperty.call(archives, name)) {
    throw new Error(msg('Unknown local OCR model.'));
  }
  const cache = await globalThis.caches?.open('tabitomo.ppocr.v6').catch(() => undefined);
  const cached = await cache?.match(url).catch(() => undefined);
  const verified = async (response: Response) => {
    const bytes = await response.arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const hex = Array.from(digest, x => x.toString(16).padStart(2, '0')).join('');
    return hex === archives[name] ? new Response(bytes) : null;
  };
  if (cached) {
    const hit = await verified(cached);
    if (hit) return hit;
    await cache?.delete(url).catch(() => {});
  }
  const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  const model = response.ok && await verified(response);
  if (!model) throw new Error(msg('Local OCR model verification failed. Try again after checking for updates.'));
  await cache?.put(url, model.clone()).catch(() => {});
  return model;
};

const getLocalOCR = (): Promise<PaddleOCRInstance> => {
  if (!ocrPromise) {
    ocrPromise = PaddleOCR.create({
      fetch: modelFetch,
      textDetectionModelName: 'PP-OCRv6_small_det',
      textRecognitionModelName: 'PP-OCRv6_small_rec',
      textRecognitionBatchSize: 6,
      ortOptions: {
        backend: 'wasm',
        numThreads: 1,
        simd: true,
      },
    }).catch((error) => {
      ocrPromise = null;
      throw error;
    });
  }

  return ocrPromise;
};

const toLocation = (poly: OcrResultItem['poly']): OCRTextLocation['location'] | undefined => {
  if (poly.length < 4) return undefined;

  const points = poly.slice(0, 4);
  return [
    points[0][0],
    points[0][1],
    points[1][0],
    points[1][1],
    points[2][0],
    points[2][1],
    points[3][0],
    points[3][1],
  ];
};

const toRotateRect = (poly: OcrResultItem['poly']): OCRTextLocation['rotate_rect'] | undefined => {
  if (poly.length < 4) return undefined;

  const xs = poly.map(([x]) => x);
  const ys = poly.map(([, y]) => y);
  const centerX = xs.reduce((sum, x) => sum + x, 0) / xs.length;
  const centerY = ys.reduce((sum, y) => sum + y, 0) / ys.length;
  const width = Math.hypot(poly[1][0] - poly[0][0], poly[1][1] - poly[0][1]);
  const height = Math.hypot(poly[2][0] - poly[1][0], poly[2][1] - poly[1][1]);
  const angle = Math.atan2(poly[1][1] - poly[0][1], poly[1][0] - poly[0][0]) * 180 / Math.PI;

  return [centerX, centerY, width, height, angle];
};

const performLocalPpocrInWorker = async (imageData: ImageData): Promise<OCRTextLocation[]> => {
  const ocr = await getLocalOCR();
  const [result] = await ocr.predict(imageData);

  if (!result) {
    return [];
  }

  return result.items
    .filter((item) => item.text.trim().length > 0)
    .map((item) => ({
      text: item.text,
      location: toLocation(item.poly),
      rotate_rect: toRotateRect(item.poly),
    }));
};

const handleRequest = async ({ id, imageData }: LocalPpocrWorkerRequest) => {
  try {
    const result = await performLocalPpocrInWorker(imageData);
    self.postMessage({ id, result } satisfies LocalPpocrWorkerResponse);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    self.postMessage({ id, error: message } satisfies LocalPpocrWorkerResponse);
  }
};

self.onmessage = (event: MessageEvent<LocalPpocrWorkerRequest>) => {
  const { id, imageData } = event.data;

  try {
    requestQueue = requestQueue.then(
      () => handleRequest({ id, imageData }),
      () => handleRequest({ id, imageData })
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    self.postMessage({ id, error: message } satisfies LocalPpocrWorkerResponse);
  }
};
