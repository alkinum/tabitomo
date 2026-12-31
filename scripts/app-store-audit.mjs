import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const metadata = JSON.parse(await readFile('docs/app-store/metadata.json', 'utf8'));
const app = JSON.parse(await readFile('apps/mobile/app.json', 'utf8')).expo;
const live = process.argv.includes('--live');
const origin = process.env.TABITOMO_SITE_ORIGIN || (metadata.marketingUrl && new URL(metadata.marketingUrl).origin);
if (live) assert(origin && /^https:\/\//.test(origin) && new URL(origin).origin === origin,
  'Public hosting has been retired. Set TABITOMO_SITE_ORIGIN to a deployed HTTPS origin for --live checks.');
let checks = 0;
const check = (condition, message) => { assert(condition, message); checks++; };
check(metadata.version === app.version, 'Store and Expo versions must match.');
for (const [locale, data] of Object.entries(metadata.localizations)) {
  for (const [field, limit] of Object.entries({ name: 30, subtitle: 30, promotionalText: 170, keywords: 100, description: 4000, whatsNew: 4000 })) {
    check(typeof data[field] === 'string' && [...data[field]].length <= limit && data[field].trim().length > 0, `${locale}.${field} must be within ${limit} characters.`);
    check((await readFile(`docs/app-store/metadata/${locale}/${field}.txt`, 'utf8')).trim() === data[field], `${locale}.${field} text and JSON must match.`);
  }
}
const manifest = app.ios.privacyManifests;
check(manifest.NSPrivacyTracking === false, 'Tracking is not enabled.');
check(manifest.NSPrivacyCollectedDataTypes.length >= 4, 'Hosted user content and authenticated identities are disclosed.');
check(app.ios.infoPlist.ITSAppUsesNonExemptEncryption === undefined, 'Do not predeclare the export exemption without classification.');
const audio = app.plugins.find(plugin => Array.isArray(plugin) && plugin[0] === 'expo-audio')[1];
check(audio.enableBackgroundRecording === false && audio.enableBackgroundPlayback === false, 'No unused background audio.');
for (const [file, title] of [['privacy.html', 'Privacy policy'], ['privacy.zh-CN.html', '隐私政策'], ['support.html', 'Support / 使用帮助'], ['licenses.html', 'Open-source licenses']]) {
  const html = await readFile(`public/${file}`, 'utf8');
  check(html.includes(`<h1>${title}</h1>`) && html.includes('viewport'), `Public ${file} must be complete and responsive.`);
  if (live) {
    const response = await fetch(`${origin}/${file}`, { signal: AbortSignal.timeout(20_000) });
    const body = await response.text();
    check(response.ok && body.includes(`<h1>${title}</h1>`), `${file} is not publicly accessible with the expected content (HTTP ${response.status}).`);
  }
}
const notices = JSON.parse(await readFile('apps/mobile/src/licenses.json', 'utf8'));
const inventory = JSON.parse(await readFile('docs/app-store/license-inventory.json', 'utf8'));
const licensePage = await readFile('public/licenses.html', 'utf8');
check(notices.length > 0 && inventory.noticeGroups === notices.length, 'Regenerate the license inventory and mobile notices.');
const fromPage = [...licensePage.matchAll(/<details><summary>([^<]*)<\/summary><pre>([^<]*)<\/pre><\/details>/g)];
const unescapeText = text => text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&');
check(fromPage.length === notices.length && notices.every(({ title, text }, index) =>
  title && text && title === unescapeText(fromPage[index][1]) && text === unescapeText(fromPage[index][2])),
'The website and app must ship the same notices. Run pnpm store:prepare-pages.');
check(inventory.resolvedFromPinnedUpstream.every(item =>
  notices.some(({ title }) => title.includes(item.name + ' ' + item.version))),
'Rerun pnpm store:prepare-licenses to include the pinned notices in the app.');
const icon = await readFile('docs/app-store/assets/app-icon-1024.png');
check(icon.readUInt32BE(16) === 1024 && icon.readUInt32BE(20) === 1024, 'Store icon must be 1024 x 1024.');
check(![4, 6].includes(icon[25]), 'Store icon must not have alpha.');
const captures = JSON.parse(await readFile('docs/app-store/screenshots/manifest.json', 'utf8'));
check(captures.version === app.version && captures.buildNumber === app.ios.buildNumber, 'Screenshot version and build must match Expo.');
for (const family of ['iphone', 'ipad']) {
  for (const scene of ['01-day-trips', '02-itinerary', '03-map', '04-phrases', '05-translation']) {
    check(captures.screenshots.some(item => item.file === `${family}/${scene}.png`), `Missing ${family} screenshot for ${scene}.`);
  }
}
for (const item of captures.screenshots) {
  const png = await readFile(`docs/app-store/screenshots/${item.file}`);
  const expected = item.file.startsWith('iphone/') ? [1320, 2868] : [2064, 2752];
  check(png.readUInt32BE(16) === expected[0] && png.readUInt32BE(20) === expected[1] && png[25] === 2, `${item.file} must be native-size opaque RGB.`);
  check(createHash('sha256').update(png).digest('hex') === item.sha256, `${item.file} must match its provenance.`);
}
const routes = await readFile('public/_redirects', 'utf8');
check(routes.includes('/app / 200') && routes.includes('/app/* / 200') && routes.includes('/welcome / 200') && !/^\/\*\s+/m.test(routes), 'App rewrites must preserve legal pages and avoid Pages index.html canonical redirects.');
if (live) {
  for (const route of ['/app', '/app/guide', '/app/phrases', '/app/translate', '/welcome']) {
    const response = await fetch(`${origin}${route}`, { redirect: 'manual', signal: AbortSignal.timeout(20_000) });
    check(response.status === 200 && (await response.text()).includes('<div id="root">'), `${route} must serve the app shell without a canonical redirect.`);
  }
}
console.log(`App Store material/config checks passed: ${checks}. This does not certify review approval, public URLs unless --live is used, signed-device QA, real provider access or encryption classification. See docs/app-store/README.zh-CN.md.`);
