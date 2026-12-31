import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SETTINGS,
  createSettingsSyncSnapshot,
  mergeSettingsSyncSnapshots,
  normalizeSettings,
  normalizeSettingsSyncSnapshot,
} from './index';

test('settings sync migrates a legacy whole-settings snapshot', () => {
  const snapshot = normalizeSettingsSyncSnapshot({
    ...DEFAULT_SETTINGS,
    generalAI: { ...DEFAULT_SETTINGS.generalAI, endpoint: 'https://example.com/v1' },
    updatedAt: 12,
  }, 12);

  assert.ok(snapshot);
  assert.equal(snapshot.settings.generalAI.modelName, DEFAULT_SETTINGS.generalAI.modelName);
  assert.equal(snapshot.groups.generalAI.updatedAt, 12);
  assert.equal(snapshot.groups.imageOCR.updatedAt, 12);
});

test('settings sync migrates the previous mobile wrapper', () => {
  const snapshot = normalizeSettingsSyncSnapshot({
    version: 1,
    settings: {
      ...DEFAULT_SETTINGS,
      speechRecognition: { ...DEFAULT_SETTINGS.speechRecognition, localEngine: 'sensevoice' },
    },
    updatedAt: 42,
  });

  assert.ok(snapshot);
  assert.equal(snapshot.settings.speechRecognition.localEngine, 'sensevoice');
  assert.equal(snapshot.groups.speechRecognition.updatedAt, 42);
});

test('settings sync merges independent section edits', () => {
  const base = createSettingsSyncSnapshot(normalizeSettings(DEFAULT_SETTINGS), 10);
  const local = createSettingsSyncSnapshot(normalizeSettings({
    ...base.settings,
    speechRecognition: { ...base.settings.speechRecognition, localEngine: 'sensevoice' },
  }), 20, base);
  const remote = createSettingsSyncSnapshot(normalizeSettings({
    ...base.settings,
    imageOCR: { ...base.settings.imageOCR, provider: 'qwen' },
  }), 30, base);

  const merged = mergeSettingsSyncSnapshots(local, remote);
  assert.equal(merged.snapshot.settings.speechRecognition.localEngine, 'sensevoice');
  assert.equal(merged.snapshot.settings.imageOCR.provider, 'qwen');
  assert.ok(merged.localGroups.includes('speechRecognition'));
  assert.ok(merged.remoteGroups.includes('imageOCR'));
});

test('settings sync converges in both directions on an exact timestamp tie', () => {
  const base = createSettingsSyncSnapshot(normalizeSettings(DEFAULT_SETTINGS), 10);
  const local = createSettingsSyncSnapshot(normalizeSettings({
    ...base.settings,
    generalAI: { ...base.settings.generalAI, endpoint: 'https://local.example/v1' },
  }), 20, base);
  const remote = createSettingsSyncSnapshot(normalizeSettings({
    ...base.settings,
    generalAI: { ...base.settings.generalAI, endpoint: 'https://remote.example/v1' },
  }), 20, base);

  const merged = mergeSettingsSyncSnapshots(local, remote);
  assert.deepEqual(merged.snapshot, mergeSettingsSyncSnapshots(remote, local).snapshot);
  assert.deepEqual(merged.conflictedGroups, ['generalAI']);
});

test('settings sync rejects future envelopes, deletion markers and malformed version 2 groups', () => {
  const base = createSettingsSyncSnapshot(normalizeSettings(DEFAULT_SETTINGS), 10);
  assert.equal(normalizeSettingsSyncSnapshot({ ...base, version: 99 }), null);
  assert.equal(normalizeSettingsSyncSnapshot({ version: 2, deleted: true, updatedAt: 10 }), null);
  assert.equal(normalizeSettingsSyncSnapshot({ ...base, groups: {} }), null);
  assert.equal(normalizeSettingsSyncSnapshot({ ...base, updatedAt: null }), null);
  assert.equal(normalizeSettingsSyncSnapshot({}), null);
});

test('settings edits advance their clock even if the device clock moves backwards', () => {
  const base = createSettingsSyncSnapshot(normalizeSettings(DEFAULT_SETTINGS), 100);
  const next = createSettingsSyncSnapshot(normalizeSettings({ ...base.settings,
    generalAI: { ...base.settings.generalAI, modelName: 'synthetic-test-model' } }), 90, base);
  assert.equal(next.groups.generalAI.updatedAt, 101);
  assert.equal(next.groups.imageOCR.updatedAt, 100);
});

test('truncated or corrupted cloud groups cannot replace a saved profile', () => {
  const base = createSettingsSyncSnapshot(DEFAULT_SETTINGS, 10);
  for (const settings of [{ ...base.settings, generalAI: undefined },
    { ...base.settings, imageOCR: { endpoint: 3 } },
    { ...base.settings, inference: { mode: 'local', local: { apiKey: false } } }]) {
    assert.equal(normalizeSettingsSyncSnapshot({ ...base, settings }), null);
  }
});
