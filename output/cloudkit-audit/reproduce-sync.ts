// The original audit harness is preserved as reproduce-sync.before-fix.ts.
// Run the maintained regression suite for the corrected production coordinator.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const result = spawnSync('pnpm', ['--dir', 'packages/tabitomo-core', 'exec', 'tsx', '--test',
  'src/settingsSync.test.ts', 'src/settingsSyncStore.test.ts'], {
  cwd: fileURLToPath(new URL('../..', import.meta.url)), stdio: 'inherit',
});
process.exitCode = result.status ?? 1;
