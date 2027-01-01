import * as SecureStore from 'expo-secure-store';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  getCloudKitAccountStatusAsync,
  getCloudKitAccountIdentityAsync,
  isNativeCloudKitModuleAvailable,
  loadCloudKitSettingsAsync,
  getCloudKitJournalChangeTagAsync,
  loadCloudKitJournalAsync,
  saveCloudKitJournalAsync,
  saveCloudKitSettingsAsync,
} from '@tabitomo/native-cloudkit';
import {
  createModelPackStorageSnapshot,
  createSettingsSyncStore,
  normalizeModelPackStorageSnapshot,
  relocateInstalledModelPack,
  type AISettings,
  type InstalledModelPack,
  type SettingsSyncStatus,
  type TravelSyncPorts,
} from '@tabitomo/core';

const SETTINGS_KEY = 'tabitomo.mobile.settings.v1';
const SETTINGS_SYNC_ENABLED_KEY = 'tabitomo.mobile.icloud-sync-enabled.v1';
const SETTINGS_SYNC_ACCOUNT_KEY = 'tabitomo.mobile.icloud-account.v1';
const SETTINGS_SYNC_DELETION_KEY = 'tabitomo.mobile.icloud-deletion.v1';
const MODEL_PACKS_KEY = 'tabitomo.mobile.model-packs.v1';
const MODEL_PACKS_FILE_NAME = 'tabitomo-mobile-model-packs.v1.json';

export type MobileSettingsSyncStatus = SettingsSyncStatus;
export type MobileSettingsSyncState = SettingsSyncStatus['state'];

const secureStoreOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

const read = async (key: string) => Platform.OS === 'web'
  ? globalThis.localStorage?.getItem(key) ?? null
  : SecureStore.getItemAsync(key, secureStoreOptions);
const write = async (key: string, value: string) => {
  if (Platform.OS === 'web') globalThis.localStorage?.setItem(key, value);
  else await SecureStore.setItemAsync(key, value, secureStoreOptions);
};

async function cloudAccount() {
  if (!isNativeCloudKitModuleAvailable()) return { status: 'missing-module' };
  const status = await getCloudKitAccountStatusAsync();
  return status === 'available'
    ? { status, identity: await getCloudKitAccountIdentityAsync() }
    : { status };
}

const TRAVEL_SYNC_KEY = 'tabitomo.mobile.journeys-sync.v1';
export function travelSyncPorts(device: boolean): TravelSyncPorts {
  const signedDevice = Platform.OS === 'ios' && device;
  return {
    readPreference: async () => signedDevice ? JSON.parse(await read(TRAVEL_SYNC_KEY) ?? 'null') : null,
    writePreference: async value => { if (signedDevice) await write(TRAVEL_SYNC_KEY, JSON.stringify(value)); },
    cloud: {
      account: signedDevice ? cloudAccount : async () => ({ status: 'simulator' }),
      changeTag: getCloudKitJournalChangeTagAsync,
      load: loadCloudKitJournalAsync,
      save: saveCloudKitJournalAsync,
    },
  };
}

const settingsStore = createSettingsSyncStore({
  readLocal: () => read(SETTINGS_KEY),
  writeLocal: value => write(SETTINGS_KEY, value),
  removeLocal: async () => {
    if (Platform.OS === 'web') globalThis.localStorage?.removeItem(SETTINGS_KEY);
    else await SecureStore.deleteItemAsync(SETTINGS_KEY, secureStoreOptions);
  },
  readEnabled: async () => Platform.OS === 'ios' && await read(SETTINGS_SYNC_ENABLED_KEY) !== 'false',
  writeEnabled: async enabled => {
    if (Platform.OS === 'ios') await write(SETTINGS_SYNC_ENABLED_KEY, String(enabled));
  },
  readAccount: () => read(SETTINGS_SYNC_ACCOUNT_KEY),
  writeAccount: identity => write(SETTINGS_SYNC_ACCOUNT_KEY, identity),
  readDeletion: async () => {
    try {
      const value = JSON.parse(await read(SETTINGS_SYNC_DELETION_KEY) ?? 'null');
      return value && typeof value.account === 'string' && typeof value.changeTag === 'string'
        ? { account: value.account, changeTag: value.changeTag } : null;
    } catch { return null; }
  },
  writeDeletion: receipt => write(SETTINGS_SYNC_DELETION_KEY, JSON.stringify(receipt)),
  cloud: Platform.OS === 'ios' ? {
    account: cloudAccount,
    load: loadCloudKitSettingsAsync,
    save: saveCloudKitSettingsAsync,
  } : undefined,
});

export const loadMobileSettingsFromDevice = () => settingsStore.loadLocal();
export const saveMobileSettingsOnDevice = (settings: AISettings, baseline: AISettings) => settingsStore.saveLocal(settings, baseline);
export const loadMobileSettings = () => settingsStore.load();
export const syncMobileSettings = () => settingsStore.sync();
export const saveMobileSettings = (settings: AISettings, baseline?: AISettings) => settingsStore.save(settings, baseline);
export const getMobileSettingsSyncStatus = () => settingsStore.getStatus();
export const getMobileSettingsSyncEnabled = () => settingsStore.getEnabled();
export const loadMobileSettingsSyncEnabled = () => settingsStore.loadEnabled();
export const setMobileSettingsSyncEnabled = (enabled: boolean) => settingsStore.setEnabled(enabled);
export const deleteSavedLocalSettings = () => settingsStore.deleteLocal();
export const deleteSavedCloudSettings = () => settingsStore.deleteCloud();

export async function deleteMobileSettings(): Promise<void> {
  const enabled = await settingsStore.loadEnabled();
  await settingsStore.deleteLocal();
  if (enabled) await settingsStore.deleteCloud();
}

export async function refreshMobileSettingsSyncStatus(): Promise<MobileSettingsSyncStatus> {
  await settingsStore.sync();
  return settingsStore.getStatus();
}

export async function loadInstalledModelPacks(): Promise<InstalledModelPack[]> {
  const stored = Platform.OS === 'web'
    ? globalThis.localStorage?.getItem(MODEL_PACKS_KEY) ?? null
    : await readModelPacksFile();
  if (!stored) {
    return [];
  }

  try {
    const { installed } = normalizeModelPackStorageSnapshot(JSON.parse(stored));
    if (Platform.OS === 'web') return installed;
    const root = new Directory(Paths.document, 'tabitomo', 'model-packs').uri;
    return installed.map(pack => relocateInstalledModelPack(pack, root));
  } catch {
    return [];
  }
}

export async function saveInstalledModelPacks(installed: readonly InstalledModelPack[]): Promise<void> {
  const serialized = JSON.stringify(createModelPackStorageSnapshot(installed));

  if (Platform.OS === 'web') {
    globalThis.localStorage?.setItem(MODEL_PACKS_KEY, serialized);
    return;
  }

  writeModelPacksFile(serialized);
}

async function readModelPacksFile(): Promise<string | null> {
  const file = new File(Paths.document, MODEL_PACKS_FILE_NAME);
  if (!file.exists) {
    return null;
  }
  return file.text();
}

function writeModelPacksFile(serialized: string): void {
  const file = new File(Paths.document, MODEL_PACKS_FILE_NAME);
  file.create({ overwrite: true });
  file.write(serialized);
}
