import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { privateProviderFetch, setProviderPolicy, providerOrigin } from './privacy';
import { generateProviderText } from './provider';
import { performOCR } from './image';
import { transcribeAudioFile } from './speech';
import { fetchAvailableModels } from './connections';
import { DEFAULT_SETTINGS, DASHSCOPE_OCR_ENDPOINT, normalizeSettings } from './settings';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; setProviderPolicy(); });

test('configured services work without confirmation, redirects or ambient cookies', async () => {
  let sent = 0;
  globalThis.fetch = async (_, init) => {
    sent++;
    assert.equal(init?.redirect, 'error');
    assert.equal(init?.credentials, 'omit');
    return new Response('ok');
  };
  await privateProviderFetch('travel', 'https://ai.example/v1');
  await privateProviderFetch('search', 'https://api.deepseek.com/v1/tools/search');
  assert.equal(sent, 2);
});

test('declining blocks every shared provider transport, including catalog discovery', async () => {
  let sent = 0;
  globalThis.fetch = async () => { sent++; return new Response(''); };
  setProviderPolicy(async () => false);
  const settings = normalizeSettings({ generalAI: { ...DEFAULT_SETTINGS.generalAI, endpoint: 'https://private.example/v1', apiKey: 'secret', modelName: 'model' }, speechRecognition: { provider: 'openai-compatible', endpoint: 'https://private.example/v1', apiKey: 'secret', modelName: 'speech' }, imageOCR: { ...DEFAULT_SETTINGS.imageOCR, provider: 'jina', useGeneralAI: false, apiKey: 'secret' } });
  for (const apiFormat of ['openai-chat', 'openai-responses', 'anthropic'] as const) {
    await assert.rejects(generateProviderText({ ...settings.generalAI, apiFormat }, [{ role: 'user', content: 'private' }]), /declined/);
  }
  await assert.rejects(performOCR('data:image/png;base64,AAAA', settings), /declined/);
  await assert.rejects(performOCR('data:image/png;base64,AAAA', normalizeSettings({ ...settings, imageOCR: { ...settings.imageOCR, provider: 'qwen', endpoint: DASHSCOPE_OCR_ENDPOINT } })), /declined/);
  await assert.rejects(transcribeAudioFile(new Blob(['private']), settings), /declined/);
  await assert.rejects(fetchAvailableModels(settings.generalAI), /declined/);
  assert.equal(sent, 0);
});

test('invalid endpoints and cancelled requests never reach the transport', async () => {
  let sent = false;
  globalThis.fetch = async () => { sent = true; return new Response(''); };
  for (const endpoint of ['http://public.example', 'file:///tmp/input', 'https://user:pass@custom.example']) {
    await assert.rejects(privateProviderFetch('text', endpoint));
  }
  assert.equal(providerOrigin('https://custom.example/private?key=redacted'), 'https://custom.example');
  assert.equal(providerOrigin('http://192.168.1.10:1234/v1'), 'http://192.168.1.10:1234');
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(privateProviderFetch('audio', 'https://one.example', { signal: controller.signal }), { name: 'AbortError' });
  assert.equal(sent, false);
});
