// Times the on-device OCR and speech models inside the installed app.
import { spawnSync } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { spokenFixture } from './spoken-fixture.mjs';

const usage = `Usage: pnpm ios:model-benchmark --device <id> [--photo <file>] [--json <file>]

Measures PP-OCR, Apple Vision, Whisper Base and SenseVoice on an iPhone: load
time, first run, median and slowest of 10 runs, memory and temperature.
Install the app first with "pnpm ios:install-device", then keep the iPhone
connected and unlocked. Missing models are downloaded once (about 410 MB).

  --device <id>      Name or identifier from "xcrun devicectl list devices".
  --simulator <id>   Use a booted simulator instead. This only checks the
                     benchmark: a simulator runs at the speed of the Mac.
  --photo <file>     Photo to read. Default: a screen with Japanese and English.
  --json <file>      Also save the result here.`;

const { values: options } = parseArgs({ options: {
  device: { type: 'string' }, simulator: { type: 'string' }, photo: { type: 'string' }, json: { type: 'string' },
  help: { type: 'boolean', short: 'h' },
} });
if (options.help || Boolean(options.device) === Boolean(options.simulator)) {
  console.log(usage);
  process.exit(options.help ? 0 : 1);
}

const root = path.resolve(import.meta.dirname, '..');
const bundleId = JSON.parse(await readFile(path.join(root, 'apps/mobile/app.json'), 'utf8')).expo.ios.bundleIdentifier;
const resultName = 'tabitomo-local-model-runtime-smoke-result.json';
const sceneName = 'tabitomo-smoke-scene.json';

const xcrun = (...args) => {
  const result = spawnSync('xcrun', args, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error((result.stderr || result.stdout || `xcrun ${args[0]} failed`).trim());
  return result.stdout.trim();
};

function phone(device) {
  const files = ['--device', device, '--domain-type', 'appDataContainer', '--domain-identifier', bundleId, '--quiet'];
  return {
    put: (file, name) => xcrun('devicectl', 'device', 'copy', 'to', ...files, '--source', file, '--destination', `Documents/${name}`),
    get: (name, file) => xcrun('devicectl', 'device', 'copy', 'from', ...files, '--source', `Documents/${name}`, '--destination', file),
    launch: () => xcrun('devicectl', 'device', 'process', 'launch', '--device', device, '--terminate-existing', bundleId),
  };
}

function simulator(device) {
  const documents = path.join(xcrun('simctl', 'get_app_container', device, bundleId, 'data'), 'Documents');
  return {
    put: (file, name) => copyFile(file, path.join(documents, name)),
    get: (name, file) => copyFile(path.join(documents, name), file),
    launch: () => xcrun('simctl', 'launch', '--terminate-running-process', device, bundleId),
  };
}

const scratch = await mkdtemp(path.join(tmpdir(), 'tabitomo-benchmark-'));
const local = name => path.join(scratch, name);
const app = options.device ? phone(options.device) : simulator(options.simulator);

async function runScene() {
  const waiting = { status: 'waiting', id: crypto.randomUUID() };
  await writeFile(local(resultName), JSON.stringify(waiting));
  await app.put(local(resultName), resultName);
  await app.launch();
  const deadline = Date.now() + 15 * 60_000;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 3000));
    // The app may be writing the file, or the phone may be busy for a moment.
    const result = await Promise.resolve().then(() => app.get(resultName, local('result.json')))
      .then(() => readFile(local('result.json'), 'utf8')).then(JSON.parse).catch(() => null);
    if (!result || result.status === 'waiting') continue;
    if (!result.passed) throw new Error(result.error || 'The app could not finish the benchmark.');
    return result;
  }
  throw new Error('No result after 15 minutes. Is the iPhone unlocked?');
}

let sceneSent = false;
try {
  await writeFile(local('speech.wav'), await spokenFixture(scratch));
  await app.put(local('speech.wav'), 'tabitomo-benchmark.wav');
  await app.put(path.resolve(options.photo ?? path.join(root, 'docs/app-store/screenshots/iphone/04-phrases.png')), 'tabitomo-benchmark-photo');
  await writeFile(local(sceneName), JSON.stringify({ scene: 'local-model-benchmark' }));
  sceneSent = true;
  await app.put(local(sceneName), sceneName);
  console.log('Running on the device. Keep it unlocked with the app open.');
  let result = await runScene();
  if (result.status === 'installed') result = await runScene();

  if (options.simulator) console.log('Simulator result: this is the speed of the Mac, not of an iPhone.');
  console.log(`Before loading a model: ${result.before.usedMB} MB in use`);
  console.table(Object.fromEntries(Object.entries(result.models).map(([id, model]) => [id, {
    'load ms': model.loadMs, 'first ms': model.firstMs, 'median ms': model.medianMs, 'slowest ms': model.slowestMs,
    'in use MB': model.usedMB, 'peak so far MB': model.peakMB, 'still free MB': model.availableMB || '-',
    heat: ['normal', 'fair', 'serious', 'critical'][model.thermalState], lines: model.lines ?? '-',
  }])));
  if (options.json) await writeFile(options.json, `${JSON.stringify(result, null, 2)}\n`);
} catch (error) {
  console.error(`error: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (sceneSent) {
    // Otherwise the app would run the benchmark at every launch.
    await writeFile(local(sceneName), '{}');
    await Promise.resolve().then(() => app.put(local(sceneName), sceneName)).catch(() => {
      console.error('The app will repeat the benchmark at every launch. Connect the iPhone and run this again, or reinstall the app.');
    });
  }
  await rm(scratch, { recursive: true, force: true });
}
