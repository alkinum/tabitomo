import { NativeModule, requireOptionalNativeModule } from 'expo-modules-core';

export type NativeLocalModelId = 'whisper-base' | 'sensevoice-small' | 'ppocr-v6-small';

export interface NativeLocalASROptions {
  language?: string;
  task?: 'transcribe' | 'translate';
  useInverseTextNormalization?: boolean;
}

export interface NativeLocalASRResult {
  text: string;
  runtime: 'sherpa-onnx-ios';
  modelId: 'whisper-base' | 'sensevoice-small';
  durationMs: number;
}

export interface NativeLocalOCRTextLocation {
  text: string;
  confidence: number;
  location: [number, number, number, number, number, number, number, number];
  rotate_rect: [number, number, number, number, number];
}

export interface NativeLocalOCRResult {
  items: NativeLocalOCRTextLocation[];
  runtime: 'onnxruntime-mobile';
  modelId: 'ppocr-v6-small';
  durationMs: number;
}

export interface NativeLocalModelValidationResult {
  modelId: NativeLocalModelId;
  runtime: 'sherpa-onnx-ios' | 'onnxruntime-mobile';
  valid: true;
}

export interface NativeDeviceLoad {
  usedMB: number;
  /** The highest use since the app was opened. */
  peakMB: number;
  /** What iOS still allows. 0 in the simulator. */
  availableMB: number;
  /** 0 is normal, 3 is critical. */
  thermalState: number;
}

export class TabitomoNativeLocalModelsModule extends NativeModule {
  fileDigestAsync?: (fileUri: string) => Promise<string>;
  isAvailableAsync!: () => Promise<boolean>;
  validateModelPackAsync!: (
    modelId: NativeLocalModelId,
    modelRootUri: string,
    options: NativeLocalASROptions
  ) => Promise<NativeLocalModelValidationResult>;
  transcribeAudioAsync!: (
    audioUri: string,
    modelId: 'whisper-base' | 'sensevoice-small',
    modelRootUri: string,
    options: NativeLocalASROptions
  ) => Promise<NativeLocalASRResult>;
  recognizeTextAsync!: (
    imageUri: string,
    modelId: 'ppocr-v6-small',
    modelRootUri: string
  ) => Promise<NativeLocalOCRResult>;
  deviceLoadAsync!: () => Promise<NativeDeviceLoad>;
  unloadModelAsync!: (modelId: NativeLocalModelId, modelRootUri: string) => Promise<void>;
}

export default requireOptionalNativeModule<TabitomoNativeLocalModelsModule>('TabitomoNativeLocalModels');
