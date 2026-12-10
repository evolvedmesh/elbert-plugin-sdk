/**
 * What a plugin author does first, both ways the docs give: `create.ts` piped into Bun (from this checkout, not
 * GitHub), and `init` run from the packed SDK with `bunx -p`, as a release ships it. Each new project is installed,
 * checked, built and packed, once with Elbert's components and once with React (`--react`), and as a theme when the
 * SDK has theme templates; then `--update --react` adds React to the first, and `--update` renews the theme's SDK.
 * It works in the SDK's own repository (the SDK at its root, React in `react/`) and in Elbert's (`packages/`).
 *
 *   bun scripts/try-init.ts [--keep]          (in the SDK's folder)
 *
 * Fails on the first step that fails. Outside the repository's workspace, so nothing here leaks into it; `--keep`
 * leaves the folder (its path is printed).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { reactFolder } from '../bin/init';

const sdkDir = path.resolve(import.meta.dir, '..');
const reactDir = reactFolder(sdkDir);
// The repository `--from` copies from: the SDK's own (React inside it) or Elbert's (`packages/plugin-sdk`).
const repo = reactDir.startsWith(sdkDir + path.sep) ? sdkDir : path.resolve(sdkDir, '..', '..');
const hasThemes = fs.existsSync(path.join(sdkDir, 'bin', 'theme.ts'));
const keep = process.argv.includes('--keep');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'elbert-try-init-'));

function run(cmd: string[], cwd: string): string {
  const p = Bun.spawnSync(cmd, { cwd, stdout: 'pipe', stderr: 'pipe', env: { ...process.env, NO_COLOR: '1' } });
  const out = `${p.stdout.toString()}${p.stderr.toString()}`;
  if (p.exitCode !== 0) throw new Error(`${cmd.slice(1).join(' ')} failed in ${cwd}\n${out}`);
  return out;
}

try {
  // The names a release gives them (.github/workflows/build.yml, the `sdk` job).
  const sdk = path.join(work, 'elbert-plugin-sdk.tgz');
  run([process.execPath, 'pm', 'pack', '--filename', sdk, '--quiet'], sdkDir);
  run([process.execPath, 'pm', 'pack', '--filename', path.join(work, 'elbert-react.tgz'), '--quiet'], reactDir);
  console.log('✓ packed the SDK and @evolvedmesh/elbert-react');

  // Install, check, build and pack a project, and look at what came out.
  const works = (dir: string, expect: readonly string[]) => {
    run([process.execPath, 'install'], dir);
    run([process.execPath, 'run', 'check'], dir);
    run([process.execPath, 'run', 'build'], dir);
    run([process.execPath, 'run', 'pack'], dir);
    for (const f of expect) {
      if (!fs.existsSync(path.join(dir, 'dist', f))) throw new Error(`${dir}: no dist/${f}`);
    }
    if (!fs.readdirSync(dir).some((f) => f.endsWith('.elbx'))) throw new Error(`${dir}: no .elbx`);
  };
  const templates = [
    ['kit-page', [], ['plugin.js']],
    ['react-page', ['--react'], ['plugin.js', 'plugin.css']],
  ] as const;

  // `bunx -p <release tarball> elbert-plugin init`.
  for (const [name, flags, expect] of templates) {
    run([process.execPath, 'x', '-p', sdk, 'elbert-plugin', 'init', name, ...flags], work);
    const dir = path.join(work, name);
    const deps = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).dependencies;
    if (!String(deps['@evolvedmesh/elbert-plugin-sdk']).endsWith('elbert-plugin-sdk.tgz')) {
      throw new Error(`${name} depends on ${deps['@evolvedmesh/elbert-plugin-sdk']}, not the tarball it was made from`);
    }
    works(dir, expect);
    console.log(`✓ init ${flags.join(' ') || '(components)'}: install, check, build and pack work`);
  }

  // create.ts, the way the docs run it (piped into `bun run -`), from this checkout rather than GitHub.
  const script = fs.readFileSync(path.join(sdkDir, 'create.ts'));
  const create = (cwd: string, ...args: string[]) => {
    const p = Bun.spawnSync([process.execPath, 'run', '-', ...args, '--from', repo], {
      cwd,
      stdin: script,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    if (p.exitCode !== 0) throw new Error(`create ${args.join(' ')} failed\n${p.stdout}${p.stderr}`);
  };
  for (const [name, flags, expect] of templates) {
    create(work, `created-${name}`, ...flags);
    works(path.join(work, `created-${name}`), expect);
    console.log(`✓ create.ts ${flags.join(' ') || '(components)'}: install, check, build and pack work`);
  }
  const vendored = (pkg: Record<string, Record<string, string>>, name: string, field = 'dependencies') => {
    const spec = pkg[field]?.[name] ?? '';
    const file = spec.replace(/^file:\.\//, '');
    if (!spec.startsWith('file:./vendor/') || !file.endsWith('.tgz')) throw new Error(`${name} is ${spec || 'missing'}`);
    return file;
  };
  if (hasThemes) {
    create(work, 'created-theme', '--theme');
    const theme = path.join(work, 'created-theme');
    works(theme, ['theme.json']);
    // --update renews the SDK of a theme too, where it is a dev dependency, and removes the tarball it replaces.
    const read = () => JSON.parse(fs.readFileSync(path.join(theme, 'package.json'), 'utf8'));
    const before = vendored(read(), '@evolvedmesh/elbert-plugin-sdk', 'devDependencies');
    fs.renameSync(path.join(theme, before), path.join(theme, before.replace(/\.tgz$/, '-old.tgz')));
    const pkg = read();
    pkg.devDependencies['@evolvedmesh/elbert-plugin-sdk'] = `file:./${before.replace(/\.tgz$/, '-old.tgz')}`;
    fs.writeFileSync(path.join(theme, 'package.json'), JSON.stringify(pkg));
    create(theme, '.', '--update');
    const after = vendored(read(), '@evolvedmesh/elbert-plugin-sdk', 'devDependencies');
    const left = fs.readdirSync(path.join(theme, 'vendor'));
    if (left.length !== 1 || `vendor/${left[0]}` !== after) throw new Error(`--update left vendor/ as ${left.join(', ')}`);
    run([process.execPath, 'install'], theme);
    run([process.execPath, 'run', 'build'], theme);
    console.log('✓ create.ts --theme: install, check, build and pack work, and --update renews its SDK');
  }
  // --update --react on a project of Elbert's components adds @evolvedmesh/elbert-react beside the SDK.
  const kit = path.join(work, 'created-kit-page');
  create(kit, '.', '--update', '--react');
  vendored(JSON.parse(fs.readFileSync(path.join(kit, 'package.json'), 'utf8')), '@evolvedmesh/elbert-react');
  run([process.execPath, 'install'], kit);
  run([process.execPath, 'run', 'build'], kit);
  console.log('✓ create.ts --update --react: adds @evolvedmesh/elbert-react, and the project still builds');
} catch (e) {
  console.error(`✗ ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
} finally {
  if (keep) console.log(`kept ${work}`);
  else fs.rmSync(work, { recursive: true, force: true });
}
