import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createSettingsSyncStore, type SettingsCloudRecord, type SettingsSyncStorePorts,
} from './settingsSyncStore';
import { createSettingsSyncSnapshot, type SettingsSyncSnapshot } from './settingsSync';
import { DEFAULT_SETTINGS, normalizeSettings } from './settings';

const base = () => createSettingsSyncSnapshot(normalizeSettings(DEFAULT_SETTINGS), 100);
const editSpeech = (snapshot = base()) => normalizeSettings({ ...snapshot.settings,
  speechRecognition: { ...snapshot.settings.speechRecognition, localEngine: 'sensevoice' } });
const editOCR = (snapshot = base()) => normalizeSettings({ ...snapshot.settings,
  imageOCR: { ...snapshot.settings.imageOCR, provider: 'qwen' } });
const wire = (snapshot: SettingsSyncSnapshot, tag = '1'): SettingsCloudRecord => ({
  payload: JSON.stringify(snapshot), updatedAt: snapshot.updatedAt, changeTag: tag,
});
const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
};
function server(snapshot: SettingsSyncSnapshot | null = base()) {
  return { record: snapshot ? wire(snapshot) : null as SettingsCloudRecord | null, revision: 1, conflicts: 0, writes: 0 };
}
function device(cloud = server(), initial: SettingsSyncSnapshot | null = base()) {
  let raw: string | null = initial ? JSON.stringify(initial) : null;
  let enabled = true;
  let identity = 'synthetic-account-A';
  let binding: string | null = null;
  let deletion: { account: string; changeTag: string } | null = null;
  let clock = 300;
  let networkError: Error | null = null;
  let accountStatus = 'available';
  let beforeSave: (() => Promise<void>) | undefined;
  let afterLoad: (() => Promise<void>) | undefined;
  let saves = 0;
  let loads = 0;
  const delays: number[] = [];
  const ports: SettingsSyncStorePorts = {
    readLocal: async () => raw,
    writeLocal: async value => { raw = value; },
    removeLocal: async () => { raw = null; },
    readEnabled: async () => enabled,
    writeEnabled: async value => { enabled = value; },
    readAccount: async () => binding,
    writeAccount: async value => { binding = value; },
    readDeletion: async () => deletion,
    writeDeletion: async value => { deletion = value; },
    now: () => clock++,
    sleep: async ms => { delays.push(ms); },
    cloud: {
      account: async () => ({ status: accountStatus, identity }),
      load: async () => {
        loads++; if (networkError) throw networkError;
        const result = structuredClone(cloud.record);
        await afterLoad?.();
        return result;
      },
      save: async (payload, updatedAt, expectedTag, expectedAccount) => {
        saves++;
        await beforeSave?.();
        if (identity !== expectedAccount) {
          throw Object.assign(new Error('Your iCloud account changed during sync.'), { code: 'ERR_CLOUDKIT_ACCOUNT_CHANGED' });
        }
        if (networkError) throw networkError;
        if (cloud.conflicts-- > 0 || (cloud.record?.changeTag ?? null) !== expectedTag) {
          return { status: 'conflict', snapshot: structuredClone(cloud.record) };
        }
        cloud.record = { payload, updatedAt, changeTag: String(++cloud.revision) };
        cloud.writes++;
        return { status: 'saved', snapshot: structuredClone(cloud.record) };
      },
    },
  };
  return {
    store: createSettingsSyncStore(ports), cloud, delays,
    restart: () => createSettingsSyncStore(ports),
    local: () => raw === null ? null : JSON.parse(raw),
    cloudValue: () => cloud.record ? JSON.parse(cloud.record.payload) : null,
    raw: () => raw,
    replaceLocal: (value: string) => { raw = value; },
    setOffline: (value: boolean) => { networkError = value ? new Error('Synthetic offline') : null; },
    setTransientError: () => { networkError = Object.assign(new Error('Synthetic temporary failure'), { code: 'ERR_CLOUDKIT_RETRYABLE' }); },
    setAccount: (value: string) => { identity = value; },
    setAccountStatus: (value: string) => { accountStatus = value; },
    gateSave: (callback?: () => Promise<void>) => { beforeSave = callback; },
    gateLoad: (callback?: () => Promise<void>) => { afterLoad = callback; },
    saves: () => saves, loads: () => loads,
  };
}

test('sync saves one device and merges independent edits before a later write', async () => {
  const remote = createSettingsSyncSnapshot(editOCR(), 200, base());
  const d = device(server(remote));
  const saved = await d.store.save(editSpeech());
  assert.equal(saved.imageOCR.provider, 'qwen');
  assert.equal(saved.speechRecognition.localEngine, 'sensevoice');
  assert.deepEqual(d.cloudValue().settings, saved);
  assert.deepEqual(d.local().settings, saved);
  assert.equal(d.store.getStatus().state, 'synced');
});

test('optimistic conflict refetches and merges a second device without dropping either edit', async () => {
  const cloud = server();
  const a = device(cloud), b = device(cloud);
  const started = deferred(), finish = deferred();
  let first = true;
  a.gateSave(async () => { if (first) { first = false; started.resolve(); await finish.promise; } });
  const savingA = a.store.save(editSpeech());
  await started.promise;
  await b.store.save(editOCR());
  finish.resolve();
  await savingA;
  await b.store.sync();
  assert.equal(a.saves(), 2);
  assert.equal(a.cloudValue().settings.imageOCR.provider, 'qwen');
  assert.equal(a.cloudValue().settings.speechRecognition.localEngine, 'sensevoice');
  assert.deepEqual(a.local(), b.local());
});

test('a local save persists while an earlier cloud request is pending', async () => {
  const d = device();
  const started = deferred(), finish = deferred();
  let first = true;
  d.gateSave(async () => { if (first) { first = false; started.resolve(); await finish.promise; } });
  const firstSave = d.store.save(editSpeech());
  await started.promise;
  const secondSave = d.store.save(editOCR(createSettingsSyncSnapshot(editSpeech(), 300)));
  // Flush local microtasks only, without completing the pending network request.
  for (let i = 0; i < 20 && d.local().settings.imageOCR.provider !== 'qwen'; i++) await Promise.resolve();
  assert.equal(d.local().settings.imageOCR.provider, 'qwen');
  finish.resolve();
  await Promise.all([firstSave, secondSave]);
  assert.equal(d.cloudValue().settings.imageOCR.provider, 'qwen');
  assert.equal(d.cloudValue().settings.speechRecognition.localEngine, 'sensevoice');
});

test('deletion drains an old save and writes a credential-free marker last', async () => {
  const d = device();
  const started = deferred(), finish = deferred();
  let first = true;
  d.gateSave(async () => { if (first) { first = false; started.resolve(); await finish.promise; } });
  const saving = d.store.save(editSpeech());
  await started.promise;
  const deleting = d.store.deleteCloud();
  assert.equal(d.store.getEnabled(), false);
  finish.resolve();
  await Promise.all([saving, deleting]);
  const marker = d.cloudValue();
  assert.deepEqual(Object.keys(marker).sort(), ['deleted', 'updatedAt', 'version']);
  assert.equal(marker.deleted, true);
  assert.equal(d.store.getStatus().state, 'disabled');
  assert.equal(d.local().settings.speechRecognition.localEngine, 'sensevoice');
});

test('another device cannot resurrect deleted settings until sync is explicitly re-enabled', async () => {
  const cloud = server();
  const a = device(cloud), b = device(cloud);
  b.setOffline(true);
  await b.store.save(editSpeech());
  await a.store.deleteCloud();
  b.setOffline(false);
  await b.store.sync();
  assert.equal(b.cloudValue().deleted, true);
  assert.equal(b.store.getEnabled(), false);
  assert.equal(b.local().settings.speechRecognition.localEngine, 'sensevoice');
  await b.store.setEnabled(true);
  await b.store.sync();
  assert.equal(b.cloudValue().settings.speechRecognition.localEngine, 'sensevoice');
  assert.equal(b.store.getStatus().state, 'synced');
});

test('offline errors retain local changes and a later sync recovers', async () => {
  const d = device();
  d.setOffline(true);
  await d.store.save(editSpeech());
  assert.equal(d.local().settings.speechRecognition.localEngine, 'sensevoice');
  assert.equal(d.store.getStatus().state, 'error');
  d.setOffline(false);
  await d.store.sync();
  assert.equal(d.cloudValue().settings.speechRecognition.localEngine, 'sensevoice');
  assert.equal(d.store.getStatus().state, 'synced');
});

test('transient retries are bounded and do not discard the local write', async () => {
  const d = device();
  d.setTransientError();
  await d.store.save(editSpeech());
  assert.equal(d.loads(), 5);
  assert.deepEqual(d.delays, [250, 500, 1000, 2000]);
  assert.equal(d.store.getStatus().state, 'error');
  assert.equal(d.local().settings.speechRecognition.localEngine, 'sensevoice');
});

test('repeated write conflicts stop without claiming success and can recover later', async () => {
  const d = device();
  d.cloud.conflicts = 10;
  await d.store.save(editSpeech());
  assert.equal(d.saves(), 5);
  assert.equal(d.store.getStatus().state, 'error');
  d.cloud.conflicts = 0;
  await d.store.sync();
  assert.equal(d.store.getStatus().state, 'synced');
});

test('future or invalid remote payloads are preserved verbatim with no repair upload', async () => {
  for (const payload of [JSON.stringify({ ...base(), version: 99 }), '{broken', '{}']) {
    const d = device();
    d.cloud.record!.payload = payload;
    await d.store.load();
    await d.store.save(editSpeech());
    assert.equal(d.cloud.record!.payload, payload);
    assert.equal(d.saves(), 0);
    assert.equal(d.store.getStatus().state, 'error');
  }
});

test('future local envelopes block saves without overwriting the original', async () => {
  const d = device();
  const payload = JSON.stringify({ ...base(), version: 99 });
  d.replaceLocal(payload);
  await assert.rejects(d.store.save(editSpeech()), /newer version/);
  assert.equal(d.raw(), payload);
  assert.equal(d.saves(), 0);
});

test('account changes pause before accessing another account database', async () => {
  const d = device();
  await d.store.sync();
  const reads = d.loads();
  d.setAccount('synthetic-account-B');
  await d.store.save(editSpeech());
  assert.equal(d.loads(), reads);
  assert.equal(d.store.getStatus().state, 'disabled');
  assert.equal(d.store.getEnabled(), false);
});

test('signed-out and opted-out saves stay local', async () => {
  const d = device();
  d.setAccountStatus('no-account');
  await d.store.save(editSpeech());
  assert.equal(d.store.getStatus().state, 'local-only');
  assert.equal(d.loads(), 0);
  await d.store.setEnabled(false);
  await d.store.save(editOCR());
  assert.equal(d.store.getStatus().state, 'disabled');
  assert.equal(d.saves(), 0);
});

test('a stale form only applies edited groups after background synchronization', async () => {
  const d = device(server(createSettingsSyncSnapshot(editOCR(), 200, base())));
  const baseline = base().settings;
  await d.store.sync();
  const saved = await d.store.save(editSpeech(), baseline);
  assert.equal(saved.imageOCR.provider, 'qwen');
  assert.equal(saved.speechRecognition.localEngine, 'sensevoice');
});

test('local deletion cannot be undone by a late remote load', async () => {
  const d = device();
  await d.store.deleteLocal();
  await d.store.sync();
  assert.equal(d.local(), null);
  assert.equal(d.store.getEnabled(), false);
});

test('failed cloud deletion reports failure and leaves synchronization off', async () => {
  const d = device();
  d.setOffline(true);
  await assert.rejects(d.store.deleteCloud(), /offline/);
  assert.equal(d.store.getEnabled(), false);
  assert.equal(d.store.getStatus().state, 'error');
  assert.equal(d.cloudValue().version, 2);
  assert.equal(d.cloudValue().deleted, undefined);
});

test('explicit re-enable waits for deletion instead of racing its state or write', async () => {
  const d = device();
  const started = deferred(), finish = deferred();
  d.gateSave(async () => { started.resolve(); await finish.promise; });
  const deleting = d.store.deleteCloud();
  await started.promise;
  const enabling = d.store.setEnabled(true);
  assert.equal(d.store.getEnabled(), false);
  finish.resolve();
  await Promise.all([deleting, enabling]);
  assert.equal(d.cloudValue().deleted, true);
  assert.equal(d.store.getEnabled(), true);
  assert.equal(d.store.getStatus().state, 'ready');
  await d.store.sync();
  assert.equal(d.cloudValue().deleted, undefined);
  assert.equal(d.store.getStatus().state, 'synced');
});


test('account switching during a load cannot upload the previous account local copy', async () => {
  const d = device();
  d.gateLoad(async () => { d.setAccount('synthetic-account-B'); });
  await d.store.save(editSpeech());
  assert.equal(d.saves(), 0);
  assert.equal(d.store.getEnabled(), false);
  assert.equal(d.local().settings.speechRecognition.localEngine, 'sensevoice');
});

test('account switching during deletion cannot delete the new account copy', async () => {
  const d = device();
  d.gateLoad(async () => { d.setAccount('synthetic-account-B'); });
  await assert.rejects(d.store.deleteCloud(), /account changed/i);
  assert.equal(d.saves(), 0);
  assert.equal(d.cloudValue().deleted, undefined);
});

test('enabling sync does not authorize a deletion that has never been observed', async () => {
  const cloud = server();
  const a = device(cloud), b = device(cloud);
  await b.store.setEnabled(true);
  await a.store.deleteCloud();
  await b.store.sync();
  assert.equal(b.cloudValue().deleted, true);
  assert.equal(b.store.getEnabled(), false);
});

test('a later deletion during an authorized recreation must still pause the stale writer', async () => {
  const cloud = server();
  const a = device(cloud), b = device(cloud);
  await a.store.deleteCloud();
  await b.store.sync();
  await b.store.setEnabled(true);
  let first = true;
  b.gateSave(async () => { if (first) { first = false; await a.store.deleteCloud(); } });
  await b.store.sync();
  assert.equal(b.cloudValue().deleted, true);
  assert.equal(b.store.getEnabled(), false);
});


test('explicit recreation consent survives restart but stays bound to the observed deletion', async () => {
  const cloud = server();
  const a = device(cloud), b = device(cloud);
  await a.store.deleteCloud();
  await b.store.sync();
  const restarted = b.restart();
  await restarted.setEnabled(true);
  await restarted.sync();
  assert.equal(b.cloudValue().deleted, undefined);
  assert.equal(restarted.getStatus().state, 'synced');
});


test('the native account fence rejects a switch after the last JS check', async () => {
  const d = device();
  d.gateSave(async () => { d.setAccount('synthetic-account-B'); });
  await d.store.save(editSpeech());
  assert.equal(d.cloud.writes, 0);
  assert.equal(d.store.getEnabled(), false);
  assert.equal(d.local().settings.speechRecognition.localEngine, 'sensevoice');
});

test('temporary account unavailability during a request retries without disabling sync', async () => {
  const d = device();
  let first = true;
  d.gateLoad(async () => {
    d.setAccountStatus(first ? 'temporarily-unavailable' : 'available');
    first = false;
  });
  await d.store.save(editSpeech());
  assert.equal(d.store.getEnabled(), true);
  assert.equal(d.store.getStatus().state, 'synced');
  assert.deepEqual(d.delays, [250]);
});


test('enabling while signed out does not consent to a different account signed in later', async () => {
  const d = device();
  await d.store.sync();
  await d.store.setEnabled(false);
  d.setAccountStatus('no-account');
  await d.store.setEnabled(true);
  await d.store.sync();
  const reads = d.loads();
  d.setAccount('synthetic-account-B');
  d.setAccountStatus('available');
  await d.store.save(editSpeech());
  assert.equal(d.loads(), reads);
  assert.equal(d.store.getEnabled(), false);
  await d.store.setEnabled(true);
  await d.store.sync();
  assert.equal(d.store.getStatus().state, 'synced');
});

test('startup and device writes stay available during a pending iCloud fetch', async () => {
  const d = device(server(createSettingsSyncSnapshot(editOCR(), 200, base())));
  const started = deferred(), finish = deferred();
  d.gateLoad(async () => { started.resolve(); await finish.promise; });
  const sync = d.store.sync();
  await started.promise;
  try {
    const timeout = new Promise<null>(resolve => setImmediate(() => resolve(null)));
    const profile = await Promise.race([d.store.loadLocal(), timeout]);
    assert.ok(profile);
    assert.equal(profile.speechRecognition.localEngine, base().settings.speechRecognition.localEngine);
    const saved = await Promise.race([d.store.saveLocal(editSpeech(), profile), timeout]);
    assert.equal(saved?.speechRecognition.localEngine, 'sensevoice');
    assert.equal(d.loads(), 1);
    assert.equal(d.saves(), 0);
  } finally {
    finish.resolve();
  }
  const result = await sync;
  assert.equal(result?.imageOCR.provider, 'qwen');
  assert.equal(result?.speechRecognition.localEngine, 'sensevoice');
  assert.deepEqual(d.cloudValue().settings, result);
});

test('a first offline edit does not erase untouched groups on an existing account', async () => {
  const d = device(server(createSettingsSyncSnapshot(editOCR(), 200, base())), null);
  d.setOffline(true);
  await d.store.save(editSpeech(), base().settings);
  d.setOffline(false);
  const merged = await d.store.sync();
  assert.equal(merged?.imageOCR.provider, 'qwen');
  assert.equal(merged?.speechRecognition.localEngine, 'sensevoice');
  assert.deepEqual(d.cloudValue().settings, merged);
});
