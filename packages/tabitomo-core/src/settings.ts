import { t } from './i18n';
import { aiConfigSchemaV1, CURRENT_SCHEMA_VERSION, validateSchema } from './configSchema';
import { preferredTranslationOutputMode } from './translationModels';

export type SpeechRecognitionProvider = 'web-speech' | 'openai-compatible' | 'local';
export type LegacySpeechRecognitionProvider = SpeechRecognitionProvider | 'local-whisper' | 'siliconflow';
export type LocalAsrEngine = 'whisper' | 'sensevoice';
export type LocalVadMode = 'silero' | 'energy' | 'off';
export type SenseVoiceLanguage = 'auto' | 'zh' | 'en' | 'ja' | 'ko' | 'yue';
export type WhisperTask = 'transcribe' | 'translate';

export const API_FORMAT_OPTIONS = [
  { value: 'openai-chat', label: 'OpenAI Chat' },
  { value: 'openai-responses', label: 'OpenAI Responses' },
  { value: 'anthropic', label: 'Anthropic' },
] as const;

export type APIFormat = typeof API_FORMAT_OPTIONS[number]['value'];

export interface GeneralAISettings {
  apiKey: string;
  endpoint: string;
  modelName: string;
  /** Internal protocol preference; OpenAI-compatible requests negotiate automatically. Kept for config compatibility. */
  apiFormat: APIFormat;
}

export interface SpeechRecognitionSettings {
  provider: SpeechRecognitionProvider;
  endpoint?: string;
  apiKey?: string;
  modelName?: string;
  enableRealtimeTranscription?: boolean;
  localEngine?: LocalAsrEngine;
  localModelPath?: string;
  localAssetBaseUrl?: string;
  vadMode?: LocalVadMode;
  senseVoiceLanguage?: SenseVoiceLanguage;
  senseVoiceUseItn?: boolean;
  whisperLanguage?: string;
  whisperTask?: WhisperTask;
  whisperModel?: 'tiny' | 'base' | 'small';
  whisperModelDownloaded?: boolean;
}

export interface ImageOCRSettings {
  provider: 'local-ppocr' | 'qwen' | 'jina' | 'custom';
  useGeneralAI?: boolean;
  localModel?: 'ppocr-v6-small';
  apiKey: string;
  endpoint: string;
  modelName?: string;
}

export interface VLMSettings {
  useGeneralAI?: boolean;
  useCustom: boolean;
  apiKey?: string;
  endpoint?: string;
  modelName?: string;
  enableThinking: boolean;
}

export interface TranslationSettings {
  outputMode: 'plain' | 'structured';
}

export type ModelMode = 'provider' | 'local' | 'device';
export interface InferenceSettings {
  mode: ModelMode;
  local: GeneralAISettings;
  searchKey: string;
}
export const DEVICE_ENDPOINT = 'device://language-model';
export const DEEPSEEK_ENDPOINT = 'https://api.deepseek.com/v1';

export interface AISettings {
  inference: InferenceSettings;
  generalAI: GeneralAISettings;
  provider: 'openai' | 'custom';
  endpoint: string;
  modelName: string;
  apiKey: string;
  translation: TranslationSettings;
  speechRecognition: SpeechRecognitionSettings;
  imageOCR: ImageOCRSettings;
  vlm: VLMSettings;
}

export const OPENAI_ENDPOINT = 'https://api.openai.com/v1';
export const DASHSCOPE_ENDPOINT = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
export const DASHSCOPE_INTL_ENDPOINT = 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1';
export const DASHSCOPE_OCR_ENDPOINT = 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation';
export const DASHSCOPE_OCR_INTL_ENDPOINT = 'https://dashscope-intl.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation';
export const JINA_OCR_ENDPOINT = 'https://api.jina.ai/v1';
export const JINA_OCR_MODEL = 'jina-ocr-v1';
export const QWEN_OCR_MODELS = ['qwen3.5-ocr', 'qwen-vl-ocr-latest'] as const;
export type QwenOCRModel = typeof QWEN_OCR_MODELS[number];

export const DEFAULT_SETTINGS: AISettings = {
  inference: {
    mode: 'provider',
    local: { endpoint: 'http://localhost:11434/v1', apiFormat: 'openai-chat', apiKey: '', modelName: '' },
    searchKey: '',
  },
  generalAI: {
    apiKey: '',
    endpoint: '',
    modelName: '',
    apiFormat: 'openai-chat',
  },
  provider: 'openai',
  endpoint: '',
  modelName: '',
  apiKey: '',
  translation: {
    outputMode: 'structured',
  },
  speechRecognition: {
    provider: 'web-speech',
    endpoint: '',
    modelName: '',
    enableRealtimeTranscription: true,
    localEngine: 'whisper',
    localModelPath: '',
    localAssetBaseUrl: '',
    vadMode: 'silero',
    senseVoiceLanguage: 'auto',
    senseVoiceUseItn: true,
    whisperLanguage: 'auto',
    whisperTask: 'transcribe',
    whisperModel: 'base',
    whisperModelDownloaded: false,
  },
  imageOCR: {
    provider: 'local-ppocr',
    useGeneralAI: false,
    localModel: 'ppocr-v6-small',
    apiKey: '',
    endpoint: '',
    modelName: '',
  },
  vlm: {
    useGeneralAI: true,
    useCustom: false,
    enableThinking: false,
  },
};

const API_FORMAT_VALUES: readonly APIFormat[] = API_FORMAT_OPTIONS.map((option) => option.value);
const IMAGE_OCR_PROVIDERS: readonly ImageOCRSettings['provider'][] = ['local-ppocr', 'qwen', 'jina', 'custom'];
const SPEECH_PROVIDERS: readonly SpeechRecognitionProvider[] = ['web-speech', 'openai-compatible', 'local'];
const LOCAL_ASR_ENGINES: readonly LocalAsrEngine[] = ['whisper', 'sensevoice'];
const LOCAL_VAD_MODES: readonly LocalVadMode[] = ['silero', 'energy', 'off'];
const SENSE_VOICE_LANGUAGES: readonly SenseVoiceLanguage[] = ['auto', 'zh', 'en', 'ja', 'ko', 'yue'];
const WHISPER_TASKS: readonly WhisperTask[] = ['transcribe', 'translate'];

type PartialSpeechRecognitionSettings = Partial<Omit<SpeechRecognitionSettings, 'provider'>> & {
  provider?: LegacySpeechRecognitionProvider | string;
};

const normalizeEnum = <T extends string>(value: unknown, values: readonly T[], fallback: T): T => (
  values.includes(value as T) ? value as T : fallback
);

const determineOutputMode = (settings: Partial<AISettings>): TranslationSettings['outputMode'] => {
  if (!hasProviderConnection(settings) && settings.inference?.mode === 'local') {
    return preferredTranslationOutputMode(settings.inference.local?.modelName || '');
  }
  const useTranslationService = Boolean(hasProviderConnection(settings));
  const modelName = useTranslationService
    ? settings.modelName || ''
    : settings.generalAI?.modelName || '';

  return preferredTranslationOutputMode(modelName);
};

/** Read old exported provider IDs only at the configuration boundary. */
export function normalizeSpeechRecognitionProvider(provider: unknown): SpeechRecognitionProvider {
  if (provider === 'local-whisper') return 'local';
  if (provider === 'siliconflow') return 'openai-compatible';
  return normalizeEnum(provider, SPEECH_PROVIDERS, DEFAULT_SETTINGS.speechRecognition.provider);
}

// The bundled multilingual Whisper Base decoder accepts only the language tokens
// in the encoder's all_language_codes metadata. An unknown token can abort it.
const WHISPER_LANGUAGES = new Set([
  'af am ar as az ba be bg bn bo br bs ca cs cy da de el en es et eu fa fi fo fr gl gu ha haw he hi hr',
  'ht hu hy id is it ja jw ka kk km kn ko la lb ln lo lt lv mg mi mk ml mn mr ms mt my ne nl nn no oc',
  'pa pl ps pt ro ru sa sd si sk sl sn so sq sr su sv sw ta te tg th tk tl tr tt uk ur uz vi yi yo zh',
].join(' ').split(' '));

export function normalizeWhisperLanguage(input: unknown): string {
  if (typeof input !== 'string') return 'auto';
  const tag = input.trim().toLowerCase();
  if (!/^[a-z]{2,3}(?:[-_][a-z0-9]{2,8})*$/.test(tag)) return 'auto';
  const code = tag.split(/[-_]/, 1)[0];
  if (code === 'fil') return 'tl';
  if (code === 'jv') return 'jw';
  if (code === 'nb') return 'no';
  return WHISPER_LANGUAGES.has(code) ? code : 'auto';
}

export function whisperLanguageHint(input?: string): string {
  const tag = input?.trim().toLowerCase();
  if (!tag || tag === 'auto') return '';
  const language = normalizeWhisperLanguage(tag);
  if (language === 'auto') return t('Unknown language code. Whisper will listen for the source language.');
  return language === tag ? '' : t('Whisper will use “{language}”.', { language });
}

export function normalizeSpeechRecognitionSettings(
  settings?: PartialSpeechRecognitionSettings
): SpeechRecognitionSettings {
  const provider = normalizeSpeechRecognitionProvider(settings?.provider);

  return {
    ...DEFAULT_SETTINGS.speechRecognition,
    ...(settings || {}),
    provider,
    localEngine: normalizeEnum(settings?.localEngine, LOCAL_ASR_ENGINES, DEFAULT_SETTINGS.speechRecognition.localEngine || 'whisper'),
    vadMode: normalizeEnum(settings?.vadMode, LOCAL_VAD_MODES, DEFAULT_SETTINGS.speechRecognition.vadMode || 'silero'),
    senseVoiceLanguage: normalizeEnum(
      settings?.senseVoiceLanguage,
      SENSE_VOICE_LANGUAGES,
      DEFAULT_SETTINGS.speechRecognition.senseVoiceLanguage || 'auto'
    ),
    whisperLanguage: normalizeWhisperLanguage(settings?.whisperLanguage),
    whisperTask: normalizeEnum(settings?.whisperTask, WHISPER_TASKS, DEFAULT_SETTINGS.speechRecognition.whisperTask || 'transcribe'),
  };
}

export function normalizeImageOCRSettings(settings?: Partial<ImageOCRSettings>): ImageOCRSettings {
  return {
    ...DEFAULT_SETTINGS.imageOCR,
    ...(settings || {}),
    provider: normalizeEnum(settings?.provider, IMAGE_OCR_PROVIDERS, DEFAULT_SETTINGS.imageOCR.provider),
    localModel: 'ppocr-v6-small',
    modelName: settings?.modelName?.trim() || (settings?.provider === 'qwen' ? 'qwen3.5-ocr' : ''),
    ...(settings?.provider === 'jina' ? { endpoint: JINA_OCR_ENDPOINT, modelName: JINA_OCR_MODEL } : {}),
  };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Local recovery keeps valid fields. Imports and synchronized snapshots must
// instead reject invalid fields before they can overwrite a working profile.
function readSettingsFields(value: unknown, strict: boolean): Partial<AISettings> {
  if (!record(value)) {
    if (strict) throw new Error(t('Invalid settings document.'));
    return {};
  }
  const source = { ...value };
  if (strict && source._version !== undefined && source._version !== 0 && source._version !== CURRENT_SCHEMA_VERSION) {
    throw new Error(t('Unsupported settings version. Update tabitomo before importing this file.'));
  }
  delete source._version;
  const speech = source.speechRecognition;
  if (record(speech) && (speech.provider === 'local-whisper' || speech.provider === 'siliconflow')) {
    source.speechRecognition = { ...speech, provider: normalizeSpeechRecognitionProvider(speech.provider) };
  }
  const ocr = source.imageOCR;
  if (record(ocr) && ocr.localModel === 'ppocr-v5-mobile') {
    source.imageOCR = { ...ocr, localModel: 'ppocr-v6-small' };
  }
  const { data, errors } = validateSchema<Partial<AISettings>>(source, aiConfigSchemaV1, { partial: true, recover: !strict });
  if (!data) throw new Error(t('Invalid settings. {detail}', { detail: errors[0] }));
  if (strict && !Object.values(data).some(field => !record(field) || Object.keys(field).length)) {
    throw new Error(t('No settings found in this document.'));
  }
  return data;
}

export function parseStoredSettings(value: unknown): AISettings {
  return fillSettings(readSettingsFields(value, true));
}

export function normalizeSettings(value?: Partial<AISettings> | null): AISettings {
  return value ? fillSettings(readSettingsFields(value, false)) : DEFAULT_SETTINGS;
}

function fillSettings(settings: Partial<AISettings>): AISettings {

  const outputMode = settings.translation?.outputMode || determineOutputMode(settings);

  return {
    ...DEFAULT_SETTINGS,
    ...settings,
    inference: {
      mode: normalizeEnum(settings.inference?.mode, ['local', 'device', 'provider'], 'provider'),
      local: {
        apiFormat: 'openai-chat',
        apiKey: typeof settings.inference?.local?.apiKey === 'string' ? settings.inference.local.apiKey : '',
        endpoint: typeof settings.inference?.local?.endpoint === 'string'
          ? settings.inference.local.endpoint.trim() : DEFAULT_SETTINGS.inference.local.endpoint,
        modelName: typeof settings.inference?.local?.modelName === 'string' ? settings.inference.local.modelName.trim() : '',
      },
      searchKey: typeof settings.inference?.searchKey === 'string' ? settings.inference.searchKey.trim() : '',
    },
    generalAI: {
      ...DEFAULT_SETTINGS.generalAI,
      ...(settings.generalAI || {}),
      apiFormat: normalizeEnum(settings.generalAI?.apiFormat, API_FORMAT_VALUES, DEFAULT_SETTINGS.generalAI.apiFormat),
      modelName: settings.generalAI?.modelName?.trim() || DEFAULT_SETTINGS.generalAI.modelName,
    },
    translation: {
      ...DEFAULT_SETTINGS.translation,
      ...(settings.translation || {}),
      outputMode,
    },
    speechRecognition: normalizeSpeechRecognitionSettings(settings.speechRecognition as PartialSpeechRecognitionSettings | undefined),
    imageOCR: normalizeImageOCRSettings(settings.imageOCR),
    vlm: {
      ...DEFAULT_SETTINGS.vlm,
      ...(settings.vlm || {}),
    },
  };
}

/** Resolve the chosen profile without touching saved credentials in the other profiles. */
export function activeModel(settings: AISettings): GeneralAISettings {
  if (settings.inference?.mode === 'device') {
    return { endpoint: DEVICE_ENDPOINT, apiFormat: 'openai-chat', apiKey: '', modelName: 'On-device' };
  }
  if (settings.inference?.mode === 'local') {
    const profile = settings.inference.local;
    if (!isLocalProviderEndpoint(profile.endpoint) || /(?:^|[-:])cloud$/i.test(profile.modelName.trim()))
      return { ...profile, endpoint: '', apiKey: '', modelName: '' };
    return profile;
  }
  return settings.generalAI;
}
export function hasGeneralAISettings(settings: AISettings): boolean {
  return settings.inference?.mode === 'device' || hasProviderConnection(activeModel(settings));
}
export function searchCredential(settings: AISettings): string {
  const { endpoint, apiKey } = settings.generalAI;
  return settings.inference?.searchKey?.trim() ||
    (/^https:\/\/api\.deepseek\.com(?:\/v1)?\/?$/i.test(endpoint.trim()) ? apiKey.trim() : '');
}

/** Keyless connections are limited to explicit local-network servers. */
export function isLocalProviderEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    return host === 'localhost' || host === '[::1]' || host.endsWith('.local')
      || /^127\.\d+\.\d+\.\d+$/.test(host) || /^10\.\d+\.\d+\.\d+$/.test(host)
      || /^192\.168\.\d+\.\d+$/.test(host) || /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(host);
  } catch { return false; }
}
export function hasProviderConnection(config: { endpoint?: string; apiKey?: string; modelName?: string }): boolean {
  return Boolean(config.endpoint?.trim() && config.modelName?.trim()
    && (config.apiKey?.trim() || isLocalProviderEndpoint(config.endpoint)));
}
