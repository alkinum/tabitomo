import TabitomoNativeCloudKitModule, {
  type NativeCloudKitAccountStatus,
  type NativeCloudKitSettingsSnapshot,
  type NativeCloudKitWriteResult,
} from './TabitomoNativeCloudKitModule';

export type {
  NativeCloudKitAccountStatus,
  NativeCloudKitSettingsSnapshot,
  NativeCloudKitWriteResult,
} from './TabitomoNativeCloudKitModule';

export function isNativeCloudKitModuleAvailable(): boolean {
  return Boolean(TabitomoNativeCloudKitModule);
}

export async function getCloudKitAccountStatusAsync(): Promise<NativeCloudKitAccountStatus> {
  return await TabitomoNativeCloudKitModule?.getAccountStatusAsync() ?? 'could-not-determine';
}

export async function loadCloudKitSettingsAsync(expectedAccount: string): Promise<NativeCloudKitSettingsSnapshot | null> {
  return await TabitomoNativeCloudKitModule?.loadSettingsAsync(expectedAccount) ?? null;
}

export async function getCloudKitAccountIdentityAsync(): Promise<string> {
  if (!TabitomoNativeCloudKitModule) throw new Error('Native iOS CloudKit module is not available in this build.');
  return TabitomoNativeCloudKitModule.getAccountIdentityAsync();
}

export async function saveCloudKitSettingsAsync(
  payload: string,
  updatedAt: number,
  expectedChangeTag: string | null,
  expectedAccount: string
): Promise<NativeCloudKitWriteResult> {
  if (!TabitomoNativeCloudKitModule) {
    throw new Error('Native iOS CloudKit module is not available in this build.');
  }
  return TabitomoNativeCloudKitModule.saveSettingsAsync(payload, updatedAt, expectedChangeTag, expectedAccount);
}

export async function getCloudKitJournalChangeTagAsync(expectedAccount: string): Promise<string | null> {
  if (!TabitomoNativeCloudKitModule?.journalChangeTagAsync) throw new Error('Travel sync requires an updated iOS build.');
  return TabitomoNativeCloudKitModule.journalChangeTagAsync(expectedAccount);
}

export async function loadCloudKitJournalAsync(expectedAccount: string): Promise<NativeCloudKitSettingsSnapshot | null> {
  if (!TabitomoNativeCloudKitModule?.loadJournalAsync) throw new Error('Travel sync requires an updated iOS build.');
  return TabitomoNativeCloudKitModule.loadJournalAsync(expectedAccount);
}

export async function saveCloudKitJournalAsync(
  payload: string,
  updatedAt: number,
  expectedChangeTag: string | null,
  expectedAccount: string,
): Promise<NativeCloudKitWriteResult> {
  if (!TabitomoNativeCloudKitModule?.saveJournalAsync) throw new Error('Travel sync requires an updated iOS build.');
  return TabitomoNativeCloudKitModule.saveJournalAsync(payload, updatedAt, expectedChangeTag, expectedAccount);
}
