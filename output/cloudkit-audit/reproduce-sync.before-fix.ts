// Read-only audit of the real TypeScript storage implementation. Native CloudKit
// and Keychain are simulated; no Apple database or device settings are touched.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as core from '../../packages/tabitomo-core/src/index.ts';

const source = readFileSync(new URL('../../apps/mobile/src/storage.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const key = 'tabitomo.mobile.settings.v1';
const preferenceKey = 'tabitomo.mobile.icloud-sync-enabled.v1';
const clone = <T>(value: T): T => structuredClone(value);
type Snapshot = core.SettingsSyncSnapshot;
type Wire = { payload: string; updatedAt: number };
const wire = (snapshot: Snapshot): Wire => ({ payload: JSON.stringify(snapshot), updatedAt: snapshot.updatedAt });

function harness(local: Snapshot, remote: Snapshot | null, now: number) {
  const store = new Map([[key, JSON.stringify(local)]]);
  let cloud = remote ? wire(remote) : null;
  let writes = 0;
  let writeHook: ((payload: string, updatedAt: number) => Promise<Wire>) | undefined;
  const native = {
    isNativeCloudKitModuleAvailable: () => true,
    getCloudKitAccountStatusAsync: async () => 'available',
    loadCloudKitSettingsAsync: async () => clone(cloud),
    // This is the current Swift module's fetch/whole-record timestamp policy.
    saveCloudKitSettingsAsync: async (payload: string, updatedAt: number) => {
      writes++;
      if (writeHook) return writeHook(payload, updatedAt);
      if (cloud && cloud.updatedAt > updatedAt) return clone(cloud);
      cloud = { payload, updatedAt };
      return clone(cloud);
    },
    deleteCloudKitSettingsAsync: async () => { cloud = null; return true; },
  };
  const exports: Record<string, any> = {};
  const dependencies: Record<string, unknown> = {
    '@tabitomo/core': core,
    '@tabitomo/native-cloudkit': native,
    'react-native': { Platform: { OS: 'ios' } },
    'expo-file-system': { File: class {}, Paths: {} },
    'expo-secure-store': {
      WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only',
      getItemAsync: async (name: string) => store.get(name) ?? null,
      setItemAsync: async (name: string, value: string) => { store.set(name, value); },
      deleteItemAsync: async (name: string) => { store.delete(name); },
    },
  };
  runInNewContext(compiled, {
    exports, Date: class extends Date { static now() { return now; } },
    require(name: string) {
      if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
      return dependencies[name];
    },
  }, { filename: 'apps/mobile/src/storage.ts' });
  return {
    api: exports, store,
    getCloud: () => cloud && JSON.parse(cloud.payload) as Snapshot,
    setCloud: (value: Wire) => { cloud = value; },
    getWrites: () => writes,
    onWrite: (hook: typeof writeHook) => { writeHook = hook; },
  };
}

const base = core.createSettingsSyncSnapshot(core.normalizeSettings(core.DEFAULT_SETTINGS), 100);
const localEdit = core.normalizeSettings({
  ...base.settings,
  speechRecognition: { ...base.settings.speechRecognition, localEngine: 'sensevoice' },
});
const remoteEdit = core.createSettingsSyncSnapshot(core.normalizeSettings({
  ...base.settings,
  imageOCR: { ...base.settings.imageOCR, provider: 'qwen' },
}), 200, base);
const results: { scenario: string; passed: boolean; detail?: string }[] = [];
async function check(scenario: string, run: () => Promise<void> | void) {
  try { await run(); results.push({ scenario, passed: true }); }
  catch (error) { results.push({ scenario, passed: false, detail: (error instanceof Error ? error.message : String(error)).split('\n')[0] }); }
}

await check('A single-device save persists locally and in the simulated cloud', async () => {
  const h = harness(base, base, 300);
  await h.api.saveMobileSettings(localEdit);
  assert.equal(h.getCloud()?.settings.speechRecognition.localEngine, 'sensevoice');
  assert.equal(h.api.getMobileSettingsSyncStatus().state, 'synced');
});

await check('Startup merges independent settings sections already present in both copies', async () => {
  const local = core.createSettingsSyncSnapshot(localEdit, 300, base);
  const h = harness(local, remoteEdit, 400);
  const settings = await h.api.loadMobileSettings();
  assert.equal(settings.imageOCR.provider, 'qwen');
  assert.equal(settings.speechRecognition.localEngine, 'sensevoice');
});

await check('An offline save retains the local settings and reports the sync error', async () => {
  const h = harness(base, base, 300);
  h.onWrite(async () => { throw new Error('Synthetic offline error'); });
  await h.api.saveMobileSettings(localEdit);
  assert.equal(JSON.parse(h.store.get(key)!).settings.speechRecognition.localEngine, 'sensevoice');
  assert.equal(h.api.getMobileSettingsSyncStatus().state, 'error');
});

await check('Sync opt-out prevents new cloud saves', async () => {
  const h = harness(base, base, 300);
  await h.api.setMobileSettingsSyncEnabled(false);
  await h.api.saveMobileSettings(localEdit);
  assert.equal(h.getWrites(), 0);
  assert.equal(h.api.getMobileSettingsSyncStatus().state, 'disabled');
});

await check('A later save preserves independent changes from another device', async () => {
  const h = harness(base, remoteEdit, 300);
  await h.api.saveMobileSettings(localEdit);
  assert.equal(h.getCloud()?.settings.imageOCR.provider, 'qwen', 'The other device OCR change was overwritten');
  assert.equal(h.getCloud()?.settings.speechRecognition.localEngine, 'sensevoice');
});

await check('Cloud deletion remains effective when a prior save is in flight', async () => {
  const h = harness(base, base, 300);
  let signalStarted!: () => void;
  let finishWrite!: () => void;
  const started = new Promise<void>(resolve => { signalStarted = resolve; });
  const gate = new Promise<void>(resolve => { finishWrite = resolve; });
  h.onWrite(async (payload, updatedAt) => {
    signalStarted();
    await gate;
    const saved = { payload, updatedAt };
    h.setCloud(saved);
    return saved;
  });
  const saving = h.api.saveMobileSettings(localEdit);
  await started;
  await h.api.deleteSavedCloudSettings();
  assert.equal(h.store.get(preferenceKey), 'false');
  finishWrite();
  await saving;
  assert.equal(h.getCloud(), null, 'An in-flight save recreated the deleted cloud copy');
});

await check('A native optimistic-lock conflict is retried before reporting synced', async () => {
  const h = harness(base, base, 300);
  h.onWrite(async (payload, updatedAt) => {
    if (h.getWrites() === 1) throw new Error('CKError.serverRecordChanged');
    const saved = { payload, updatedAt };
    h.setCloud(saved);
    return saved;
  });
  await h.api.saveMobileSettings(localEdit);
  assert.equal(h.api.getMobileSettingsSyncStatus().state, 'synced', 'No retry was made for serverRecordChanged');
  assert.ok(h.getWrites() > 1);
});

await check('An unsupported future settings envelope is not silently downgraded', () => {
  const future = { ...clone(base), version: 99, futureSetting: 'synthetic-future-value' };
  assert.equal(core.normalizeSettingsSyncSnapshot(future), null, 'A version 99 envelope was rewritten as version 2');
});

// Omit assertion actual/expected values: a real settings payload must never be logged.
const report = { evidence: 'actual TypeScript storage + simulated native I/O; not a live CloudKit/device test', results };
writeFileSync(new URL('./reproduction-results.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
for (const result of results) console.log(`${result.passed ? 'PASS' : 'FAIL'}: ${result.scenario}`);
process.exitCode = results.some(result => !result.passed) ? 1 : 0;
