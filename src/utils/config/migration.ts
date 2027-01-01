import { t } from '../../../packages/tabitomo-core/src/i18n';
import { CURRENT_SCHEMA_VERSION, type AIConfigV1 } from './configSchema';
import { parseStoredSettings } from './settings';

type UnknownRecord = Record<string, unknown>;

/**
 * Migration function type
 * Takes config from version N and migrates to version N+1
 */
export type MigrationFn<TFrom = UnknownRecord, TTo = UnknownRecord> = (oldConfig: TFrom) => TTo;

/**
 * Migration metadata
 */
export interface Migration<TFrom = UnknownRecord, TTo = UnknownRecord> {
  fromVersion: number;
  toVersion: number;
  description: string;
  migrate: MigrationFn<TFrom, TTo>;
}

/**
 * Migration from v0 (no version) to v1
 * Handles legacy configs that don't have a version field
 */
const migrateV0ToV1: Migration<UnknownRecord, AIConfigV1> = {
  fromVersion: 0,
  toVersion: 1,
  description: 'Initial versioning - adds _version field and ensures all required fields exist',
  migrate: oldConfig => ({ ...parseStoredSettings(oldConfig), _version: CURRENT_SCHEMA_VERSION }),
};

const MIGRATIONS = [migrateV0ToV1];

/**
 * Get the version of a config object
 * Returns 0 if no version field exists (legacy config)
 */
export function getConfigVersion(config: UnknownRecord): number {
  const version = config._version;
  return typeof version === 'number' ? version : 0;
}

/**
 * Migrate config from any version to the current version
 * Applies all necessary migrations in sequence
 */
export function migrateConfig(config: UnknownRecord): AIConfigV1 {
  let currentVersion = getConfigVersion(config);
  let migratedConfig: UnknownRecord = { ...config };

  // If already at current version, return as-is
  if (currentVersion === CURRENT_SCHEMA_VERSION) {
    return { ...parseStoredSettings(migratedConfig), _version: CURRENT_SCHEMA_VERSION };
  }

  // If version is higher than current, this is from a newer version
  if (currentVersion > CURRENT_SCHEMA_VERSION) {
    throw new Error(
      t('Config version {version} is newer than supported version {supported}. Please update the application to import this config.',
        { version: currentVersion, supported: CURRENT_SCHEMA_VERSION })
    );
  }

  // Apply migrations sequentially
  while (currentVersion < CURRENT_SCHEMA_VERSION) {
    const migration = MIGRATIONS.find(m => m.fromVersion === currentVersion);

    if (!migration) {
      throw new Error(
        t('No migration path found from version {version} to {supported}. This config may be corrupted or from an incompatible version.',
          { version: currentVersion, supported: CURRENT_SCHEMA_VERSION })
      );
    }

    migratedConfig = { ...migration.migrate(migratedConfig) };
    currentVersion = migration.toVersion;
  }

  return { ...parseStoredSettings(migratedConfig), _version: CURRENT_SCHEMA_VERSION };
}

/**
 * Validate that all required migrations exist
 * Should be called during app initialization to catch migration gaps early
 */
export function validateMigrationChain(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  // Check for gaps in migration chain
  for (let version = 0; version < CURRENT_SCHEMA_VERSION; version++) {
    const migration = MIGRATIONS.find(m => m.fromVersion === version);
    if (!migration) {
      errors.push(`Missing migration from version ${version} to ${version + 1}`);
    } else if (migration.toVersion !== version + 1) {
      errors.push(
        `Invalid migration: expected version ${version + 1}, got ${migration.toVersion}`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Get a human-readable migration history
 * Shows what changes would be applied to migrate from a given version
 */
export function getMigrationHistory(fromVersion: number): string[] {
  const history: string[] = [];
  let version = fromVersion;

  while (version < CURRENT_SCHEMA_VERSION) {
    const migration = MIGRATIONS.find(m => m.fromVersion === version);
    if (migration) {
      history.push(`v${migration.fromVersion} → v${migration.toVersion}: ${migration.description}`);
      version = migration.toVersion;
    } else {
      break;
    }
  }

  return history;
}
