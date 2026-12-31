import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { DEFAULT_SETTINGS, normalizeSettings, type AISettings } from './settings';
import { speechWav, transcribeAudioFile } from './speech';

const originalFetch = globalThis.fetch;

type SettingsPatch = Omit<Partial<AISettings>, 'generalAI' | 'speechRecognition'> & {
  generalAI?: Partial<AISettings['generalAI']>;
  speechRecognition?: Partial<AISettings['speechRecognition']>;
};

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const makeAudioBlob = () => new Blob(['audio-bytes'], { type: 'audio/webm' });

const makeSettings = (patch: SettingsPatch = {}): AISettings => normalizeSettings({
  ...DEFAULT_SETTINGS,
  provider: 'custom',
  ...patch,
  generalAI: {
    ...DEFAULT_SETTINGS.generalAI,
    ...(patch.generalAI || {}),
  },
  speechRecognition: {
    ...DEFAULT_SETTINGS.speechRecognition,
    provider: 'openai-compatible',
    modelName: 'selected-asr',
    ...(patch.speechRecognition || {}),
  },
});

test('transcribeAudioFile rejects local ASR before making a network request', async () => {
  let fetchCalls = 0;
  globalThis.fetch = (async () => {
    fetchCalls += 1;
    return Response.json({ text: 'should not happen' });
  }) as typeof fetch;

  await assert.rejects(
    transcribeAudioFile(makeAudioBlob(), makeSettings({
      speechRecognition: {
        provider: 'local',
      },
      endpoint: 'https://translation.example.test/v1',
      apiKey: 'translation-key',
    })),
    /Local ASR must be handled by the platform native layer/,
  );

  assert.equal(fetchCalls, 0);
});

test('transcribeAudioFile validates missing cloud credentials before fetch', async () => {
  let fetchCalls = 0;
  globalThis.fetch = (async () => {
    fetchCalls += 1;
    return Response.json({ text: 'should not happen' });
  }) as typeof fetch;

  await assert.rejects(
    transcribeAudioFile(makeAudioBlob(), makeSettings({
      endpoint: 'https://translation.example.test/v1',
      generalAI: {
        endpoint: 'https://general.example.test/v1',
      },
    })),
    /Speech API key is not configured/,
  );

  await assert.rejects(
    transcribeAudioFile(makeAudioBlob(), makeSettings({
      apiKey: 'translation-key',
      generalAI: {
        apiKey: 'general-key',
      },
    })),
    /Speech API endpoint is not configured/,
  );

  assert.equal(fetchCalls, 0);
});

test('transcribeAudioFile posts OpenAI-compatible transcription form data', async () => {
  let requestURL = '';
  let requestAuthorization = '';
  let requestBody = new FormData();
  let requestSignal: AbortSignal | undefined;
  const abortController = new AbortController();

  globalThis.fetch = (async (input, init) => {
    requestURL = String(input);
    requestAuthorization = new Headers(init?.headers).get('authorization') || '';
    requestBody = init?.body as FormData;
    requestSignal = init?.signal || undefined;
    return Response.json({ text: 'Where is the station?' });
  }) as typeof fetch;

  const result = await transcribeAudioFile(
    makeAudioBlob(),
    makeSettings({
      endpoint: 'https://translation.example.test/v1/',
      apiKey: 'translation-key',
      generalAI: {
        endpoint: 'https://general.example.test/v1',
        apiKey: 'general-key',
      },
      speechRecognition: {
        provider: 'openai-compatible',
        endpoint: 'https://speech.example.test/v1/',
        apiKey: 'speech-key',
        modelName: 'speech-model',
      },
    }),
    abortController.signal,
  );

  assert.equal(result, 'Where is the station?');
  assert.equal(requestURL, 'https://speech.example.test/v1/audio/transcriptions');
  assert.equal(requestAuthorization, 'Bearer speech-key');
  assert.equal(requestSignal?.aborted, false);
  assert.equal(requestBody.get('model'), 'speech-model');
  assert.ok(requestBody.get('file') instanceof Blob);
});

test('transcribeAudioFile falls back to translation credentials before general AI credentials', async () => {
  const seenRequests: Array<{ url: string; authorization: string }> = [];

  globalThis.fetch = (async (input, init) => {
    seenRequests.push({
      url: String(input),
      authorization: new Headers(init?.headers).get('authorization') || '',
    });
    return Response.json({ text: 'ok' });
  }) as typeof fetch;

  await transcribeAudioFile(makeAudioBlob(), makeSettings({
    endpoint: 'https://translation.example.test/v1',
    apiKey: 'translation-key',
    generalAI: {
      endpoint: 'https://general.example.test/v1',
      apiKey: 'general-key',
    },
  }));

  await transcribeAudioFile(makeAudioBlob(), makeSettings({
    generalAI: {
      endpoint: 'https://general.example.test/v1/',
      apiKey: 'general-key',
    },
  }));

  assert.deepEqual(seenRequests, [
    {
      url: 'https://translation.example.test/v1/audio/transcriptions',
      authorization: 'Bearer translation-key',
    },
    {
      url: 'https://general.example.test/v1/audio/transcriptions',
      authorization: 'Bearer general-key',
    },
  ]);
});

test('transcribeAudioFile reports HTTP status without echoing provider content', async () => {
  globalThis.fetch = (async () => new Response('provider exploded', { status: 400 })) as typeof fetch;

  await assert.rejects(
    transcribeAudioFile(makeAudioBlob(), makeSettings({
      endpoint: 'https://translation.example.test/v1',
      apiKey: 'translation-key',
    })),
    /Audio transcription failed \(400\)/,
  );
});

test('ASR never sends another provider key to a new endpoint and accepts keyless local ASR', async () => {
  let calls = 0;
  globalThis.fetch = async (_url, init) => {
    calls++;
    assert.equal(new Headers(init?.headers).has('authorization'), false);
    assert.equal((init?.body as FormData).get('model'), 'local-asr');
    return Response.json({ text: 'local result' });
  };
  const settings = makeSettings({ generalAI: { endpoint: 'https://general.example/v1', apiKey: 'private-key' }, speechRecognition: { endpoint: 'https://different.example/v1' } });
  await assert.rejects(transcribeAudioFile(makeAudioBlob(), settings), /Speech API key/);
  assert.equal(calls, 0);
  settings.speechRecognition.endpoint = 'http://192.168.1.5:8080/v1';
  settings.speechRecognition.modelName = '';
  await assert.rejects(transcribeAudioFile(makeAudioBlob(), settings), /Speech model/);
  settings.speechRecognition.modelName = 'local-asr';
  assert.equal(await transcribeAudioFile(makeAudioBlob(), settings), 'local result');
  assert.equal(calls, 1);
});

test('speech WAV uploads are self-contained mono PCM16 files with clipped samples', () => {
  const bytes = speechWav(Float32Array.of(-2, -0.5, 0, 0.5, 2));
  const data = new DataView(bytes.buffer);
  const text = new TextDecoder().decode(bytes);
  assert.equal(text.slice(0, 4), 'RIFF');
  assert.equal(data.getUint32(4, true), bytes.length - 8);
  assert.equal(text.slice(8, 16), 'WAVEfmt ');
  assert.equal(data.getUint16(20, true), 1);
  assert.equal(data.getUint16(22, true), 1);
  assert.equal(data.getUint32(24, true), 16000);
  assert.equal(data.getUint16(34, true), 16);
  assert.equal(text.slice(36, 40), 'data');
  assert.equal(data.getUint32(40, true), 10);
  assert.deepEqual([0, 1, 2, 3, 4].map(i => data.getInt16(44 + 2 * i, true)), [-32768, -16384, 0, 16384, 32767]);
});

test('transcription filenames agree with actual recording formats and invalid responses fail explicitly', async () => {
  const settings = makeSettings({ speechRecognition: { endpoint: 'http://localhost:8080/v1' } });
  const names: string[] = [];
  globalThis.fetch = async (_url, init) => {
    const file = (init?.body as FormData).get('file') as File;
    names.push(file.name);
    return Response.json({ text: ' Spoken phrase ' });
  };
  for (const type of ['audio/webm;codecs=opus', 'audio/mp4;codecs=mp4a.40.2', 'audio/x-wav', 'audio/ogg', 'audio/mpeg']) {
    assert.equal(await transcribeAudioFile(new Blob(['audio'], { type }), settings), 'Spoken phrase');
  }
  await transcribeAudioFile(new File(['voice'], 'original.m4a', { type: 'audio/mp4' }), settings);
  assert.deepEqual(names, ['audio.webm', 'audio.m4a', 'audio.wav', 'audio.ogg', 'audio.mp3', 'original.m4a']);
  globalThis.fetch = async () => Response.json({ text: ['wrong'] });
  await assert.rejects(transcribeAudioFile(makeAudioBlob(), settings), /returned no transcript/);
});

test('a dedicated speech key cannot be sent to a fallback service when its endpoint is missing', async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; return Response.json({ text: 'wrong destination' }); };
  await assert.rejects(transcribeAudioFile(makeAudioBlob(), makeSettings({
    endpoint: 'https://translation.example/v1', apiKey: 'translator-key',
    speechRecognition: { apiKey: 'speech-key', endpoint: '' },
  })), /Speech API endpoint/);
  assert.equal(called, false);
});

test('aborting transcription cancels the child upload and stops waiting for an unresponsive native transport', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0;
  let child: AbortSignal | undefined;
  globalThis.fetch = async (_, init) => {
    calls++;
    child = init?.signal ?? undefined;
    return new Promise<Response>(() => {});
  };
  const settings = makeSettings({ endpoint: 'http://localhost:9000/v1' });
  const parent = new AbortController();
  const pending = assert.rejects(transcribeAudioFile(makeAudioBlob(), settings, parent.signal), { name: 'AbortError' });
  parent.abort();
  await pending;
  assert.equal(child?.aborted, true);
  await assert.rejects(transcribeAudioFile(makeAudioBlob(), settings, parent.signal), { name: 'AbortError' });
  assert.equal(calls, 1);
  const live = new AbortController();
  const stalled = assert.rejects(transcribeAudioFile(makeAudioBlob(), settings, live.signal), /timed out/);
  t.mock.timers.tick(90_000);
  await stalled;
  assert.equal(calls, 2);
  assert.equal(child?.aborted, true);
  assert.equal(live.signal.aborted, false);
});
