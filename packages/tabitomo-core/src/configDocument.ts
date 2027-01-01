import { t } from './i18n';
import { CURRENT_SCHEMA_VERSION } from './configSchema';
import { parseStoredSettings, type AISettings } from './settings';

export interface VersionedConfig {
  version: number;
  config: AISettings & { _version?: number };
  exportedAt: string;
  appVersion?: string;
}

// Encrypted payloads are Base64. Version 40 with level M holds 2331 bytes.
export const CONFIG_QR_MAX_BYTES = 2331;

// Existing exports may have significant leading or trailing spaces. Do not
// trim the password before key derivation or reject old files on import.
export function requireExportPassword(password: string): void {
  if (!password.trim()) throw new Error(t('Enter an export password containing a non-space character.'));
}

export function versionSettings(config: AISettings): VersionedConfig {
  return {
    version: CURRENT_SCHEMA_VERSION,
    config: { ...config, _version: CURRENT_SCHEMA_VERSION },
    exportedAt: new Date().toISOString(),
    appVersion: '0.1.0',
  };
}

export function parseConfigDocument(value: unknown): AISettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(t('Invalid settings document.'));
  if (!('version' in value || 'config' in value)) return parseStoredSettings(value);
  if (!('version' in value) || (value.version !== 0 && value.version !== CURRENT_SCHEMA_VERSION)) {
    throw new Error(t('Unsupported settings version. Update tabitomo before importing this file.'));
  }
  if (!('config' in value) || !value.config || typeof value.config !== 'object'
    || ('_version' in value.config && value.config._version !== value.version)) {
    throw new Error(t('Invalid settings document.'));
  }
  return parseStoredSettings(value.config);
}

export function normalizeEncryptedConfigPayload(payload: string): string {
  return payload.trim().replace(/^tabitomo-config:/, '').trim();
}
