// `elbert-plugin init` — scaffolds a working API 2 plugin or theme project.
//
// Everything it writes runs as-is: `bun install && bun run dev` gives a project
// that builds, validates and loads in Elbert, with comments saying where to
// change things.

import fs from 'node:fs';
import path from 'node:path';

export interface InitOptions {
  /** Where to create the project (default: the working directory). */
  dir: string;
  theme?: boolean;
  id?: string;
  name?: string;
  /** What to depend on for the SDK: a version range, `file:../path`... */
  sdk?: string;
  /** Pages in React and CSS (`@evolvedmesh/elbert-react`) in place of the SDK's JSX. */
  react?: boolean;
  force: boolean;
}

export function init(o: InitOptions): { dir: string; id: string; name: string; files: string[] } {
  const dir = path.resolve(o.dir);
  const slug = slugify(path.basename(dir)) || (o.theme ? 'my-theme' : 'my-plugin');
  const name = o.name ?? titleCase(slug);
  const id = o.id ?? `com.example.${slug}`;
  if (!/^[a-z0-9]+(?:[.-][a-z0-9]+)+$/.test(id)) {
    throw new Error(`"${id}" is not a valid id: use lower-case reverse-DNS, like com.example.my-plugin (pass --id).`);
  }
  if (fs.existsSync(dir) && fs.readdirSync(dir).length > 0 && !o.force) {
    throw new Error(`${dir} is not empty. Pass --force to scaffold into it anyway (existing files are kept).`);
  }
  let sdk = o.sdk === undefined ? defaultSdk() : normalizeSdk(o.sdk);
  let reactSdk: string | undefined;
  const written: string[] = [];
  // A folder (a checkout's `packages/plugin-sdk`) is packed into the project's `vendor/`: Bun installs a folder
  // dependency's dev dependencies (every UI library `@evolvedmesh/elbert-react` is tested against), a tarball's it doesn't.
  const folder = sdk.startsWith('file:') ? path.resolve(sdk.slice(5)) : undefined;
  if (folder && fs.existsSync(path.join(folder, 'package.json'))) {
    sdk = `file:./${vendor(folder, dir)}`;
    written.push(sdk.slice(7));
    if (o.react) {
      const tarball = vendor(reactFolder(folder), dir);
      reactSdk = `file:./${tarball}`;
      written.push(tarball);
    }
  }
  const files = o.theme ? themeFiles({ id, name, sdk }) : o.react ? reactFiles({ id, name, sdk, reactSdk }) : pluginFiles({ id, name, sdk });
  // "Updating the SDK" is about vendor/: a project that depends on a URL or a version range updates the usual way.
  if (!sdk.startsWith('file:./vendor/') && files['README.md']) {
    files['README.md'] = files['README.md'].replace(/## Updating the SDK\n[\s\S]*?\n(?=Documentation:)/, '');
  }
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    if (fs.existsSync(abs)) continue; // never overwrite
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
    written.push(rel);
  }
  return { dir, id, name, files: written };
}

/**
 * `--sdk` as given: a path (`./x.tgz`, `../elbert/packages/plugin-sdk`) or a `file:` one is made absolute, since the
 * project's `package.json` is somewhere else; a URL or a version range is kept.
 */
export function normalizeSdk(spec: string, cwd: string = process.cwd()): string {
  if (/^https?:\/\//.test(spec)) return spec;
  const file = spec.replace(/^file:/, '');
  const isPath = spec.startsWith('file:') || /^(\.{1,2}[\\/]|[\\/]|[A-Za-z]:[\\/])/.test(file) || /\.t(ar\.)?gz$/.test(file);
  return isPath ? `file:${path.resolve(cwd, file)}` : spec;
}

/** Packs the package in `folder` into `<dir>/vendor/` and answers the tarball's path in `dir` (`vendor/x.tgz`). */
export function vendor(folder: string, dir: string): string {
  if (!fs.existsSync(path.join(folder, 'package.json'))) throw new Error(`No package in ${folder}.`);
  const out = path.join(dir, 'vendor');
  fs.mkdirSync(out, { recursive: true });
  // `--quiet` prints only the tarball's name.
  const run = Bun.spawnSync([process.execPath, 'pm', 'pack', '--destination', out, '--quiet'], {
    cwd: folder,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const made = path.basename(run.stdout.toString().trim().split('\n').pop() ?? '');
  if (run.exitCode !== 0 || !made.endsWith('.tgz') || !fs.existsSync(path.join(out, made))) {
    throw new Error(`Couldn't pack ${folder}: ${run.stderr.toString().trim() || 'no tarball'}`);
  }
  // Named by its content too: a changed SDK gets a new name, so `bun install` installs it (a `file:` tarball that
  // keeps its name keeps the copy already installed). Packing is reproducible, so the same SDK keeps its name.
  const hash = new Bun.CryptoHasher('sha256')
    .update(fs.readFileSync(path.join(out, made)))
    .digest('hex')
    .slice(0, 8);
  const named = made.replace(/\.tgz$/, `-${hash}.tgz`);
  fs.renameSync(path.join(out, made), path.join(out, named));
  return `vendor/${named}`;
}

/**
 * What the new project depends on for the SDK: wherever this CLI came from, so `bun install` gets the same SDK.
 *
 * - From a checkout of the Elbert repository (no `node_modules` above this file): that folder, `file:`.
 * - Run with `bunx -p <url or path of a .tgz>` (or installed from one): the installer's `package.json` above
 *   `node_modules` names it, so the project depends on the same tarball.
 * - Otherwise (from the npm registry): `^<this version>`.
 */
export function defaultSdk(here: string = import.meta.dir): string {
  const root = path.resolve(here, '..');
  const parts = root.split(/[\\/]node_modules[\\/]/);
  if (parts.length === 1) return `file:${root}`;
  try {
    const owner = parts[0] as string;
    const pkg = JSON.parse(fs.readFileSync(path.join(owner, 'package.json'), 'utf8'));
    // The name it is installed under: `@evolvedmesh/elbert-plugin-sdk`, or `elbert-plugin` for `bunx -p <tarball>`.
    const name = path.relative(path.join(owner, 'node_modules'), root).split(path.sep).join('/');
    const spec: unknown = pkg.dependencies?.[name] ?? pkg.devDependencies?.[name];
    if (typeof spec === 'string') {
      if (/^https?:\/\//.test(spec)) return spec;
      const file = spec.replace(/^file:/, '');
      if (spec.startsWith('file:') || /\.t(ar\.)?gz$/.test(file)) return `file:${path.resolve(owner, file)}`;
    }
  } catch {
    // No installer's package.json: the registry's.
  }
  return `^${sdkVersion()}`;
}

/**
 * `@evolvedmesh/elbert-react` from the same place as the SDK: its folder in a checkout (`reactFolder`), the tarball beside it
 * (`elbert-plugin-sdk….tgz` → `elbert-react….tgz`), or the same version range.
 */
export function reactSpec(sdk: string): string {
  if (sdk.startsWith('file:') && !/\.t(ar\.)?gz$/.test(sdk)) return `file:${reactFolder(sdk.slice(5))}`;
  if (/^(file:|https?:)/.test(sdk)) return sdk.replace(/elbert-plugin-sdk([^/\\]*)$/, 'elbert-react$1');
  return sdk;
}

/**
 * Where `@evolvedmesh/elbert-react` is in a checkout that has the SDK in `sdkFolder`: inside it (`react/`, the SDK's own
 * repository) or beside it (`packages/react`, Elbert's).
 */
export function reactFolder(sdkFolder: string): string {
  const inside = path.join(sdkFolder, 'react');
  return fs.existsSync(path.join(inside, 'package.json')) ? inside : path.join(sdkFolder, '..', 'react');
}

function sdkVersion(): string {
  try {
    return JSON.parse(fs.readFileSync(path.join(import.meta.dir, '..', 'package.json'), 'utf8')).version;
  } catch {
    return '2.0.0';
  }
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const titleCase = (slug: string) =>
  slug
    .split('-')
    .filter(Boolean)
    .map((w) => (w[0] as string).toUpperCase() + w.slice(1))
    .join(' ');

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;

const SCHEMAS = './node_modules/@evolvedmesh/elbert-plugin-sdk/schemas';

interface Ctx {
  id: string;
  name: string;
  sdk: string;
  /** Where `@evolvedmesh/elbert-react` comes from, when not beside the SDK (`reactSpec`). */
  reactSdk?: string;
}

function pluginFiles({ id, name, sdk }: Ctx): Record<string, string> {
  return {
    'package.json': json({
      name: id.replace(/\./g, '-'),
      version: '1.0.0',
      private: true,
      type: 'module',
      scripts: {
        dev: 'elbert-plugin dev',
        build: 'elbert-plugin build',
        check: 'elbert-plugin check && tsc -p .',
        pack: 'elbert-plugin pack',
      },
      dependencies: { '@evolvedmesh/elbert-plugin-sdk': sdk },
      devDependencies: { typescript: '^5.0.0' },
    }),
    '.gitignore': 'node_modules/\ndist/\n*.elbx\n',
    'tsconfig.json': json({
      compilerOptions: {
        target: 'ES2023',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        strict: true,
        noEmit: true,
        lib: ['ES2023'],
        types: [],
        jsx: 'react-jsx',
        jsxImportSource: '@evolvedmesh/elbert-plugin-sdk',
        skipLibCheck: true,
      },
      include: ['src'],
    }),
    'elbert-plugin.json': json({
      $schema: `${SCHEMAS}/manifest.schema.json`,
      id,
      name,
      version: '1.0.0',
      apiVersion: 2,
      description: `${name}, an Elbert plugin.`,
      icon: 'hand',
      entry: 'plugin.js',
      // Ask only for what you use; the user sees this list. See docs/permissions.md.
      permissions: [],
    }),
    'src/index.tsx': `// ${name} — an Elbert plugin.
//
// A plugin is this file (and whatever it imports), bundled into one script.
// It registers pages, routes and navigation in \`elbert.onActivate\`; a page's
// \`render\` returns Elbert's own components, so it looks like the rest of the app
// and follows the user's theme. Docs: docs/getting-started.md.

import { Button, Card, Column, PageHeader, Row, ScrollPage, Text } from '@evolvedmesh/elbert-plugin-sdk';

interface State {
  count: number;
}

// A page controller. \`open\` runs when the page opens (return the data it
// shows, or call \`page.set\` later); \`render\` draws it from \`page.data\` and
// \`page.state\`, and runs again after every \`set\` or \`setState\`.
elbert.ui.page<Record<string, never>, State>('home', {
  async open(page) {
    // Plugin storage is a JSON key/value file that survives updates.
    page.setState({ count: (await elbert.storage.get<number>('count')) ?? 0 });
  },
  render(page) {
    const { count = 0 } = page.state;
    const bump = async () => {
      page.setState({ count: count + 1 });
      await elbert.storage.set('count', count + 1);
    };
    return (
      <ScrollPage>
        <PageHeader title=${JSON.stringify(name)} subtitle="An Elbert plugin" />
        <Column gap={12}>
          <Card tone="high" padding={16}>
            <Text role="titleMedium">You pressed it {count} times.</Text>
          </Card>
          <Row gap={8}>
            <Button label="Press" icon="plus" onPress={bump} />
            <Button label="Say hello" variant="tonal" onPress={() => elbert.ui.toast('Hello from ${name}')} />
          </Row>
        </Column>
      </ScrollPage>
    );
  },
});

elbert.onActivate(async () => {
  // A sidebar / rail entry that opens the route below.
  await elbert.ui.setNavigation({
    destinations: [{ label: ${JSON.stringify(name)}, icon: 'hand', route: '/${slugify(name) || 'plugin'}' }],
  });
  // Route -> page controller.
  await elbert.ui.setRoutes([{ path: '/${slugify(name) || 'plugin'}', page: 'home', transition: 'fade' }]);
});
`,
    'README.md': `# ${name}

An Elbert plugin.

\`\`\`shell
bun install
bun run dev      # builds into dist/ and rebuilds on every save
\`\`\`

\`dev\` prints how to load it. On this computer: Elbert → **Settings → Plugins → Developer →
Load development folder**, then pick \`dist/\`. Allow what it asks for. Edits restart the
plugin and reopen its pages with the state they had.

\`\`\`shell
bun run check    # validate the manifest, lint src/, type-check
bun run pack     # writes ${id}-1.0.0.elbx, ready to install or attach to a release
\`\`\`

## Publishing

Attach the \`.elbx\` to every GitHub release, and add the topic \`elbert-plugin\`
to the repository (the gear next to **About**) so it shows up in Elbert's **Discover** page. Give the
repository a description and keep this README informative: Elbert shows both.

## Updating the SDK

\`vendor/\` holds the SDK this project builds with: commit it. To move to a newer one, run this in the project's
folder, then \`bun install\`:

\`\`\`shell
curl -fsSL https://raw.githubusercontent.com/evolvedmesh/elbert-plugin-sdk/main/create.ts | bun run - . --update
\`\`\`

Documentation: \`node_modules/@evolvedmesh/elbert-plugin-sdk/docs/\`, or
https://github.com/evolvedmesh/elbert-plugin-sdk.
`,
  };
}

/** The same project with its page in React and CSS: `@evolvedmesh/elbert-react`, `react`, a stylesheet. */
function reactFiles(ctx: Ctx): Record<string, string> {
  const { name, sdk } = ctx;
  const base = pluginFiles(ctx);
  const route = `/${slugify(name) || 'plugin'}`;
  const react = ctx.reactSdk ?? reactSpec(sdk);
  const pkg = JSON.parse(base['package.json'] as string);
  pkg.dependencies = { '@evolvedmesh/elbert-plugin-sdk': sdk, '@evolvedmesh/elbert-react': react, react: '^19.3.1', 'react-dom': '^19.3.1' };
  pkg.devDependencies = { ...pkg.devDependencies, '@types/react': '^19.2.0', '@types/react-dom': '^19.2.0' };
  return {
    ...base,
    'package.json': json(pkg),
    'tsconfig.json': json({
      compilerOptions: {
        target: 'ES2023',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        strict: true,
        noEmit: true,
        // DOM: a page renders with react-dom into a document of its own (\`document\`, \`window\`).
        lib: ['ES2023', 'DOM', 'DOM.Iterable'],
        types: [],
        jsx: 'react-jsx',
        jsxImportSource: 'react',
        skipLibCheck: true,
      },
      include: ['src'],
    }),
    'src/index.tsx': `// ${name}: an Elbert plugin whose pages are React components.
//
// A component renders HTML elements styled by app.css (Elbert's theme is in \`var(--elbert-*)\`), and
// Elbert's own components from \`@evolvedmesh/elbert-react/components\`, mixed as you like. Handlers call the
// \`elbert\` API. Docs: node_modules/@evolvedmesh/elbert-plugin-sdk/docs/react.md.

import { page, usePage } from '@evolvedmesh/elbert-react';
import { Button } from '@evolvedmesh/elbert-react/components';
import { useEffect, useState } from 'react';
import './app.css';

function Home() {
  const { layout } = usePage();
  const [count, setCount] = useState<number | null>(null);
  // Plugin storage is a JSON key/value file that survives updates.
  useEffect(() => {
    elbert.storage.get<number>('count').then((n) => setCount(n ?? 0));
  }, []);
  const bump = () => {
    const next = (count ?? 0) + 1;
    setCount(next);
    elbert.storage.set('count', next);
  };
  return (
    <main className={\`page \${layout}\`}>
      <h1>${name}</h1>
      <div className="card">
        <p>You pressed it {count ?? '…'} times.</p>
        <button type="button" className="press" onClick={bump}>
          Press
        </button>
      </div>
      {/* One of Elbert's own components, in the same tree. */}
      <Button label="Say hello" variant="tonal" onPress={() => elbert.ui.toast('Hello from ${name}')} />
    </main>
  );
}

// The page Elbert opens for the route below; register pages at the top level.
page('home', Home);

elbert.onActivate(async () => {
  // A sidebar / rail entry that opens the route below.
  await elbert.ui.setNavigation({ destinations: [{ label: ${JSON.stringify(name)}, icon: 'hand', route: '${route}' }] });
  // Route -> page.
  await elbert.ui.setRoutes([{ path: '${route}', page: 'home', transition: 'fade' }]);
});
`,
    'src/app.css': `.page {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 16px;
  padding: 24px 32px;
}

.page.compact {
  padding: 16px;
}

h1 {
  margin: 0;
}

.card {
  align-self: stretch;
  padding: 20px;
  border-radius: var(--elbert-radius-large);
  background: var(--elbert-surface-container-high);
}

.press {
  padding: 10px 20px;
  border: none;
  border-radius: 999px;
  background: var(--elbert-primary);
  color: var(--elbert-on-primary);
  font-weight: 600;
  transition: opacity 150ms;
}

.press:hover {
  opacity: 0.85;
}
`,
  };
}

function themeFiles({ id, name, sdk }: Ctx): Record<string, string> {
  return {
    'package.json': json({
      name: id.replace(/\./g, '-'),
      version: '1.0.0',
      private: true,
      type: 'module',
      scripts: {
        dev: 'elbert-plugin dev',
        build: 'elbert-plugin build',
        check: 'elbert-plugin check',
        pack: 'elbert-plugin pack',
      },
      devDependencies: { '@evolvedmesh/elbert-plugin-sdk': sdk },
    }),
    '.gitignore': 'node_modules/\ndist/\n*.elbx\n',
    'elbert-plugin.json': json({
      $schema: `${SCHEMAS}/manifest.schema.json`,
      id,
      name,
      version: '1.0.0',
      apiVersion: 2,
      type: 'theme',
      description: `${name}, a theme for Elbert.`,
      icon: 'palette',
      theme: 'theme.json',
    }),
    'theme.json': json({
      $schema: `${SCHEMAS}/theme.schema.json`,
      // The colour Elbert's palette is generated from. Remove it to let the user's own accent through.
      seed: '#6C8CFF',
      // Override single colour roles per mode when the generated palette isn't quite right.
      colors: {
        dark: { tertiary: '#FFB95C' },
        light: { tertiary: '#B26A00' },
      },
      shapes: { scale: 1.2 },
      components: {
        card: { borderColor: 'outlineVariant', borderWidth: 1 },
      },
      strings: { 'app.byline': `${name} theme` },
      background: { tree: 'background.json', dim: 0.1 },
    }),
    // The backdrop behind every page: a component tree with no handlers. Colours are roles, so it
    // follows light, dark and AMOLED. It redraws for as long as Elbert is open: keep it cheap.
    'background.json': json({
      t: 'Stack',
      p: { fit: 'expand' },
      c: [
        {
          t: 'GradientFill',
          p: { colors: ['surface', 'primaryContainer', 'surface'], opacity: 0.5, spin: 300 },
        },
        { t: 'Orb', p: { color: 'primary', opacity: 0.3, size: 0.8, x: -0.6, y: -0.5, seconds: 40 } },
        { t: 'Orb', p: { color: 'tertiary', opacity: 0.2, size: 0.6, x: 0.7, y: 0.4, seconds: 55, phase: 0.5 } },
      ],
    }),
    'README.md': `# ${name}

A theme for Elbert.

\`\`\`shell
bun install
bun run dev      # builds into dist/ and rebuilds on every save
\`\`\`

\`dev\` prints how to load it. On this computer: Elbert → **Settings → Plugins → Developer →
Load development folder**, then pick \`dist/\`, and choose it under **Settings → Appearance → Look**.

\`\`\`shell
bun run check    # validate the manifest, theme.json and the background
bun run pack     # writes ${id}-1.0.0.elbx, ready to install or attach to a release
\`\`\`

## Publishing

Attach the \`.elbx\` to every GitHub release, and add the topic \`elbert-theme\`
to the repository (the gear next to **About**) so it shows up in Elbert's **Discover** page.

Documentation: \`node_modules/@evolvedmesh/elbert-plugin-sdk/docs/themes.md\`.
`,
  };
}
