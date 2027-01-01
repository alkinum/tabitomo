import { msg, t } from './i18n';
import { activeModel, DEVICE_ENDPOINT, hasProviderConnection, DASHSCOPE_OCR_INTL_ENDPOINT, JINA_OCR_ENDPOINT, JINA_OCR_MODEL, type AISettings, type ImageOCRSettings } from './settings';

export const OCR_HELP = msg('Local and Qwen OCR support image overlays. Jina OCR, General AI and custom vision return text.');
export const VISION_SOURCES = ['general', 'ocr', 'custom'] as const;
type VisionSource = typeof VISION_SOURCES[number];
export const VISION_LABELS: Record<VisionSource, string> = {
  general: msg('General AI'), ocr: msg('OCR settings'), custom: msg('Custom'),
};
export function visionSource(settings: AISettings['vlm']): VisionSource {
  return settings.useGeneralAI ? 'general' : settings.useCustom ? 'custom' : 'ocr';
}
export function selectVisionSource(mode: VisionSource) {
  return { useGeneralAI: mode === 'general', useCustom: mode === 'custom' };
}

export const OCR_MODE_OPTIONS = [
  { value: 'local', label: msg('Local OCR') },
  { value: 'general', label: msg('General AI') },
  { value: 'jina', label: msg('Jina OCR') },
  { value: 'qwen', label: msg('Alibaba Qwen-OCR') },
  { value: 'custom', label: msg('Custom vision') },
] as const;
export type OCRMode = typeof OCR_MODE_OPTIONS[number]['value'];
export function supportsOCROverlay(ocr: ImageOCRSettings): boolean {
  return !ocr.useGeneralAI && (ocr.provider === 'local-ppocr' || ocr.provider === 'qwen');
}
export function getOCRMode(ocr: ImageOCRSettings): OCRMode {
  return ocr.useGeneralAI ? 'general' : ocr.provider === 'local-ppocr' ? 'local' : ocr.provider;
}
export function selectOCRMode(settings: AISettings, mode: OCRMode): ImageOCRSettings {
  const current = settings.imageOCR;
  if (mode === getOCRMode(current)) return current;
  if (mode === 'local') return { ...current, provider: 'local-ppocr', useGeneralAI: false };
  if (mode === 'general') return { ...current, provider: 'custom', useGeneralAI: true };
  if (mode === 'qwen') return { ...current, provider: 'qwen', useGeneralAI: false, endpoint: DASHSCOPE_OCR_INTL_ENDPOINT, modelName: 'qwen3.5-ocr', apiKey: '' };
  if (mode === 'jina') return { ...current, provider: 'jina', useGeneralAI: false, endpoint: JINA_OCR_ENDPOINT, modelName: JINA_OCR_MODEL, apiKey: '' };
  return { ...current, provider: 'custom', useGeneralAI: false, endpoint: '', modelName: '', apiKey: '' };
}

/** Follow the selected image source, including Vision reusing General AI via
 * the OCR settings. A system text model can translate text from local OCR,
 * but cannot accept the image itself. */
export function imageSetupIssue(settings: AISettings, mode: 'ocr' | 'vlm', nativeOcrReuse = false) {
  const source = mode === 'ocr' ? 'ocr' : visionSource(settings.vlm);
  const missing = mode === 'ocr' ? t('Choose local OCR or connect an OCR provider in Settings.')
    : t('Connect an image-capable model, or switch to OCR.');
  if (source === 'custom') return hasProviderConnection(settings.vlm) ? undefined : missing;
  if (source === 'general' || settings.imageOCR.useGeneralAI) {
    const model = activeModel(settings);
    if (model.endpoint === DEVICE_ENDPOINT) return t('On-device AI accepts text only. Choose local OCR or a separate vision model.');
    return hasProviderConnection(model) ? undefined : missing;
  }
  const ocr = settings.imageOCR;
  if (ocr.provider === 'local-ppocr') return mode === 'ocr' || nativeOcrReuse ? undefined : missing;
  if (ocr.provider === 'jina') return mode === 'ocr' && ocr.apiKey.trim() ? undefined : missing;
  return hasProviderConnection(ocr) ? undefined : missing;
}
