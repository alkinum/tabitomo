import { msg } from '../i18n';
import type { SettingsSyncStorePorts, SettingsCloudRecord } from '../settingsSyncStore';
import { newId } from './itinerary';
import { cloudJournal, readCloudJournal, restoreTravel, type DeletedTravel, type TravelDocument } from './cloud';
import type { TravelSession } from './session';
import { mergeReplicas, TravelCapacityConflict, validJournalId, versioned, type JournalVersions } from './versions';

export interface TravelSyncPreference {
  enabled: boolean;
  account?: string;
  // A second explicit enable is required after observing a deletion or reset.
  acknowledged?: string;
}

export interface TravelSyncPorts {
  readPreference(): Promise<TravelSyncPreference | null>;
  writePreference(value: TravelSyncPreference): Promise<void>;
  cloud: NonNullable<SettingsSyncStorePorts['cloud']> & {
    changeTag?(account: string): Promise<string | null>;
  };
  now?: () => number;
}

export interface TravelSyncStatus {
  enabled: boolean;
  state: 'off' | 'ready' | 'syncing' | 'synced' | 'local-only' | 'deleting' | 'error' | 'disable-failed';
  detail: string;
  lastSyncedAt?: number;
}

const local = msg('Trips and footprints stay on this device.');
const changed = msg('Your iCloud account changed. Travel sync is off. Turn it on to merge local trips with the current account.');
const reset = msg('The iCloud travel copy was removed or replaced. Sync is off. Turn it on again to share your local trips.');
const blocked = msg('Check local travel storage. No new data will be synced until the problem is fixed.');
const unsupported = msg('Cannot read the iCloud travel copy. Update the app or try again. The copy was left untouched.');
const pending = msg('iCloud is unavailable. Changes stay on this device for now. Try again when connected.');
const preferenceError = msg('Could not save the travel sync preference. Unlock your device and try again.');
const signIn = msg('Sign in to iCloud on this device and try again.');
// Native errors may include account identifiers or server details. Use only
// known codes to distinguish problems a network retry won't solve.
function cloudFailure(code: unknown) {
  switch (code) {
    case 'ERR_CLOUDKIT_ACCOUNT': return signIn;
    case 'ERR_CLOUDKIT_ACCESS': return msg('Check that tabitomo has access to iCloud on this device, then try again.');
    case 'ERR_CLOUDKIT_QUOTA': return msg('Not enough iCloud storage. Free up space in iCloud and sync again.');
    case 'ERR_CLOUDKIT_STAGING': return msg('Unlock your device and check its available storage before syncing again.');
    case 'ERR_CLOUDKIT_SIZE': return msg('The travel file exceeds the 32 MB sync limit. Your local trips are safe.');
    case 'ERR_CLOUDKIT_CORRUPT': return unsupported;
    default: return pending;
  }
}
type SyncState = TravelSyncStatus['state'];
class Notice extends Error {}
class Cancelled extends Error {}
class DisableFailed extends Error {}

/** Independent from model settings. Only a device-local opt-in may initiate
 * transfers. A network operation never holds up the journal's local writer. */
export class TravelSync {
  private status: TravelSyncStatus = { enabled: false, state: 'off', detail: local };
  private preference: TravelSyncPreference = { enabled: false };
  private listeners = new Set<() => void>();
  private generation = 0;
  private editing = false;
  private verified?: { token: number; revision?: JournalVersions; tag: string | null };
  private opening?: Promise<void>;
  private preferences = Promise.resolve();
  private network = Promise.resolve();
  private syncing?: { token: number; promise: Promise<boolean> };
  private now: () => number;

  constructor(private session: TravelSession, private ports: TravelSyncPorts) {
    this.now = ports.now ?? Date.now;
  }

  snapshot = () => this.status;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private show(state: SyncState, detail: string, enabled = this.preference.enabled) {
    if (!enabled) this.verified = undefined;
    this.status = { enabled, state, detail, lastSyncedAt: state === 'synced' ? this.now() : enabled ? this.status.lastSyncedAt : undefined };
    this.listeners.forEach(listener => listener());
  }

  initialize() {
    if (!this.opening) {
      const token = this.generation;
      this.opening = this.ports.readPreference().then(value => {
        if (value === null) return;
        if (typeof value.enabled !== 'boolean' || (value.enabled && !value.account)
          || (value.account !== undefined && typeof value.account !== 'string')
          || (value.acknowledged !== undefined && !validJournalId(value.acknowledged))) throw new Error();
        this.preference = value;
        if (token === 0 && token === this.generation && value.enabled) this.show('ready', msg('Ready to sync trips and footprints.'));
      }).catch(() => {
        if (token === this.generation) this.show('error', msg('Could not read the device sync preference. Travel sync is paused.'), false);
      });
    }
    return this.opening;
  }

  setEditing(editing: boolean) { this.editing = editing; }
  private check(token: number) { if (this.generation !== token) throw new Cancelled(); }
  private async remember(value: TravelSyncPreference, token: number) {
    const action = this.preferences.then(async () => {
      this.check(token);
      try { await this.ports.writePreference(value); }
      catch {
        if (!value.enabled) throw new DisableFailed();
        throw new Notice(preferenceError);
      }
      this.check(token);
      this.preference = value;
    });
    this.preferences = action.catch(() => {});
    await action;
    this.check(token);
  }

  private async account(token: number) {
    const result = await this.ports.cloud.account();
    this.check(token);
    if (result.status !== 'available' || !result.identity) {
      if (result.status === 'no-account') throw new Notice(signIn);
      if (result.status === 'restricted') throw new Notice(msg('This device restricts iCloud access.'));
      if (result.status === 'missing-module' || result.status === 'simulator') throw new Notice(msg('Travel sync needs a signed iOS app on a device.'));
      throw new Notice(pending);
    }
    return result.identity;
  }

  private async pause(token: number, message: string, acknowledged?: string) {
    this.check(token);
    this.show('off', message, false);
    await this.remember({ enabled: false, account: this.preference.account, acknowledged }, token);
    return false;
  }

  private async confirm(token: number, pinned: string) {
    if (await this.account(token) === pinned) return;
    await this.pause(token, changed);
    throw new Cancelled();
  }

  private async failure(token: number, error: unknown) {
    if (this.generation !== token || error instanceof Cancelled) return false;
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
    if (code === 'ERR_CLOUDKIT_ACCOUNT_CHANGED') {
      // The account can change during a native request, before confirm() runs.
      try { return await this.pause(token, changed); }
      catch (cause) {
        if (this.generation !== token || cause instanceof Cancelled) return false;
        error = cause;
      }
    }
    if (error instanceof DisableFailed) {
      this.show('disable-failed', msg('Sync is paused. Unlock your device and retry turning it off before closing the app. Otherwise sync may resume on restart.'), false);
      return false;
    }
    const detail = error instanceof Notice ? error.message : error instanceof TravelCapacityConflict
      ? msg('Another device added too many stops to the same day. Move a stop to another day and retry.')
      : cloudFailure(code);
    const enabled = this.status.enabled && this.preference.enabled;
    this.show(enabled && detail === pending ? 'local-only' : 'error', detail, enabled);
    return false;
  }

  /** Fence late reads immediately. Persisting "off" does not wait on CloudKit. */
  async setEnabled(enabled: boolean): Promise<boolean> {
    const token = ++this.generation;
    this.show(enabled ? 'syncing' : 'off', enabled ? msg('Checking iCloud…') : local, enabled);
    try {
      await this.initialize();
      this.check(token);
      if (!enabled) {
        await this.remember({ ...this.preference, enabled: false }, token);
        this.show('off', local);
        return true;
      }
      const account = await this.account(token);
      const acknowledged = this.preference.account === account ? this.preference.acknowledged : undefined;
      await this.remember({ enabled: true, account, acknowledged }, token);
      return await this.sync();
    } catch (error) { return this.failure(token, error); }
  }

  private enqueue(token: number, task: () => Promise<boolean>) {
    const promise = this.network.then(() => {
      this.check(token);
      return task();
    }).catch(error => this.failure(token, error));
    this.network = promise.then(() => {});
    return promise;
  }

  async sync(): Promise<boolean> {
    const token = this.generation;
    await this.initialize();
    if (token !== this.generation || !this.preference.enabled || !this.status.enabled || this.status.state === 'deleting') return false;
    if (this.syncing?.token === token) return this.syncing.promise;
    const promise = this.enqueue(token, () => this.run(token));
    this.syncing = { token, promise };
    try { return await promise; }
    finally { if (this.syncing?.promise === promise) this.syncing = undefined; }
  }

  private async load(account: string, token: number) {
    const record = await this.ports.cloud.load(account);
    this.check(token);
    await this.confirm(token, account);
    if (record === null) return { record, document: null };
    try {
      if (!record.changeTag || !Number.isFinite(record.updatedAt) || record.updatedAt < 0) throw new Error();
      return { record, document: readCloudJournal(record.payload) };
    } catch { throw new Notice(unsupported); }
  }

  private async save(account: string, token: number, document: DeletedTravel | TravelDocument, record: SettingsCloudRecord | null) {
    this.check(token);
    const payload = JSON.stringify(document);
    const result = await this.ports.cloud.save(payload, this.now(), record?.changeTag ?? null, account);
    this.check(token);
    await this.confirm(token, account);
    if (result.status === 'conflict') return false;
    if (result.status !== 'saved' || !result.snapshot.changeTag || result.snapshot.payload !== payload) throw new Notice(pending);
    return result.snapshot.changeTag;
  }

  private waiting(token: number) {
    this.check(token);
    if (this.session.snapshot().storageError) throw new Notice(blocked);
    if (!this.editing && !this.session.snapshot().job) return false;
    this.show('ready', msg('Will sync after you finish editing.'));
    return true;
  }

  private async run(token: number) {
    const account = this.preference.account;
    if (!account || this.waiting(token)) return false;
    this.show('syncing', msg('Syncing trips and footprints…'));
    await this.session.load();
    await this.session.flush();
    if (this.waiting(token)) return false;
    await this.confirm(token, account);
    const verified = this.verified;
    if (verified?.token === token && this.ports.cloud.changeTag && verified.revision === this.session.snapshot().journal.sync) {
      const tag = await this.ports.cloud.changeTag(account);
      this.check(token);
      await this.confirm(token, account);
      if (this.waiting(token)) return false;
      if (verified.tag === tag && verified.revision === this.session.snapshot().journal.sync) {
        this.show('synced', tag ? msg('Trips and footprints are up to date.') : msg('No trips or footprints to sync yet.'));
        return true;
      }
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      this.check(token);
      const { document, record } = await this.load(account, token);
      await this.session.flush();
      if (this.waiting(token)) return false;
      const expected = this.session.snapshot().journal;
      const copy = versioned(expected);
      const deleted = document && 'deleted' in document;
      const remote = document && !('deleted' in document) ? document : null;
      const epoch = document && 'deleted' in document ? document.epoch : remote?.sync.epoch;
      // Account bindings never authorize a new cloud generation by themselves.
      // The marker survives recreation in the live document's epoch.
      if (deleted || (copy.sync.epoch && copy.sync.epoch !== epoch)) {
        const marker = epoch ?? 'absent';
        if (this.preference.acknowledged !== marker) return this.pause(token, reset, marker);
      }
      if (!document && !copy.trips.length && !copy.footprints.length && !copy.sync.removed.length && !copy.sync.epoch) {
        this.verified = { token, revision: expected.sync, tag: null };
        this.show('synced', msg('No trips or footprints to sync yet.'));
        return true;
      }
      const generation = epoch ?? newId();
      const current = { ...copy, sync: { ...copy.sync, epoch: generation } };
      const merged = remote ? mergeReplicas(current, remote) : current;
      const next = cloudJournal(merged, generation);
      const restored = restoreTravel(expected, next);
      const tag = record && JSON.stringify(next) === record.payload ? record.changeTag
        : await this.save(account, token, next, record);
      if (!tag) continue;
      if (this.waiting(token)) return false;
      if (!this.session.acceptSyncedJournal(expected, restored)) continue;
      await this.session.flush();
      if (this.waiting(token)) return false;
      if (this.preference.acknowledged) await this.remember({ account, enabled: true }, token);
      const actual = this.session.snapshot().journal;
      if (actual !== expected && actual !== restored) continue;
      this.verified = { token, tag, revision: actual.sync };
      this.show('synced', msg('Trips and footprints are up to date.'));
      return true;
    }
    throw new Notice(msg('Trips changed during sync. Your local edits are safe. Try syncing again.'));
  }

  async deleteCloud(): Promise<boolean> {
    const token = ++this.generation;
    this.show('deleting', msg('Removing the iCloud travel copy…'), false);
    try {
      await this.initialize();
      this.check(token);
      await this.remember({ ...this.preference, enabled: false }, token);
      const account = await this.account(token);
      if (this.preference.account && account !== this.preference.account)
        return await this.pause(token, msg('Your iCloud account changed. Sign back in to remove that account’s travel copy.'));
      return this.enqueue(token, async () => {
        await this.confirm(token, account);
        const { record, document } = await this.load(account, token);
        const marker: DeletedTravel = document && 'deleted' in document ? document
          : { version: 1, deleted: true, epoch: newId() };
        if (marker !== document && !await this.save(account, token, marker, record))
          throw new Notice(msg('The iCloud travel copy changed on another device. Check it before trying to delete again.'));
        await this.remember({ account, enabled: false, acknowledged: marker.epoch }, token);
        this.show('off', msg('iCloud travel copy deleted. Your local trips are still here. Sync is off.'));
        return true;
      });
    } catch (error) { return this.failure(token, error); }
  }
}
