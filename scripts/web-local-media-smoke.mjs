// Opt-in live model check. Run against the production worker bundles and caches.
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spokenFixture } from './spoken-fixture.mjs';

const scratch = await mkdtemp(path.join(tmpdir(), 'tabitomo-media-'));
const cached = process.env.TABITOMO_MEDIA_FIXTURES;
const manifest = JSON.parse(await readFile('apps/mobile/src/offlineModels.json', 'utf8'));
const files = new Map();
const base = server => 'http://127.0.0.1:' + server.address().port;
let app;
let browser;
let models;

async function provide(id, name, url, sha256) {
  const file = cached ? path.join(cached, id, name) : path.join(scratch, id + '-' + name);
  if (!cached) execFileSync('curl', ['--proto', '=https', '-fsSL', '--retry', '2', '--max-time', '320', url, '-o', file]);
  const hash = createHash('sha256');
  for await (const part of createReadStream(file)) hash.update(part);
  expect(hash.digest('hex')).toBe(sha256);
  files.set('/' + id + '/' + name, file);
}

try {
  const audio = await spokenFixture(scratch);
  for (const pack of manifest.packs.filter(item => item.feature === 'asr')) {
    for (const file of pack.files) {
      await provide(pack.id, file.name.replace(/^base-/, '').replace('.int8', ''), file.url, file.sha256);
    }
  }
  await provide('whisper-base', 'silero_vad.onnx',
    'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx',
    '9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6');
  const unexpected = [];
  models = createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (req.url === '/temporarily-missing/model.onnx') {
      res.setHeader('Content-Type', 'text/html');
      return res.end('<!doctype html><title>Missing</title>');
    }
    if (req.url === '/sensevoice-small/silero_vad.onnx') { res.writeHead(404); return res.end(); }
    if (req.method !== 'GET' || !files.has(req.url)) {
      unexpected.push(req.url);
      res.writeHead(404);
      return res.end();
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    const stream = createReadStream(files.get(req.url));
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  });
  await new Promise(resolve => models.listen(0, '127.0.0.1', resolve));
  app = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0,
    headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } } });
  browser = await chromium.launch();
  const page = await browser.newPage();
  page.setDefaultTimeout(60000);
  await page.addInitScript(({ modelHost, sample }) => {
    const endpoint = 'http://127.0.0.1:18369/v1';
    const sense = location.search === '?sense';
    localStorage.setItem('tabitomo_ai_settings', JSON.stringify({
      generalAI: { endpoint, modelName: 'mock' }, translation: { outputMode: 'plain' },
      imageOCR: { provider: 'local-ppocr' },
      speechRecognition: { provider: 'local', localModelPath: modelHost + (sense ? '/sensevoice-small' : '/whisper-base'),
        localEngine: sense ? 'sensevoice' : 'whisper', vadMode: 'silero' },
    }));
    const original = window.fetch.bind(window);
    window.found = false;
    window.fetch = async (input, init) => {
      if (String(input) !== endpoint + '/chat/completions') return original(input, init);
      window.found = String(init.body).includes('Airport Express');
      return Response.json({ choices: [{ message: { content: '机场快线' } }] });
    };
    Object.defineProperty(navigator, 'mediaDevices', { value: { async getUserMedia() {
      const context = new AudioContext();
      await context.resume();
      const mic = context.createMediaStreamDestination();
      window.track = mic.stream.getAudioTracks()[0];
      window.playTicket = async () => {
        const source = context.createBufferSource();
        source.buffer = await context.decodeAudioData(Uint8Array.from(atob(sample), char => char.charCodeAt(0)).buffer);
        source.connect(mic);
        await new Promise(done => { source.onended = done; source.start(); });
      };
      return mic.stream;
    } } });
  }, { modelHost: base(models), sample: Buffer.from(audio).toString('base64') });
  const workspace = base(app.httpServer) + '/app/translate';
  await page.goto(workspace);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  const missing = base(models) + '/temporarily-missing/model.onnx';
  await page.evaluate(async url => (await fetch(url, { credentials: 'omit' })).text(), missing);
  for (const [variant, offline] of [['?whisper', false], ['?sense', false], ['?whisper', true], ['?sense', true]]) {
    await page.context().setOffline(offline);
    await page.goto(workspace + variant);
    // The recording is in English. Local models listen for the source language.
    await page.getByRole('combobox', { name: 'Source language' }).click();
    await page.getByRole('option', { name: 'English' }).click();
    await page.getByRole('button', { name: 'Start recording' }).click();
    await page.waitForFunction(() => Boolean(window.playTicket));
    await page.waitForTimeout(400);
    await page.evaluate(() => window.playTicket());
    await page.waitForTimeout(250);
    await page.getByRole('button', { name: 'Stop recording' }).click();
    await expect(page.getByLabel('Source text')).toHaveValue(/ticket.*airport/i, { timeout: 60000 });
    expect(await page.evaluate(() => window.track.readyState)).toBe('ended');
    console.log('Speech transcription and microphone release passed', variant.slice(1), offline ? 'offline' : 'online');
    expect(await page.evaluate(async url => Boolean(await caches.match(url)), missing),
      'An HTML fallback was cached in place of a missing model').toBe(false);
  }
  expect(unexpected).toEqual([]);
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 680;
    canvas.height = 162;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = '56px Arial';
    ctx.fillStyle = 'black';
    ctx.fillText('Airport Express', 40, 85);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  for (const offline of [false, true]) {
    await page.context().setOffline(offline);
    await page.reload();
    await page.getByRole('button', { name: 'Image input' }).click();
    await page.locator('input[type=file]').setInputFiles({ name: 'sign.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') });
    await expect(page.getByRole('img', { name: 'Translated', exact: true })).toBeVisible({ timeout: 90000 });
    expect(await page.evaluate(() => window.found)).toBe(true);
    console.log('Local PP-OCR and overlay passed', offline ? 'after an offline restart' : 'on first use');
  }
} finally {
  await browser?.close();
  models?.closeAllConnections();
  models?.close();
  await app?.close();
  await rm(scratch, { recursive: true, force: true });
}
