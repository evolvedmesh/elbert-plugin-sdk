#!/usr/bin/env bun
/**
 * elbert-plugin: builds, checks, packs and live-develops Elbert plugins (API 2).
 *
 *   init    [dir] [--theme] [--id com.example.x] [--name "X"]   scaffold a project
 *   build   bundle src/index.tsx (or .ts) into dist/plugin.js, copy the
 *           manifest and assets/ (a theme: its files, nothing to bundle)
 *   dev     build, then rebuild on every change; serve it to Elbert
 *   check   validate elbert-plugin.json (and theme.json) the way Elbert does
 *   pack    zip dist/ into <id>-<version>.elbx
 *   version <semver>   set the manifest's version (release tooling)
 *
 * QuickJS-ng implements ES2023 and has no modules, so the whole plugin becomes
 * one self-contained IIFE. Network and file access go through `elbert.*`;
 * there are no Node or Bun built-ins to bundle in.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { zipSync } from 'fflate';
import { dev as devLoop } from './dev';
import { init as scaffold } from './init';
import { lintSource, type Manifest, SEMVER, validateManifest } from './manifest';
import { themeFiles, validateTheme } from './theme';

type Flags = { _: string[]; [flag: string]: string | boolean | string[] };

const [, , command, ...rest] = process.argv;
const flags = parseFlags(rest);
const root = process.cwd();

const commands: Record<string, () => unknown> = { init, build, dev, check, pack, version, help };
// Through a promise so a command that throws synchronously (check) prints its
// message like the rest, not a stack trace.
Promise.resolve()
  .then(commands[command ?? ''] ?? help)
  .catch((e) => {
    console.error(`elbert-plugin: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  });

function parseFlags(args: string[]): Flags {
  const out: Flags = { _: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a.startsWith('--')) {
      const next = args[i + 1];
      if (next === undefined || next.startsWith('--')) out[a.slice(2)] = true;
      else {
        out[a.slice(2)] = next;
        i++;
      }
    } else out._.push(a);
  }
  return out;
}

function help() {
  console.log(`elbert-plugin <command>

  init     Create a working plugin project (a theme with --theme) in [dir]
  build    Bundle the plugin into dist/ (manifest, plugin.js, assets/)
  dev      Build, then rebuild on every change. Elbert restarts the plugin and
           reopens its pages with their state, and its log and errors print here.
           Load dist/ with Settings → Plugins → Developer → Load development
           folder, or connect another device (a phone) to the dev server it
           starts on your network
  check    Validate elbert-plugin.json (and a theme's files) the way Elbert does at
           install, and lint src/
  pack     Zip dist/ into <id>-<version>.elbx, ready to install
  version  Set the manifest's version (used by release tooling)

init:    [dir]  (default: here)   --theme   --id <com.example.x>   --name <Name>
         --force  scaffold into a non-empty folder (never overwrites a file)
Options: --entry <file> (default src/index.tsx, then src/index.ts)
         --out <dir> (default dist)   --minify   --to <dir> (pack)
dev:     --open [route]  navigate a connected Elbert there (default: the
                         plugin's first page)
         --port <n> (default 7357)   --host <addr> (default 0.0.0.0)
         --no-lan        serve nothing; this machine's folder only`);
}

function init() {
  const result = scaffold({
    dir: flags._[0] ?? '.',
    theme: Boolean(flags.theme),
    id: typeof flags.id === 'string' ? flags.id : undefined,
    name: typeof flags.name === 'string' ? flags.name : undefined,
    sdk: typeof flags.sdk === 'string' ? flags.sdk : undefined,
    force: Boolean(flags.force),
  });
  const here = path.relative(process.cwd(), result.dir);
  console.log(`✓ Created ${flags.theme ? 'theme' : 'plugin'} "${result.name}" (${result.id}) in ${here || '.'}/`);
  for (const f of result.files) console.log(`    ${f}`);
  console.log(`\nNext:\n${here ? `  cd ${here}\n` : ''}  bun install\n  bun run dev     # builds, rebuilds on save, prints how to load it in Elbert`);
}

function readManifest(): Manifest {
  const file = path.join(root, 'elbert-plugin.json');
  if (!fs.existsSync(file)) throw new Error('No elbert-plugin.json in this folder.');
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`elbert-plugin.json is not valid JSON: ${e instanceof Error ? e.message : e}`);
  }
}

function check(): Manifest {
  const m = readManifest();
  const problems = validateManifest(m);
  // A theme's own files are checked once its manifest names them properly.
  if (m.type === 'theme' && !problems.length) problems.push(...validateTheme(root, m));
  if (!problems.length && typeof m.entry === 'string') {
    try {
      entryPoint();
    } catch (e) {
      problems.push(e instanceof Error ? e.message : String(e));
    }
  }
  const warnings = problems.length ? [] : lintSource(root, m);
  for (const w of warnings) console.warn(`  ! ${w}`);
  if (problems.length) {
    for (const p of problems) console.error(`  ✗ ${p}`);
    throw new Error(`${problems.length} problem(s) in ${m.name ?? 'the plugin'}.`);
  }
  console.log(`✓ ${m.name} ${m.version} looks good${warnings.length ? ` (${warnings.length} warning(s))` : ''}.`);
  return m;
}

function version() {
  const v = flags._[0];
  if (!v || !SEMVER.test(v)) throw new Error('usage: elbert-plugin version <semver>');
  const m = readManifest();
  m.version = v;
  fs.writeFileSync(path.join(root, 'elbert-plugin.json'), `${JSON.stringify(m, null, 2)}\n`);
  console.log(`elbert-plugin.json → ${v}`);
}

function entryPoint(): string {
  if (typeof flags.entry === 'string') return flags.entry;
  for (const c of ['src/index.tsx', 'src/index.ts', 'src/main.tsx', 'src/main.ts']) {
    if (fs.existsSync(path.join(root, c))) return c;
  }
  throw new Error('No entry point: pass --entry or create src/index.tsx.');
}

function outDir(): string {
  return path.resolve(root, typeof flags.out === 'string' ? flags.out : 'dist');
}

async function build(): Promise<Manifest> {
  const m = check();
  // Empty dist/ rather than delete it: a running Elbert may be watching the
  // folder itself, and `.elbert/` holds development sessions.
  const out = outDir();
  if (fs.existsSync(out)) {
    for (const e of fs.readdirSync(out)) {
      if (e !== '.elbert') fs.rmSync(path.join(out, e), { recursive: true, force: true });
    }
  }
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'elbert-plugin.json'), `${JSON.stringify(m, null, 2)}\n`);
  const assets = path.join(root, 'assets');
  if (fs.existsSync(assets)) fs.cpSync(assets, path.join(out, 'assets'), { recursive: true });
  for (const file of themeFiles(root, m)) {
    fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
    fs.copyFileSync(path.join(root, file), path.join(out, file));
  }
  // A theme has no code to bundle.
  if (m.type === 'theme') {
    console.log(`✓ built ${path.relative(root, out) || '.'}/`);
    return m;
  }

  const result = await Bun.build({
    root,
    entrypoints: [path.resolve(root, entryPoint())],
    format: 'iife',
    target: 'browser',
    minify: Boolean(flags.minify),
    // The production JSX runtime: no per-element source positions in the shipped bundle.
    define: { 'process.env.NODE_ENV': '"production"' },
    sourcemap: 'external',
    // Report failures in result.logs rather than throwing.
    throw: false,
  });
  for (const log of result.logs) console.error(log);
  if (!result.success) throw new Error('The build failed.');
  const code = result.outputs.find((o) => o.kind === 'entry-point');
  const map = result.outputs.find((o) => o.kind === 'sourcemap');
  if (!code) throw new Error('The build produced no script.');
  const target = path.join(out, m.entry);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  await Bun.write(target, code);
  if (map) await Bun.write(`${target}.map`, map);
  console.log(`✓ built ${path.relative(root, out) || '.'}/`);
  return m;
}

function dev() {
  const port = typeof flags.port === 'string' ? Number(flags.port) : 7357;
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('--port must be a port number');
  return devLoop({
    root,
    outDir: outDir(),
    entry: readManifest().type === 'theme' ? '' : entryPoint(),
    check,
    readManifest,
    port,
    host: flags['no-lan'] ? false : typeof flags.host === 'string' ? flags.host : '0.0.0.0',
    open: flags.open === true ? true : typeof flags.open === 'string' ? flags.open : undefined,
  });
}

async function pack() {
  const out = outDir();
  if (!fs.existsSync(path.join(out, 'elbert-plugin.json'))) await build();
  const m = JSON.parse(fs.readFileSync(path.join(out, 'elbert-plugin.json'), 'utf8'));
  const files: Record<string, Uint8Array> = {};
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      // Never ship what development leaves behind (`.elbert/`), or source maps.
      if (e.name.startsWith('.') || e.name.endsWith('.map')) continue;
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) walk(abs);
      else files[path.relative(out, abs).split(path.sep).join('/')] = fs.readFileSync(abs);
    }
  };
  walk(out);
  const target = path.resolve(root, typeof flags.to === 'string' ? flags.to : '.', `${m.id}-${m.version}.elbx`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  // Already-compressed files gain nothing from deflate.
  const zipped = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, [v, { level: /\.(gz|zip|png|jpg|jpeg|webp)$/i.test(k) ? 0 : 9 }]])));
  fs.writeFileSync(target, zipped);
  console.log(`✓ ${path.relative(root, target)} (${(zipped.length / 1024).toFixed(0)} KB, ${Object.keys(files).length} files)`);
}
