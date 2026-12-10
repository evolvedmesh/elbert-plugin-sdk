// What a theme plugin's `theme.json` may say — the same rules Elbert applies at
// install time (`crates/elbert-ui/src/theme/pack.rs` there), so `check` finds
// the problems before a user does.

import fs from 'node:fs';
import path from 'node:path';
import * as components from '../src/components';
import { validateLayout } from './layout';

// biome-ignore lint/suspicious/noExplicitAny: theme.json is untrusted JSON, validated by hand below.
type Json = Record<string, any>;

export const COLOR_ROLES = [
  'primary',
  'onPrimary',
  'primaryContainer',
  'onPrimaryContainer',
  'secondary',
  'onSecondary',
  'secondaryContainer',
  'onSecondaryContainer',
  'tertiary',
  'onTertiary',
  'tertiaryContainer',
  'onTertiaryContainer',
  'error',
  'onError',
  'errorContainer',
  'onErrorContainer',
  'surface',
  'onSurface',
  'onSurfaceVariant',
  'surfaceDim',
  'surfaceBright',
  'surfaceContainerLowest',
  'surfaceContainerLow',
  'surfaceContainer',
  'surfaceContainerHigh',
  'surfaceContainerHighest',
  'outline',
  'outlineVariant',
  'inverseSurface',
  'onInverseSurface',
  'inversePrimary',
  'shadow',
  'scrim',
];
export const RADIUS_TOKENS = ['extraSmall', 'small', 'medium', 'large', 'largeIncreased', 'extraLarge', 'extraLargeIncreased'];

/** Text a theme may replace (Elbert's own text in the comments of docs/themes.md). */
export const STRING_KEYS = [
  'app.name',
  'app.byline',
  'nav.home',
  'nav.search',
  'nav.albums',
  'nav.artists',
  'nav.songs',
  'nav.playlists',
  'nav.statistics',
  'nav.createPlaylist',
  'home.recentlyPlayed',
  'player.notPlaying',
  'player.selectTrack',
  'song.nowPlaying',
];

export const SURFACE = ['radius', 'color', 'borderColor', 'borderWidth'];
/** Which fields each component honours. */
export const COMPONENTS: Record<string, string[]> = {
  card: [...SURFACE, 'padding'],
  songRow: [...SURFACE, 'hoverColor', 'activeColor', 'padding', 'gap', 'coverSize', 'coverRadius'],
  albumCard: SURFACE,
  artistCard: SURFACE,
  playerBar: SURFACE,
  sidebar: SURFACE,
  dock: SURFACE,
  dialog: SURFACE,
  sheet: SURFACE,
  menu: SURFACE,
  input: SURFACE,
  chip: SURFACE,
  navigationBar: SURFACE,
};
export const COMPONENT_RANGES: Record<string, [number, number]> = {
  radius: [0, 200],
  borderWidth: [0, 12],
  gap: [0, 64],
  coverSize: [16, 160],
  coverRadius: [0, 200],
};

/** What a background tree may be built from: the SDK's components, and text. */
const NODES = new Set(['#text', 'Fragment', ...Object.keys(components).filter((n) => /^[A-Z]/.test(n))]);

const COLOR_SETS = ['light', 'dark', 'amoled'];
const BUTTON_SHAPES = ['pill', 'rounded', 'square'];
const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const safe = (p: unknown): p is string => typeof p === 'string' && !p.startsWith('/') && !p.split(/[\\/]/).includes('..') && !p.includes(':');

/** The `typography.font` files a theme bundles. */
export function fontFiles(theme: Json): string[] {
  const files = theme.typography?.font?.files;
  return Array.isArray(files) ? files.filter((f): f is string => typeof f === 'string') : [];
}

/** Reads `theme.json` for the manifest, or undefined if it can't be read. */
export function readTheme(root: string, m: Json): Json | undefined {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, m.theme), 'utf8'));
  } catch {
    return undefined;
  }
}

/** What a theme's package leaves out: its sources, the vendored SDK and the tooling's files (`assets/` is copied apart). */
const NOT_THEME = new Set(['src', 'node_modules', 'dist', 'vendor', 'assets', 'package.json', 'tsconfig.json', 'bun.lock', 'elbert-plugin.json']);
/** The project's own papers at its root: a README, a licence, a changelog. */
const PAPERS = /^(readme|license|licence|changelog|contributing)(\..*)?$|\.(md|txt)$/i;

/**
 * Every file of a theme beyond the manifest and assets: theme.json, fonts, background and player trees, shaders and
 * images, wherever they are in the project (Elbert checks every `.wgsl` in the package).
 */
export function themeFiles(root: string, m: Json): string[] {
  if (m.type !== 'theme' || typeof m.theme !== 'string') return [];
  const files: string[] = [];
  const walk = (dir: string, rel: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.') || (!rel && (NOT_THEME.has(e.name) || e.name.endsWith('.elbx') || (e.isFile() && PAPERS.test(e.name))))) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), r);
      else if (e.isFile()) files.push(r);
    }
  };
  walk(root, '');
  return files.sort();
}

/** What is wrong with a background's component tree: unknown components and anything that implies code. */
function treeProblems(root: string, file: string): string[] {
  const abs = path.join(root, file);
  if (!fs.existsSync(abs)) return [`${file} does not exist`];
  let tree: unknown;
  try {
    tree = JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch (e) {
    return [`${file} is not valid JSON: ${e instanceof Error ? e.message : e}`];
  }
  const problems: string[] = [];
  const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
  const props = (value: unknown, at: string) => {
    if (Array.isArray(value)) for (const [i, v] of value.entries()) props(v, `${at}[${i}]`);
    else if (isObject(value)) {
      if ('$h' in value) problems.push(`${file}: ${at} is a handler, and a theme runs no code`);
      for (const [k, v] of Object.entries(value)) props(v, `${at}.${k}`);
    } else if (typeof value === 'string' && /^https?:\/\//i.test(value) && /\.(src|coverUrl|heroUrl|art|artDark|image)$/.test(at)) {
      problems.push(`${file}: ${at} must be a file in the theme, not a URL`);
    }
  };
  const node = (v: unknown, at: string) => {
    if (!isObject(v) || typeof v.t !== 'string') {
      problems.push(`${file}: ${at} must be a component: { "t": name, "p": props, "c": children }`);
      return;
    }
    if (!NODES.has(v.t)) problems.push(`${file}: ${at} names "${v.t}", which is not a component`);
    if (v.p !== undefined && !isObject(v.p)) problems.push(`${file}: ${at}.p must be an object`);
    else if (v.p !== undefined) props(v.p, `${at}.p`);
    if (v.c !== undefined && !Array.isArray(v.c)) problems.push(`${file}: ${at}.c must be a list`);
    else for (const [i, child] of (v.c ?? []).entries()) node(child, `${at}.c[${i}]`);
  };
  node(tree, 'tree');
  return problems;
}

export function validateTheme(root: string, m: Json): string[] {
  const problems: string[] = [];
  const file = m.theme;
  if (typeof file !== 'string' || file.trim() === '') return ['"theme" is required for a theme (e.g. "theme.json")'];
  if (!safe(file)) return ['"theme" must be a path inside the plugin'];
  const abs = path.join(root, file);
  if (!fs.existsSync(abs)) return [`${file} does not exist`];
  let t: Json;
  try {
    t = JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch (e) {
    return [`${file} is not valid JSON: ${e instanceof Error ? e.message : e}`];
  }
  if (typeof t !== 'object' || t === null || Array.isArray(t)) return [`${file} must be a JSON object`];

  const bad = (where: string, why: string) => problems.push(`${file}: "${where}" ${why}`);
  const hex = (where: string, v: unknown) => {
    if (typeof v !== 'string' || !HEX.test(v.trim())) bad(where, `must be a colour like #RRGGBB (got ${JSON.stringify(v)})`);
  };
  const inRange = (where: string, v: unknown, lo: number, hi: number) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) bad(where, `must be a number from ${lo} to ${hi}`);
  };

  if (t.seed !== undefined) hex('seed', t.seed);

  for (const [set, roles] of Object.entries(t.colors ?? {})) {
    if (!COLOR_SETS.includes(set)) {
      bad(`colors.${set}`, `is not a colour set (use ${COLOR_SETS.join(', ')})`);
      continue;
    }
    if (typeof roles !== 'object' || roles === null) {
      bad(`colors.${set}`, 'must map colour roles to colours');
      continue;
    }
    for (const [role, v] of Object.entries(roles)) {
      if (!COLOR_ROLES.includes(role)) bad(`colors.${set}.${role}`, 'is not a colour role');
      else hex(`colors.${set}.${role}`, v);
    }
  }

  const type = t.typography;
  if (type !== undefined) {
    if (type.fontFamily !== undefined && (typeof type.fontFamily !== 'string' || !type.fontFamily.trim()))
      bad('typography.fontFamily', 'must be a non-empty string');
    if (type.scale !== undefined) inRange('typography.scale', type.scale, 0.85, 1.25);
    const font = type.font;
    if (font !== undefined) {
      if (typeof font.family !== 'string' || !font.family.trim()) bad('typography.font.family', 'is required');
      if (!Array.isArray(font.files) || font.files.length === 0) bad('typography.font.files', 'must be a non-empty list');
      else {
        for (const f of font.files) {
          if (!safe(f)) bad('typography.font.files', `"${f}" must stay inside the theme`);
          else if (!/\.(ttf|otf)$/i.test(f)) bad('typography.font.files', `"${f}" must be a .ttf or .otf file`);
          else if (!fs.existsSync(path.join(root, f))) bad('typography.font.files', `${f} does not exist`);
        }
      }
    }
  }

  const shapes = t.shapes;
  if (shapes !== undefined) {
    if (shapes.scale !== undefined) inRange('shapes.scale', shapes.scale, 0, 2);
    if (shapes.buttons !== undefined && !BUTTON_SHAPES.includes(shapes.buttons)) bad('shapes.buttons', `must be one of ${BUTTON_SHAPES.join(', ')}`);
  }

  for (const [token, v] of Object.entries(t.shapes?.radii ?? {})) {
    if (!RADIUS_TOKENS.includes(token)) bad(`shapes.radii.${token}`, `is not a corner (use ${RADIUS_TOKENS.join(', ')})`);
    else inRange(`shapes.radii.${token}`, v, 0, 200);
  }

  for (const [name, style] of Object.entries(t.components ?? {}) as [string, Json][]) {
    const fields = COMPONENTS[name];
    if (!fields) {
      bad(`components.${name}`, `is not a component (use ${Object.keys(COMPONENTS).join(', ')})`);
      continue;
    }
    for (const [key, v] of Object.entries(style ?? {})) {
      const where = `components.${name}.${key}`;
      if (!fields.includes(key)) bad(where, `does nothing for ${name} (it uses ${fields.join(', ')})`);
      else if (key.endsWith('Color') || key === 'color') {
        if (typeof v !== 'string' || !(COLOR_ROLES.includes(v) || HEX.test(v))) bad(where, 'must be a colour role (like surfaceContainerHigh) or #RRGGBB');
      } else if (key === 'padding') {
        const ok =
          (typeof v === 'number' && v >= 0 && v <= 200) ||
          (Array.isArray(v) && [2, 4].includes(v.length) && v.every((n) => typeof n === 'number' && n >= 0 && n <= 200));
        if (!ok) bad(where, 'must be a number, [horizontal, vertical] or [left, top, right, bottom]');
      } else {
        const [lo, hi] = COMPONENT_RANGES[key];
        inRange(where, v, lo, hi);
      }
    }
  }

  for (const [key, v] of Object.entries(t.strings ?? {})) {
    if (!STRING_KEYS.includes(key)) bad(`strings.${key}`, `is not text a theme can change (use ${STRING_KEYS.join(', ')})`);
    else if (typeof v !== 'string' || v.length > 80) bad(`strings.${key}`, 'must be a string of at most 80 characters');
  }

  if (t.templates !== undefined && t.templates !== null && Object.keys(t.templates).length) {
    bad('templates', '(RFW slot templates) are not supported in API 2 yet');
  }

  const bg = t.background;
  if (bg !== undefined && bg !== null) {
    if (bg.ui !== undefined || bg.widget !== undefined) {
      bad('background', 'is a component tree in API 2: { "tree": "background.json", "dim": 0.3 }');
    } else if (typeof bg.tree !== 'string' || !bg.tree.trim()) bad('background', 'needs "tree" (a JSON component tree in the theme)');
    else if (!safe(bg.tree)) bad('background.tree', `path "${bg.tree}" must stay inside the theme`);
    else problems.push(...treeProblems(root, bg.tree));
    if (bg.dim !== undefined) inRange('background.dim', bg.dim, 0, 1);
  }

  if (t.player !== undefined && t.player !== null) problems.push(...playerProblems(root, file, t.player, typeof m.entry === 'string'));

  // How the pages are arranged: the layout format, checked as Elbert checks it.
  if (t.layouts !== undefined) {
    for (const p of validateLayout(t.layouts)) bad(p.where === 'layout' ? 'layouts' : `layouts.${p.where}`, p.why);
  }
  return problems;
}

/** `theme.json`'s `player` (docs/player-themes.md), checked as Elbert reads it (`elbert-ui`'s `player_pack.rs`). */
function playerProblems(root: string, file: string, player: unknown, hasScript: boolean): string[] {
  const problems: string[] = [];
  const bad = (where: string, why: string) => problems.push(`${file}: "${where}" ${why}`);
  const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (!isObject(player)) return [`${file}: "player" must be an object`];
  const known = (o: Json, at: string, keys: string[], what: string) => {
    for (const k of Object.keys(o)) if (!keys.includes(k)) bad(`${at}.${k}`, `is not ${what} (use ${keys.join(', ')})`);
  };
  const fileIn = (at: string, v: unknown, ext: string) => {
    if (typeof v !== 'string' || !v.trim().endsWith(ext)) return bad(at, `must name a ${ext} file in the theme`);
    const f = v.trim();
    if (!safe(f)) return bad(at, `path "${f}" must stay inside the theme`);
    if (ext === '.json') problems.push(...treeProblems(root, f));
    else if (!fs.existsSync(path.join(root, f))) bad(at, `${f} does not exist`);
  };
  const background = (v: unknown, at: string) => {
    if (!isObject(v)) return bad(at, 'must be an object');
    const fields: Record<string, string[]> = {
      aurora: ['type', 'colors', 'speed', 'intensity', 'grain', 'dim'],
      shader: ['type', 'shader', 'params', 'scale', 'feedback', 'dim'],
      tree: ['type', 'tree', 'dim'],
      none: ['type', 'color'],
    };
    const allowed = fields[v.type as string];
    if (!allowed) return bad(`${at}.type`, 'must be aurora, shader, tree or none');
    for (const k of Object.keys(v)) {
      if (!allowed.includes(k)) bad(`${at}.${k}`, `does nothing for a ${v.type} background (it uses ${allowed.join(', ')})`);
    }
    const range = (key: string, lo: number, hi: number) => {
      const n = v[key];
      if (n !== undefined && n !== null && (typeof n !== 'number' || !Number.isFinite(n) || n < lo || n > hi)) {
        bad(`${at}.${key}`, `must be a number from ${lo} to ${hi}`);
      }
    };
    const flag = (key: string) => {
      if (v[key] !== undefined && v[key] !== null && typeof v[key] !== 'boolean') bad(`${at}.${key}`, 'must be true or false');
    };
    range('dim', 0, 1);
    if (v.type === 'aurora') {
      if (v.colors !== undefined && v.colors !== null && v.colors !== 'cover' && v.colors !== 'theme') {
        bad(`${at}.colors`, `must be cover or theme (got ${JSON.stringify(v.colors)})`);
      }
      range('speed', 0.1, 4);
      range('intensity', 0, 2);
      flag('grain');
    } else if (v.type === 'shader') {
      fileIn(`${at}.shader`, v.shader, '.wgsl');
      const params = v.params;
      if (params !== undefined && params !== null) {
        if (!Array.isArray(params) || params.length > 16) bad(`${at}.params`, 'must be a list of at most 16 numbers');
        else if (!params.every((n) => typeof n === 'number' && Number.isFinite(n))) bad(`${at}.params`, 'must be numbers');
      }
      range('scale', 0.25, 1);
      flag('feedback');
    } else if (v.type === 'tree') {
      fileIn(`${at}.tree`, v.tree, '.json');
    } else if (v.color !== undefined && v.color !== null) {
      if (typeof v.color !== 'string' || !(COLOR_ROLES.includes(v.color) || HEX.test(v.color.trim()))) {
        bad(`${at}.color`, 'must be a colour role (like surface) or #RRGGBB');
      }
    }
  };

  known(player, 'player', ['background', 'artworkColors', 'wide', 'phone', 'tv'], 'a player option');
  if (player.background !== undefined && player.background !== null) background(player.background, 'player.background');
  if (player.artworkColors !== undefined && player.artworkColors !== null && typeof player.artworkColors !== 'boolean') {
    bad('player.artworkColors', 'must be true or false');
  }
  for (const kind of ['wide', 'phone', 'tv']) {
    const at = `player.${kind}`;
    const v = player[kind];
    if (v === undefined || v === null) continue;
    if (typeof v === 'string') {
      fileIn(at, v, '.json');
      continue;
    }
    if (!isObject(v)) {
      bad(at, 'must be a tree file or { "tree" | "page", "background" }');
      continue;
    }
    known(v, at, ['tree', 'page', 'background'], 'a layout option');
    const tree = v.tree ?? null;
    const page = v.page ?? null;
    if (tree !== null && page !== null) bad(at, 'takes a "tree" or a "page", not both');
    else if (tree !== null) fileIn(`${at}.tree`, tree, '.json');
    else if (page !== null) {
      if (typeof page !== 'string' || !page.trim()) bad(`${at}.page`, "must be the name of a page of the theme's script");
      else if (!hasScript) bad(`${at}.page`, 'needs the theme\'s script: add "entry" to elbert-plugin.json');
    }
    if (v.background !== undefined && v.background !== null) background(v.background, `${at}.background`);
  }
  return problems;
}
