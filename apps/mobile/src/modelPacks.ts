import { Directory, File, Paths } from 'expo-file-system';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Platform } from 'react-native';
import { nativeModelFileDigest } from '@tabitomo/native-local-models';
import fixedModels from './offlineModels.json';
import {
  assertModelPackFileIntegrity,
  assertSafeModelPackFileName,
  createInstalledModelPack,
  msg,
  normalizeModelPackManifest,
  replaceInstalledModelPack,
  sha256Utf8Hex,
  t,
  type InstalledModelPack,
  type InstalledModelPackFile,
  type ModelPack,
  type ModelPackFile,
  type ModelPackManifest,
} from '@tabitomo/core';

const MODEL_PACKS_WEB_ROOT = 'web-local-storage://tabitomo/model-packs';
const MODEL_PACKS_TMP_DIR = 'tabitomo-model-pack-downloads';

const MODEL_ASSET_ORIGIN = 'https://huggingface.co';
const catalog = normalizeModelPackManifest(fixedModels);

export type OfflineModelId =
  | 'whisper-base'
  | 'sensevoice-small'
  | 'ppocr-v6-small';

export interface OfflineModelDefinition {
  id: OfflineModelId;
  packId: string;
  label: string;
  feature: 'asr' | 'ocr';
  description: string;
}

export const OFFLINE_MODEL_DEFINITIONS: readonly OfflineModelDefinition[] = [
  {
    id: 'whisper-base',
    packId: 'whisper-base',
    label: 'Whisper Base',
    feature: 'asr',
    description: msg('153 MB · Most languages'),
  },
  {
    id: 'sensevoice-small',
    packId: 'sensevoice-small',
    label: 'SenseVoice Small',
    feature: 'asr',
    description: '228 MB · 中文 粵語 English 日本語 한국어',
  },
  {
    id: 'ppocr-v6-small',
    packId: 'ppocr-v6-small',
    label: 'PP-OCR v6 Small',
    feature: 'ocr',
    description: msg('30 MB · Photo text'),
  },
] as const;

export const getOfflineModelDefinition = (modelId: OfflineModelId): OfflineModelDefinition => {
  const definition = OFFLINE_MODEL_DEFINITIONS.find((model) => model.id === modelId);
  if (!definition) throw new Error(`Unknown offline model: ${modelId}`);
  return definition;
};

export interface InstallModelPackResult {
  manifest: ModelPackManifest;
  installedPack: InstalledModelPack;
  installed: InstalledModelPack[];
}

export interface InstallModelPackOptions {
  manifestUrl: string;
  existingInstalled: readonly InstalledModelPack[];
  packId?: string;
  allowedAssetOrigin?: string;
  validateInstalledPack?: (pack: InstalledModelPack) => Promise<void>;
  onStatus?: (status: string) => void;
}

export interface InstallOfflineModelOptions {
  /** Provided by the native document picker. No user-controlled manifest or filenames. */
  sourceUris?: string[];
  modelId: OfflineModelId;
  existingInstalled: readonly InstalledModelPack[];
  validateInstalledPack?: (pack: InstalledModelPack) => Promise<void>;
  onStatus?: (status: string) => void;
}

export function offlineFileNames(id: OfflineModelId) {
  return selectModelPack(catalog, id).files.map(file => file.name);
}

export async function installOfflineModel({
  modelId, sourceUris, existingInstalled, validateInstalledPack, onStatus,
}: InstallOfflineModelOptions): Promise<InstallModelPackResult> {
  if (Platform.OS === 'web') throw new Error(t('Offline model installation needs the native app.'));
  const pack = selectModelPack(catalog, modelId);
  const manifest = { schemaVersion: catalog.schemaVersion, packs: [pack] };
  // Some upstream models share the same source filename. Match by byte length,
  // then require the bundled SHA-256 for every file before swapping directories.
  const inputs = sourceUris?.map(uri => new File(uri));
  if (inputs && (inputs.length !== pack.files.length || pack.files.some(expected =>
    inputs.filter(file => file.size === expected.bytes).length !== 1))) {
    throw new Error(t('Select all model files together: {files}', { files: offlineFileNames(modelId).join(', ') }));
  }
  // iOS suspends the download when the phone locks itself.
  await activateKeepAwakeAsync('model-download').catch(() => undefined);
  return installPreparedModelPack({
    manifest, manifestSha256: sha256Utf8Hex(JSON.stringify(manifest)), existingInstalled, packId: modelId,
    allowedAssetOrigin: MODEL_ASSET_ORIGIN, validateInstalledPack, onStatus,
    writeFileToTemp: async (file, tempFile) => {
      if (inputs) {
        onStatus?.(t('Importing {name}…', { name: file.name }));
        await inputs.find(input => input.size === file.bytes)!.copy(tempFile, { overwrite: true });
      } else {
        onStatus?.(t('Downloading {name}…', { name: file.name }));
        try { await File.downloadFileAsync(file.url, tempFile, { idempotent: true }); }
        catch { throw new Error(t('Download failed. Retry or choose the matching files in Settings → Offline.')); }
      }
    },
  }).finally(() => deactivateKeepAwake('model-download').catch(() => undefined));
}

export interface InstallModelPackFromBytesOptions {
  manifest: ModelPackManifest;
  existingInstalled: readonly InstalledModelPack[];
  fileBytes: Record<string, Uint8Array>;
  manifestSha256?: string;
  packId?: string;
  onStatus?: (status: string) => void;
}

interface InstallPreparedModelPackOptions {
  manifest: ModelPackManifest;
  manifestSha256: string;
  existingInstalled: readonly InstalledModelPack[];
  packId?: string;
  allowedAssetOrigin?: string;
  validateInstalledPack?: (pack: InstalledModelPack) => Promise<void>;
  onStatus?: (status: string) => void;
  writeFileToTemp: (file: ModelPackFile, tempFile: File) => Promise<void>;
}

export function getModelPackRootUri(): string {
  if (Platform.OS === 'web') {
    return MODEL_PACKS_WEB_ROOT;
  }
  return new Directory(Paths.document, 'tabitomo', 'model-packs').uri;
}

export function ensureModelPackRootDirectory(): string {
  if (Platform.OS === 'web') {
    return MODEL_PACKS_WEB_ROOT;
  }

  const directory = new Directory(Paths.document, 'tabitomo', 'model-packs');
  directory.create({ intermediates: true, idempotent: true });
  return directory.uri;
}

export function deleteInstalledModelPackFiles(pack: InstalledModelPack): void {
  if (Platform.OS === 'web') {
    return;
  }

  const directory = new Directory(pack.rootUri);
  if (directory.exists) {
    directory.delete();
  }
  cleanupModelPackInstallArtifacts(pack);
}

const sanitizePathSegment = (value: string): string => {
  const safe = value.trim().replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return safe || 'pack';
};

const removeDirectoryIfExists = (directory: Directory): void => {
  if (directory.exists) {
    directory.delete();
  }
};

const isModelPackInstallArtifactName = (name: string, safeVersion: string): boolean => (
  name.startsWith(`${safeVersion}.staging-`) || name.startsWith(`${safeVersion}.previous-`)
);

const getModelPackDirectory = (pack: Pick<ModelPack | InstalledModelPack, 'id' | 'version'>): {
  directory: Directory;
  safeVersion: string;
} => {
  const root = new Directory(Paths.document, 'tabitomo', 'model-packs');
  return {
    directory: new Directory(root, sanitizePathSegment(pack.id)),
    safeVersion: sanitizePathSegment(pack.version),
  };
};

const listModelPackInstallArtifactUrisForDirectory = (
  packDirectory: Directory,
  safeVersion: string
): string[] => {
  if (!packDirectory.exists) {
    return [];
  }

  return packDirectory
    .list()
    .filter((entry): entry is Directory => entry instanceof Directory)
    .filter((entry) => isModelPackInstallArtifactName(entry.name, safeVersion))
    .map((entry) => entry.uri);
};

const cleanupModelPackInstallArtifactsForDirectory = (
  packDirectory: Directory,
  safeVersion: string
): string[] => {
  const artifactUris = listModelPackInstallArtifactUrisForDirectory(packDirectory, safeVersion);
  for (const artifactUri of artifactUris) {
    removeDirectoryIfExists(new Directory(artifactUri));
  }
  return artifactUris;
};

export function listModelPackInstallArtifactUris(
  pack: Pick<ModelPack | InstalledModelPack, 'id' | 'version'>
): string[] {
  if (Platform.OS === 'web') {
    return [];
  }

  const { directory, safeVersion } = getModelPackDirectory(pack);
  return listModelPackInstallArtifactUrisForDirectory(directory, safeVersion);
}

export function cleanupModelPackInstallArtifacts(
  pack: Pick<ModelPack | InstalledModelPack, 'id' | 'version'>
): string[] {
  if (Platform.OS === 'web') {
    return [];
  }

  const { directory, safeVersion } = getModelPackDirectory(pack);
  return cleanupModelPackInstallArtifactsForDirectory(directory, safeVersion);
}

const fetchManifest = async (manifestUrl: string): Promise<{
  manifest: ModelPackManifest;
  manifestSha256: string;
}> => {
  const response = await fetch(manifestUrl);
  if (!response.ok) {
    throw new Error(t('Model pack manifest download failed ({status}).', { status: response.status }));
  }

  const body = await response.text();
  return {
    manifest: normalizeModelPackManifest(JSON.parse(body) as unknown),
    manifestSha256: sha256Utf8Hex(body),
  };
};

const selectModelPack = (manifest: ModelPackManifest, packId?: string): ModelPack => {
  if (!manifest.packs.length) {
    throw new Error(t('Model pack manifest does not contain any packs.'));
  }
  if (!packId) {
    return manifest.packs[0];
  }

  const pack = manifest.packs.find((candidate) => candidate.id === packId);
  if (!pack) {
    throw new Error(t('Model pack "{id}" was not found in the manifest.', { id: packId }));
  }
  return pack;
};

export async function installModelPackFromManifestUrl({
  manifestUrl,
  existingInstalled,
  packId,
  allowedAssetOrigin,
  validateInstalledPack,
  onStatus,
}: InstallModelPackOptions): Promise<InstallModelPackResult> {
  if (Platform.OS === 'web') {
    throw new Error(t('Offline model installation needs the native app.'));
  }

  const trimmedManifestUrl = manifestUrl.trim();
  if (!trimmedManifestUrl) {
    throw new Error(t('Enter a model-pack manifest URL first.'));
  }

  onStatus?.(t('Downloading manifest…'));
  const { manifest, manifestSha256 } = await fetchManifest(trimmedManifestUrl);
  return installPreparedModelPack({
    manifest,
    manifestSha256,
    existingInstalled,
    packId,
    allowedAssetOrigin,
    validateInstalledPack,
    onStatus,
    writeFileToTemp: async (file, tempFile) => {
      assertSafeModelPackFileName(file.name);
      onStatus?.(t('Downloading {name}…', { name: file.name }));
      await File.downloadFileAsync(file.url, tempFile, { idempotent: true });
    },
  });
}

export async function installModelPackFromBytes({
  manifest,
  existingInstalled,
  fileBytes,
  manifestSha256,
  packId,
  onStatus,
}: InstallModelPackFromBytesOptions): Promise<InstallModelPackResult> {
  if (Platform.OS === 'web') {
    throw new Error(t('Offline model installation needs the native app.'));
  }

  const normalizedManifest = normalizeModelPackManifest(manifest);
  return installPreparedModelPack({
    manifest: normalizedManifest,
    manifestSha256: manifestSha256 || sha256Utf8Hex(JSON.stringify(normalizedManifest)),
    existingInstalled,
    packId,
    onStatus,
    writeFileToTemp: async (file, tempFile) => {
      assertSafeModelPackFileName(file.name);
      const bytes = fileBytes[file.name];
      if (!bytes) {
        throw new Error(t('Missing local bytes for model-pack file "{name}".', { name: file.name }));
      }
      onStatus?.(t('Importing {name}…', { name: file.name }));
      tempFile.write(bytes);
    },
  });
}

async function installPreparedModelPack({
  manifest,
  manifestSha256,
  existingInstalled,
  packId,
  allowedAssetOrigin,
  validateInstalledPack,
  onStatus,
  writeFileToTemp,
}: InstallPreparedModelPackOptions): Promise<InstallModelPackResult> {
  const pack = selectModelPack(manifest, packId);
  if (allowedAssetOrigin) {
    for (const file of pack.files) {
      let origin: string;
      try {
        origin = new URL(file.url).origin;
      } catch {
        throw new Error(t('Model file "{name}" has an invalid download URL.', { name: file.name }));
      }
      if (origin !== allowedAssetOrigin) {
        throw new Error(t('Model file "{name}" must be downloaded from {origin}.', { name: file.name, origin: allowedAssetOrigin }));
      }
    }
  }
  const safeId = sanitizePathSegment(pack.id);
  const safeVersion = sanitizePathSegment(pack.version);
  const installStamp = Date.now();
  const root = new Directory(Paths.document, 'tabitomo', 'model-packs');
  const packDirectory = new Directory(root, safeId);
  const tempRoot = new Directory(Paths.cache, MODEL_PACKS_TMP_DIR);
  const tempDirectory = new Directory(tempRoot, `${safeId}-${safeVersion}-${installStamp}`);
  const stagingDirectory = new Directory(packDirectory, `${safeVersion}.staging-${installStamp}`);
  const finalDirectory = new Directory(packDirectory, safeVersion);
  const previousName = `${safeVersion}.previous-${installStamp}`;
  const previousDirectory = new Directory(packDirectory, previousName);

  root.create({ intermediates: true, idempotent: true });
  packDirectory.create({ intermediates: true, idempotent: true });
  tempRoot.create({ intermediates: true, idempotent: true });
  removeDirectoryIfExists(tempDirectory);
  removeDirectoryIfExists(stagingDirectory);
  removeDirectoryIfExists(previousDirectory);
  tempDirectory.create({ intermediates: true, idempotent: true });

  let activatedNewPack = false;
  let movedPreviousPack = false;
  let installedPack: InstalledModelPack;

  try {
    for (const file of pack.files) {
      assertSafeModelPackFileName(file.name);
      const tempFile = new File(tempDirectory, file.name);
      await writeFileToTemp(file, tempFile);

      onStatus?.(t('Verifying {name}…', { name: file.name }));
      if (tempFile.size !== file.bytes) throw new Error(t('{name} has the wrong size. Try a fresh copy.', { name: file.name }));
      const digest = await nativeModelFileDigest(tempFile.uri);
      if (digest === undefined) assertModelPackFileIntegrity(file, await tempFile.bytes());
      else if (digest !== file.sha256.toLowerCase()) throw new Error(t('Model pack file "{name}" failed checksum verification.', { name: file.name }));
    }

    onStatus?.(t('Preparing the verified model…'));
    stagingDirectory.create({ intermediates: true, idempotent: true });

    for (const file of pack.files) {
      const source = new File(tempDirectory, file.name);
      const destination = new File(stagingDirectory, file.name);
      await source.copy(destination, { overwrite: true });
    }

    onStatus?.(t('Activating the verified model…'));
    try {
      if (finalDirectory.exists) {
        finalDirectory.rename(previousName);
        movedPreviousPack = true;
      }
      stagingDirectory.rename(safeVersion);
      activatedNewPack = true;
    } catch (error) {
      if (movedPreviousPack) {
        removeDirectoryIfExists(new Directory(packDirectory, safeVersion));
      }
      if (movedPreviousPack && previousDirectory.exists) {
        previousDirectory.rename(safeVersion);
      }
      throw error;
    }

    const activeDirectory = new Directory(packDirectory, safeVersion);
    const installedFiles: InstalledModelPackFile[] = pack.files.map((file) => ({
      name: file.name,
      uri: new File(activeDirectory, file.name).uri,
      sha256: file.sha256,
      bytes: file.bytes,
    }));
    installedPack = createInstalledModelPack(
      pack,
      activeDirectory.uri,
      installedFiles,
      new Date().toISOString(),
      manifestSha256
    );

    if (validateInstalledPack) {
      onStatus?.(t('Validating the model on this device…'));
      await validateInstalledPack(installedPack);
    }

    try {
      const removedArtifacts = cleanupModelPackInstallArtifactsForDirectory(packDirectory, safeVersion);
      if (removedArtifacts.length > 0) {
        onStatus?.(t('Installed. The previous version was removed.'));
      }
    } catch {
      onStatus?.(t('Installed. The previous version will be removed later.'));
    }
  } catch (error) {
    removeDirectoryIfExists(stagingDirectory);
    if (activatedNewPack) {
      removeDirectoryIfExists(new Directory(packDirectory, safeVersion));
      if (movedPreviousPack && previousDirectory.exists) {
        previousDirectory.rename(safeVersion);
      }
    }
    throw error;
  } finally {
    removeDirectoryIfExists(tempDirectory);
  }

  if (!installedPack) {
    throw new Error(t('The model could not be installed. Try again.'));
  }

  return {
    manifest,
    installedPack,
    installed: replaceInstalledModelPack(existingInstalled, installedPack),
  };
}
