#!/usr/bin/env bun
// Builds every sample in examples/ with the CLI itself, as `bun run check` does.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dir, '..');
const cli = path.join(root, 'bin/elbert-plugin.ts');
for (const name of fs.readdirSync(path.join(root, 'examples')).sort()) {
  const dir = path.join(root, 'examples', name);
  if (!fs.existsSync(path.join(dir, 'elbert-plugin.json'))) continue;
  const run = Bun.spawnSync([process.execPath, cli, 'build'], { cwd: dir, stdout: 'inherit', stderr: 'inherit' });
  if (run.exitCode !== 0) {
    console.error(`✗ examples/${name} did not build`);
    process.exit(1);
  }
}
