/**
 * The one way a plugin's script is bundled, for `build` and the development loop.
 *
 * Besides the script and its source map, a plugin whose code imports CSS (`import './app.css'`, CSS
 * modules `import s from './x.module.css'`) gets that CSS bundled into one file beside the entry:
 * `plugin.js` → `plugin.css`. Elbert reads it for the page's HTML elements (see docs/react.md).
 *
 * A plugin that uses `@evolvedmesh/elbert-react` gets the document React DOM runs on (`@evolvedmesh/elbert-react/dom`) imported before
 * anything else, so React DOM and the UI libraries see a browser when their modules are evaluated.
 */
import fs from 'node:fs';
import path from 'node:path';

export interface Bundle {
  ok: boolean;
  logs: Awaited<ReturnType<typeof Bun.build>>['logs'];
  /** Output path (relative to dist/) → bytes: the entry, its `.map`, and its `.css` when there is CSS. */
  files: Map<string, Uint8Array>;
  /** The stylesheet's path, whether or not this build made one (so a stale one can be removed). */
  css: string;
}

/** `plugin.js` → `plugin.css`. */
export function stylesheetOf(entry: string): string {
  return `${entry.replace(/\.[^./]+$/, '')}.css`;
}

/** Whether the plugin at `root` depends on `@evolvedmesh/elbert-react` (its package.json says so). */
function usesReact(root: string): boolean {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    return Boolean(pkg.dependencies?.['@evolvedmesh/elbert-react'] ?? pkg.devDependencies?.['@evolvedmesh/elbert-react']);
  } catch {
    return false;
  }
}

/** Puts `import '@evolvedmesh/elbert-react/dom'` first in the entry, on its first line (the source map's lines stay right). */
function domFirst(entry: string): Bun.BunPlugin {
  return {
    name: 'elbert-dom-first',
    setup(build) {
      const exact = new RegExp(`^${entry.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
      build.onLoad({ filter: exact }, async (args) => {
        const text = await Bun.file(args.path).text();
        const ext = path.extname(args.path).slice(1).replace(/^[cm]/, '');
        return { contents: `import '@evolvedmesh/elbert-react/dom'; ${text}`, loader: ext as 'ts' | 'tsx' | 'js' | 'jsx' };
      });
    },
  };
}

export async function bundle(o: {
  root: string;
  entry: string;
  /** The script's path in dist/ (the manifest's `entry`). */
  out: string;
  minify?: boolean;
  /** `production` for a build to ship; `development` keeps React's warnings in the dev loop. */
  mode: 'production' | 'development';
}): Promise<Bundle> {
  const stem = o.out.replace(/\.[^./]+$/, '');
  const entry = path.resolve(o.root, o.entry);
  const result = await Bun.build({
    root: o.root,
    entrypoints: [entry],
    plugins: usesReact(o.root) ? [domFirst(entry)] : [],
    format: 'iife',
    target: 'browser',
    minify: Boolean(o.minify),
    // `[ext]` keeps the script and the stylesheet apart: `plugin.js`, `plugin.css`.
    naming: { entry: `${stem}.[ext]`, asset: 'assets/[name]-[hash].[ext]' },
    // React and the production JSX runtime read it; QuickJS has no `process`.
    define: { 'process.env.NODE_ENV': JSON.stringify(o.mode) },
    sourcemap: 'external',
    // Failures come back in result.logs.
    throw: false,
  });
  const files = new Map<string, Uint8Array>();
  const css = stylesheetOf(o.out);
  if (result.success) {
    const sheets: string[] = [];
    for (const out of result.outputs) {
      const bytes = new Uint8Array(await out.arrayBuffer());
      const rel = path.posix.normalize(out.path.split(path.sep).join('/')).replace(/^\.\//, '');
      if (out.kind === 'entry-point') files.set(o.out, bytes);
      else if (out.kind === 'sourcemap' && rel.endsWith('.js.map')) files.set(`${o.out}.map`, bytes);
      else if (rel.endsWith('.css')) sheets.push(new TextDecoder().decode(bytes));
      else if (out.kind !== 'sourcemap') files.set(rel, bytes);
    }
    if (sheets.length > 0) files.set(css, new TextEncoder().encode(sheets.join('\n')));
  }
  return { ok: result.success, logs: result.logs, files, css };
}
