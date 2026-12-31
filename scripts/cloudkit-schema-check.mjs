import { readFile, mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Read-only: never imports, resets or deploys a schema, or queries private data.
const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const live = args.includes('--live') || args.includes('--require-production');
const requireProduction = args.includes('--require-production');
const outIndex = args.indexOf('--out');
const out = outIndex >= 0 ? args[outIndex + 1] : null;
if (outIndex >= 0 && (!out || out.startsWith('--'))) throw new Error('--out requires a JSON file path');
for (const [index, argument] of args.entries()) {
  if (!['--live', '--require-production', '--out'].includes(argument) && !(outIndex >= 0 && index === outIndex + 1)) {
    throw new Error(`Unknown argument: ${argument}`);
  }
}
const team = 'PB8H83VL3Z';
const container = 'iCloud.com.backrunner.tabitomo';
const expected = await readFile(path.join(root, 'schemas/cloudkit/development.ckdb'), 'utf8');
const normalize = value => value.replace(/\s+/g, ' ').trim();
const checks = [];
const check = (name, passed) => checks.push({ name, passed });
const settingsType = expected.match(/RECORD TYPE TabitomoSettings\s*\(([\s\S]*?)\);/)?.[1] ?? '';
check('The schema defines TabitomoSettings', Boolean(settingsType));
check('payload is an encrypted string', /\bpayload\s+ENCRYPTED STRING\s*,/.test(settingsType));
check('updatedAt is a double', /\bupdatedAt\s+DOUBLE\s*,/.test(settingsType));
check('Settings read/write access is creator-only', /GRANT READ, WRITE TO "_creator"/.test(settingsType)
  && !/GRANT[^\n]*(?:READ|WRITE)[^\n]*"_(?:world|icloud)"/.test(settingsType));
check('Encrypted payload has no index', !/\bpayload[^\n]*(?:QUERYABLE|SORTABLE|SEARCHABLE)/.test(settingsType));
const journalType = expected.match(/RECORD TYPE TabitomoJournal\s*\(([\s\S]*?)\);/)?.[1] ?? '';
check('Travel uses a separate, unindexed asset', /\bcontents\s+ASSET\s*,/.test(journalType)
  && /\bupdatedAt\s+DOUBLE\s*,/.test(journalType) && !/QUERYABLE|SEARCHABLE|SORTABLE/.test(journalType));
check('Travel read/write access is creator-only', /GRANT READ, WRITE TO "_creator"/.test(journalType)
  && !/GRANT[^\n]*(?:READ|WRITE)[^\n]*"_(?:world|icloud)"/.test(journalType));
const config = JSON.parse(await readFile(path.join(root, 'apps/mobile/app.json'), 'utf8'));
check('Native bundle retains the registered iCloud container', config.expo.ios.bundleIdentifier === 'com.alkinum.tabitomo'
  && config.expo.ios.entitlements['com.apple.developer.icloud-container-identifiers']?.includes(container));
const native = await readFile(path.join(root, 'packages/tabitomo-native-cloudkit/ios/TabitomoNativeCloudKitModule.swift'), 'utf8');
check('The native module uses the retained container and new record protocol',
  native.includes(`CKContainer(identifier: "${container}")`) && native.includes('recordName: "settings-v2"'));

check('The journal uses a private CKAsset with account and change tag checks',
  ['privateCloudDatabase', 'recordName: "journeys-v1"', 'journalRecordType = "TabitomoJournal"',
    'record["contents"] = CKAsset', '.completeFileProtection', '.ifServerRecordUnchanged',
    'withConfirmedAccount(expectedAccount', 'loadJournalAsync', 'saveJournalAsync'].every(value => native.includes(value)));

let developmentMatches = null;
let productionMatches = null;
if (live) {
  const directory = await mkdtemp(path.join(tmpdir(), 'tabitomo-schema-check-'));
  const run = promisify(execFile);
  try {
    for (const environment of ['development', 'production']) {
      const file = path.join(directory, `${environment}.ckdb`);
      await run('xcrun', ['cktool', 'export-schema', '--team-id', team, '--container-id', container,
        '--environment', environment, '--output-file', file], { timeout: 30_000 });
      const matches = normalize(await readFile(file, 'utf8')) === normalize(expected);
      if (environment === 'development') {
        developmentMatches = matches;
        check('Development matches the versioned schema', matches);
      } else {
        productionMatches = matches;
        if (requireProduction) check('Production matches the versioned schema', matches);
      }
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
const report = {
  checkedAt: new Date().toISOString(), team, container, readOnly: true,
  checks, developmentMatches, productionMatches,
  note: 'Schema checks do not prove signed-device sync or TestFlight behavior.',
};
if (out) {
  const destination = path.resolve(root, out);
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, JSON.stringify(report, null, 2) + '\n');
}
for (const item of checks) console.log(`${item.passed ? 'ok' : 'not ok'} - ${item.name}`);
if (live) console.log(`Production deployed: ${productionMatches ? 'yes' : 'no'}. Signed-device acceptance is separate.`);
process.exitCode = checks.some(item => !item.passed) ? 1 : 0;
