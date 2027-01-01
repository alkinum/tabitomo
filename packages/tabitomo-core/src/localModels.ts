import type { LanguageCode } from './languages';
import { normalizeWhisperLanguage, type LocalAsrEngine, type SpeechRecognitionSettings } from './settings';

/** Which on-device model reads or hears a language. The choices come from the
 * measurements in .agents/mobile-model-assets.md. */

const SENSE_VOICE_LANGUAGES: Partial<Record<LanguageCode, string>> = {
  zh: 'zh', 'zh-Hant': 'zh', yue: 'yue', en: 'en', ja: 'ja', ko: 'ko',
};

/** SenseVoice writes nonsense for a language it was not trained on. A language
 * chosen in Settings wins over the one being translated. */
export function localSpeechEngine(speech: SpeechRecognitionSettings, source: LanguageCode): LocalAsrEngine {
  if (speech.localEngine !== 'sensevoice') return 'whisper';
  const fixed = speech.senseVoiceLanguage && speech.senseVoiceLanguage !== 'auto';
  return fixed || SENSE_VOICE_LANGUAGES[source] ? 'sensevoice' : 'whisper';
}

/** Detection needs several seconds of speech: with two seconds of Japanese,
 * both models chose another language most of the time. So "auto" means the
 * language being translated, when the model knows it. */
export function localSpeechLanguage(speech: SpeechRecognitionSettings, engine: LocalAsrEngine, source?: LanguageCode): string {
  if (engine === 'sensevoice') {
    const chosen = speech.senseVoiceLanguage || 'auto';
    return chosen === 'auto' && source ? SENSE_VOICE_LANGUAGES[source] ?? 'auto' : chosen;
  }
  const chosen = normalizeWhisperLanguage(speech.whisperLanguage);
  // Whisper Base has no Cantonese. Chinese is the closest it knows.
  return chosen === 'auto' ? normalizeWhisperLanguage(source === 'yue' ? 'zh' : source) : chosen;
}

/** PP-OCR v6 has no Hangul, Cyrillic, Arabic, Thai or Indic letters, and only
 * part of the Vietnamese alphabet. It returns similar-looking characters instead. */
const PPOCR_LANGUAGES: readonly LanguageCode[] = [
  'zh', 'zh-Hant', 'yue', 'ja', 'en', 'fr', 'es', 'pt', 'it', 'de', 'nl', 'pl', 'cs', 'tr', 'id', 'ms', 'tl',
];
const PPOCR_IS_BEST: readonly LanguageCode[] = ['zh', 'zh-Hant', 'yue', 'ja', 'en'];

export const ppocrReads = (source: LanguageCode) => PPOCR_LANGUAGES.includes(source);

/** The on-device readers to try, best first. Empty when neither can read the language. */
export function deviceOCREngines(source: LanguageCode, visionReads: boolean): readonly ('ppocr' | 'vision')[] {
  if (PPOCR_IS_BEST.includes(source)) return ['ppocr', 'vision'];
  const ppocr = ppocrReads(source);
  if (visionReads) return ppocr ? ['vision', 'ppocr'] : ['vision'];
  return ppocr ? ['ppocr', 'vision'] : [];
}
