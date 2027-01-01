import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import {
  DASHSCOPE_OCR_ENDPOINT,
  normalizeDashScopeOCREndpoint,
  normalizeSettings,
  performOCR,
  JINA_OCR_ENDPOINT,
  JINA_OCR_MODEL,
  getVLMModelConfig, imageSetupIssue, translateOCRLines,
} from './index';

const originalFetch = globalThis.fetch;
const jinaSettings = () => normalizeSettings({ imageOCR: { provider: 'jina', apiKey: ' jina-test-key ', endpoint: '' } });

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('normalizes legacy compatible DashScope endpoints to the native OCR task endpoint', () => {
  assert.equal(
    normalizeDashScopeOCREndpoint('https://dashscope.aliyuncs.com/compatible-mode/v1/'),
    DASHSCOPE_OCR_ENDPOINT,
  );
  assert.equal(
    normalizeDashScopeOCREndpoint('https://workspace.ap-southeast-1.maas.aliyuncs.com'),
    'https://workspace.ap-southeast-1.maas.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
  );
});

test('performs Qwen advanced recognition and parses absolute overlay coordinates', async () => {
  let requestUrl = '';
  let requestBody: Record<string, unknown> = {};
  let authorization = '';

  globalThis.fetch = async (input, init) => {
    requestUrl = String(input);
    authorization = new Headers(init?.headers).get('authorization') || '';
    requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return new Response(JSON.stringify({
      output: {
        choices: [
          {
            message: {
              content: [
                {
                  ocr_result: {
                    words_info: [
                      {
                        text: 'カフェ',
                        location: [10, 20, 110, 20, 110, 60, 10, 60],
                        rotate_rect: [60, 40, 100, 40, 0],
                      },
                      {
                        text: 'invalid geometry is omitted',
                        location: [1, 2],
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  const settings = normalizeSettings({
    imageOCR: {
      provider: 'qwen',
      useGeneralAI: false,
      apiKey: 'dashscope-test-key',
      endpoint: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
      modelName: 'qwen3.5-ocr',
    },
  });
  const lines = await performOCR('data:image/png;base64,AAAA', settings);

  assert.equal(requestUrl, 'https://dashscope-intl.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation');
  assert.equal(authorization, 'Bearer dashscope-test-key');
  assert.equal(requestBody.model, 'qwen3.5-ocr');
  assert.deepEqual((requestBody.parameters as { ocr_options: unknown }).ocr_options, { task: 'advanced_recognition' });
  assert.equal(JSON.stringify(requestBody).includes('data:image/png;base64,AAAA'), true);
  assert.deepEqual(lines[0], {
    text: 'カフェ',
    location: [10, 20, 110, 20, 110, 60, 10, 60],
    rotate_rect: [60, 40, 100, 40, 0],
  });
  assert.deepEqual(lines[1], { text: 'invalid geometry is omitted' });
});

test('supports custom OpenAI-compatible OCR providers without coordinate overlays', async () => {
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return new Response(JSON.stringify({ choices: [{ message: { content: 'Cafe menu' } }] }), { status: 200 });
  };

  const lines = await performOCR('data:image/png;base64,AAAA', normalizeSettings({
      imageOCR: {
        provider: 'custom',
        useGeneralAI: false,
        apiKey: 'legacy-key',
        endpoint: 'https://ocr.example.test/v1',
        modelName: 'vision-model',
      },
    }));
  assert.equal(called, true);
  assert.deepEqual(lines, [{ text: 'Cafe menu' }]);
});

test('surfaces DashScope API errors without returning fake OCR output', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({
    code: 'InvalidApiKey',
    message: 'Invalid API-key provided.',
  }), { status: 401, headers: { 'content-type': 'application/json' } });

  await assert.rejects(
    () => performOCR('data:image/png;base64,AAAA', normalizeSettings({
      imageOCR: {
        provider: 'qwen',
        useGeneralAI: false,
        apiKey: 'bad-key',
        endpoint: DASHSCOPE_OCR_ENDPOINT,
      },
    })),
    /OCR request failed with HTTP 401/,
  );
});

test('Jina uploads an image to its fixed hosted model and preserves Markdown without geometry', async () => {
  const markdown = '# メニュー\n\n| 品名 | 価格 |\n| --- | --- |\n| コーヒー | ¥400 |';
  globalThis.fetch = async (url, init) => {
    assert.equal(url, `${JINA_OCR_ENDPOINT}/chat/completions`);
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer jina-test-key');
    assert.equal(init?.method, 'POST');
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, JINA_OCR_MODEL);
    assert.equal(body.messages.length, 1);
    assert.equal(body.messages[0].role, 'user');
    assert.match(body.messages[0].content[0].text, /Markdown/);
    assert.deepEqual(body.messages[0].content[1], { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } });
    return Response.json({ choices: [{ message: { content: ` ${markdown}\n` }, finish_reason: 'stop' }] });
  };
  // Even a stale/imported endpoint cannot redirect a Jina key or select a different model.
  const settings = jinaSettings();
  settings.imageOCR.endpoint = 'https://unrelated.example/v1';
  settings.imageOCR.modelName = 'other-model';
  assert.deepEqual(await performOCR('data:image/png;base64,AAAA', settings), [{ text: markdown }]);
});

test('Jina distinguishes blank images from malformed or truncated responses', async () => {
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '  \n' } }] });
  assert.deepEqual(await performOCR('image', jinaSettings().imageOCR), []);
  for (const payload of [null, {}, { choices: [] }, { choices: [null] }, { choices: [{ message: { content: 123 } }] }]) {
    globalThis.fetch = async () => Response.json(payload);
    await assert.rejects(performOCR('image', jinaSettings()), /Jina OCR returned an invalid response/);
  }
  globalThis.fetch = async () => new Response('<html>error</html>');
  await assert.rejects(performOCR('image', jinaSettings()), /invalid response/);
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: 'partial' }, finish_reason: 'length' }] });
  await assert.rejects(performOCR('image', jinaSettings()), /cropping/);
});

test('Jina reports authentication, credit, quota and service errors without echoing provider data', async () => {
  for (const [status, pattern] of [[401, /API key/], [403, /account access/], [402, /credits/], [429, /quota/], [504, /timed out/], [500, /HTTP 500/]] as const) {
    globalThis.fetch = async () => new Response('private-image-data jina-test-key', { status });
    await assert.rejects(performOCR('image', jinaSettings()), (error: Error) => {
      assert.match(error.message, pattern);
      assert.doesNotMatch(error.message, /private-image|jina-test-key/);
      return true;
    });
  }
});

test('Jina requires only a key and cannot be reused as a direct translation model', async () => {
  globalThis.fetch = async () => { throw new Error('Unexpected network call'); };
  const settings = jinaSettings();
  settings.imageOCR.apiKey = ' ';
  await assert.rejects(performOCR('image', settings), /Add your Jina API key/);
  settings.vlm = { useGeneralAI: false, useCustom: false, enableThinking: false };
  assert.throws(() => getVLMModelConfig(settings), /Choose General AI or Custom/);
});

test('Jina forwards cancellation before and during a request', async () => {
  globalThis.fetch = async (_url, init) => new Promise((_resolve, reject) => {
    const signal = init!.signal!;
    const abort = () => reject(new DOMException('Aborted', 'AbortError'));
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
  for (const alreadyAborted of [true, false]) {
    const controller = new AbortController();
    if (alreadyAborted) controller.abort();
    const result = performOCR('image', jinaSettings(), controller.signal);
    const rejected = assert.rejects(result, { name: 'AbortError' });
    controller.abort();
    await rejected;
  }
});

test('Jina times out stalled requests', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.fetch = async (_url, init) => new Promise((_resolve, reject) => {
    init!.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
  });
  const rejected = assert.rejects(performOCR('image', jinaSettings()), /Jina OCR timed out/);
  t.mock.timers.tick(60_000);
  await rejected;
});

test('Jina preserves cancellation while reading the response body', async () => {
  const controller = new AbortController();
  globalThis.fetch = async (_url, init) => {
    const response = new Response();
    response.json = () => new Promise((_resolve, reject) => {
      init!.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
      controller.abort();
    });
    return response;
  };
  await assert.rejects(performOCR('image', jinaSettings(), controller.signal), { name: 'AbortError' });
});

test('vision settings consistently distinguish a text-only system model and an OCR-selected vision service', () => {
  const defaults = normalizeSettings();
  const device = normalizeSettings({ inference: { ...defaults.inference, mode: 'device' } });
  assert.match(imageSetupIssue(device, 'vlm')!, /text only/);
  assert.equal(imageSetupIssue(device, 'ocr'), undefined);
  const fromOCR = { ...device, vlm: { ...device.vlm, useGeneralAI: false } };
  assert.equal(imageSetupIssue(fromOCR, 'vlm', true), undefined);
  assert.match(imageSetupIssue(fromOCR, 'vlm')!, /image-capable/);
  const reuse = { ...fromOCR, imageOCR: { ...defaults.imageOCR, useGeneralAI: true } };
  assert.match(imageSetupIssue(reuse, 'vlm', true)!, /text only/);
  assert.match(imageSetupIssue(reuse, 'ocr')!, /text only/);
  const local = { ...reuse, inference: { ...reuse.inference, mode: 'local' as const, local: { ...reuse.inference.local, modelName: 'vision' } } };
  assert.equal(imageSetupIssue(local, 'vlm'), undefined);
  assert.equal(imageSetupIssue(local, 'ocr'), undefined);
});

const photoSettings = (local: boolean) => normalizeSettings({ generalAI: {
  apiFormat: 'openai-chat', apiKey: local ? '' : 'test-key',
  endpoint: local ? 'http://localhost:8000/v1' : 'https://ocr.example/v1', modelName: 'sample-model',
} });
const askedText = (init?: RequestInit) => {
  const { messages } = JSON.parse(String(init?.body)) as { messages: { content: string }[] };
  return (JSON.parse(messages[0].content.split('Source text JSON:\n')[1]) as { text: string }).text;
};
const answer = (content: string) => Response.json({ choices: [{ message: { content } }] });

test('a photo sends unique lines in batches, keeps their order, and stops when cancelled', async () => {
  for (const local of [true, false]) {
    const settings = photoSettings(local);
    let active = 0, peak = 0, calls = 0;
    const names = Array.from({ length: 50 }, (_, index) => `L${index}`);
    const lines = [...names, 'L3', 'L0'].map(text => ({ text }));
    globalThis.fetch = async (_url, init) => {
      peak = Math.max(++active, peak);
      // The first request finishes last.
      await new Promise(resolve => setTimeout(resolve, ++calls === 1 ? 15 : 1));
      active--;
      return answer(askedText(init).replace(/L/g, 'T'));
    };
    const progress: number[] = [];
    const translated = await translateOCRLines(lines, 'zh', 'ja', settings, new AbortController().signal,
      partial => { progress.push(partial.filter(Boolean).length); });
    assert.deepEqual(translated, lines.map(line => line.text.replace('L', 'T')));
    assert.equal(calls, 5);
    assert.equal(peak, local ? 1 : 3);
    assert.equal(progress.length, 5);
    assert.ok(progress.every((count, index) => index === 0 || count > progress[index - 1]));
    assert.equal(progress[progress.length - 1], lines.length);
    const controller = new AbortController();
    calls = 0;
    const request = translateOCRLines(lines, 'zh', 'ja', settings, controller.signal);
    controller.abort();
    await assert.rejects(request, { name: 'AbortError' });
    assert.ok(calls <= (local ? 1 : 3));
  }
});

test('photo lines are translated one by one when the answer has another number of lines', async () => {
  const asked: string[] = [];
  globalThis.fetch = async (_url, init) => {
    const text = askedText(init);
    asked.push(text);
    return answer(text.includes('\n') && !text.includes('\r') ? 'joined into one line' : `<${text}>`);
  };
  const lines = ['A', 'B', 'two\r\nlines', 'C'].map(text => ({ text }));
  const translated = await translateOCRLines(lines, 'zh', 'ja', photoSettings(true), new AbortController().signal);
  assert.deepEqual(translated, ['<A>', '<B>', '<two\r\nlines>', '<C>']);
  assert.deepEqual(asked, ['A\nB', 'A', 'B', 'two\r\nlines', 'C']);
  asked.length = 0;
  await translateOCRLines([{ text: 'x'.repeat(590) }, { text: 'y'.repeat(20) }], 'zh', 'ja', photoSettings(true), new AbortController().signal);
  assert.equal(asked.length, 2);
});

test('stalled OCR responses stop waiting even if the platform ignores an abort', { timeout: 2500 }, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const settings of [
    jinaSettings(),
    normalizeSettings({ imageOCR: { provider: 'qwen', endpoint: DASHSCOPE_OCR_ENDPOINT, apiKey: 'ocr-test' } }),
  ]) {
    let signal: AbortSignal | undefined;
    globalThis.fetch = async (_url, init) => {
      signal = init?.signal || undefined;
      return new Promise<Response>(() => {});
    };
    const pending = assert.rejects(performOCR('image', settings), /timed out/);
    t.mock.timers.tick(120_000);
    await pending;
    assert.equal(signal?.aborted, true);
  }
});
