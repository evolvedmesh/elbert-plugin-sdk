#!/usr/bin/env bun
/**
 * Makes a new Elbert plugin from the SDK on GitHub, with nothing but Bun: no npm, no clone, no release download.
 *
 *   curl -fsSL https://raw.githubusercontent.com/evolvedmesh/elbert-plugin-sdk/main/create.ts | bun run - my-plugin
 *
 * On Windows (PowerShell), save it first:
 *
 *   irm https://raw.githubusercontent.com/evolvedmesh/elbert-plugin-sdk/main/create.ts -OutFile create.ts
 *   bun create.ts my-plugin
 *
 * It downloads the plugin SDK and its React package as they are at a branch or tag of the repository, packs them
 * into the new project's `vendor/` folder and makes the project there (`elbert-plugin init`). The project depends on
 * those tarballs, so it installs and builds anywhere, with nothing fetched from GitHub again. The SDK's repository
 * has them at its root and in `react/`; Elbert's, in `packages/plugin-sdk` and `packages/react`: either works.
 *
 *   [dir]            where to make it (default: here)
 *   --react          its page in React and CSS instead of Elbert's components
 *   --theme          a theme instead of a plugin (when the SDK has theme templates)
 *   --name "Name"    what users see          --id com.you.name   its id, which never changes once published
 *   --ref <ref>      the branch or tag to take the SDK from (default: main, the SDK of the latest release;
 *                    `dev` for the one in development, `v1.2.0` for a release's)
 *   --update         in an existing project: replace the SDK in vendor/ with the one at --ref (with --react,
 *                    add the React package too)
 *   --force          make it in a folder that isn't empty (existing files are kept)
 *   --repo <o/r>     another repository (a fork)            --from <dir>  a local clone instead of GitHub
 *
 * GITHUB_TOKEN (or GH_TOKEN), when set, is sent to GitHub: it lifts the API's limit of 60 requests an hour.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Where the two packages are in a repository: the SDK's own (at its root, React in `react/`) or Elbert's. */
const LAYOUTS = [
  { sdk: '', react: 'react' },
  { sdk: 'packages/plugin-sdk', react: 'packages/react' },
];
const SWITCHES = new Set(['react', 'theme', 'update', 'force', 'help']);

const flags: Record<string, string | boolean> = {};
const positional: string[] = [];
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i] as string;
  if (!a.startsWith('--')) positional.push(a);
  else if (SWITCHES.has(a.slice(2)) || argv[i + 1] === undefined || argv[i + 1]?.startsWith('--')) flags[a.slice(2)] = true;
  else flags[a.slice(2)] = argv[++i] as string;
}
const text = (name: string) => (typeof flags[name] === 'string' ? (flags[name] as string) : undefined);

if (flags.help) {
  console.log('bun create.ts [dir] [--react | --theme] [--name "Name"] [--id com.you.name] [--ref main|dev|v1.2.0] [--update] [--force]');
  process.exit(0);
}

const repo = text('repo') ?? 'evolvedmesh/elbert-plugin-sdk';
const ref = text('ref') ?? 'main';
const dir = path.resolve(positional[0] ?? '.');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'elbert-create-'));

try {
  const source = text('from') ? copyFrom(path.resolve(text('from') as string)) : await download();
  // Side by side in `work`, whatever the repository's layout: `init` finds the React package beside the SDK.
  const sdkDir = path.join(work, 'plugin-sdk');
  outsideTheWorkspace(sdkDir, path.join(work, 'react'));
  const { init, vendor } = await import(path.join(sdkDir, 'bin/init.ts'));

  if (flags.update) {
    update(vendor, sdkDir);
  } else {
    const made = init({
      dir,
      id: text('id'),
      name: text('name'),
      react: Boolean(flags.react),
      theme: Boolean(flags.theme),
      force: Boolean(flags.force),
      sdk: `file:${sdkDir}`,
    });
    const here = path.relative(process.cwd(), made.dir);
    const what = flags.theme ? 'theme' : 'plugin';
    console.log(`✓ Created ${what} "${made.name}" (${made.id}) in ${here || '.'}/, with the SDK from ${source}`);
    console.log(`\nNext:\n${here ? `  cd ${here}\n` : ''}  bun install\n  bun run dev     # builds, rebuilds on save, prints how to load it in Elbert`);
  }
} catch (e) {
  console.error(`✗ ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}

/** Fetches both packages' files at `ref` into `work`; answers where they came from. */
async function download(): Promise<string> {
  const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
  const headers: Record<string, string> = { 'User-Agent': 'elbert-plugin-create' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const get = async (url: string, what: string) => {
    const res = await fetch(url, { headers });
    if (res.ok) return res;
    // The commits API answers an unknown ref with 422.
    if (res.status === 404 || res.status === 422)
      throw new Error(`${what}: not found (is "${ref}" a branch or tag of ${repo}?${token ? '' : ' If the repository is private, set GITHUB_TOKEN.'})`);
    if (res.status === 403 || res.status === 429) {
      throw new Error(`${what}: GitHub refused (${res.status}); its API allows 60 requests an hour without GITHUB_TOKEN`);
    }
    throw new Error(`${what}: HTTP ${res.status}`);
  };

  // The commit, so every file comes from the same one even if the branch moves meanwhile.
  const commit = (await (await get(`https://api.github.com/repos/${repo}/commits/${encodeURIComponent(ref)}`, `${repo}@${ref}`)).json()) as {
    sha: string;
    commit: { tree: { sha: string } };
  };
  const tree = (await (await get(`https://api.github.com/repos/${repo}/git/trees/${commit.commit.tree.sha}?recursive=1`, 'the file list')).json()) as {
    tree: { path: string; type: string }[];
    truncated: boolean;
  };
  if (tree.truncated) throw new Error(`${repo} is too large to list; use --from with a clone`);
  const has = (file: string) => tree.tree.some((e) => e.path === file);
  const layout = LAYOUTS.find((l) => has(inside(l.sdk, 'bin/init.ts')) && has(inside(l.react, 'package.json')));
  if (!layout) throw new Error(`${repo}@${ref} has no plugin SDK that this script can use yet: try --ref dev`);
  const raw = (file: string) => `https://raw.githubusercontent.com/${repo}/${commit.sha}/${file}`;

  // Each file of either package, and where it goes in `work`.
  const files: [string, string][] = [];
  for (const [pkg, to] of [
    [layout.sdk, 'plugin-sdk'],
    [layout.react, 'react'],
  ] as const) {
    // What `bun pm pack` would ship: package.json and its `files`.
    const manifest = (await (await get(raw(inside(pkg, 'package.json')), inside(pkg, 'package.json'))).json()) as {
      files?: string[];
    };
    const shipped = ['package.json', ...(manifest.files ?? []).map((f) => f.replace(/^\.\//, '').replace(/\/$/, ''))];
    for (const entry of tree.tree) {
      if (entry.type !== 'blob' || (pkg && !entry.path.startsWith(`${pkg}/`))) continue;
      const rel = pkg ? entry.path.slice(pkg.length + 1) : entry.path;
      if (shipped.some((f) => rel === f || rel.startsWith(`${f}/`))) files.push([entry.path, `${to}/${rel}`]);
    }
  }

  // A few at a time: GitHub's raw host is fast, but not for hundreds of requests at once.
  for (let i = 0; i < files.length; i += 16) {
    await Promise.all(
      files.slice(i, i + 16).map(async ([file, to]) => {
        const bytes = await (await get(raw(file), file)).arrayBuffer();
        const target = path.join(work, to);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, new Uint8Array(bytes));
      }),
    );
  }
  return `${repo}@${ref} (${commit.sha.slice(0, 7)})`;
}

/** `--from <clone>`: the same two packages, from a folder. */
function copyFrom(clone: string): string {
  const layout = LAYOUTS.find((l) => fs.existsSync(path.join(clone, l.sdk, 'bin/init.ts')) && fs.existsSync(path.join(clone, l.react, 'package.json')));
  if (!layout) throw new Error(`${clone} has no plugin SDK`);
  for (const [pkg, to] of [
    [layout.sdk, 'plugin-sdk'],
    [layout.react, 'react'],
  ] as const) {
    const from = path.join(clone, pkg);
    // Only what is the package's: no installs, no build output, no git, and not the React package inside the SDK.
    const skip = new Set(['node_modules', '.git', 'dist', ...(to === 'plugin-sdk' && layout.react === 'react' ? ['react'] : [])]);
    fs.cpSync(from, path.join(work, to), {
      recursive: true,
      filter: (f) => {
        const rel = path.relative(from, f);
        return !rel || (!skip.has(rel.split(path.sep)[0] as string) && !rel.split(path.sep).includes('node_modules'));
      },
    });
  }
  return clone;
}

/**
 * The copies are packed outside the repository's workspace, where a `workspace:` version (the React package's dev
 * dependency on the SDK) can't be resolved: it becomes `*`. Nobody installs a tarball's dev dependencies anyway.
 */
function outsideTheWorkspace(...folders: string[]): void {
  for (const folder of folders) {
    const file = path.join(folder, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
      for (const [name, spec] of Object.entries<string>(pkg[field] ?? {})) {
        if (spec.startsWith('workspace:')) pkg[field][name] = '*';
      }
    }
    fs.writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
  }
}

/** `file` in the package at `pkg` (the repository's root when empty). */
function inside(pkg: string, file: string): string {
  return pkg ? `${pkg}/${file}` : file;
}

/** `--update`: packs the new SDK into the project's vendor/ and points package.json at it. */
function update(vendor: (folder: string, dir: string) => string, sdkDir: string): void {
  const file = path.join(dir, 'package.json');
  if (!fs.existsSync(file)) throw new Error(`${dir} has no package.json: --update is for an existing plugin`);
  const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
  const nameOf = (folder: string) => JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8')).name as string;
  const sdk = { name: nameOf(sdkDir), folder: sdkDir };
  const react = { name: nameOf(path.join(sdkDir, '..', 'react')), folder: path.join(sdkDir, '..', 'react') };
  // Where the project lists each: the SDK may be a dev dependency (a theme's).
  const listed = (name: string) =>
    pkg.dependencies?.[name] !== undefined ? 'dependencies' : pkg.devDependencies?.[name] !== undefined ? 'devDependencies' : undefined;
  if (!listed(sdk.name)) throw new Error(`${dir} doesn't depend on ${sdk.name}: is it a plugin made with this SDK?`);
  const wanted = [sdk, ...(listed(react.name) || flags.react ? [react] : [])];
  const kept = new Set<string>();
  const old = new Set<string>();
  for (const { name, folder } of wanted) {
    const field = listed(name) ?? 'dependencies';
    const before: unknown = pkg[field]?.[name];
    if (typeof before === 'string' && before.startsWith('file:./vendor/')) old.add(path.basename(before));
    const tarball = vendor(folder, dir);
    kept.add(path.basename(tarball));
    pkg[field] = { ...pkg[field], [name]: `file:./${tarball}` };
    console.log(`✓ ${name} → ${tarball}`);
  }
  // The tarballs this replaced.
  for (const f of old) if (!kept.has(f)) fs.rmSync(path.join(dir, 'vendor', f), { force: true });
  fs.writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
  console.log('\nNext: bun install');
}
