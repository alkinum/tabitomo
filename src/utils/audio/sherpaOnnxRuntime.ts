import { t } from '../../../packages/tabitomo-core/src/i18n';
import asr from 'speech-asr/dist/lib/sherpa-onnx-asr.js?url&no-inline';
import vad from 'speech-asr/dist/lib/sherpa-onnx-vad.js?url&no-inline';
import glue from 'speech-asr/dist/lib/sherpa-onnx-wasm-main-asr.js?url&no-inline';
import wasm from 'speech-asr/dist/lib/sherpa-onnx-wasm-main-asr.wasm?url&no-inline';
import { languageInText } from '../../../packages/tabitomo-core/src/languages';
import { localSpeechEngine, localSpeechLanguage } from '../../../packages/tabitomo-core/src/localModels';
import { isLocalProviderEndpoint, type AISettings } from '../config/settings';
import type { LanguageCode } from '../translation/translation';

export interface SherpaOfflineRecognizerConfig {
  featConfig: {
    sampleRate: number;
    featureDim: number;
  };
  modelConfig: {
    tokens: string;
    numThreads: number;
    debug: number;
    provider: 'cpu';
    whisper?: {
      encoder: string;
      decoder: string;
      language: string;
      task: 'transcribe' | 'translate';
      tailPaddings: number;
    };
    senseVoice?: {
      model: string;
      language: string;
      useInverseTextNormalization: number;
    };
  };
  decodingMethod: 'greedy_search';
  maxActivePaths: number;
}

type Boot = {
  kind: 'open';
  config: SherpaOfflineRecognizerConfig;
  mount: string;
  library: { asr: string; vad: string; glue: string; wasm: string };
  files: Record<string, ArrayBuffer>;
};
export type SpeechRequest = Boot | { kind: 'decode' | 'push'; samples: Float32Array } | { kind: 'flush' };
export type SpeechReply = { id: number; texts: string[]; silero: boolean; error?: string };

const SHERPA_SAMPLE_RATE = 16000;
const SHERPA_MOUNT_DIR = '/tabitomo-local-asr';
const toSherpaMountedPath = (name: string) => SHERPA_MOUNT_DIR + '/' + name;

export function getSherpaModelInfo(settings: AISettings) {
  const speech = settings.speechRecognition;
  const sense = speech.localEngine === 'sensevoice';
  const files = sense ? ['tokens.txt', 'model.onnx'] : ['tokens.txt', 'encoder.onnx', 'decoder.onnx'];
  const silero = speech.enableRealtimeTranscription !== false && (speech.vadMode ?? 'silero') === 'silero';
  return {
    label: sense ? 'SenseVoice' : 'Whisper',
    files, silero,
    description: [...files, silero && t('{file} (optional)', { file: 'silero_vad.onnx' })].filter(Boolean).join(' · '),
  };
}

export const buildSherpaOfflineRecognizerConfig = (
  settings: AISettings,
  sourceLang?: LanguageCode
): SherpaOfflineRecognizerConfig => {
  const engine = settings.speechRecognition.localEngine || 'whisper';
  const modelConfig: SherpaOfflineRecognizerConfig['modelConfig'] = {
    tokens: toSherpaMountedPath('tokens.txt'),
    numThreads: 1,
    debug: 0,
    provider: 'cpu',
  };

  if (engine === 'sensevoice') {
    modelConfig.senseVoice = {
      model: toSherpaMountedPath('model.onnx'),
      language: localSpeechLanguage(settings.speechRecognition, 'sensevoice', sourceLang),
      useInverseTextNormalization: settings.speechRecognition.senseVoiceUseItn === false ? 0 : 1,
    };
  } else {
    const language = localSpeechLanguage(settings.speechRecognition, 'whisper', sourceLang);
    modelConfig.whisper = {
      encoder: toSherpaMountedPath('encoder.onnx'),
      decoder: toSherpaMountedPath('decoder.onnx'),
      language: language === 'auto' ? '' : language,
      task: settings.speechRecognition.whisperTask || 'transcribe',
      tailPaddings: 2000,
    };
  }

  return {
    featConfig: {
      sampleRate: SHERPA_SAMPLE_RATE,
      featureDim: 80,
    },
    modelConfig,
    decodingMethod: 'greedy_search',
    maxActivePaths: 4,
  };
};

export const resampleTo16Khz = (
  samples: Float32Array,
  sourceRate: number,
  targetRate = SHERPA_SAMPLE_RATE
): Float32Array => {
  if (!samples.length) return new Float32Array(0);
  if (!sourceRate || sourceRate === targetRate) return new Float32Array(samples);

  const targetLength = Math.max(1, Math.round((samples.length / sourceRate) * targetRate));
  const result = new Float32Array(targetLength);
  const ratio = sourceRate / targetRate;

  for (let i = 0; i < targetLength; i++) {
    const position = i * ratio;
    const index = Math.floor(position);
    const fraction = position - index;
    const current = samples[index] || 0;
    const next = samples[Math.min(samples.length - 1, index + 1)] || 0;
    result[i] = current + (next - current) * fraction;
  }

  return result;
};

export async function decodeAudioBlobTo16Khz(blob: Blob): Promise<Float32Array> {
  const sherpaWindow = window as Window & { AudioContext: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const AudioContextConstructor = sherpaWindow.AudioContext || sherpaWindow.webkitAudioContext;
  if (!AudioContextConstructor) {
    throw new Error(t('Web Audio API is not available in this browser.'));
  }

  const audioContext = new AudioContextConstructor();
  try {
    const decoded = await audioContext.decodeAudioData(await blob.arrayBuffer());
    return resampleTo16Khz(decoded.getChannelData(0), decoded.sampleRate);
  } finally {
    await audioContext.close().catch(() => undefined);
  }
}

function modelDirectory(settings: AISettings) {
  const path = settings.speechRecognition.localModelPath?.trim();
  if (!path) throw new Error(t('Choose a local speech model directory in Speech settings.'));
  const url = new URL(path, location.href);
  if ((url.protocol !== 'https:' && !isLocalProviderEndpoint(url.href) && url.origin !== location.origin)
    || url.username || url.password || url.search || url.hash) {
    throw new Error(t('Use a secure model directory URL without credentials, query or fragment.'));
  }
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url;
}

async function modelFile(directory: URL, name: string, signal: AbortSignal, probe = false) {
  const response = await fetch(new URL(name, directory), {
    signal, credentials: 'omit', referrerPolicy: 'no-referrer',
    ...(probe && navigator.onLine !== false && { headers: { Range: 'bytes=0-255' }, cache: 'no-store' }),
  });
  const unavailable = new Error(t('Missing or unreadable local speech file: {name}', { name }));
  if (!(response.status === 200 || (probe && response.status === 206))
    || /\b(?:html|json|xml)\b/i.test(response.headers.get('Content-Type') || '')) {
    void response.body?.cancel().catch(() => {});
    throw unavailable;
  }
  // Some SPA hosts return a 200 HTML fallback for missing model files.
  let bytes: ArrayBuffer;
  if (probe && response.body) {
    const reader = response.body.getReader();
    try { bytes = (await reader.read()).value?.slice(0, 256).buffer ?? new ArrayBuffer(0); }
    finally { void reader.cancel().catch(() => {}); }
  } else bytes = await response.arrayBuffer();
  if (!bytes.byteLength || /^\s*<(?:!doctype|html|head|body)\b/i.test(new TextDecoder().decode(bytes.slice(0, 256)))) {
    throw unavailable;
  }
  return bytes;
}

export async function checkSherpaModelDirectory(settings: AISettings, signal?: AbortSignal) {
  const directory = modelDirectory(settings);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', cancel, { once: true });
  const timeout = window.setTimeout(() => controller.abort(), 15000);
  try {
    await Promise.all(getSherpaModelInfo(settings).files.map(name => modelFile(directory, name, controller.signal, true)));
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) throw new Error(t('Model check timed out. Try again.'));
    throw error;
  } finally {
    controller.abort();
    signal?.removeEventListener('abort', cancel);
    window.clearTimeout(timeout);
  }
}

function speechWorker(signal: AbortSignal) {
  const worker = new Worker(new URL('./sherpaWorker.ts', import.meta.url), { type: 'classic' });
  const pending = new Map<number, { resolve: (data: SpeechReply) => void; reject: (reason: Error) => void; timer: number }>();
  let closed = false;
  let next = 0;
  const abort = () => destroy();
  function destroy(reason: Error = new DOMException('Cancelled', 'AbortError')) {
    if (closed) return;
    closed = true;
    worker.terminate();
    signal.removeEventListener('abort', abort);
    for (const item of pending.values()) {
      window.clearTimeout(item.timer);
      item.reject(reason);
    }
    pending.clear();
  }
  signal.addEventListener('abort', abort, { once: true });
  worker.onerror = worker.onmessageerror = () => destroy(new Error(t('Local speech worker failed. Reload the app and try again.')));
  worker.onmessage = ({ data }: MessageEvent<SpeechReply>) => {
    const item = pending.get(data.id);
    if (!item) return;
    pending.delete(data.id);
    window.clearTimeout(item.timer);
    if (data.error) item.reject(new Error(data.error));
    else item.resolve(data);
  };
  function send(message: SpeechRequest, transfer: Transferable[] = []) {
    return new Promise<SpeechReply>((resolve, reject) => {
      if (closed) return reject(new DOMException('Cancelled', 'AbortError'));
      if (pending.size > 500) return reject(new Error(t('Local speech recognition is falling behind. Try a shorter recording.')));
      const id = ++next;
      worker.postMessage({ ...message, id }, transfer);
      const timer = window.setTimeout(() => destroy(new Error(t('Local speech recognition timed out.'))), 90000);
      pending.set(id, { resolve, reject, timer });
    });
  }
  return { send, destroy };
}

export async function createSherpaRuntime(
  settings: AISettings, sourceLang: LanguageCode | undefined, signal: AbortSignal, realtime = false
) {
  signal.throwIfAborted();
  if (sourceLang && settings.speechRecognition.localEngine === 'sensevoice' && localSpeechEngine(settings.speechRecognition, sourceLang) !== 'sensevoice') {
    throw new Error(t('SenseVoice cannot recognize {language}. Choose Whisper in Settings.', { language: languageInText(sourceLang) }));
  }
  const directory = modelDirectory(settings);
  const info = getSherpaModelInfo(settings);
  const files: Record<string, ArrayBuffer> = {};
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  const timeout = window.setTimeout(() => controller.abort(new Error(t('Speech model download timed out.'))), 180000);
  try {
    await Promise.all(info.files.map(async name => { files[name] = await modelFile(directory, name, controller.signal); }));
    if (realtime && info.silero) {
      try { files['silero_vad.onnx'] = await modelFile(directory, 'silero_vad.onnx', controller.signal); }
      catch { controller.signal.throwIfAborted(); } // Energy detection uses the same local recognizer.
    }
  } finally {
    controller.abort();
    window.clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
  signal.throwIfAborted();
  const worker = speechWorker(signal);
  const asset = (url: string) => new URL(url, location.href).href;
  try {
    const { silero } = await worker.send({
      kind: 'open', files, config: buildSherpaOfflineRecognizerConfig(settings, sourceLang), mount: SHERPA_MOUNT_DIR,
      library: { asr: asset(asr), vad: asset(vad), wasm: asset(wasm), glue: asset(glue) },
    }, Object.values(files));
    return {
      silero, destroy: worker.destroy,
      decode: async (samples: Float32Array) => (await worker.send({ kind: 'decode', samples })).texts[0] || '',
      push: async (samples: Float32Array) => (await worker.send({ kind: 'push', samples })).texts,
      flush: async () => (await worker.send({ kind: 'flush' })).texts,
    };
  } catch (error) {
    worker.destroy();
    throw error;
  }
}
