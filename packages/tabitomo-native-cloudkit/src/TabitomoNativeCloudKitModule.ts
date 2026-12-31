import { NativeModule, requireOptionalNativeModule } from 'expo-modules-core';

export type NativeCloudKitAccountStatus =
  | 'available'
  | 'no-account'
  | 'restricted'
  | 'temporarily-unavailable'
  | 'could-not-determine';

export interface NativeCloudKitSettingsSnapshot {
  payload: string;
  updatedAt: number;
  changeTag: string;
}

export type NativeCloudKitWriteResult =
  | { status: 'saved'; snapshot: NativeCloudKitSettingsSnapshot }
  | { status: 'conflict'; snapshot: NativeCloudKitSettingsSnapshot | null };

export class TabitomoNativeCloudKitModule extends NativeModule {
  getAccountStatusAsync!: () => Promise<NativeCloudKitAccountStatus>;
  getAccountIdentityAsync!: () => Promise<string>;
  journalChangeTagAsync!: (expectedAccount: string) => Promise<string | null>;
  loadJournalAsync!: (expectedAccount: string) => Promise<NativeCloudKitSettingsSnapshot | null>;
  saveJournalAsync!: (payload: string, updatedAt: number, expectedChangeTag: string | null, expectedAccount: string) => Promise<NativeCloudKitWriteResult>;
  loadSettingsAsync!: (expectedAccount: string) => Promise<NativeCloudKitSettingsSnapshot | null>;
  saveSettingsAsync!: (payload: string, updatedAt: number, expectedChangeTag: string | null, expectedAccount: string) => Promise<NativeCloudKitWriteResult>;
}

export default requireOptionalNativeModule<TabitomoNativeCloudKitModule>('TabitomoNativeCloudKit');
