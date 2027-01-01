import { t } from '../../../packages/tabitomo-core/src/i18n';
import { joinUtterances, type LanguageCode } from '../../../packages/tabitomo-core/src/languages';
import { VoiceActivityDetector, voiceRecording, type VADConfig } from './vad';
import { transcribeCloudAudio } from './audioTranscription';
import { createSherpaRuntime, resampleTo16Khz } from './sherpaOnnxRuntime';
import type { AISettings } from '../config/settings';

export interface RealtimeTranscriptionConfig {
  vadConfig?: VADConfig;
  sourceLang: LanguageCode;
  onTranscript?: (text: string, isFinal: boolean) => void;
  onError?: (error: Error) => void;
}

/** A single microphone session. Stopping submits the last utterance. Leaving the screen discards it. */
export class RealtimeTranscriptionService {
  private vad?: VoiceActivityDetector;
  private stream?: MediaStream;
  private local?: Awaited<ReturnType<typeof createSherpaRuntime>>;
  private readonly controller = new AbortController();
  private closing?: Promise<string>;
  private queue = Promise.resolve();
  private pending = 0;
  private transcripts: string[] = [];

  constructor(private settings: AISettings, private config: RealtimeTranscriptionConfig) {}

  async start() {
    const { signal } = this.controller;
    const { provider, vadMode = 'silero' } = this.settings.speechRecognition;
    try {
      if (provider === 'local') {
        this.local = await createSherpaRuntime(this.settings, this.config.sourceLang, signal, true);
        if (signal.aborted) return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (signal.aborted) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.stream = stream;
      stream.getAudioTracks()[0]?.addEventListener('ended', () => {
        if (!this.closing) this.fail(new Error(t('Microphone disconnected. Try recording again.')));
      }, { once: true });
      const local = this.local;
      const detector = local && vadMode === 'off'
        ? { energyThreshold: -Infinity, minVoiceDuration: 0, maxVoiceDuration: 20000 }
        : this.config.vadConfig;
      this.vad = new VoiceActivityDetector(detector, {
        onFrame: local?.silero ? (samples, rate) => {
          if (signal.aborted) return;
          void local.push(resampleTo16Khz(samples, rate))
            .then(texts => texts.forEach(text => this.emit(text, true)))
            .catch(error => this.fail(error));
        } : undefined,
        onVoiceEnd: (samples, rate) => this.enqueue(samples, rate),
        onError: error => this.fail(error),
      });
      await this.vad.start(stream);
    } catch (error) {
      if (signal.aborted) return;
      await this.cancel();
      throw error;
    }
  }

  cancel() {
    this.controller.abort();
    return this.stop();
  }

  stop() {
    this.closing ??= this.finish();
    return this.closing;
  }

  private async finish() {
    try {
      try {
        await this.vad?.stop(!this.controller.signal.aborted);
      } finally {
        this.stream?.getTracks().forEach(track => track.stop());
        this.stream = this.vad = undefined;
      }
      // Worker messages are processed in order. Flush only after the last PCM frame.
      if (this.local?.silero && !this.controller.signal.aborted) {
        for (const text of await this.local.flush()) this.emit(text, true);
      }
      await this.queue;
    } finally {
      this.local?.destroy();
      this.local = undefined;
    }
    return joinUtterances(this.transcripts, this.config.sourceLang);
  }

  private enqueue(samples: Float32Array, rate: number) {
    const { signal } = this.controller;
    if (signal.aborted) return;
    if (this.pending >= 8) {
      this.fail(new Error(t('Speech recognition is falling behind. Try a shorter recording.')));
      return;
    }
    // Preserve the order of the speaker's sentences even on slow connections.
    this.pending++;
    this.queue = this.queue.then(async () => {
      if (signal.aborted) return;
      const timer = window.setTimeout(() => this.fail(new Error(t('Speech recognition timed out. Try again.'))), 60000);
      try {
        const text = this.local
          ? await this.local.decode(resampleTo16Khz(samples, rate))
          : await transcribeCloudAudio(await voiceRecording(samples, rate), this.settings, signal);
        this.emit(text, true);
      } finally { window.clearTimeout(timer); }
    }).catch(error => this.fail(error)).finally(() => { this.pending--; });
  }

  private emit(value: string, final: boolean) {
    const text = value.trim();
    if (!text || this.controller.signal.aborted) return;
    if (final) this.transcripts.push(text);
    this.config.onTranscript?.(text, final);
  }

  private fail(error: unknown) {
    if (this.controller.signal.aborted) return;
    void this.cancel().catch(() => {});
    this.config.onError?.(error instanceof Error ? error : new Error(t('Speech recognition failed.')));
  }
}
