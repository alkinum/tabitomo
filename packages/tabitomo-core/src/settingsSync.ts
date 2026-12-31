import { normalizeSettings, parseStoredSettings, type AISettings } from './settings';

export const SETTINGS_SYNC_SCHEMA_VERSION = 2;

export type SettingsSyncGroup =
  | 'generalAI'
  | 'translation'
  | 'speechRecognition'
  | 'imageOCR'
  | 'vlm';

export const SETTINGS_SYNC_GROUPS: readonly SettingsSyncGroup[] = [
  'generalAI',
  'translation',
  'speechRecognition',
  'imageOCR',
  'vlm',
];

export interface SettingsSyncGroupMetadata {
  updatedAt: number;
}

export interface SettingsSyncSnapshot {
  version: typeof SETTINGS_SYNC_SCHEMA_VERSION;
  settings: AISettings;
  updatedAt: number;
  groups: Record<SettingsSyncGroup, SettingsSyncGroupMetadata>;
}

export interface SettingsSyncDeletion {
  version: typeof SETTINGS_SYNC_SCHEMA_VERSION;
  deleted: true;
  updatedAt: number;
}

export type SettingsSyncDocument =
  | { kind: 'settings'; snapshot: SettingsSyncSnapshot }
  | { kind: 'deleted'; updatedAt: number }
  | { kind: 'unsupported' }
  | { kind: 'invalid' };

export interface SettingsSyncMergeResult {
  snapshot: SettingsSyncSnapshot;
  remoteGroups: SettingsSyncGroup[];
  localGroups: SettingsSyncGroup[];
  conflictedGroups: SettingsSyncGroup[];
}

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
);

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const groupValue = (settings: AISettings, group: SettingsSyncGroup): unknown => {
  if (group === 'translation') {
    return {
      provider: settings.provider,
      endpoint: settings.endpoint,
      modelName: settings.modelName,
      apiKey: settings.apiKey,
      translation: settings.translation,
    };
  }
  if (group === 'generalAI') return { generalAI: settings.generalAI, inference: settings.inference };
  return settings[group];
};

const groupEquals = (left: AISettings, right: AISettings, group: SettingsSyncGroup): boolean => (
  JSON.stringify(groupValue(left, group)) === JSON.stringify(groupValue(right, group))
);

const applyGroup = (
  target: AISettings,
  source: AISettings,
  group: SettingsSyncGroup
): AISettings => {
  if (group === 'translation') {
    return {
      ...target,
      provider: source.provider,
      endpoint: source.endpoint,
      modelName: source.modelName,
      apiKey: source.apiKey,
      translation: clone(source.translation),
    };
  }
  if (group === 'generalAI') return { ...target, generalAI: clone(source.generalAI), inference: clone(source.inference) };
  return { ...target, [group]: clone(source[group]) };
};

const validTimestamp = (value: unknown, fallback: number): number => (
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback
);

export function createSettingsSyncSnapshot(
  settings: AISettings,
  updatedAt: number,
  previous?: SettingsSyncSnapshot | null,
  baseline?: AISettings
): SettingsSyncSnapshot {
  let normalized = normalizeSettings(settings);
  // A form may have opened before a background sync. Only apply the groups the
  // user actually edited; keep newly received values in the other groups.
  if (previous && baseline) {
    let combined = normalizeSettings(previous.settings);
    for (const group of SETTINGS_SYNC_GROUPS) {
      if (!groupEquals(normalized, baseline, group)) combined = applyGroup(combined, normalized, group);
    }
    normalized = combined;
  }
  const timestamp = Math.max(validTimestamp(updatedAt, Date.now()), previous ? previous.updatedAt + 1 : 0,
    ...SETTINGS_SYNC_GROUPS.map(group => previous ? previous.groups[group].updatedAt + 1 : 0));
  const groups = {} as SettingsSyncSnapshot['groups'];

  for (const group of SETTINGS_SYNC_GROUPS) {
    // First setup can finish offline before this device has seen the account.
    // Untouched defaults must not outrank edits already made on another device.
    const comparison = previous?.settings ?? baseline;
    groups[group] = {
      updatedAt: comparison && groupEquals(comparison, normalized, group)
        ? previous?.groups[group].updatedAt ?? 0
        : timestamp,
    };
  }

  return {
    version: SETTINGS_SYNC_SCHEMA_VERSION,
    settings: normalized,
    updatedAt: timestamp,
    groups,
  };
}

export function normalizeSettingsSyncSnapshot(
  value: unknown,
  fallbackUpdatedAt = 0
): SettingsSyncSnapshot | null {
  if (!isRecord(value)) return null;

  // Never reinterpret a future envelope or a deletion marker as legacy settings.
  if ('version' in value && value.version !== 1 && value.version !== SETTINGS_SYNC_SCHEMA_VERSION) return null;
  if ('deleted' in value) return null;
  if ('version' in value && !isRecord(value.settings)) return null;
  if (value.version === SETTINGS_SYNC_SCHEMA_VERSION && (validTimestamp(value.updatedAt, -1) < 0 || !isRecord(value.groups)
    || !SETTINGS_SYNC_GROUPS.every(group => isRecord(value.groups) && isRecord(value.groups[group])
      && validTimestamp(value.groups[group].updatedAt, -1) >= 0))) return null;

  const isV2 = value.version === SETTINGS_SYNC_SCHEMA_VERSION
    && isRecord(value.settings)
    && isRecord(value.groups);
  const settingsValue = isRecord(value.settings) ? value.settings : value;
  // A truncated cloud record must not replace intact groups with defaults.
  if (isV2 && SETTINGS_SYNC_GROUPS.some(group => !isRecord(settingsValue[group]))) return null;
  const updatedAt = validTimestamp(value.updatedAt, fallbackUpdatedAt);
  let settings: AISettings;
  try { settings = parseStoredSettings(settingsValue); }
  catch { return null; }
  const groups = {} as SettingsSyncSnapshot['groups'];

  for (const group of SETTINGS_SYNC_GROUPS) {
    const metadata = isV2 && isRecord(value.groups) && isRecord(value.groups[group])
      ? value.groups[group]
      : null;
    groups[group] = { updatedAt: validTimestamp(metadata?.updatedAt, updatedAt) };
  }

  return {
    version: SETTINGS_SYNC_SCHEMA_VERSION,
    settings,
    updatedAt,
    groups,
  };
}

export function decodeSettingsSyncDocument(payload: string, fallbackUpdatedAt = 0): SettingsSyncDocument {
  let value: unknown;
  try { value = JSON.parse(payload); } catch { return { kind: 'invalid' }; }
  if (!isRecord(value)) return { kind: 'invalid' };
  if ('version' in value && value.version !== 1 && value.version !== SETTINGS_SYNC_SCHEMA_VERSION) {
    return { kind: 'unsupported' };
  }
  if (value.version === SETTINGS_SYNC_SCHEMA_VERSION && value.deleted === true
    && validTimestamp(value.updatedAt, -1) >= 0 && !('settings' in value)) {
    return { kind: 'deleted', updatedAt: value.updatedAt as number };
  }
  const snapshot = normalizeSettingsSyncSnapshot(value, fallbackUpdatedAt);
  return snapshot ? { kind: 'settings', snapshot } : { kind: 'invalid' };
}

export function mergeSettingsSyncSnapshots(
  local: SettingsSyncSnapshot,
  remote: SettingsSyncSnapshot
): SettingsSyncMergeResult {
  let settings = normalizeSettings(local.settings);
  const groups = {} as SettingsSyncSnapshot['groups'];
  const remoteGroups: SettingsSyncGroup[] = [];
  const localGroups: SettingsSyncGroup[] = [];
  const conflictedGroups: SettingsSyncGroup[] = [];

  for (const group of SETTINGS_SYNC_GROUPS) {
    const localUpdatedAt = local.groups[group].updatedAt;
    const remoteUpdatedAt = remote.groups[group].updatedAt;
    const differs = !groupEquals(local.settings, remote.settings, group);
    // A stable tie-break converges regardless of which device is the caller.
    const useRemote = remoteUpdatedAt > localUpdatedAt || (remoteUpdatedAt === localUpdatedAt
      && JSON.stringify(groupValue(remote.settings, group)) > JSON.stringify(groupValue(local.settings, group)));

    if (differs && remoteUpdatedAt === localUpdatedAt) conflictedGroups.push(group);
    if (useRemote) {
      settings = applyGroup(settings, remote.settings, group);
      remoteGroups.push(group);
    } else {
      localGroups.push(group);
    }
    groups[group] = { updatedAt: Math.max(localUpdatedAt, remoteUpdatedAt) };
  }

  return {
    snapshot: {
      version: SETTINGS_SYNC_SCHEMA_VERSION,
      settings: normalizeSettings(settings),
      updatedAt: Math.max(local.updatedAt, remote.updatedAt),
      groups,
    },
    remoteGroups,
    localGroups,
    conflictedGroups,
  };
}
