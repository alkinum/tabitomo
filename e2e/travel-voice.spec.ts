import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

// A controlled MediaStream, routed only to the app. The detector, worklet, WAV
// encoder and multipart request are the same ones used with the real microphone.
type VoiceCheck = {
  play(): Promise<void>;
  track?: MediaStreamTrack;
  uploads: Array<{ format: string; bytes: number; size: number; name: string; rate: number; model: string }>;
  release(): void;
  aborted: boolean;
  translations: number;
};
declare global { interface Window { voiceCheck: VoiceCheck } }

const openMicrophone = async (page: Page) => {
  await page.addInitScript(() => {
    const endpoint = 'http://127.0.0.1:18369/v1';
    localStorage.setItem('tabitomo_ai_settings', JSON.stringify({
      generalAI: { endpoint, modelName: 'mock-chat' }, translation: { outputMode: 'plain' },
      speechRecognition: { endpoint, provider: 'openai-compatible', modelName: 'Qwen/Qwen3-ASR-1.7B' },
    }));
    let audio: AudioContext;
    let microphone: MediaStreamAudioDestinationNode;
    const state: VoiceCheck = {
      uploads: [], release() {}, aborted: false, translations: 0,
      async play() {
        const source = audio.createOscillator();
        source.frequency.value = 280;
        const gain = audio.createGain();
        gain.gain.value = 0.12;
        source.connect(gain).connect(microphone);
        const done = new Promise<void>(resolve => { source.onended = () => resolve(); });
        source.start();
        source.stop(audio.currentTime + .55);
        await done;
      },
    };
    window.voiceCheck = state;
    Object.defineProperty(navigator, 'mediaDevices', { value: { async getUserMedia() {
      audio = new AudioContext();
      microphone = audio.createMediaStreamDestination();
      await audio.resume();
      state.track = microphone.stream.getAudioTracks()[0];
      return microphone.stream;
    } } });
    const original = window.fetch.bind(window);
    window.fetch = async (url, init) => {
      if (String(url) === endpoint + '/chat/completions') {
        state.translations++;
        return Response.json({ choices: [{ message: { content: '駅に行きたいです。' } }] });
      }
      if (String(url) !== endpoint + '/audio/transcriptions') return original(url, init);
      const body = init!.body as FormData;
      const file = body.get('file') as File;
      const bytes = new DataView(await file.arrayBuffer());
      const index = state.uploads.length;
      state.uploads.push({ name: file.name, bytes: file.size, size: bytes.getUint32(4, true) + 8,
        format: new TextDecoder().decode(bytes.buffer.slice(0, 4)), rate: bytes.getUint32(24, true),
        model: String(body.get('model')) });
      if (!index) await new Promise<void>((resolve, reject) => {
        state.release = resolve;
        init!.signal!.addEventListener('abort', () => {
          state.aborted = true;
          reject(new DOMException('cancelled', 'AbortError'));
        }, { once: true });
      });
      return Response.json({ text: index ? '坐哪路车？' : '去车站。' });
    };
  });
  await page.goto('/app/translate');
  await page.getByRole('button', { name: 'Start recording' }).click();
  await page.waitForFunction(() => window.voiceCheck.track?.readyState === 'live');
  // Leave a lead-in longer than the voice buffer. Slicing off MediaRecorder
  // headers after this pause used to produce an undecodable first upload.
  await page.waitForTimeout(640);
};

const record = async (page: Page) => {
  await openMicrophone(page);
  await page.evaluate(() => window.voiceCheck.play());
  await page.waitForFunction(() => window.voiceCheck.uploads.length === 1, undefined, { timeout: 8000 });
};

test('two voice segments are complete WAVs in spoken order with slow ASR and a manual stop', async ({ page }) => {
  await record(page);
  await page.evaluate(() => window.voiceCheck.play());
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await page.waitForFunction(() => window.voiceCheck.track?.readyState === 'ended');
  expect(await page.evaluate(() => window.voiceCheck.uploads.length)).toBe(1);
  await page.evaluate(() => window.voiceCheck.release());
  await expect(page.locator('textarea').first()).toHaveValue('去车站。坐哪路车？');
  await expect(page.getByRole('button', { name: 'Copy to clipboard' })).toBeEnabled();
  const uploads = await page.evaluate(() => window.voiceCheck.uploads);
  expect(uploads).toHaveLength(2);
  for (const upload of uploads) {
    expect(upload).toMatchObject({ format: 'RIFF', name: 'audio.wav', rate: 16000, model: 'Qwen/Qwen3-ASR-1.7B' });
    expect(upload.size).toBe(upload.bytes);
    expect(upload.size).toBeGreaterThan(10000);
    expect(upload.size).toBeLessThan(65000);
  }
});

test('leaving Translate aborts the pending transcription and discards unfinished speech', async ({ page }) => {
  await record(page);
  await page.evaluate(() => window.voiceCheck.play());
  await page.getByRole('link', { name: 'Plan', exact: true }).click();
  await page.waitForFunction(() => window.voiceCheck.aborted && window.voiceCheck.track?.readyState === 'ended');
  await page.getByRole('link', { name: 'Translate', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Start recording' })).toBeEnabled();
  await expect(page.locator('textarea').first()).toHaveValue('');
  expect(await page.evaluate(() => [window.voiceCheck.uploads.length, window.voiceCheck.translations])).toEqual([1, 0]);
});

test('silent recording releases the input without sending an empty upload', async ({ page }) => {
  await openMicrophone(page);
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await expect(page.getByRole('alert').first()).toContainText('No speech detected');
  expect(await page.evaluate(() => [window.voiceCheck.uploads.length, window.voiceCheck.translations,
    window.voiceCheck.track?.readyState])).toEqual([0, 0, 'ended']);
});

test('local model cancellation stops the download before microphone access, including legacy asset URLs', async ({ page }) => {
  const scripts: string[] = [];
  page.on('request', request => {
    if (request.url().includes('example.test') && request.resourceType() === 'script') scripts.push(request.url());
  });
  await page.addInitScript(() => {
    localStorage.setItem('tabitomo_ai_settings', JSON.stringify({
      generalAI: { endpoint: 'http://127.0.0.1:18369/v1', modelName: 'mock-chat' },
      speechRecognition: { provider: 'local', localEngine: 'whisper', localModelPath: 'https://model.example.test/whisper',
        localAssetBaseUrl: 'https://scripts.example.test/' },
    }));
    Object.defineProperty(navigator, 'mediaDevices', { value: { async getUserMedia() {
      sessionStorage.setItem('started', 'yes');
      throw new Error('Unexpected microphone access');
    } } });
    const fetch = window.fetch.bind(window);
    window.fetch = async (url, init) => {
      if (!String(url).startsWith('https://model.example.test/')) return fetch(url, init);
      sessionStorage.setItem('file', String(url));
      return new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => {
        sessionStorage.setItem('cancelled', 'yes');
        reject(new DOMException('Cancelled', 'AbortError'));
      }));
    };
  });
  await page.goto('/app/translate');
  await page.getByRole('button', { name: 'Start recording' }).click();
  await page.waitForFunction(() => sessionStorage.getItem('file'));
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await page.waitForFunction(() => sessionStorage.getItem('cancelled'));
  await expect(page.getByRole('button', { name: 'Start recording' })).toBeEnabled();
  expect(await page.evaluate(() => sessionStorage.getItem('started'))).toBeNull();
  expect(scripts).toEqual([]);
});

test('a successful HTML fallback is not a local speech model', async ({ page }) => {
  await page.route('**/absent-model/*', route => route.fulfill({
    status: 200, body: '<!doctype html><title>App</title>', contentType: 'text/html',
  }));
  await page.goto('/app/translate');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Speech', exact: true }).click();
  await page.getByRole('button', { name: 'Local Model', exact: true }).click();
  await page.locator('#localModelPath').fill('/absent-model');
  await page.getByRole('button', { name: 'Check Whisper Model' }).click();
  await expect(page.getByText(/Missing or unreadable local speech file/).first()).toBeVisible();
  await expect(page.getByText('Model directory looks ready.')).toHaveCount(0);
});

test('backgrounding the browser releases the microphone and cancels an in-flight utterance', async ({ page }) => {
  await record(page);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await page.waitForFunction(() => window.voiceCheck.aborted && window.voiceCheck.track?.readyState === 'ended');
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect(page.getByRole('button', { name: 'Start recording' })).toBeEnabled();
  expect(await page.evaluate(() => [window.voiceCheck.uploads.length, window.voiceCheck.translations])).toEqual([1, 0]);
});

test('changing the speech model directory cancels a pending probe and drops its result', async ({ page }) => {
  await page.addInitScript(() => {
    const send = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      if (!String(input).includes('/old-speech/')) return send(input, init);
      sessionStorage.setItem('probe', 'pending');
      return new Promise<Response>((_, reject) => init!.signal!.addEventListener('abort', () => {
        sessionStorage.setItem('probe', 'cancelled');
        reject(new Error('Cancelled old probe'));
      }, { once: true }));
    };
  });
  await page.goto('/app/translate');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Speech', exact: true }).click();
  await page.getByRole('button', { name: 'Local Model', exact: true }).click();
  await page.locator('#localModelPath').fill('/old-speech');
  const check = page.getByRole('button', { name: 'Check Whisper Model' });
  await check.click();
  await page.waitForFunction(() => sessionStorage.getItem('probe') === 'pending');
  await page.locator('#localModelPath').fill('/new-speech');
  await page.waitForFunction(() => sessionStorage.getItem('probe') === 'cancelled');
  await expect(check).toBeEnabled();
  await expect(page.getByText('Cancelled old probe')).toHaveCount(0);
  await expect(page.getByText('Model directory looks ready.')).toHaveCount(0);
});

test('Whisper language can be cleared, normalized and recovered from an unsupported value', async ({ page }) => {
  await page.goto('/app/translate');
  const speech = async () => {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('tab', { name: 'Speech', exact: true }).click();
  };
  await speech();
  await page.getByRole('button', { name: 'Local Model', exact: true }).click();
  const language = page.locator('#whisperLanguage');
  const save = page.getByRole('button', { name: 'Save Settings', exact: true });
  await language.clear();
  await expect(language).toHaveValue('');
  await language.fill('zh-Hant');
  await expect(page.getByText('Whisper will use “zh”.')).toBeVisible();
  await save.click();
  await speech();
  await expect(language).toHaveValue('zh');
  await language.fill('unsupported');
  await expect(page.getByText(/Unknown language code/)).toBeVisible();
  await save.click();
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('tabitomo_ai_settings')!).speechRecognition.whisperLanguage
  )).toBe('auto');
});
