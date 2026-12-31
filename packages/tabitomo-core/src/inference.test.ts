import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import {
  activeModel, answerQuestion, explainText, createSettingsSyncSnapshot, exportConfigPayload, getSpeechConnection, hasGeneralAISettings,
  importConfigPayload, isLocalProviderEndpoint, mergeSettingsSyncSnapshots, normalizeSettings,
  runGuide, searchCredential, setDeviceTextRuntime, translateText, type GuideRequest,
} from './index';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; setDeviceTextRuntime(); });
const remote = { endpoint: 'https://api.deepseek.com/v1', apiKey: 'remote-test', modelName: 'deepseek-flash', apiFormat: 'openai-chat' as const };
const local = { endpoint: 'http://127.0.0.1:11434/v1', apiKey: '', modelName: 'qwen3:4b', apiFormat: 'openai-chat' as const };
const settings = normalizeSettings({ generalAI: remote, inference: { mode: 'local', local, searchKey: 'search-test' } });
const guide: GuideRequest = {
  kind: 'ask', prompt: 'Where should we go?', language: 'en', phraseLanguage: 'ja', scene: 'food',
  context: { area: 'Gion', near: { latitude: 35.123456, longitude: 135.543216 } }, search: false,
};
const signal = () => new AbortController().signal;
const answer = (content: string) => Response.json({ choices: [{ message: { role: 'assistant', content } }] });

test('legacy settings preserve the selected remote provider. Local, search and remote profiles round-trip together', async () => {
  const previous = normalizeSettings({ generalAI: remote });
  assert.equal(previous.inference.mode, 'provider');
  assert.deepEqual(activeModel(previous), remote);
  const payload = await exportConfigPayload(settings, 'test passphrase');
  assert.doesNotMatch(payload, /remote-test|search-test|127\.0\.0\.1|qwen3/);
  const restored = await importConfigPayload(payload, 'test passphrase');
  assert.deepEqual(restored.inference, settings.inference);
  assert.deepEqual(restored.generalAI, remote);
  const baseline = createSettingsSyncSnapshot(previous, 10);
  const mobile = createSettingsSyncSnapshot(settings, 15, baseline);
  const combined = mergeSettingsSyncSnapshots(baseline, mobile);
  assert.deepEqual(combined.remoteGroups, ['generalAI']);
  assert.deepEqual(activeModel(combined.snapshot.settings), local);
  assert.equal(searchCredential(combined.snapshot.settings), 'search-test');
});

test('an invalid local profile cannot silently activate an online server or a cloud-tagged model', async () => {
  for (const endpoint of ['http://localhost:1234/v1', 'http://[::1]', 'http://10.2.3.4', 'https://server.local', 'http://172.31.1.2', 'http://192.168.1.1']) {
    assert.equal(isLocalProviderEndpoint(endpoint), true, endpoint);
  }
  let calls = 0;
  globalThis.fetch = async () => { calls++; return answer('unexpected'); };
  for (const patch of [{ endpoint: 'https://remote.example' }, { endpoint: 'http://localhost.evil.test' },
    { endpoint: 'file:///models' }, { endpoint: 'http://user:pw@localhost' },
    { modelName: 'qwen3:cloud' }, { modelName: 'deepseek-v4.1-flash:1017-cloud' }]) {
    const bad = normalizeSettings({ ...settings, inference: { ...settings.inference, local: { ...local, ...patch } } });
    assert.equal(hasGeneralAISettings(bad), false);
    await assert.rejects(runGuide(guide, bad, signal()), /language model/);
  }
  assert.equal(calls, 0);
});

test('DeepSeek search and local generation use separate credentials, two-decimal coordinates and actual result URLs', async () => {
  const calls: string[] = [];
  globalThis.fetch = async (input, init) => {
    calls.push(String(input));
    const auth = new Headers(init?.headers).get('authorization');
    const body = JSON.parse(String(init!.body));
    assert.equal(init?.redirect, 'error');
    if (calls.length === 1) {
      assert.equal(auth, 'Bearer search-test');
      assert.deepEqual(body, { type: 'text', query: 'Gion Where should we go?', count: 5, need_content: false });
      return Response.json({ results: [
        { title: 'Park', url: 'https://guide.example/park', summary: 'Walk along the river.' },
        { url: 'https://guide.example/park', snippet: 'This is a duplicate.' },
        { url: 'javascript:noop', snippet: 'Untrusted link' },
      ] });
    }
    assert.equal(auth, null);
    assert.equal(body.model, local.modelName);
    assert.match(body.messages[1].content, /Walk along the river/);
    assert.match(body.messages[1].content, /35.12, 135.54/);
    assert.doesNotMatch(JSON.stringify(body), /remote-test|search-test|35.123456|135.543216|Untrusted link/);
    return answer('Walk along the river [1].');
  };
  const result = await runGuide({ ...guide, search: true }, settings, signal());
  assert.deepEqual(calls, ['https://api.deepseek.com/v1/tools/search', local.endpoint + '/chat/completions']);
  assert.deepEqual(result.sources, [{ title: 'Park', url: 'https://guide.example/park' }]);
});

test('provider keys are reused only for direct DeepSeek and never sent to unrelated speech endpoints', () => {
  assert.equal(searchCredential(normalizeSettings({ generalAI: remote })), remote.apiKey);
  for (const endpoint of ['https://api.deepseek.com.example/v1', 'https://proxy.test/v1', 'https://api.deepseek.com/custom']) {
    assert.equal(searchCredential(normalizeSettings({ generalAI: { ...remote, endpoint } })), '');
  }
  const speech = getSpeechConnection(normalizeSettings({ generalAI: remote,
    speechRecognition: { provider: 'openai-compatible', endpoint: 'http://localhost:8000/v1', modelName: 'Qwen/Qwen3-ASR-0.6B' } }));
  assert.equal(speech.apiKey, '');
});

test('failed search stops before model dispatch, redacts server text and distinguishes empty results', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response('credential leaked by server', { status: 401 }); };
  await assert.rejects(runGuide({ ...guide, search: true }, settings, signal()), (e: Error) =>
    e.message.includes('401') && !e.message.includes('credential leaked'));
  assert.equal(calls, 1);
  globalThis.fetch = async input => String(input).endsWith('/tools/search') ? Response.json({ results: [] }) : answer('No source.');
  const result = await runGuide({ ...guide, search: true }, settings, signal());
  assert.equal(result.searched, true);
  assert.deepEqual(result.sources, []);
});

test('device uses the platform runtime and never falls back to remote, even when unavailable or cancelled', async () => {
  const device = normalizeSettings({ ...settings, inference: { ...settings.inference, mode: 'device' } });
  let requests = 0;
  globalThis.fetch = async () => { requests++; return answer('unexpected'); };
  await assert.rejects(runGuide(guide, device, signal()), /unavailable/);
  const cancel = new AbortController();
  let cancelDuringInference = false;
  let deviceSignal: AbortSignal | undefined;
  setDeviceTextRuntime({ async status() { return 'ready'; }, async generate(system, prompt, s) {
    assert.match(system, /practical travel guide/);
    assert.equal(JSON.parse(prompt).question, guide.prompt);
    deviceSignal = s;
    if (cancelDuringInference) cancel.abort();
    return 'On device.';
  } });
  assert.equal((await runGuide(guide, device, signal())).answer, 'On device.');
  assert.equal(deviceSignal?.aborted, false);
  cancelDuringInference = true;
  await assert.rejects(runGuide(guide, device, cancel.signal), { name: 'AbortError' });
  assert.equal(deviceSignal?.aborted, true);
  assert.equal(requests, 0);
});

test('specialist translation prompts use the designated local endpoint and cannot be used for trip planning', async () => {
  for (const modelName of ['Tencent/Hy-MT3-1.8B-4bit', 'google/translategemma-4b-it']) {
    const special = normalizeSettings({ ...settings, inference: { ...settings.inference, local: { ...local, modelName } } });
    globalThis.fetch = async (input, init) => {
      assert.equal(String(input), local.endpoint + '/chat/completions');
      assert.equal(new Headers(init?.headers).has('authorization'), false);
      const { messages } = JSON.parse(String(init?.body));
      assert.equal(messages.length, 1);
      if (modelName.startsWith('Tencent')) assert.match(messages[0].content, /日语.*\n\n请问车站在哪/);
      else assert.deepEqual(messages[0].content, [{ type: 'text', source_lang_code: 'zh-Hans', target_lang_code: 'ja', text: '请问车站在哪' }]);
      return answer('駅はどこですか。');
    };
    assert.equal(await translateText('请问车站在哪', 'zh', 'ja', special), '駅はどこですか。');
    await assert.rejects(runGuide(guide, special, signal()), /chat model/);
    await assert.rejects(explainText('駅', 'ja', 'en', special), /chat model/);
    await assert.rejects(answerQuestion('How do I ask?', 'en', 'en', special), /chat model/);
  }
});

test('local dialogue generation can exceed small server defaults without sending the full day', async () => {
  const phrases: GuideRequest = {
    ...guide, kind: 'phrases', prompt: 'Ask for a table', context: {
      area: 'Gion', date: '2027-01-10', start: '09:00', mode: 'walking',
      stops: [{ name: 'Unrelated private stop', minutes: 50 }],
    },
  };
  globalThis.fetch = async (_, init) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.max_tokens, 2048);
    const payload = JSON.parse(body.messages[1].content);
    assert.equal(payload.place, 'Gion');
    assert.equal(payload.schedule, undefined);
    assert.doesNotMatch(JSON.stringify(body), /Unrelated private stop|09:00/);
    return answer(JSON.stringify({ dialogues: ['一人', '二人', '三人'].map(size => ({
      title: 'Table ' + size, lines: [{ speaker: 'you', text: size + 'です。', meaning: 'For us.' },
        { speaker: 'local', text: 'どうぞ。', meaning: 'Please come in.' }],
    })) }));
  };
  assert.equal((await runGuide(phrases, settings, signal())).dialogues.length, 3);
});

test('explanations and questions direct the model to the intended task without exposing a hidden source choice', async () => {
  const samples: { role: string; content: string }[][] = [];
  globalThis.fetch = async (_url, init) => {
    samples.push(JSON.parse(String(init?.body)).messages);
    return answer('Answer');
  };
  await explainText('Where are the tickets?', 'zh', 'ja', settings);
  await answerQuestion('What time is the bus?', 'zh', 'en', settings);
  await answerQuestion('怎么用日语问附近有没有咖啡馆？', 'en', 'zh', settings);
  assert.match(samples[0][1].content, /in Japanese.*\n\nWhere are the tickets\?/);
  assert.doesNotMatch(JSON.stringify(samples[0]), /Chinese|JSON/);
  assert.match(samples[1][0].content, /no location or live data/);
  assert.match(samples[1][1].content, /Answer.*in English/);
  assert.match(samples[2][1].content, /polite expression.*Chinese/);
});

test('Japanese ground transport terms are scoped to the requested phrase or explanation', async () => {
  const instructions: string[] = [];
  globalThis.fetch = async (_url, init) => {
    instructions.push(JSON.parse(String(init?.body)).messages[0].content);
    return answer('Answer');
  };
  const sample = 'Could I have a ticket to the airport, please?';
  await explainText(sample, 'en', 'ja', settings);
  await answerQuestion('How do I ask for two train tickets to the airport in Japanese?', 'en', 'en', settings);
  await answerQuestion('怎么用日语问从机场到车站的巴士票多少钱？', 'zh', 'zh', settings);
  assert.match(instructions[0], /airport = 空港, ticket = 切符/);
  assert.match(instructions[1], /train = 電車, ticket = 切符/);
  assert.match(instructions[2], /station = 駅, bus = バス, ticket = 切符/);

  await explainText(sample, 'ja', 'zh', settings);
  await answerQuestion('How do I ask for a train ticket to the airport in French?', 'ja', 'ja', settings);
  await answerQuestion('How do I ask at the airport about changing a plane ticket in Japanese?', 'en', 'en', settings);
  await answerQuestion('怎么用日语问在机场能买到机票吗？', 'zh', 'zh', settings);
  await answerQuestion('How much is a ticket to the airport?', 'ja', 'ja', settings);
  await explainText('I got a parking ticket at the airport.', 'en', 'ja', settings);
  for (const instruction of instructions.slice(3)) assert.doesNotMatch(instruction, /空港|切符/);
});
