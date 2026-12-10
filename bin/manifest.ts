// The manifest rules and the source lint behind `elbert-plugin check`.
//
// `validateManifest` is the same rules Elbert applies at install time
// (`crates/elbert-plugins/src/manifest.rs`), wording included, so nothing
// fails later. `test/manifest-cases.json` (mirrored in Elbert's repository) holds cases both
// implementations are run against: change a rule here and there together.

import fs from 'node:fs';
import path from 'node:path';
import { LUCIDE_NAMES } from './lucide-names';

export const API_VERSION = 2;
export const PERMISSIONS = ['network', 'storage', 'process', 'player', 'library', 'playlists', 'lyrics', 'history'];
export const PLATFORMS = ['linux', 'windows', 'macos', 'android', 'ios'];
const ID_PATTERN = /^[a-z0-9]+(?:[.-][a-z0-9]+)+$/;
export const SEMVER = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const SHA256 = /^[0-9a-fA-F]{64}$/;

// biome-ignore lint/suspicious/noExplicitAny: the manifest is untrusted JSON, validated by hand below.
export type Manifest = Record<string, any>;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const present = (v: unknown) => v !== undefined && v !== null;

/** A path from the manifest stays inside the plugin. */
export const isSafeRelative = (p: unknown): p is string => {
  if (typeof p !== 'string') return false;
  const q = p.replaceAll('\\', '/');
  return !q.startsWith('/') && !q.split('/').includes('..') && !q.includes(':');
};

/** What is wrong with a parsed manifest; empty when it is fine. */
export function validateManifest(m: Manifest): string[] {
  if (typeof m !== 'object' || m === null || Array.isArray(m)) return ['elbert-plugin.json must be a JSON object.'];
  const problems: string[] = [];
  const stringList = (key: string, v: unknown): string[] => {
    if (!present(v)) return [];
    if (!Array.isArray(v) || v.some((i) => typeof i !== 'string')) {
      problems.push(`"${key}" must be a list of strings.`);
      return [];
    }
    return v;
  };
  const text = (key: string, required: boolean) => {
    const v = m[key];
    if (typeof v === 'string' && v.trim() !== '') return v.trim();
    // An optional field left blank ("author": "") is the same as absent.
    if (!required && (!present(v) || typeof v === 'string')) return '';
    problems.push(`"${key}" must be a non-empty string.`);
    return '';
  };

  const type = m.type;
  if (present(type) && type !== 'plugin' && type !== 'theme') {
    problems.push(`"type" must be "plugin" or "theme" (got "${String(type)}").`);
  }
  const isTheme = type === 'theme';

  const id = text('id', true);
  if (id && !ID_PATTERN.test(id)) {
    problems.push(`"id" must be reverse-DNS in lowercase, like com.example.my-plugin (got "${id}").`);
  }
  text('name', true);
  const version = text('version', true);
  if (version && !SEMVER.test(version)) problems.push(`"version" must be semver, like 1.2.0 (got "${version}").`);
  text('description', false);
  text('author', false);

  if (!Number.isInteger(m.apiVersion) || m.apiVersion < 1) {
    problems.push('"apiVersion" must be a positive integer.');
  } else if (m.apiVersion < API_VERSION && !isTheme) {
    problems.push(
      `this plugin was built for Elbert's plugin API ${m.apiVersion}; this Elbert needs ${API_VERSION}. Rebuild it with the current SDK (pages are TSX now).`,
    );
  } else if (m.apiVersion > API_VERSION) {
    problems.push(`this plugin needs plugin API ${m.apiVersion}; this Elbert has ${API_VERSION}. Update Elbert.`);
  }
  if ('ui' in m) problems.push('"ui" (Remote Flutter Widgets templates) is gone in API 2: pages are TSX.');

  const permissions = stringList('permissions', m.permissions);
  for (const p of permissions) {
    if (!PERMISSIONS.includes(p)) problems.push(`unknown permission "${p}" (known: ${PERMISSIONS.join(', ')}).`);
  }
  for (const p of stringList('platforms', m.platforms)) {
    if (!PLATFORMS.includes(p)) problems.push(`unknown platform "${p}" (known: ${PLATFORMS.join(', ')}).`);
  }

  if (isTheme) {
    // A theme is data, and may bring a script for its full-screen player (docs/player-themes.md) that runs only
    // while it is the theme in use. What belongs to a plugin's life does not belong in one.
    for (const k of ['android', 'migrate']) {
      if (present(m[k])) problems.push(`a theme cannot have "${k}".`);
    }
    if (permissions.length && !present(m.entry)) {
      problems.push('a theme asks for permissions only for its script ("entry").');
    }
    if (present(m.entry)) {
      if (typeof m.entry !== 'string' || m.entry.trim() === '') problems.push('"entry" must be a non-empty string.');
      else if (!isSafeRelative(m.entry.trim())) problems.push(`"entry" path "${m.entry}" must stay inside the plugin.`);
    }
    if (!present(m.theme)) problems.push('"theme" must be a non-empty string.');
    else if (!isSafeRelative(m.theme)) problems.push(`"theme" path "${m.theme}" must stay inside the plugin.`);
  } else {
    if (present(m.theme)) problems.push('"theme" is only for packages of type "theme".');
    if (typeof m.entry !== 'string' || m.entry.trim() === '') {
      problems.push('"entry" must be a non-empty string.');
    } else if (!isSafeRelative(m.entry.trim())) {
      problems.push(`"entry" path "${m.entry}" must stay inside the plugin.`);
    }
  }

  if (present(m.android) && isObject(m.android)) {
    stringList('android.runtimePackages', m.android.runtimePackages);
    const packs = m.android.runtimePacks;
    if (present(packs)) {
      const shape = '"android.runtimePacks" must be a list of { "package", "url", "sha256", "versionCode" } objects.';
      if (!Array.isArray(packs)) {
        problems.push(shape);
      } else {
        for (const pack of packs) {
          if (!isObject(pack) || typeof pack.package !== 'string' || !pack.package) {
            problems.push(shape);
            continue;
          }
          if (typeof pack.url !== 'string' || !pack.url.startsWith('https://')) {
            problems.push(`the "url" of runtime pack "${pack.package}" must be https.`);
          }
          if (typeof pack.sha256 !== 'string' || !SHA256.test(pack.sha256)) {
            problems.push(`the "sha256" of runtime pack "${pack.package}" must be 64 hex digits.`);
          }
          if (!Number.isInteger(pack.versionCode) || (pack.versionCode as number) < 1) problems.push(shape);
        }
      }
    }
  }
  if (present(m.migrate) && isObject(m.migrate)) {
    for (const k of ['settingsKeys', 'secureKeys', 'legacySources']) stringList(`migrate.${k}`, m.migrate[k]);
  }
  return problems;
}

// ---- Source lint -----------------------------------------------------------------------

/** Which permission each part of the `elbert` API needs. */
export const API_PERMISSIONS: Record<string, string> = {
  http: 'network',
  process: 'process',
  player: 'player',
  library: 'library',
  playlists: 'playlists',
  lyrics: 'lyrics',
  history: 'history',
};

/** Hooks of `@evolvedmesh/elbert-react` that call a part of the API for you. */
export const HOOK_PERMISSIONS: Record<string, string> = {
  usePlayer: 'player',
};

function* sourceFiles(dir: string): Generator<string> {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) yield* sourceFiles(abs);
    else if (/\.(tsx?|jsx?|mjs)$/.test(e.name) && !e.name.endsWith('.d.ts')) yield abs;
  }
}

/**
 * Things worth a look that are not wrong enough to fail a build: a permission
 * the code needs and the manifest doesn't ask for (the call will be refused),
 * one it asks for and never uses (the user is shown it at install), and an icon
 * name Elbert can't draw.
 */
export function lintSource(root: string, m: Manifest): string[] {
  const warnings: string[] = [];
  const declared = new Set<string>(Array.isArray(m.permissions) ? m.permissions : []);
  const used = new Map<string, string>();
  const badIcons = new Set<string>();
  const strip = (s: string) =>
    // Comments only, enough not to count a call a comment mentions.
    s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  for (const file of sourceFiles(path.join(root, 'src'))) {
    const text = strip(fs.readFileSync(file, 'utf8'));
    const rel = path.relative(root, file).split(path.sep).join('/');
    for (const [ns, perm] of Object.entries(API_PERMISSIONS)) {
      if (new RegExp(`\\belbert\\.${ns}\\b`).test(text) && !used.has(perm)) used.set(perm, `${rel} (elbert.${ns})`);
    }
    for (const [hook, perm] of Object.entries(HOOK_PERMISSIONS)) {
      if (new RegExp(`\\b${hook}\\s*\\(`).test(text) && !used.has(perm)) used.set(perm, `${rel} (${hook})`);
    }
    for (const match of text.matchAll(/\bicon(?:\s*=\s*|\s*:\s*)(?:\{\s*)?['"]([a-zA-Z0-9-]+)['"]/g)) {
      const name = match[1] as string;
      if (!LUCIDE_NAMES.has(name) && !LUCIDE_NAMES.has(kebab(name))) badIcons.add(`${name} (${rel})`);
    }
  }
  for (const [perm, where] of used) {
    if (!declared.has(perm)) {
      warnings.push(`${where} needs the "${perm}" permission, which elbert-plugin.json doesn't ask for: the call will be refused.`);
    }
  }
  if (fs.existsSync(path.join(root, 'src'))) {
    for (const perm of declared) {
      if (perm !== 'storage' && !used.has(perm) && Object.values(API_PERMISSIONS).includes(perm)) {
        warnings.push(`"${perm}" is asked for but nothing in src/ seems to use it: ask only for what you need.`);
      }
    }
  }
  for (const icon of badIcons) warnings.push(`icon "${icon.split(' ')[0]}" is not an icon Elbert can draw: ${icon}.`);
  if (typeof m.icon === 'string' && !LUCIDE_NAMES.has(m.icon) && !LUCIDE_NAMES.has(kebab(m.icon))) {
    warnings.push(`manifest icon "${m.icon}" is not an icon Elbert can draw (lucide.dev/icons).`);
  }
  return warnings;
}

/** `music4` → `music-4`, as Elbert's own icon lookup spells it. */
function kebab(name: string): string {
  let out = '';
  let prevAlpha = false;
  for (const c of name) {
    const upper = c >= 'A' && c <= 'Z';
    const digit = c >= '0' && c <= '9';
    if ((upper || (digit && prevAlpha)) && out) out += '-';
    prevAlpha = /[a-zA-Z]/.test(c);
    out += c.toLowerCase();
  }
  return out;
}
