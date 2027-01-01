import { getLocale, msg, t } from './i18n';

export const SUPPORTED_LANGUAGES = {
  zh: msg('Chinese'),
  en: msg('English'),
  fr: msg('French'),
  pt: msg('Portuguese'),
  es: msg('Spanish'),
  ja: msg('Japanese'),
  tr: msg('Turkish'),
  ru: msg('Russian'),
  ar: msg('Arabic'),
  ko: msg('Korean'),
  th: msg('Thai'),
  it: msg('Italian'),
  de: msg('German'),
  vi: msg('Vietnamese'),
  ms: msg('Malay'),
  id: msg('Indonesian'),
  tl: msg('Filipino'),
  hi: msg('Hindi'),
  'zh-Hant': msg('Traditional Chinese'),
  pl: msg('Polish'),
  cs: msg('Czech'),
  nl: msg('Dutch'),
  km: msg('Khmer'),
  my: msg('Burmese'),
  fa: msg('Persian'),
  gu: msg('Gujarati'),
  ur: msg('Urdu'),
  te: msg('Telugu'),
  mr: msg('Marathi'),
  he: msg('Hebrew'),
  bn: msg('Bengali'),
  ta: msg('Tamil'),
  uk: msg('Ukrainian'),
  bo: msg('Tibetan'),
  kk: msg('Kazakh'),
  mn: msg('Mongolian'),
  ug: msg('Uyghur'),
  yue: msg('Cantonese')
} as const;

export type LanguageCode = keyof typeof SUPPORTED_LANGUAGES;

export const DEFAULT_SOURCE_LANGUAGE: LanguageCode = 'zh';
export const DEFAULT_TARGET_LANGUAGE: LanguageCode = 'ja';

export const LANGUAGE_OPTIONS = Object.entries(SUPPORTED_LANGUAGES).map(([code, name]) => ({
  code: code as LanguageCode,
  name,
}));

/** A language name in the interface language. Prompts use SUPPORTED_LANGUAGES. */
export const languageName = (code: LanguageCode) => t(SUPPORTED_LANGUAGES[code]);
/** French and Spanish write language names in lower case inside a sentence. */
export const languageInText = (code: LanguageCode) => {
  const name = languageName(code);
  return ['fr', 'es'].includes(getLocale()) ? name.charAt(0).toLowerCase() + name.slice(1) : name;
};
/** Picker options in the shared order. */
export const languageOptions = () => LANGUAGE_OPTIONS.map(({ code }) => ({ code, name: languageName(code) }));

/** Join recognized segments. Korean separates words with spaces. Chinese,
 * Japanese and the Southeast Asian scripts below don't. */
const UNSPACED: readonly LanguageCode[] = ['zh', 'zh-Hant', 'yue', 'ja', 'th', 'km', 'my', 'bo'];
export const joinUtterances = (parts: readonly string[], language: LanguageCode) =>
  parts.map(part => part.trim()).filter(Boolean).join(UNSPACED.includes(language) ? '' : ' ');

/** Speech engines need a region. iOS has no voice for a bare "zh-Hant", "yue" or "tl". */
const SPEECH_LOCALES: Partial<Record<LanguageCode, string>> = {
  zh: 'zh-CN', 'zh-Hant': 'zh-TW', yue: 'zh-HK', en: 'en-US', ja: 'ja-JP', ko: 'ko-KR', es: 'es-ES', fr: 'fr-FR',
  de: 'de-DE', pt: 'pt-BR', ru: 'ru-RU', ar: 'ar-SA', it: 'it-IT', nl: 'nl-NL', pl: 'pl-PL', tr: 'tr-TR', vi: 'vi-VN',
  th: 'th-TH', hi: 'hi-IN', id: 'id-ID', ms: 'ms-MY', cs: 'cs-CZ', uk: 'uk-UA', he: 'he-IL', fa: 'fa-IR', bn: 'bn-IN',
  ta: 'ta-IN', te: 'te-IN', mr: 'mr-IN', gu: 'gu-IN', ur: 'ur-PK', tl: 'fil-PH',
};
export const speechLocale = (code: LanguageCode): string => SPEECH_LOCALES[code] ?? code;
/** Recognition services name Cantonese by language. Synthesis voices name it by region. */
export const recognitionLocale = (code: LanguageCode): string => code === 'yue' ? 'yue-Hant-HK' : speechLocale(code);

/** Mandarin and Cantonese voices both start with "zh", and some browsers report
 * tags such as "zh_CN". Without a match the engine chooses from the locale. */
export function pickVoice<T extends { lang: string }>(voices: readonly T[], code: LanguageCode): T | undefined {
  const tag = (value: string) => value.toLowerCase().replace(/_/g, '-');
  const wanted = tag(speechLocale(code));
  const cantonese = (value: string) => value.startsWith('yue') || value.endsWith('-hk');
  const candidates = voices.filter(voice => {
    const value = tag(voice.lang);
    if (code === 'yue') return cantonese(value);
    return value.split('-')[0] === wanted.split('-')[0] && !(wanted.startsWith('zh') && cantonese(value));
  });
  const region = wanted.split('-').pop()!;
  return candidates.find(voice => tag(voice.lang) === wanted)
    ?? candidates.find(voice => tag(voice.lang).split('-').slice(1).includes(region))
    ?? candidates[0];
}
