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
  const ctx = { id, name, sdk: o.sdk ?? `^${sdkVersion()}` };
  const files = o.theme ? themeFiles(ctx) : pluginFiles(ctx);
  const written: string[] = [];
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    if (fs.existsSync(abs)) continue; // never overwrite
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
    written.push(rel);
  }
  return { dir, id, name, files: written };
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

Documentation: \`node_modules/@evolvedmesh/elbert-plugin-sdk/docs/\`.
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
