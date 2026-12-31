import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decryptConfig as webDecrypt, encryptConfig as webEncrypt, generateConfigQRCode } from '../../../src/utils/config/export';
import {
  DASHSCOPE_ENDPOINT,
  CONFIG_QR_MAX_BYTES,
  parseConfigDocument,
  DEFAULT_SETTINGS,
  exportConfigPayload,
  importConfigPayload,
  normalizeEncryptedConfigPayload,
  normalizeSettings,
  wrapConfigForExport,
  type AISettings,
} from './index';

test('normalizeSettings migrates legacy speech provider and invalid enum values', () => {
  const normalized = normalizeSettings({
    generalAI: {
      apiKey: 'general-key',
      endpoint: 'https://example.com/v1',
      modelName: 'gpt-4o-mini',
      apiFormat: 'bad-format',
    },
    speechRecognition: {
      provider: 'local-whisper',
      localEngine: 'bad-engine',
      vadMode: 'bad-vad',
      senseVoiceLanguage: 'bad-language',
      whisperTask: 'bad-task',
    },
    imageOCR: {
      provider: 'bad-provider',
      localModel: 'ppocr-v5-mobile',
      apiKey: 'ocr-key',
      endpoint: 'https://ocr.example.com/v1',
    },
  } as unknown as Partial<AISettings>);

  assert.equal(normalized.generalAI.apiFormat, 'openai-chat');
  assert.equal(normalized.speechRecognition.provider, 'local');
  assert.equal(normalized.speechRecognition.localEngine, DEFAULT_SETTINGS.speechRecognition.localEngine);
  assert.equal(normalized.speechRecognition.vadMode, DEFAULT_SETTINGS.speechRecognition.vadMode);
  assert.equal(normalized.speechRecognition.senseVoiceLanguage, DEFAULT_SETTINGS.speechRecognition.senseVoiceLanguage);
  assert.equal(normalized.speechRecognition.whisperTask, DEFAULT_SETTINGS.speechRecognition.whisperTask);
  assert.equal(normalized.imageOCR.provider, DEFAULT_SETTINGS.imageOCR.provider);
  assert.equal(normalized.imageOCR.endpoint, 'https://ocr.example.com/v1');
  assert.equal(normalized.imageOCR.localModel, 'ppocr-v6-small');
});

test('normalizeSettings selects plain output for Hy-MT2 translation providers', () => {
  const translationOverride = normalizeSettings({
    provider: 'custom',
    endpoint: 'https://openrouter.ai/api/v1',
    modelName: 'tencent/hy-mt2-7b',
    apiKey: 'translation-key',
  });

  const generalAI = normalizeSettings({
    generalAI: {
      apiKey: 'general-key',
      endpoint: 'https://openrouter.ai/api/v1',
      modelName: 'Tencent/hy-mt2-7b',
      apiFormat: 'openai-chat',
    },
  });

  const explicitStructured = normalizeSettings({
    provider: 'custom',
    endpoint: 'https://openrouter.ai/api/v1',
    modelName: 'tencent/hy-mt2-7b',
    apiKey: 'translation-key',
    translation: {
      outputMode: 'structured',
    },
  });

  assert.equal(translationOverride.translation.outputMode, 'plain');
  assert.equal(generalAI.translation.outputMode, 'plain');
  assert.equal(explicitStructured.translation.outputMode, 'structured');
});

test('wrapConfigForExport emits normalized versioned payloads', () => {
  const wrapped = wrapConfigForExport(normalizeSettings({
    speechRecognition: {
      provider: 'local-whisper',
    },
    imageOCR: {
      provider: 'bad-provider',
      apiKey: '',
      endpoint: DASHSCOPE_ENDPOINT,
    },
  } as unknown as Partial<AISettings>));

  assert.equal(wrapped.version, 1);
  assert.equal(wrapped.config._version, 1);
  assert.equal(wrapped.config.speechRecognition.provider, 'local');
  assert.equal(wrapped.config.imageOCR.provider, 'local-ppocr');
  assert.equal(wrapped.config.imageOCR.localModel, 'ppocr-v6-small');
  assert.match(wrapped.exportedAt, /^\d{4}-\d{2}-\d{2}T/);
});

test('encrypted config payload round trips with normalization', async () => {
  const source = normalizeSettings({
    generalAI: {
      apiKey: 'general-key',
      endpoint: 'https://example.com/v1',
      modelName: 'gpt-4o-mini',
      apiFormat: 'openai-responses',
    },
    speechRecognition: {
      provider: 'local-whisper',
      localModelPath: 'https://example.com/models/sherpa',
    },
    imageOCR: {
      provider: 'bad-provider',
      apiKey: 'ocr-key',
      endpoint: 'https://ocr.example.com/v1',
    },
    vlm: {
      useGeneralAI: false,
      useCustom: true,
      apiKey: 'vlm-key',
      endpoint: 'https://vlm.example.com/v1',
      modelName: 'gpt-4o',
      enableThinking: true,
    },
  } as unknown as Partial<AISettings>);

  const password = 'round-trip-password';
  const payload = await exportConfigPayload(source, password);
  const imported = await importConfigPayload(`tabitomo-config:${payload}`, password);

  assert.equal(normalizeEncryptedConfigPayload(` tabitomo-config:${payload} `), payload);
  assert.equal(imported.generalAI.apiFormat, 'openai-responses');
  assert.equal(imported.generalAI.apiKey, 'general-key');
  assert.equal(imported.speechRecognition.provider, 'local');
  assert.equal(imported.speechRecognition.localModelPath, 'https://example.com/models/sherpa');
  assert.equal(imported.imageOCR.provider, 'local-ppocr');
  assert.equal(imported.imageOCR.endpoint, 'https://ocr.example.com/v1');
  assert.equal(imported.vlm.useCustom, true);
  assert.equal(imported.vlm.enableThinking, true);
});

test('encrypted config import rejects bad passwords', async () => {
  const payload = await exportConfigPayload(normalizeSettings(DEFAULT_SETTINGS), 'correct-password');

  await assert.rejects(
    () => importConfigPayload(payload, 'wrong-password'),
    /Invalid password or corrupted config/
  );
});

test('local settings recover valid fields and ignore malformed values and unknown keys', () => {
  const normalized = normalizeSettings({
    generalAI: { modelName: 3, endpoint: ['wrong'], apiKey: 42, extra: 'discard' },
    translation: { outputMode: 'unsupported' }, apiKey: { wrong: true },
    speechRecognition: { provider: 'local', localModelPath: false, enableRealtimeTranscription: 'false' },
    imageOCR: { provider: 'qwen', modelName: 99 }, vlm: { useCustom: 'true', modelName: 42 },
    inference: { mode: 'local', local: { modelName: 'Hy-MT3-4B' } }, unused: 'discard',
  } as unknown as AISettings);
  assert.deepEqual(normalized.generalAI, DEFAULT_SETTINGS.generalAI);
  assert.equal(normalized.apiKey, '');
  assert.equal(normalized.speechRecognition.provider, 'local');
  assert.equal(normalized.speechRecognition.localModelPath, '');
  assert.equal(normalized.speechRecognition.enableRealtimeTranscription, true);
  assert.equal(normalized.imageOCR.modelName, 'qwen3.5-ocr');
  assert.equal(normalized.vlm.useCustom, false);
  assert.equal('unused' in normalized, false);
  assert.equal(parseConfigDocument({ inference: { mode: 'local', local: { modelName: 'Hy-MT3-4B' } } }).translation.outputMode, 'plain');
});

test('import uses the same legacy migration and rejects malformed / newer documents on either client', async () => {
  const legacy = { generalAI: { apiFormat: 'anthropic', modelName: 'demo' }, speechRecognition: { provider: 'local-whisper' } };
  const migrated = parseConfigDocument(legacy);
  assert.equal(migrated.speechRecognition.provider, 'local');
  assert.equal(migrated.generalAI.apiFormat, 'anthropic');
  for (const value of [null, 42, [], {}, { what: 'unknown' }, { version: 1 }, { _version: 2, ...legacy },
    { version: 2, config: legacy }, { version: 1, config: { ...legacy, _version: 0 } },
    { inference: { mode: 'other' } }, { generalAI: [] }, { generalAI: { apiKey: null } }]) {
    assert.throws(() => parseConfigDocument(value), /settings/i);
  }
  const password = 'test-import';
  const encrypted = await webEncrypt({ ...DEFAULT_SETTINGS, speechRecognition: { provider: 'local', localModelPath: 5 } } as unknown as AISettings, password);
  await assert.rejects(webDecrypt(encrypted, password), /Invalid settings/);
  await assert.rejects(importConfigPayload(encrypted, password), /Invalid settings/);
  const payload = await exportConfigPayload(migrated, password);
  assert.deepEqual(await webDecrypt('tabitomo-config:' + payload, password), migrated);
});

test('oversized level M configuration stays exportable as a file without a QR overflow', async () => {
  const profile = { ...DEFAULT_SETTINGS, apiKey: 'k'.repeat(1200) };
  const payload = await exportConfigPayload(profile, 'test');
  assert.equal(CONFIG_QR_MAX_BYTES, 2331);
  assert.ok(payload.length > CONFIG_QR_MAX_BYTES);
  assert.equal((await importConfigPayload(payload, 'test')).apiKey, profile.apiKey);
  await assert.rejects(generateConfigQRCode(profile, 'test'), /too large for QR/);
});

test('both exporters reject blank passwords without stripping significant whitespace', async () => {
  for (const encrypt of [webEncrypt, exportConfigPayload]) {
    await assert.rejects(encrypt(DEFAULT_SETTINGS, '  \t'), /password/i);
  }
  const password = ' two words ';
  const payload = await webEncrypt(DEFAULT_SETTINGS, password);
  assert.deepEqual(await importConfigPayload(payload, password), normalizeSettings(DEFAULT_SETTINGS));
  await assert.rejects(importConfigPayload(payload, password.trim()), /password/i);
});
