import type { AISettings } from '../config/settings';
import type { LanguageCode } from '../translation/translation';
import { createSherpaRuntime, decodeAudioBlobTo16Khz } from './sherpaOnnxRuntime';

export async function transcribeLocalRecording(blob: Blob, settings: AISettings, sourceLang: LanguageCode, signal: AbortSignal) {
  const samples = await decodeAudioBlobTo16Khz(blob);
  if (!samples.length) return '';
  const runtime = await createSherpaRuntime(settings, sourceLang, signal);
  try { return await runtime.decode(samples); }
  finally { runtime.destroy(); }
}
