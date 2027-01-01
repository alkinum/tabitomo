import { msg } from '../../../packages/tabitomo-core/src/i18n';
type SherpaOfflineRecognizerConfig = import('./sherpaOnnxRuntime').SherpaOfflineRecognizerConfig;
type SpeechRequest = import('./sherpaOnnxRuntime').SpeechRequest;
type SpeechReply = import('./sherpaOnnxRuntime').SpeechReply;

type Runtime = {
  FS_createPath(parent: string, name: string, read: boolean, write: boolean): void;
  FS_createDataFile(parent: string, name: string, data: Uint8Array, read: boolean, write: boolean, own: boolean): void;
};
type Stream = { acceptWaveform(rate: number, samples: Float32Array): void; free(): void };
type Detector = {
  handle: number;
  acceptWaveform(samples: Float32Array): void;
  flush(): void;
  isEmpty(): boolean;
  front(): { samples: Float32Array; start: number };
  pop(): void;
};
declare class OfflineRecognizer {
  constructor(config: SherpaOfflineRecognizerConfig, module: Runtime);
  handle: number;
  createStream(): Stream;
  decode(stream: Stream): void;
  getResult(stream: Stream): { text?: string };
}
declare function createVad(module: Runtime, options: object): Detector;

const scope = globalThis as unknown as {
  Module: Partial<Runtime> & Record<string, unknown>;
  importScripts(...urls: string[]): void;
  postMessage(result: SpeechReply): void;
  onmessage: (event: MessageEvent<SpeechRequest & { id: number }>) => void;
};

let recognizer: OfflineRecognizer;
let vad: Detector | undefined;
const block = new Float32Array(512);
let filled = 0;
// Retain a short lead-in for quiet consonants. Silero can mark the first word
// late. Bound the history to its maximum utterance plus silence and padding.
const audio = new Float32Array(22 * 16000);
let received = 0;
let consumed = 0;

// One Chinese, Japanese or Korean character often takes two Whisper tokens.
// The library drops the invalid UTF-8 of each half, and so the character. Give
// it every byte as the character of the same number, and join the bytes here.
let wide = false;
function wideTokens(file: ArrayBuffer): Uint8Array {
  const lines = new TextDecoder().decode(file).split('\n').map(line => {
    const space = line.lastIndexOf(' ');
    // The official file has one empty entry, written as "=".
    if (space < 0 || line.startsWith('=')) return line;
    return btoa(String.fromCharCode(...new TextEncoder().encode(atob(line.slice(0, space))))) + line.slice(space);
  });
  return new TextEncoder().encode(lines.join('\n'));
}
const fromWide = (text: string) => new TextDecoder()
  .decode(Uint8Array.from(text, character => character.charCodeAt(0))).replace(/\uFFFD/g, '');

async function open({ config, library, files, mount }: Extract<SpeechRequest, { kind: 'open' }>) {
  // Only the application's versioned assets are executable. Model hosts supply bytes.
  for (const path of Object.values(library)) {
    if (new URL(path).origin !== location.origin) throw new Error('Unexpected speech library origin.');
  }
  scope.importScripts(library.asr, library.vad);
  const runtime = await new Promise<Runtime>((resolve, reject) => {
    scope.Module = {
      locateFile: (path: string) => path.endsWith('.wasm') ? library.wasm : path,
      // The generic Emscripten loader declares a sample data package. Our models
      // are mounted separately, so no sample model or .data download is needed.
      getPreloadedPackage: () => new ArrayBuffer(0),
      print: () => {},
      printErr: () => {},
      onAbort: () => reject(new Error('Speech runtime failed to initialize.')),
      onRuntimeInitialized: () => resolve(scope.Module as Runtime),
    };
    scope.importScripts(library.glue);
  });
  runtime.FS_createPath('/', mount.slice(1), true, true);
  wide = Boolean(config.modelConfig.whisper);
  for (const [name, bytes] of Object.entries(files)) {
    const data = wide && name === 'tokens.txt' ? wideTokens(bytes) : new Uint8Array(bytes);
    runtime.FS_createDataFile(mount, name, data, true, false, true);
  }
  recognizer = new OfflineRecognizer(config, runtime);
  if (!recognizer.handle) throw new Error('Check the selected model and its files.');
  if (files['silero_vad.onnx']) {
    const detector = createVad(runtime, {
      sileroVad: {
        model: mount + '/silero_vad.onnx', threshold: 0.5, minSilenceDuration: 0.5,
        minSpeechDuration: 0.25, maxSpeechDuration: 20, windowSize: block.length,
      },
      tenVad: { model: '' }, sampleRate: 16000, numThreads: 1, provider: 'cpu', debug: 0, bufferSizeInSeconds: 60,
    });
    if (detector.handle) vad = detector;
  }
}

function decode(samples: Float32Array) {
  const stream = recognizer.createStream();
  try {
    stream.acceptWaveform(16000, samples);
    recognizer.decode(stream);
    const text = recognizer.getResult(stream).text || '';
    return (wide ? fromWide(text) : text).trim();
  } finally { stream.free(); }
}

function segment(detector: Detector, samples?: Float32Array) {
  if (samples) {
    for (const sample of samples) audio[received++ % audio.length] = sample;
    for (let offset = 0; offset < samples.length;) {
      const length = Math.min(block.length - filled, samples.length - offset);
      block.set(samples.subarray(offset, offset + length), filled);
      filled += length;
      offset += length;
      if (filled === block.length) {
        detector.acceptWaveform(block);
        filled = 0;
      }
    }
  } else {
    if (filled) {
      block.fill(0, filled);
      detector.acceptWaveform(block);
      filled = 0;
    }
    detector.flush();
  }
  const results: string[] = [];
  while (!detector.isEmpty()) {
    const { samples, start } = detector.front();
    detector.pop();
    if (!samples.length) continue;
    const from = Math.max(consumed, start - 4000, received - audio.length);
    const lead = Math.max(0, start - from);
    const end = start + samples.length;
    const tail = Math.min(1600, Math.max(0, received - end));
    const padded = new Float32Array(lead + samples.length + tail);
    for (let i = 0; i < lead; i++) padded[i] = audio[(from + i) % audio.length];
    padded.set(samples, lead);
    for (let i = 0; i < tail; i++) padded[lead + samples.length + i] = audio[(end + i) % audio.length];
    consumed = end + tail;
    results.push(decode(padded));
  }
  return results;
}

scope.onmessage = async ({ data }) => {
  try {
    let texts: string[] = [];
    if (data.kind === 'open') await open(data);
    else if (data.kind === 'decode') texts = [decode(data.samples)];
    else if (vad) texts = segment(vad, data.kind === 'push' ? data.samples : undefined);
    scope.postMessage({ id: data.id, texts, silero: Boolean(vad) });
  } catch {
    scope.postMessage({ id: data.id, texts: [], silero: false,
      error: data.kind === 'open' ? msg('Cannot start local speech recognition. Check the model files and browser memory.')
        : msg('Local speech recognition failed. Try a shorter recording.') });
  }
};
