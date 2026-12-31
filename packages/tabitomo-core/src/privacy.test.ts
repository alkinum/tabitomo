import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { privateProviderFetch, requestSharingConsent, revokeSharingConsent, setSharingConsentHandler, sharingRequest } from './privacy';
import { generateProviderText } from './provider';
import { performOCR } from './image';
import { transcribeAudioFile } from './speech';
import { fetchAvailableModels } from './connections';
import { DEFAULT_SETTINGS, DASHSCOPE_OCR_ENDPOINT, normalizeSettings } from './settings';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; revokeSharingConsent(); });

test('missing consent UI fails closed before sending content or credentials', async () => {
  let sent = false;
  globalThis.fetch = async () => { sent = true; return new Response(''); };
  await assert.rejects(privateProviderFetch('text', 'https://private.example/v1'), /No data was sent/);
  assert.equal(sent, false);
});

test('declining blocks every shared provider transport, including catalog discovery', async () => {
  let sent = 0;
  globalThis.fetch = async () => { sent++; return new Response(''); };
  setSharingConsentHandler(async () => false);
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

test('permission is per origin and type; revocation asks again and redirects are blocked', async () => {
  const prompts: string[] = [];
  setSharingConsentHandler(async ({ recipient, kind }) => { prompts.push(`${recipient}|${kind}`); return true; });
  globalThis.fetch = async (_input, init) => { assert.equal(init?.redirect, 'error'); return new Response('ok'); };
  await Promise.all([privateProviderFetch('text', 'https://one.example/v1'), privateProviderFetch('text', 'https://one.example/v2')]);
  await privateProviderFetch('image', 'https://one.example/v1');
  await privateProviderFetch('text', 'https://two.example/v1');
  assert.equal(prompts.length, 3);
  revokeSharingConsent();
  await privateProviderFetch('text', 'https://one.example/v1');
  assert.equal(prompts.length, 4);
});

test('cancelled or revoked pending prompts cannot send or grant later permission', async () => {
  let decide!: (value: boolean) => void;
  let sent = false;
  setSharingConsentHandler(() => new Promise(resolve => { decide = resolve; }));
  globalThis.fetch = async () => { sent = true; return new Response(''); };
  const controller = new AbortController();
  const request = privateProviderFetch('audio', 'https://one.example', { signal: controller.signal });
  await new Promise(resolve => setTimeout(resolve, 0));
  controller.abort(); decide(true);
  await assert.rejects(request, { name: 'AbortError' });
  const next = privateProviderFetch('audio', 'https://one.example');
  await new Promise(resolve => setTimeout(resolve, 0));
  revokeSharingConsent(); decide(true);
  await assert.rejects(next, { name: 'AbortError' });
  assert.equal(sent, false);
});

test('disclosure hides URL secrets and names routing and platform speech recipients', async () => {
  assert.equal(sharingRequest('https://custom.example/private/path?key=secret', 'text').recipient, 'https://custom.example');
  assert.doesNotMatch(sharingRequest('https://custom.example/private/path?key=secret', 'text').message, /secret|private\/path/);
  assert.match(sharingRequest('https://openrouter.ai/api/v1', 'image').message, /model provider/);
  assert.equal(sharingRequest('apple-speech', 'audio').recipient, 'Apple Speech');
  assert.match(sharingRequest('browser-speech', 'audio').recipient, /browser/);
  for (const endpoint of ['http://public.example', 'file:///tmp/input', 'https://user:pass@custom.example']) assert.throws(() => sharingRequest(endpoint, 'text'));
  let prompts = 0;
  setSharingConsentHandler(async () => { prompts++; return true; });
  await requestSharingConsent('http://192.168.1.8:1234/v1', 'text');
  assert.equal(prompts, 1, 'LAN services also need permission');
});
