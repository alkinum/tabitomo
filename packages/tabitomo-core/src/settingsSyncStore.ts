import { msg, t } from './i18n';
import { normalizeSettings, type AISettings } from './settings';
import {
  createSettingsSyncSnapshot, decodeSettingsSyncDocument, mergeSettingsSyncSnapshots,
  SETTINGS_SYNC_SCHEMA_VERSION, type SettingsSyncSnapshot,
} from './settingsSync';

export interface SettingsCloudRecord {
  payload: string;
  updatedAt: number;
  changeTag: string;
}

export type SettingsCloudWriteResult =
  | { status: 'saved'; snapshot: SettingsCloudRecord }
  | { status: 'conflict'; snapshot: SettingsCloudRecord | null };

export interface SettingsSyncStatus {
  state: 'synced' | 'ready' | 'disabled' | 'local-only' | 'unavailable' | 'error';
  detail: string;
  lastSyncedAt?: number;
}

export interface SettingsDeletionReceipt {
  account: string;
  changeTag: string;
}

export interface SettingsSyncStorePorts {
  readLocal(): Promise<string | null>;
  writeLocal(value: string): Promise<void>;
  removeLocal(): Promise<void>;
  readEnabled(): Promise<boolean>;
  writeEnabled(value: boolean): Promise<void>;
  readAccount(): Promise<string | null>;
  writeAccount(value: string): Promise<void>;
  readDeletion(): Promise<SettingsDeletionReceipt | null>;
  writeDeletion(value: SettingsDeletionReceipt | null): Promise<void>;
  cloud?: {
    account(): Promise<{ status: string; identity?: string }>;
    load(expectedAccount: string): Promise<SettingsCloudRecord | null>;
    save(payload: string, updatedAt: number, expectedChangeTag: string | null, expectedAccount: string): Promise<SettingsCloudWriteResult>;
  };
  now?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
}

const makeQueue = () => {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(operation: () => Promise<T>): Promise<T> => {
    const result = tail.then(operation);
    tail = result.catch(() => undefined);
    return result;
  };
};

/** Local writes remain independent of network latency; cloud operations serialize.
 * A generation fence prevents disabled/deleted operations from committing late.
 */
export function createSettingsSyncStore(ports: SettingsSyncStorePorts) {
  const localQueue = makeQueue();
  const cloudQueue = makeQueue();
  const controlQueue = makeQueue();
  const now = ports.now ?? Date.now;
  const sleep = ports.sleep ?? (ms => new Promise(resolve => setTimeout(resolve, ms)));
  let generation = 0;
  let enabled = Boolean(ports.cloud);
  let recreation: SettingsDeletionReceipt | null = null;
  let authorizedAccount: string | null = null;
  let status: SettingsSyncStatus = {
    state: ports.cloud ? 'ready' : 'unavailable',
    detail: ports.cloud ? msg('iCloud sync is enabled by default.') : msg('iCloud settings sync is available in the iOS app.'),
  };

  const setStatus = (state: SettingsSyncStatus['state'], detail: string, lastSyncedAt?: number) => {
    status = { state, detail, lastSyncedAt };
  };
  const active = (token: number) => token === generation && enabled;
  const parse = (raw: string | null, updatedAt = 0): SettingsSyncSnapshot | null => {
    if (raw === null) return null;
    const document = decodeSettingsSyncDocument(raw, updatedAt);
    if (document.kind === 'settings') return document.snapshot;
    if (document.kind === 'unsupported') throw new Error(t('These settings need a newer version of tabitomo. The saved copy was not overwritten.'));
    throw new Error(t('The saved settings could not be read. The saved copy was not overwritten.'));
  };
  const readLocal = () => localQueue(async () => {
    const raw = await ports.readLocal();
    return { raw, snapshot: parse(raw) };
  });
  const localSettings = async () => (await readLocal()).snapshot?.settings ?? null;
  const retryable = (error: unknown) => typeof error === 'object' && error !== null
    && 'code' in error && error.code === 'ERR_CLOUDKIT_RETRYABLE';

  async function pause(token: number, detail: string) {
    if (token !== generation) return;
    enabled = false;
    recreation = null;
    await localQueue(() => ports.writeEnabled(false));
    if (token === generation) setStatus('disabled', detail);
  }

  async function accountReady(token: number): Promise<string | null> {
    const account = await ports.cloud!.account();
    if (!active(token)) return null;
    if (account.status !== 'available' || !account.identity) {
      setStatus('local-only', account.status === 'no-account'
        ? msg('Saved locally. Sign in to iCloud to sync settings.')
        : msg('Saved locally. iCloud is currently unavailable. Sync will retry while the app is active.'));
      return null;
    }
    const previous = await ports.readAccount();
    if (!active(token)) return null;
    if (previous && previous !== account.identity && authorizedAccount !== account.identity) {
      await pause(token, msg('Your iCloud account changed. Sync is off. Turn it on to sync these local settings with the current account.'));
      return null;
    }
    if (previous !== account.identity) await ports.writeAccount(account.identity);
    authorizedAccount = null;
    return active(token) ? account.identity : null;
  }

  // Pin each operation to one account; a switch during a network request must
  // neither export the old local copy nor import a different account's settings.
  async function requireSameAccount(identity: string) {
    const account = await ports.cloud!.account();
    if (account.status !== 'available' && account.status !== 'no-account') {
      throw Object.assign(new Error(t('iCloud is temporarily unavailable. Local settings were kept.')),
        { code: 'ERR_CLOUDKIT_RETRYABLE' });
    }
    if (account.status !== 'available' || account.identity !== identity) {
      throw Object.assign(new Error(t('Your iCloud account changed during sync. Local settings were kept. Turn sync on to confirm the current account.')),
        { code: 'ERR_CLOUDKIT_ACCOUNT_CHANGED' });
    }
  }

  async function commitLocal(raw: string | null, snapshot: SettingsSyncSnapshot, token: number) {
    return localQueue(async () => {
      if (!active(token) || await ports.readLocal() !== raw) return false;
      const next = JSON.stringify(snapshot);
      if (next !== raw) await ports.writeLocal(next);
      return active(token);
    });
  }

  async function synchronize(token: number): Promise<AISettings | null> {
    if (!ports.cloud) return localSettings();
    const storedEnabled = await ports.readEnabled();
    if (token !== generation) return null;
    enabled = storedEnabled;
    if (!enabled) {
      if (status.state !== 'disabled') setStatus('disabled', msg('iCloud sync is off. Settings stay on this device.'));
      return localSettings();
    }
    const identity = await accountReady(token);
    if (!identity) return localSettings();

    for (let attempt = 0; attempt < 5 && active(token); attempt++) {
      try {
        const remote = await ports.cloud.load(identity);
        await requireSameAccount(identity);
        if (!active(token)) return null;
        const local = await readLocal();
        const remoteDocument = remote ? decodeSettingsSyncDocument(remote.payload, remote.updatedAt) : null;
        if (remoteDocument?.kind === 'unsupported' || remoteDocument?.kind === 'invalid') {
          // No automatic repair: corruption and a future app version must never
          // be replaced with this client's older/local view.
          parse(remote!.payload, remote!.updatedAt);
        }
        if (remoteDocument?.kind === 'deleted' && (remote!.changeTag !== recreation?.changeTag || identity !== recreation.account)) {
          await localQueue(() => ports.writeDeletion({ account: identity, changeTag: remote!.changeTag }));
          await pause(token, msg('The iCloud copy was deleted. Local settings were kept. Turn sync on to upload this device’s settings again.'));
          return local.snapshot?.settings ?? null;
        }
        const remoteSnapshot = remoteDocument?.kind === 'settings' ? remoteDocument.snapshot : null;
        let candidate = local.snapshot && remoteSnapshot
          ? mergeSettingsSyncSnapshots(local.snapshot, remoteSnapshot).snapshot
          : local.snapshot ?? remoteSnapshot;
        if (!candidate) {
          if (active(token)) setStatus('ready', msg('iCloud sync is ready. Settings will sync after the first save.'));
          return null;
        }
        if (remoteDocument?.kind === 'deleted') {
          candidate = { ...candidate, updatedAt: Math.max(now(), candidate.updatedAt, remoteDocument.updatedAt + 1) };
        }
        const sameRemote = remoteSnapshot && JSON.stringify(candidate.settings) === JSON.stringify(remoteSnapshot.settings)
          && JSON.stringify(candidate.groups) === JSON.stringify(remoteSnapshot.groups);
        let confirmed = candidate;
        if (!sameRemote) {
          if (!active(token)) return null;
          const result = await ports.cloud.save(JSON.stringify(candidate), candidate.updatedAt, remote?.changeTag ?? null, identity);
          if (!active(token)) return null;
          if (result.status === 'conflict') continue;
          confirmed = parse(result.snapshot.payload, result.snapshot.updatedAt)!;
        }
        // A second save may have completed locally during the request. Merge it
        // on the next pass instead of replacing it with the in-flight snapshot.
        await requireSameAccount(identity);
        if (!await commitLocal(local.raw, confirmed, token)) continue;
        await localQueue(() => ports.writeDeletion(null));
        recreation = null;
        if (active(token)) setStatus('synced', msg('Settings are saved locally and synced with iCloud.'), now());
        return confirmed.settings;
      } catch (error) {
        if (!active(token)) return null;
        if (!retryable(error) || attempt === 4) throw error;
        await sleep(Math.min(250 * 2 ** attempt, 2000));
      }
    }
    if (active(token)) throw new Error(t('iCloud settings are changing on another device. Local changes were kept and sync will retry.'));
    return null;
  }

  function sync() {
    const token = generation;
    return cloudQueue(async () => {
      if (token !== generation) return null;
      try { return await synchronize(token); }
      catch (error) {
        if (token === generation) {
          if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ERR_CLOUDKIT_ACCOUNT_CHANGED') {
            await pause(token, msg('Your iCloud account changed. Sync is off. Turn it on to confirm the current account.'));
          } else setStatus('error', error instanceof Error ? error.message : msg('iCloud sync failed. Local settings were kept.'));
        }
        try { return await localSettings(); } catch { return null; }
      }
    });
  }

  const invalidateUploads = () => {
    generation++;
    enabled = false;
    recreation = null;
    authorizedAccount = null;
  };

  async function applyEnabled(next: boolean) {
    const token = ++generation;
    const nextEnabled = next && Boolean(ports.cloud);
    enabled = nextEnabled;
    // Explicit consent applies only to the deletion this device actually saw.
    const receipt = nextEnabled ? await localQueue(ports.readDeletion) : null;
    if (token === generation) recreation = receipt;
    // Enabling authorizes only the account present at that action, never an
    // unknown account that might appear after a signed-out/offline interval.
    const account = nextEnabled ? await ports.cloud!.account().catch(() => null) : null;
    if (token === generation) authorizedAccount = account?.status === 'available' ? account.identity ?? null : null;
    await localQueue(() => ports.writeEnabled(nextEnabled));
    if (!next) await cloudQueue(async () => undefined);
    if (token === generation) setStatus(enabled ? 'ready' : 'disabled', enabled
      ? msg('iCloud sync is enabled and ready.') : msg('iCloud sync is off. Settings stay on this device.'));
  }

  function setEnabled(next: boolean) {
    if (!next) invalidateUploads();
    return controlQueue(() => applyEnabled(next));
  }

  async function deleteCloudNow() {
    await applyEnabled(false);
    const token = generation;
    if (!ports.cloud) throw new Error(t('iCloud deletion requires the native iOS app.'));
    return cloudQueue(async () => {
      try {
        const account = await ports.cloud!.account();
        if (account.status !== 'available' || !account.identity) throw new Error(t('Sign in to iCloud before deleting the cloud copy.'));
        const previous = await ports.readAccount();
        if (previous && previous !== account.identity) throw new Error(t('Your iCloud account changed. Confirm the current account by enabling sync before deleting its copy.'));
        for (let attempt = 0; attempt < 5; attempt++) {
          try {
            const remote = await ports.cloud!.load(account.identity);
            await requireSameAccount(account.identity);
            const updatedAt = Math.max(now(), (remote?.updatedAt ?? 0) + 1);
            // Retain no settings or credentials, only an encrypted deletion marker.
            // Keeping the record/change tag prevents stale clients recreating data.
            const marker = JSON.stringify({ version: SETTINGS_SYNC_SCHEMA_VERSION, deleted: true, updatedAt });
            const result = await ports.cloud!.save(marker, updatedAt, remote?.changeTag ?? null, account.identity);
            if (result.status === 'conflict') continue;
            await requireSameAccount(account.identity);
            await localQueue(() => ports.writeDeletion({ account: account.identity!, changeTag: result.snapshot.changeTag }));
            if (token === generation) setStatus('disabled', msg('The iCloud settings were deleted. Sync is off.'));
            return;
          } catch (error) {
            if (!retryable(error) || attempt === 4) throw error;
            await sleep(Math.min(250 * 2 ** attempt, 2000));
          }
        }
        throw new Error(t('Could not delete the iCloud copy because it kept changing. Please retry.'));
      } catch (error) {
        if (token === generation) setStatus('error', error instanceof Error ? error.message : msg('Could not delete the iCloud copy.'));
        throw error;
      }
    });
  }

  // Startup and the save button only need durable on-device storage. The
  // foreground sync can merge later, including if a fetch is already pending.
  const saveLocal = (settings: AISettings, baseline?: AISettings) => localQueue(async () => {
    const previous = parse(await ports.readLocal());
    const snapshot = createSettingsSyncSnapshot(settings, now(), previous, baseline);
    await ports.writeLocal(JSON.stringify(snapshot));
    return snapshot.settings;
  });

  return {
    loadLocal: localSettings,
    saveLocal,
    load: sync,
    sync,
    async save(settings: AISettings, baseline?: AISettings) {
      await saveLocal(settings, baseline);
      await sync();
      return await localSettings() ?? normalizeSettings(settings);
    },
    deleteLocal() {
      invalidateUploads();
      return controlQueue(async () => {
        await applyEnabled(false);
        await localQueue(ports.removeLocal);
      });
    },
    deleteCloud() {
      invalidateUploads();
      return controlQueue(deleteCloudNow);
    },
    setEnabled,
    async loadEnabled() {
      const token = generation;
      const stored = await ports.readEnabled();
      if (token === generation) enabled = stored;
      return enabled;
    },
    getEnabled: () => enabled,
    getStatus: () => status,
  };
}
