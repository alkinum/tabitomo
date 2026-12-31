import assert from 'node:assert/strict';
import { readdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const limit = 25 * 1024 * 1024;
const files = [];
async function visit(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await visit(file);
    else if (entry.isFile()) files.push({ name: path.relative(root, file), bytes: (await stat(file)).size });
  }
}
await visit(root);
assert(files.some(file => file.name === 'index.html'), 'Build the Web app before checking Pages assets.');
const oversized = files.filter(file => file.bytes > limit);
assert(oversized.length === 0, `Cloudflare Pages has a 25 MiB per-file limit:\n${oversized.map(file => `${file.name}: ${(file.bytes / 1024 / 1024).toFixed(2)} MiB`).join('\n')}`);
const largest = files.reduce((left, right) => left.bytes > right.bytes ? left : right);
console.log(`Pages asset check passed: ${files.length} files; largest ${largest.name} (${(largest.bytes / 1024 / 1024).toFixed(2)} MiB).`);
