import { t } from '../../../packages/tabitomo-core/src/i18n';
import captureURL from './voiceCapture.worklet.js?url&no-inline';
import { speechWav } from '../../../packages/tabitomo-core/src/speech';

export interface VADConfig {
  energyThreshold?: number;
  energyIntegrationTime?: number;
  minVoiceDuration?: number;
  maxVoiceDuration?: number;
  silenceDuration?: number;
}
const defaults = {
  energyThreshold: 30, // -42 dBFS
  energyIntegrationTime: 40,
  minVoiceDuration: 250,
  maxVoiceDuration: 10000,
  silenceDuration: 800,
};

export interface VADCallbacks {
  onFrame?(samples: Float32Array, rate: number): void;
  onVoiceEnd(samples: Float32Array, rate: number): void;
  onError(error: Error): void;
}

/** Let the browser filter and downsample before encoding each self-contained upload. */
export async function voiceRecording(samples: Float32Array, rate: number) {
  const target = 16_000;
  let audio = samples;
  if (rate !== target) {
    const renderer = new OfflineAudioContext(1, Math.max(1, Math.round(samples.length * target / rate)), target);
    const source = renderer.createBufferSource();
    source.buffer = renderer.createBuffer(1, samples.length, rate);
    source.buffer.getChannelData(0).set(samples);
    source.connect(renderer.destination);
    source.start();
    audio = (await renderer.startRendering()).getChannelData(0);
  }
  return new Blob([speechWav(audio, target)], { type: 'audio/wav' });
}

/**
 * MediaRecorder timeslices can depend on the first chunk for container headers.
 * Segment PCM instead. Bound the leading silence and use sample counts so that
 * throttled timers and a busy main thread cannot lose syllables or reorder audio.
 */
export class VoiceActivityDetector {
  private readonly config: Required<VADConfig>;
  private context?: AudioContext;
  private node?: AudioWorkletNode;
  private source?: MediaStreamAudioSourceNode;
  private blocks: Float32Array[] = [];
  private rate = 0;
  private length = 0;
  private voiced = 0;
  private silent = 0;
  private flushed?: () => void;

  constructor(config: VADConfig = {}, private callbacks: VADCallbacks) {
    this.config = { ...defaults, ...config };
  }

  async start(stream: MediaStream) {
    const context = this.context = new AudioContext();
    if (!context.audioWorklet) throw new Error(t('Realtime audio is unavailable. Turn off realtime transcription in Speech settings.'));
    await Promise.all([context.resume(), context.audioWorklet.addModule(captureURL)]);
    if (context !== this.context) return;
    this.rate = context.sampleRate;
    const node = this.node = new AudioWorkletNode(context, 'tabitomo-voice-capture', {
      channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1],
      processorOptions: { frameMs: this.config.energyIntegrationTime },
    });
    node.port.onmessage = ({ data }: MessageEvent<Float32Array | null>) => {
      if (node !== this.node) return;
      if (data) this.consume(data);
      else this.flushed?.();
    };
    node.onprocessorerror = () => {
      if (node === this.node) this.callbacks.onError(new Error(t('Voice capture stopped. Start a new recording.')));
    };
    this.source = context.createMediaStreamSource(stream);
    this.source.connect(node);
    node.connect(context.destination);
  }

  private consume(block: Float32Array) {
    if (this.callbacks.onFrame) return this.callbacks.onFrame(block, this.rate);
    let power = 0;
    for (const sample of block) power += sample * sample;
    const energy = 72 + 10 * Math.log10(power / block.length);
    const ms = block.length * 1000 / this.rate;
    this.blocks.push(block);
    this.length += block.length;
    if (energy >= this.config.energyThreshold) {
      this.voiced += ms;
      this.silent = 0;
    } else if (!this.voiced) {
      // Keep a short lead-in to include quiet consonants and never upload idle recording time.
      while (this.length > this.rate * 0.28 && this.blocks.length > 1) this.length -= this.blocks.shift()!.length;
    } else this.silent += ms;
    if (this.voiced && (this.silent >= this.config.silenceDuration || this.length >= this.rate * this.config.maxVoiceDuration / 1000)) {
      this.finish();
    }
  }

  private finish() {
    if (this.voiced >= this.config.minVoiceDuration && this.length) {
      const samples = new Float32Array(this.length);
      let offset = 0;
      for (const block of this.blocks) { samples.set(block, offset); offset += block.length; }
      this.callbacks.onVoiceEnd(samples, this.rate);
    }
    this.length = this.silent = this.voiced = 0;
    this.blocks = [];
  }

  async stop(flush: boolean) {
    const node = this.node;
    if (node && flush) {
      await new Promise<void>(resolve => {
        const timer = window.setTimeout(resolve, 350);
        this.flushed = () => { window.clearTimeout(timer); resolve(); };
        node.port.postMessage('flush');
      });
      if (this.node === node) this.finish();
    }
    this.flushed?.();
    this.flushed = undefined;
    this.node = undefined;
    node?.port.close();
    node?.disconnect();
    this.source?.disconnect();
    const context = this.context;
    this.context = this.source = undefined;
    this.length = this.silent = this.voiced = 0;
    this.blocks = [];
    await context?.close().catch(() => undefined);
  }
}
