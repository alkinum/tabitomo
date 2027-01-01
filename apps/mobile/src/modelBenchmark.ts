import { File, Paths } from 'expo-file-system';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import type { InstalledModelPack } from '@tabitomo/core';
import {
  nativeDeviceLoadAsync, recognizeTextWithNativePPOCRAsync, transcribeWithNativeLocalModelAsync,
  unloadNativeLocalModelAsync, validateNativeLocalModelPackAsync,
} from '@tabitomo/native-local-models';
import { recognizeTextInImageAsync } from '@tabitomo/native-vision';
import { installOfflineModel, type OfflineModelId } from './modelPacks';
import { loadInstalledModelPacks, saveInstalledModelPacks } from './storage';

/** Times the on-device models. `pnpm ios:model-benchmark` copies the photo and
 * the recording to this iPhone, opens the app twice and collects the result. */
export const MODEL_BENCHMARK_AUDIO = 'tabitomo-benchmark.wav';
export const MODEL_BENCHMARK_PHOTO = 'tabitomo-benchmark-photo';
const RUNS = 10;
// Smallest first: iOS only reports the highest memory use since launch.
const MODELS: readonly OfflineModelId[] = ['ppocr-v6-small', 'whisper-base', 'sensevoice-small'];

const timed = async (work: () => Promise<unknown>) => {
  const start = performance.now();
  await work();
  return performance.now() - start;
};

async function measure(load: () => Promise<unknown>, run: () => Promise<unknown>) {
  const loadMs = await timed(load);
  const runs: number[] = [];
  for (let index = 0; index < RUNS; index += 1) runs.push(await timed(run));
  const sorted = [...runs].sort((a, b) => a - b);
  return {
    loadMs: Math.round(loadMs),
    firstMs: Math.round(runs[0]),
    medianMs: Math.round((sorted[RUNS / 2 - 1] + sorted[RUNS / 2]) / 2),
    slowestMs: Math.round(sorted[RUNS - 1]),
    ...await nativeDeviceLoadAsync(),
  };
}

export async function runModelBenchmark(
  findReady: (installed: readonly InstalledModelPack[], id: OfflineModelId) => InstalledModelPack | null,
  onStatus: (status: string) => void,
): Promise<Record<string, unknown>> {
  await activateKeepAwakeAsync('model-benchmark');
  try {
    const audioFile = new File(Paths.document, MODEL_BENCHMARK_AUDIO);
    const photoFile = new File(Paths.document, MODEL_BENCHMARK_PHOTO);
    let installed = await loadInstalledModelPacks();
    const missing = MODELS.filter((id) => !findReady(installed, id));
    for (const modelId of missing) {
      installed = (await installOfflineModel({ modelId, existingInstalled: installed, onStatus })).installed;
      await saveInstalledModelPacks(installed);
    }
    // Downloads and checksums would count in the memory figures, so measure after the next launch.
    if (missing.length) return { passed: true, status: 'installed' };

    const audio = audioFile.uri;
    const photo = photoFile.uri;
    const before = await nativeDeviceLoadAsync();
    const models: Record<string, unknown> = {};
    for (const modelId of MODELS) {
      onStatus(`Measuring ${modelId}…`);
      const { rootUri } = findReady(installed, modelId)!;
      const speech = { language: 'en' };
      let lines = 0;
      const result = await measure(
        () => validateNativeLocalModelPackAsync(modelId, rootUri, speech),
        async () => {
          if (modelId === 'ppocr-v6-small') {
            lines = (await recognizeTextWithNativePPOCRAsync(photo, modelId, rootUri)).items.length;
          } else {
            await transcribeWithNativeLocalModelAsync(audio, modelId, rootUri, speech);
          }
        },
      );
      models[modelId] = modelId === 'ppocr-v6-small' ? { ...result, lines } : result;
      await unloadNativeLocalModelAsync(modelId, rootUri);
    }
    onStatus('Measuring Apple Vision…');
    let lines = 0;
    const vision = await measure(
      async () => undefined,
      async () => { lines = (await recognizeTextInImageAsync(photo, 'ja')).length; },
    );
    // The photo may be a personal one.
    for (const file of [audioFile, photoFile]) file.delete();
    return { passed: true, status: 'passed', runs: RUNS, before, models: { ...models, 'apple-vision': { ...vision, lines } } };
  } finally {
    await deactivateKeepAwake('model-benchmark').catch(() => undefined);
  }
}
