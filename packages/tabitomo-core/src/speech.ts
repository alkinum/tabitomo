import { t } from './i18n';
import { privateProviderFetch, withProviderTimeout } from './privacy';
import { activeModel, isLocalProviderEndpoint, type AISettings } from './settings';

export interface NativeAudioFile {
  uri: string;
  name: string;
  type: string;
}

const appendPath = (endpoint: string, path: string): string => `${endpoint.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;

/** Reuse a credential only when its configured base URL matches the speech service. */
export function getSpeechConnection(settings: AISettings) {
  const general = settings.inference?.mode === 'device' ? { endpoint: '', apiKey: '' } : activeModel(settings);
  const configured = settings.speechRecognition.endpoint?.trim();
  const speechKey = settings.speechRecognition.apiKey?.trim();
  // An explicit key with no matching endpoint is incomplete. Do not send
  // it to a translator or a general model selected later.
  const endpoint = configured || (speechKey ? '' : settings.endpoint.trim() || general.endpoint.trim());
  const sameEndpoint = (candidate: string) => candidate.trim().replace(/\/+$/, '') === endpoint.replace(/\/+$/, '');
  const apiKey = speechKey
    || (sameEndpoint(settings.endpoint) ? settings.apiKey.trim() : '')
    || (sameEndpoint(general.endpoint) ? general.apiKey.trim() : '');
  return { endpoint, apiKey, modelName: settings.speechRecognition.modelName?.trim() || '' };
}

/** A complete mono PCM16 WAV for every utterance, including the last short segment. */
export function speechWav(samples: Float32Array, rate = 16_000) {
  const size = samples.length * 2;
  const buffer = new ArrayBuffer(44 + size);
  const view = new DataView(buffer);
  const label = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  label(0, 'RIFF');
  view.setUint32(4, 36 + size, true);
  label(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  label(36, 'data');
  view.setUint32(40, size, true);
  for (let i = 0; i < samples.length; i++) {
    const value = Math.min(1, Math.max(-1, samples[i]));
    view.setInt16(44 + 2 * i, Math.round(value * (value < 0 ? 32768 : 32767)), true);
  }
  return new Uint8Array(buffer);
}

function recordingName(file: Blob) {
  if ('name' in file && typeof file.name === 'string' && file.name) return file.name;
  const mime = file.type.split(';')[0].toLowerCase();
  if (mime.includes('wav')) return 'audio.wav';
  if (mime.includes('mp4') || mime.includes('m4a')) return 'audio.m4a';
  if (mime.includes('ogg')) return 'audio.ogg';
  if (mime === 'audio/mpeg') return 'audio.mp3';
  return 'audio.webm';
}

export async function transcribeAudioFile(
  file: Blob | NativeAudioFile,
  settings: AISettings,
  abortSignal?: AbortSignal
): Promise<string> {
  if (settings.speechRecognition.provider === 'local') {
    throw new Error(t('Local ASR must be handled by the platform native layer before calling cloud transcription.'));
  }

  const { apiKey, endpoint, modelName } = getSpeechConnection(settings);
  if (!endpoint) throw new Error(t('Speech API endpoint is not configured'));
  if (!apiKey && !isLocalProviderEndpoint(endpoint)) throw new Error(t('Speech API key is not configured'));
  if (!modelName) throw new Error(t('Speech model is not configured'));

  const formData = new FormData();
  formData.append('model', modelName);
  if (file instanceof Blob) formData.append('file', file, recordingName(file));
  else formData.append('file', file as never);

  return withProviderTimeout(abortSignal, 90_000, 'Speech recognition timed out. Try again.', async signal => {
    const response = await privateProviderFetch('audio', appendPath(endpoint, 'audio/transcriptions'), {
      method: 'POST',
      headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
      body: formData,
      signal,
    });

    if (!response.ok) {
      throw new Error(`Audio transcription failed (${response.status}). Check your speech provider settings.`);
    }

    const result = await response.json() as { text?: string };
    if (typeof result?.text !== 'string') throw new Error(t('Speech service returned no transcript. Check the model and try again.'));
    return result.text.trim();
  });
}
