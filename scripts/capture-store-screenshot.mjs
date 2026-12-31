import { execFileSync } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
const argument = name => process.argv[process.argv.indexOf(name) + 1];
const device = process.argv.includes('--device') ? argument('--device') : '';
const family = process.argv.includes('--family') ? argument('--family') : '';
const name = process.argv.includes('--name') ? argument('--name') : '';
if (!/^[A-Fa-f0-9-]{36}$/.test(device) || !['iphone', 'ipad'].includes(family) || !/^[a-z0-9-]+$/.test(name)) {
  throw new Error('Usage: node scripts/capture-store-screenshot.mjs --device UUID --family iphone|ipad --name 01-translation [--device-set PATH]. Prepare the real app screen in that simulator first.');
}
const set = process.argv.includes('--device-set') ? ['--set', argument('--device-set')] : [];
const output = path.resolve('docs/app-store/screenshots', family, `${name}.png`);
await mkdir(path.dirname(output), { recursive: true });
execFileSync('xcrun', ['simctl', ...set, 'status_bar', device, 'override', '--time', '9:41', '--batteryState', 'discharging', '--batteryLevel', '100']);
try {
  execFileSync('xcrun', ['simctl', ...set, 'io', device, 'screenshot', '--type=png', output], { stdio: 'inherit' });
} finally {
  execFileSync('xcrun', ['simctl', ...set, 'status_bar', device, 'clear']);
}
const png = await readFile(output);
const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
const allowed = family === 'iphone' ? [[1320, 2868], [1290, 2796]] : [[2064, 2752], [2048, 2732]];
if (!allowed.some(([w, h]) => width === w && height === h)) throw new Error(`Screenshot is ${width}x${height}, not a prepared ${family} store size. Do not upload it; choose the correct simulator.`);
console.log(`${output}: ${width}x${height}. This is a raw capture: convert to RGB without alpha before upload. Inspect it for actual app content, sensitive data, permission sheets, simulator UI and test labels before submission. This script does not verify the displayed content.`);
