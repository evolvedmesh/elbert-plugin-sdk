#!/usr/bin/env bun
// Packs the SDK and the React package into release/ as elbert-plugin-sdk.tgz and elbert-react.tgz, the files every
// GitHub release carries (`bunx -p <url> elbert-plugin init`). Run after scripts/set-version.ts.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dir, '..');
const out = path.join(root, 'release');
fs.mkdirSync(out, { recursive: true });
for (const [dir, file] of [
  [root, 'elbert-plugin-sdk.tgz'],
  [path.join(root, 'react'), 'elbert-react.tgz'],
] as const) {
  const run = Bun.spawnSync([process.execPath, 'pm', 'pack', '--filename', path.join(out, file), '--quiet'], {
    cwd: dir,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (run.exitCode !== 0 || !fs.existsSync(path.join(out, file))) {
    console.error(`✗ couldn't pack ${dir}: ${run.stderr.toString().trim()}`);
    process.exit(1);
  }
  console.log(`✓ release/${file}`);
}
