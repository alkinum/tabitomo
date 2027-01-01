import { deviceOCREngines, languageInText, t, type InstalledModelPack, type LanguageCode, type OCRTextLocation } from '@tabitomo/core';
import { recognizeTextWithNativePPOCRAsync } from '@tabitomo/native-local-models';
import { canVisionReadLanguageAsync, recognizeTextInImageAsync } from '@tabitomo/native-vision';

/** Read a photo on this device with the most accurate reader for the language. */
export async function readPhotoOnDevice(
  uri: string, source: LanguageCode, getPack: () => Promise<InstalledModelPack | null>,
): Promise<{ lines: OCRTextLocation[]; notice: string }> {
  const engines = deviceOCREngines(source, await canVisionReadLanguageAsync(source));
  if (!engines.length) {
    throw new Error(t('This OCR cannot read {language}. Choose another OCR option in Settings.', { language: languageInText(source) }));
  }
  let notice = '';
  for (const engine of engines) {
    const last = engine === engines.at(-1);
    if (engine === 'vision') {
      try {
        const lines = await recognizeTextInImageAsync(uri, source);
        return { lines, notice: notice || t('Text recognized with {name}.', { name: 'Apple Vision' }) };
      } catch (error) {
        if (last) throw error;
      }
    } else {
      const pack = await getPack();
      if (!pack) {
        notice = t('PP-OCR is not ready. Apple Vision was used instead.');
        continue;
      }
      try {
        const { items } = await recognizeTextWithNativePPOCRAsync(uri, 'ppocr-v6-small', pack.rootUri);
        return { lines: items, notice: t('Text recognized with {name}.', { name: pack.label || 'PP-OCR v6 Small' }) };
      } catch (error) {
        if (last) throw error;
        notice = t('PP-OCR could not process this image. Apple Vision was used instead.');
      }
    }
  }
  throw new Error(t('Image translation failed.'));
}
