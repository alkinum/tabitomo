import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';

const ASSET_ORIGIN = 'https://huggingface.co';
const manifest = JSON.parse(await readFile(new URL('../apps/mobile/src/offlineModels.json', import.meta.url), 'utf8'));
const offline = process.argv.includes('--offline');
const MODELS = [
  {
    id: 'whisper-base',
    feature: 'asr',
    runtime: 'sherpa-onnx-ios',
    requiredFiles: ['base-encoder.int8.onnx', 'base-decoder.int8.onnx', 'base-tokens.txt'],
  },
  {
    id: 'sensevoice-small',
    feature: 'asr',
    runtime: 'sherpa-onnx-ios',
    requiredFiles: ['model.int8.onnx', 'tokens.txt'],
  },
  {
    id: 'ppocr-v6-small',
    feature: 'ocr',
    runtime: 'onnxruntime-mobile',
    requiredFiles: ['det.onnx', 'rec.onnx', 'dict.txt'],
  },
];

const failures = [];
const passed = [];
const assert = (condition, message) => {
  if (condition) passed.push(message);
  else failures.push(message);
};

for (const expected of MODELS) {
  assert(manifest.schemaVersion === 1 && manifest.packs?.length === MODELS.length, 'The bundled catalog is complete');
  const pack = manifest.packs?.find(entry => entry.id === expected.id);
  assert(pack, expected.id + ' is in the app catalog');
  if (!pack) continue;
  const archived = JSON.parse(await readFile(new URL('../output/model-manifests/' + expected.id + '.json', import.meta.url), 'utf8')).packs[0];
  assert(pack.id === expected.id, `${expected.id} manifest ID matches the fixed app model`);
  assert(pack.feature === expected.feature, `${expected.id} feature matches`);
  assert(pack.runtime === expected.runtime, `${expected.id} runtime matches`);
  assert(typeof pack.license === 'string' && pack.license.length > 0, `${expected.id} records a redistribution license`);
  assert(Array.isArray(pack.files) && pack.files.length > 0, `${expected.id} contains runtime files`);
  const fileNames = new Set((pack.files || []).map((file) => file.name));
  for (const requiredFile of expected.requiredFiles) {
    assert(fileNames.has(requiredFile), `${expected.id} contains required runtime file ${requiredFile}`);
  }

  let totalBytes = 0;
  for (const file of pack.files || []) {
    assert(typeof file.name === 'string' && !/[\\/]|\.\./.test(file.name), `${expected.id}/${file.name} has a safe flat file name`);
    assert(typeof file.sha256 === 'string' && /^[a-f0-9]{64}$/.test(file.sha256), `${expected.id}/${file.name} has SHA-256 metadata`);
    assert(Number.isSafeInteger(file.bytes) && file.bytes > 0, `${expected.id}/${file.name} has byte metadata`);
    assert(typeof file.url === 'string' && file.url.startsWith(ASSET_ORIGIN + '/') && /\/resolve\/[a-f0-9]{40}\//.test(file.url), `${expected.id}/${file.name} uses the fixed asset origin`);
    totalBytes += file.bytes || 0;

    const previous = archived.files.find(candidate => candidate.name === file.name);
    assert(previous?.sha256 === file.sha256 && previous.bytes === file.bytes, file.name + ' matches the archived runtime');
    if (offline) continue;
    if (!file.url.startsWith(ASSET_ORIGIN + '/')) continue;
    console.log('Verifying pinned file ' + file.name);
    const download = spawn('curl', ['--disable', '--fail', '--silent', '--show-error', '--location',
      '--proto', '=https', '--proto-redir', '=https', '--max-time', '240', file.url],
    { stdio: ['ignore', 'pipe', 'inherit'] });
    const result = once(download, 'close');
    const hash = createHash('sha256');
    let bytes = 0;
    for await (const chunk of download.stdout) { hash.update(chunk); bytes += chunk.length; }
    const [code] = await result;
    assert(code === 0, file.name + ' is reachable');
    assert(bytes === file.bytes && hash.digest('hex') === file.sha256, file.name + ' downloaded bytes match the catalog');
  }
  assert(totalBytes === pack.bytes, `${expected.id} total bytes match its files`);
}

for (const message of passed) console.log(`ok - ${message}`);
for (const message of failures) console.error(`not ok - ${message}`);
if (failures.length) {
  console.error(`Mobile model asset check failed: ${failures.length}/${passed.length + failures.length} checks failed.`);
  process.exit(1);
}
console.log(`Mobile model asset check passed: ${passed.length} checks.`);
