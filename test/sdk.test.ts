import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { DevServer, Outputs } from '../bin/dev';
import { defaultSdk, init, normalizeSdk, reactFolder, reactSpec } from '../bin/init';
import { validateLayout } from '../bin/layout';
import { lintSource, validateManifest } from '../bin/manifest';
import { validateTheme } from '../bin/theme';

const sdkDir = path.resolve(import.meta.dir, '..');
const temp: string[] = [];
const tmp = (prefix: string) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `elbert-sdk-${prefix}-`));
  temp.push(dir);
  return dir;
};
afterAll(() => {
  for (const d of temp) fs.rmSync(d, { recursive: true, force: true });
});

describe('the manifest rules agree with Elbert', () => {
  // The same cases Elbert's crates/elbert-plugins/tests/manifest_cases.rs runs the host against.
  const cases = JSON.parse(fs.readFileSync(path.join(import.meta.dir, 'manifest-cases.json'), 'utf8')) as {
    name: string;
    manifest: Record<string, unknown>;
    error?: string;
  }[];
  for (const c of cases) {
    test(c.name, () => {
      const problems = validateManifest(c.manifest);
      if (c.error === undefined) expect(problems).toEqual([]);
      else expect(problems.some((p) => p.includes(c.error as string))).toBe(true);
    });
  }
});

describe('source lint', () => {
  const project = (src: string, manifest: Record<string, unknown>) => {
    const dir = tmp('lint');
    fs.mkdirSync(path.join(dir, 'src'));
    fs.writeFileSync(path.join(dir, 'src/index.tsx'), src);
    return lintSource(dir, manifest);
  };

  test('a permission the code needs but the manifest lacks', () => {
    const w = project("await elbert.http.request({ url: 'x' });", { permissions: [] });
    expect(w).toHaveLength(1);
    expect(w[0]).toContain('"network" permission');
  });

  test('a permission asked for and never used', () => {
    const w = project("elbert.ui.toast('hi');", { permissions: ['player'] });
    expect(w.some((x) => x.includes('"player" is asked for'))).toBe(true);
  });

  test('a call in a comment does not count', () => {
    const w = project("// elbert.http.request()\n/* elbert.process.run() */\nelbert.ui.toast('hi');", {
      permissions: [],
    });
    expect(w).toEqual([]);
  });

  test('an icon Elbert cannot draw', () => {
    const w = project(`const a = <Button icon="plus" label="x" />; const b = <Button icon="no-such-icon" label="y" />;`, {
      permissions: [],
    });
    expect(w).toHaveLength(1);
    expect(w[0]).toContain('no-such-icon');
  });

  test('storage is never reported unused (it also lifts path rules)', () => {
    expect(project("elbert.ui.toast('hi');", { permissions: ['storage'] })).toEqual([]);
  });
});

describe('init, check, build and pack', () => {
  test('a scaffolded plugin builds and packs into a valid package', async () => {
    const dir = path.join(tmp('init'), 'Radio Free');
    const made = init({ dir, force: false, sdk: '^2.0.0' });
    expect(made.id).toBe('com.example.radio-free');
    expect(made.name).toBe('Radio Free');
    expect(made.files).toContain('src/index.tsx');

    // Refuses to scaffold over a non-empty folder, and never overwrites a file.
    expect(() => init({ dir, force: false })).toThrow(/not empty/);
    fs.writeFileSync(path.join(dir, 'README.md'), 'mine');
    expect(init({ dir, force: true, sdk: '^2.0.0' }).files).not.toContain('README.md');
    expect(fs.readFileSync(path.join(dir, 'README.md'), 'utf8')).toBe('mine');
    expect(() => init({ dir: tmp('badid'), id: 'Nope', force: false })).toThrow(/not a valid id/);

    // `bun install` would fetch from the registry; link the SDK the way it would.
    const modules = path.join(dir, 'node_modules/@evolvedmesh');
    fs.mkdirSync(modules, { recursive: true });
    fs.symlinkSync(sdkDir, path.join(modules, 'elbert-plugin-sdk'));
    const cli = path.join(sdkDir, 'bin/elbert-plugin.ts');
    const run = (...args: string[]) => Bun.spawnSync(['bun', cli, ...args], { cwd: dir, stdout: 'pipe', stderr: 'pipe' });

    const checked = run('check');
    expect(checked.exitCode, checked.stderr.toString()).toBe(0);
    const packed = run('pack');
    expect(packed.exitCode, packed.stderr.toString()).toBe(0);

    const elbx = path.join(dir, 'com.example.radio-free-1.0.0.elbx');
    const entries = unzipSync(new Uint8Array(fs.readFileSync(elbx)));
    expect(Object.keys(entries).sort()).toEqual(['elbert-plugin.json', 'plugin.js']);
    const bundle = new TextDecoder().decode(entries['plugin.js']);
    expect(bundle).toContain('elbert.ui.setRoutes');
    expect(bundle).not.toMatch(/^import /m); // one self-contained script
    expect(fs.existsSync(path.join(dir, 'dist/plugin.js.map'))).toBe(true);
  });

  test('a scaffolded React plugin builds, with its stylesheet beside the script', () => {
    const dir = path.join(tmp('init-react'), 'Tiny Deck');
    // From a checkout: both packages are packed into vendor/ (a folder dependency would bring its dev
    // dependencies, every UI library @evolvedmesh/elbert-react is tested against).
    const made = init({ dir, force: false, react: true, sdk: `file:${sdkDir}` });
    expect(made.files).toEqual(expect.arrayContaining(['src/index.tsx', 'src/app.css']));
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    const version = JSON.parse(fs.readFileSync(path.join(sdkDir, 'package.json'), 'utf8')).version;
    // Named by version and content, so a changed SDK is a new name that `bun install` picks up.
    const v = version.replace(/\./g, '\\.');
    expect(pkg.dependencies['@evolvedmesh/elbert-plugin-sdk']).toMatch(new RegExp(`^file:\\./vendor/([a-z-]+-)?elbert-plugin-sdk-${v}-[0-9a-f]{8}\\.tgz$`));
    expect(pkg.dependencies['@evolvedmesh/elbert-react']).toMatch(new RegExp(`^file:\\./vendor/([a-z-]+-)?elbert-react-${v}-[0-9a-f]{8}\\.tgz$`));
    expect(fs.existsSync(path.join(dir, pkg.dependencies['@evolvedmesh/elbert-react'].slice(5)))).toBe(true);
    expect(pkg.dependencies.react).toBeDefined();

    // Linked as `bun install` would: the SDK, @evolvedmesh/elbert-react and the one React it uses.
    const reactPkg = reactFolder(sdkDir);
    // Wherever Bun put React for the React package: its own node_modules or the workspace's.
    const from = (name: string) => path.dirname(Bun.resolveSync(`${name}/package.json`, reactPkg));
    fs.mkdirSync(path.join(dir, 'node_modules', path.dirname('@evolvedmesh/elbert-plugin-sdk')), { recursive: true });
    fs.symlinkSync(sdkDir, path.join(dir, 'node_modules/@evolvedmesh/elbert-plugin-sdk'));
    fs.symlinkSync(reactPkg, path.join(dir, 'node_modules/@evolvedmesh/elbert-react'));
    fs.symlinkSync(from('react'), path.join(dir, 'node_modules/react'));
    fs.symlinkSync(from('react-dom'), path.join(dir, 'node_modules/react-dom'));
    const r = Bun.spawnSync(['bun', path.join(sdkDir, 'bin/elbert-plugin.ts'), 'build'], {
      cwd: dir,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    expect(r.exitCode, r.stderr.toString()).toBe(0);
    const css = fs.readFileSync(path.join(dir, 'dist/plugin.css'), 'utf8');
    expect(css).toContain('var(--elbert-primary)');
    const script = fs.readFileSync(path.join(dir, 'dist/plugin.js'), 'utf8');
    expect(script).not.toContain('process.env');
    // `@evolvedmesh/elbert-react`'s document is in it (each page's container is marked with its name).
    expect(script).toContain('data-elbert-page');
  });

  test('a new project depends on the SDK from wherever init came from', () => {
    // A checkout: the folder (init packs it into vendor/).
    expect(defaultSdk(path.join(sdkDir, 'bin'))).toBe(`file:${sdkDir}`);
    // `bunx -p <tarball>` installs the CLI under its bin's name and records where it came from.
    const fromInstaller = (spec: string, name = 'elbert-plugin') => {
      const owner = tmp('bunx');
      fs.writeFileSync(path.join(owner, 'package.json'), JSON.stringify({ dependencies: { [name]: spec } }));
      const bin = path.join(owner, 'node_modules', name, 'bin');
      fs.mkdirSync(bin, { recursive: true });
      return { owner, sdk: defaultSdk(bin) };
    };
    const url = 'https://github.com/evolvedmesh/elbert/releases/latest/download/elbert-plugin-sdk.tgz';
    expect(fromInstaller(url).sdk).toBe(url);
    expect(fromInstaller('/somewhere/elbert-plugin-sdk.tgz').sdk).toBe('file:/somewhere/elbert-plugin-sdk.tgz');
    const local = fromInstaller('file:vendor/elbert-plugin-sdk-2.0.0.tgz', '@evolvedmesh/elbert-plugin-sdk');
    expect(local.sdk).toBe(`file:${path.join(local.owner, 'vendor/elbert-plugin-sdk-2.0.0.tgz')}`);
    // From the registry: the same version.
    expect(fromInstaller('^2.0.0', '@evolvedmesh/elbert-plugin-sdk').sdk).toMatch(/^\^\d/);

    // `--sdk` as typed: a path is made absolute (package.json is elsewhere), a URL or a range is kept.
    expect(normalizeSdk('./elbert-plugin-sdk.tgz', '/work')).toBe('file:/work/elbert-plugin-sdk.tgz');
    expect(normalizeSdk('../elbert/packages/plugin-sdk', '/work/x')).toBe('file:/work/elbert/packages/plugin-sdk');
    expect(normalizeSdk('file:sdk.tgz', '/work')).toBe('file:/work/sdk.tgz');
    expect(normalizeSdk(url)).toBe(url);
    expect(normalizeSdk('^2.1.0')).toBe('^2.1.0');

    // @evolvedmesh/elbert-react comes from beside it.
    expect(reactSpec(url)).toBe('https://github.com/evolvedmesh/elbert/releases/latest/download/elbert-react.tgz');
    expect(reactSpec('file:./vendor/elbert-plugin-sdk-2.0.0.tgz')).toBe('file:./vendor/elbert-react-2.0.0.tgz');
    expect(reactSpec('file:/src/elbert/packages/plugin-sdk')).toBe('file:/src/elbert/packages/react');
    expect(reactSpec('^2.0.0')).toBe('^2.0.0');
  });

  test('check names what is wrong and exits non-zero', () => {
    const dir = tmp('bad');
    fs.writeFileSync(path.join(dir, 'elbert-plugin.json'), JSON.stringify({ id: 'x', name: 'X', version: '1', apiVersion: 1 }));
    const r = Bun.spawnSync(['bun', path.join(sdkDir, 'bin/elbert-plugin.ts'), 'check'], {
      cwd: dir,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    expect(r.exitCode).toBe(1);
    expect(r.stderr.toString()).toContain('must be reverse-DNS in lowercase');
    expect(r.stderr.toString()).toContain('Rebuild it with the current SDK');
  });
});

describe('the dev server speaks the protocol Elbert connects with', () => {
  const dist = tmp('dist');
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'plugin.js'), 'console.log(1)');
  fs.writeFileSync(path.join(dist, 'assets/a.txt'), 'asset');
  fs.mkdirSync(path.join(dist, '.elbert'));
  fs.writeFileSync(path.join(dist, '.elbert/secret'), 'never served');
  const manifest = { id: 'com.example.dev', name: 'Dev', version: '1.0.0', apiVersion: 2, entry: 'plugin.js' };
  const server = new DevServer(
    {
      root: dist,
      outDir: dist,
      entry: '',
      check: () => manifest,
      readManifest: () => manifest,
      port: 0,
      host: '127.0.0.1',
      open: undefined,
    },
    new Outputs(dist),
  );
  server.start();
  const base = `http://127.0.0.1:${server.boundPort}`;
  const code = () => server.prettyCode().replace(' ', '');
  afterAll(() => server.stop());

  test('a wrong code is refused, the right one buys a token', async () => {
    const wrong = await fetch(`${base}/pair`, {
      method: 'POST',
      body: JSON.stringify({ code: '000000', device: 'x' }),
    });
    expect(wrong.status).toBe(403);
    const ok = await fetch(`${base}/pair`, {
      method: 'POST',
      body: JSON.stringify({ code: server.prettyCode(), device: 'Elbert on a phone' }),
    });
    expect(ok.status).toBe(200);
    const paired = (await ok.json()) as { token: string; id: string; name: string };
    expect(paired.id).toBe('com.example.dev');
    expect(paired.token).toMatch(/^[0-9a-f]{48}$/);
  });

  test('nothing else is served without a token', async () => {
    expect((await fetch(`${base}/files`)).status).toBe(401);
    expect((await fetch(`${base}/files`, { headers: { authorization: 'Bearer nope' } })).status).toBe(401);
    expect(code()).toHaveLength(6);
  });

  test('files, with their sha1, and only files inside dist/', async () => {
    const paired = (await (await fetch(`${base}/pair`, { method: 'POST', body: JSON.stringify({ code: code(), device: 'x' }) })).json()) as { token: string };
    const auth = { authorization: `Bearer ${paired.token}` };
    const listing = (await (await fetch(`${base}/files`, { headers: auth })).json()) as {
      manifest: { id: string };
      files: { path: string; sha1: string; size: number }[];
    };
    expect(listing.manifest.id).toBe('com.example.dev');
    expect(listing.files.map((f) => f.path).sort()).toEqual(['assets/a.txt', 'plugin.js']);
    const a = listing.files.find((f) => f.path === 'assets/a.txt');
    expect(a).toEqual({
      path: 'assets/a.txt',
      size: 5,
      sha1: new Bun.CryptoHasher('sha1').update('asset').digest('hex'),
    });
    expect(await (await fetch(`${base}/file?path=assets%2Fa.txt`, { headers: auth })).text()).toBe('asset');
    expect((await fetch(`${base}/file?path=..%2F..%2Fetc%2Fpasswd`, { headers: auth })).status).toBe(404);
    expect((await fetch(`${base}/file?path=.elbert%2Fsecret`, { headers: auth })).status).toBe(404);
    expect((await fetch(`${base}/file?path=missing`, { headers: auth })).status).toBe(404);
  });

  test('the socket carries changes, build results and --open, and hears the plugin back', async () => {
    const paired = (await (await fetch(`${base}/pair`, { method: 'POST', body: JSON.stringify({ code: code(), device: 'a phone' }) })).json()) as {
      token: string;
    };
    const ws = new WebSocket(`ws://127.0.0.1:${server.boundPort}/ws`, {
      headers: { authorization: `Bearer ${paired.token}` },
    } as unknown as string[]);
    const got: Record<string, unknown>[] = [];
    ws.onmessage = (e) => got.push(JSON.parse(String(e.data)));
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error('socket failed'));
    });
    server.changed(['plugin.js']);
    server.broadcast({ t: 'build', ok: false, message: 'boom' });
    server.requestOpen('/dev');
    const deadline = Date.now() + 3000;
    while (got.length < 3 && Date.now() < deadline) await Bun.sleep(10);
    expect(got).toEqual([
      { t: 'changed', files: ['plugin.js'] },
      { t: 'build', ok: false, message: 'boom' },
      { t: 'open', route: '/dev' },
    ]);
    ws.send(JSON.stringify({ t: 'log', level: 'info', text: 'hello from elbert' }));
    await Bun.sleep(50);
    ws.close();
  });

  test('a socket without a valid token is refused', async () => {
    const res = await fetch(`${base}/ws`, { headers: { upgrade: 'websocket', authorization: 'Bearer nope' } });
    expect(res.status).toBe(401);
  });
});

describe('themes', () => {
  const themed = (theme: Record<string, unknown>, tree?: unknown) => {
    const dir = tmp('theme');
    fs.writeFileSync(path.join(dir, 'theme.json'), JSON.stringify(theme));
    if (tree !== undefined) fs.writeFileSync(path.join(dir, 'background.json'), JSON.stringify(tree));
    return validateTheme(dir, { type: 'theme', theme: 'theme.json' });
  };
  const background = { background: { tree: 'background.json', dim: 0.2 } };

  test('a background is a tree of the SDK’s components', () => {
    expect(themed(background, { t: 'Stack', p: { fit: 'expand' }, c: [{ t: 'Orb', p: { color: 'primary' } }] })).toEqual([]);
    expect(themed(background, { t: 'Wibble' })[0]).toContain('"Wibble", which is not a component');
    expect(themed(background, { t: 'Stack', c: [{ p: {} }] })[0]).toContain('tree.c[0] must be a component');
  });

  test('a background runs no code and fetches nothing', () => {
    expect(themed(background, { t: 'Button', p: { onPress: { $h: 0 } } })[0]).toContain('runs no code');
    expect(themed(background, { t: 'Image', p: { src: 'https://example.com/a.png' } })[0]).toContain('not a URL');
  });

  test('the Flutter app’s templates are refused with what to do instead', () => {
    expect(themed({ background: { ui: 'bg', widget: 'B' } })[0]).toContain('component tree in API 2');
    expect(themed({ templates: { songRow: { ui: 'rows', widget: 'Row' } } })[0]).toContain('not supported in API 2');
    expect(themed({ background: { tree: '../x.json' } })[0]).toContain('must stay inside the theme');
  });

  test('a layout widget block names one of the page’s widgets', () => {
    const layouts = { home: { rows: [{ blocks: [{ type: 'widget' }] }] } };
    // Plugin-only blocks are refused in a theme whatever they name.
    expect(themed({ layouts }).length).toBeGreaterThan(0);
    expect(validateLayout({ home: { rows: [{ blocks: [{ type: 'note' }] }] } })).toEqual([]);
  });

  test('a scaffolded theme checks, builds and packs', async () => {
    const dir = path.join(tmp('init-theme'), 'dusk');
    const made = init({ dir, theme: true, sdk: `file:${sdkDir}`, force: false });
    expect(made.files).toContain('background.json');
    const cli = path.join(sdkDir, 'bin/elbert-plugin.ts');
    const pack = Bun.spawnSync(['bun', cli, 'pack'], { cwd: dir, stdout: 'pipe', stderr: 'pipe' });
    expect(pack.stderr.toString()).toBe('');
    expect(pack.exitCode).toBe(0);
    const zip = unzipSync(fs.readFileSync(path.join(dir, `${made.id}-1.0.0.elbx`)));
    expect(Object.keys(zip).sort()).toEqual(['background.json', 'elbert-plugin.json', 'theme.json']);
  });
});

describe('the docs', () => {
  const files = [path.join(sdkDir, 'README.md'), ...fs.readdirSync(path.join(sdkDir, 'docs')).map((f) => path.join(sdkDir, 'docs', f))];

  test('every relative link goes somewhere', () => {
    const broken: string[] = [];
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      for (const match of text.matchAll(/\]\((?!https?:|#|mailto:)([^)\s]+)\)/g)) {
        const target = (match[1] as string).split('#')[0] as string;
        if (target && !fs.existsSync(path.resolve(path.dirname(file), target))) {
          broken.push(`${path.relative(sdkDir, file)} → ${match[1]}`);
        }
      }
    }
    expect(broken).toEqual([]);
  });

  test('every #anchor names a heading', () => {
    // GitHub's ids: lower case, punctuation dropped, spaces to hyphens.
    const slug = (h: string) =>
      h
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replace(/\s/g, '-');
    const headings = (file: string) =>
      new Set(
        [
          ...fs
            .readFileSync(file, 'utf8')
            .replace(/```[\s\S]*?```/g, '')
            .matchAll(/^#{1,6} (.+)$/gm),
        ].map((m) => slug(m[1] as string)),
      );
    const broken: string[] = [];
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      for (const match of text.matchAll(/\]\((?!https?:|mailto:)([^)\s#]*)#([^)\s]+)\)/g)) {
        const target = match[1] ? path.resolve(path.dirname(file), match[1]) : file;
        if (fs.existsSync(target) && !headings(target).has(match[2] as string)) {
          broken.push(`${path.relative(sdkDir, file)} → ${match[0].slice(1)}`);
        }
      }
    }
    expect(broken).toEqual([]);
  });

  test('the components documented are the components exported', async () => {
    const components = await import('../src/components');
    const docs = fs.readFileSync(path.join(sdkDir, 'docs/components.md'), 'utf8');
    const missing = Object.keys(components).filter((name) => /^[A-Z]/.test(name) && !docs.includes(`\`${name}\``));
    expect(missing).toEqual([]);
  });
});
