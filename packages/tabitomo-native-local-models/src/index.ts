import TabitomoNativeLocalModelsModule, {
  type NativeDeviceLoad,
  type NativeLocalASROptions,
  type NativeLocalASRResult,
  type NativeLocalModelId,
  type NativeLocalModelValidationResult,
  type NativeLocalOCRResult,
} from './TabitomoNativeLocalModelsModule';

export type {
  NativeDeviceLoad,
  NativeLocalASROptions,
  NativeLocalASRResult,
  NativeLocalModelId,
  NativeLocalModelValidationResult,
  NativeLocalOCRResult,
  NativeLocalOCRTextLocation,
} from './TabitomoNativeLocalModelsModule';

export async function nativeModelFileDigest(uri: string): Promise<string | undefined> {
  return TabitomoNativeLocalModelsModule?.fileDigestAsync?.(uri);
}

export function isNativeLocalModelsModuleAvailable(): boolean {
  return Boolean(TabitomoNativeLocalModelsModule);
}

export async function isNativeLocalModelsAvailableAsync(): Promise<boolean> {
  return Boolean(await TabitomoNativeLocalModelsModule?.isAvailableAsync());
}

/** Loads the model. Pass the options of the next recording to avoid a second load. */
export async function validateNativeLocalModelPackAsync(
  modelId: NativeLocalModelId,
  modelRootUri: string,
  options: NativeLocalASROptions = {}
): Promise<NativeLocalModelValidationResult> {
  if (!TabitomoNativeLocalModelsModule) {
    throw new Error('Native local-model runtime is not available in this build.');
  }
  return TabitomoNativeLocalModelsModule.validateModelPackAsync(modelId, modelRootUri, options);
}

export async function transcribeWithNativeLocalModelAsync(
  audioUri: string,
  modelId: 'whisper-base' | 'sensevoice-small',
  modelRootUri: string,
  options: NativeLocalASROptions = {}
): Promise<NativeLocalASRResult> {
  if (!TabitomoNativeLocalModelsModule) {
    throw new Error('Native offline speech runtime is not available in this build.');
  }
  return TabitomoNativeLocalModelsModule.transcribeAudioAsync(audioUri, modelId, modelRootUri, options);
}

export async function recognizeTextWithNativePPOCRAsync(
  imageUri: string,
  modelId: 'ppocr-v6-small',
  modelRootUri: string
): Promise<NativeLocalOCRResult> {
  if (!TabitomoNativeLocalModelsModule) {
    throw new Error('Native PP-OCR runtime is not available in this build.');
  }
  return TabitomoNativeLocalModelsModule.recognizeTextAsync(imageUri, modelId, modelRootUri);
}

export async function nativeDeviceLoadAsync(): Promise<NativeDeviceLoad> {
  if (!TabitomoNativeLocalModelsModule) {
    throw new Error('Native local-model runtime is not available in this build.');
  }
  return TabitomoNativeLocalModelsModule.deviceLoadAsync();
}

export async function unloadNativeLocalModelAsync(
  modelId: NativeLocalModelId,
  modelRootUri: string
): Promise<void> {
  await TabitomoNativeLocalModelsModule?.unloadModelAsync(modelId, modelRootUri);
}
