import TabitomoNativeVisionModule, {
  type NativeOCRTextLocation,
} from './TabitomoNativeVisionModule';

export type { NativeOCRTextLocation } from './TabitomoNativeVisionModule';

export function isNativeVisionModuleAvailable(): boolean {
  return Boolean(TabitomoNativeVisionModule);
}

export async function isNativeVisionAvailableAsync(): Promise<boolean> {
  return Boolean(await TabitomoNativeVisionModule?.isAvailableAsync());
}

/** Whether this version of iOS reads a language, such as "ja" or "zh-Hant". */
export async function canVisionReadLanguageAsync(language: string): Promise<boolean> {
  return Boolean(await TabitomoNativeVisionModule?.canReadLanguageAsync(language));
}

export async function recognizeTextInImageAsync(
  imageUri: string,
  language: string
): Promise<NativeOCRTextLocation[]> {
  if (!TabitomoNativeVisionModule) {
    throw new Error('Native iOS Vision OCR module is not available in this build.');
  }

  return TabitomoNativeVisionModule.recognizeTextAsync(imageUri, language);
}
