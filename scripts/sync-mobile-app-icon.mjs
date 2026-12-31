import { access, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, '..');
const sourcePath = path.join(rootDir, 'public/icon.png');
const destinations = [
  path.join(rootDir, 'apps/mobile/assets/icon.png'),
  path.join(rootDir, 'docs/app-store/assets/app-icon-1024.png'),
  path.join(rootDir, 'apps/mobile/ios/tabitomo/Images.xcassets/AppIcon.appiconset/App-Icon-1024x1024@1x.png'),
];
const checkOnly = process.argv.includes('--check');
const unknownArguments = process.argv.slice(2).filter((argument) => argument !== '--check');

if (unknownArguments.length > 0) {
  console.error('Usage: node scripts/sync-mobile-app-icon.mjs [--check]');
  process.exit(1);
}

// Reuse the image engine already provided by the PWA asset generator.
const generatorRequire = createRequire(import.meta.resolve('@vite-pwa/assets-generator/package.json'));
const sharp = generatorRequire('sharp');

const visibleArtwork = await sharp(sourcePath)
  .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .resize(1024, 1024, { fit: 'fill' })
  .png()
  .toBuffer();

const extendedBackground = await sharp(visibleArtwork)
  .flatten({ background: '#2b9aff' })
  .blur(80)
  .png()
  .toBuffer();

const expectedIcon = await sharp(extendedBackground)
  .composite([{ input: visibleArtwork }])
  .removeAlpha()
  .png({ compressionLevel: 9, palette: false })
  .toBuffer();

const buddySource = path.join(rootDir, 'artwork/buddy.png');
const buddy = await sharp(buddySource).resize(320, 320).png({ compressionLevel: 9 }).toBuffer();
const android = await sharp(buddySource).resize(616, 616).extend({
  top: 204, bottom: 204, left: 204, right: 204, background: '#00000000',
}).png({ compressionLevel: 9 }).toBuffer();
const favicon = await sharp(expectedIcon).resize(64, 64).png().toBuffer();
const files = [
  ...destinations.map(destination => [destination, expectedIcon]),
  [path.join(rootDir, 'public/icons/buddy.png'), buddy],
  [path.join(rootDir, 'apps/mobile/assets/buddy.png'), buddy],
  [path.join(rootDir, 'apps/mobile/assets/favicon.png'), favicon],
  [path.join(rootDir, 'apps/mobile/assets/android-icon-foreground.png'), android],
];

if (checkOnly) {
  const mismatches = [];
  const pixels = buffer => sharp(buffer).raw().toBuffer({ resolveWithObject: true });
  for (const [destination, expected] of files) {
    try {
      await access(destination);
      const actual = await pixels(await readFile(destination));
      const reference = await pixels(expected);
      if (actual.info.width === reference.info.width && actual.info.height === reference.info.height
        && actual.info.channels === reference.info.channels && actual.data.equals(reference.data)) continue;
    } catch { /* Missing or invalid images are reported together. */ }
    mismatches.push(path.relative(rootDir, destination));
  }
  if (mismatches.length) {
    console.error('Run pnpm icons:sync-mobile to refresh ' + mismatches.join(', ') + '.');
    process.exit(1);
  }
  console.log('App, store, adaptive, Expo Web and Buddy images match the masters.');
} else {
  for (const [destination, expected] of files) await writeFile(destination, expected);
  console.log('Synced app icons and Buddy artwork.');
}
