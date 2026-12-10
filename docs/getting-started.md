# Getting started

A plugin adds to Elbert without an app update: pages in the sidebar, a section in Settings, items in a
song's ⋯ menu, streams, lyrics, a look for the full-screen player. It is **data, not a binary**: one
bundled JavaScript file, a manifest and its assets, shipped as a single `.elbx` file that the user installs
by dropping it on Elbert or pasting your GitHub repository's address.

This page takes you from nothing to a plugin running in Elbert, reloading as you save, in about five
minutes.

> **Coming from plugin API 1** (Remote Flutter Widgets templates)? See
> [Porting an API 1 plugin](porting-api-1.md).

## What you need

- **[Bun](https://bun.sh) 1.3 or newer.** It is the whole toolchain: package manager, the CLI's runtime and
  the bundler. You don't need Node.js.

  ```shell
  curl -fsSL https://bun.sh/install | bash              # Linux and macOS
  powershell -c "irm bun.sh/install.ps1 | iex"           # Windows
  ```

- **Elbert on your computer** (Linux, Windows or macOS) to load the plugin while you work on it. You can
  also try it on a phone; see [step 2](#2-run-it-in-elbert).
- An editor that understands TypeScript, such as VS Code. The project comes with the types for everything
  Elbert offers, so completion and errors work as you type.

## 1. Create a project

One command, straight from GitHub. On Linux and macOS:

```shell
curl -fsSL https://raw.githubusercontent.com/evolvedmesh/elbert-plugin-sdk/main/create.ts | bun run - my-plugin
```

On Windows, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/evolvedmesh/elbert-plugin-sdk/main/create.ts -OutFile create.ts
bun create.ts my-plugin
```

That writes `my-plugin/`, a project that already builds and loads. Add options after `my-plugin`:

| Option                   | Does                                                                                                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--react`                | The page in React, with HTML elements and your own CSS, instead of Elbert's components. See the table below.                                                           |
| `--theme`                | A theme instead of a plugin: see [Make a theme](#make-a-theme).                                                                                                        |
| `--name "My Plugin"`     | The name users see.                                                                                                                                                    |
| `--id com.you.my-plugin` | A lower-case reverse-DNS id. **It can never change** once you publish, so choose it now.                                                                               |
| `--ref dev`              | Take the SDK from another branch or tag of the repository. `main` (the default) matches the latest release of Elbert, `dev` its nightly builds, `v1.2.0` that release. |

Choose how the page is drawn:

| Add to the command | The page is written in                                                                                    | Pick it when                                                                             |
| ------------------ | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| nothing            | **Elbert's components**: `ScrollPage`, `Card`, `TrackList`, `Button`… ([components.md](components.md))    | You want the page to look and behave like the rest of Elbert, in any theme, with no CSS. |
| `--react`          | **React**, with HTML elements styled by your own CSS, Elbert's components, or both ([react.md](react.md)) | You want your own design, React's hooks, or a React UI library such as Material UI.      |

Both can do everything else a plugin does; only how pages are written differs. `--react` adds a stylesheet,
`src/app.css`, and React's types.

### The SDK lives in your project

The script copies the SDK into the project's `vendor/` folder, and the project depends on those files. Commit
`vendor/` with the rest: the project then installs and builds anywhere, on any machine and in CI, without
reaching GitHub or a package registry.

To move to a newer SDK, run the script again in the project's folder with `--update` (and `--ref` for another
branch or tag), then `bun install`:

```shell
curl -fsSL https://raw.githubusercontent.com/evolvedmesh/elbert-plugin-sdk/main/create.ts | bun run - . --update
```

It replaces only the tarballs in `vendor/` and the two lines of `package.json` that name them. Your files stay as
they are.

Other ways in, if you need them:

- **From a clone of [the SDK's repository](https://github.com/evolvedmesh/elbert-plugin-sdk)**: `bun <clone>/create.ts my-plugin --from <clone>`, with
  no network at all.
- **From a release's files**: every [release of the SDK](https://github.com/evolvedmesh/elbert-plugin-sdk/releases) carries it as `elbert-plugin-sdk.tgz`
  (and React pages' package as `elbert-react.tgz`). `bunx -p <its URL> elbert-plugin init my-plugin` makes a
  project that depends on that URL.

## 2. Run it in Elbert

```shell
cd my-plugin
bun install
bun run dev
```

`dev` builds into `dist/`, rebuilds on every save, and prints how to load it. Then, in Elbert:

1. Open **Settings → Plugins**, scroll to **Developer** and choose **Load development folder**.
2. Pick the `dist/` folder that `dev` printed.
3. Elbert shows what the plugin asks for. Choose **Allow and start**.

Your plugin's page is now in the sidebar, under **Other Services**. Elbert remembers the folder, so next time
`bun run dev` is all you need.

**On a phone, a TV or another computer** on the same network: choose **Connect to a dev server** in the
same place, type the address and the six-digit pairing code `dev` printed. The plugin runs there until you
disconnect, with a "DEV" badge at the top of every page. A paired device stays paired across restarts of
`dev` for a day.

## 3. Change something

Open `src/index.tsx`, change a word in the page, save. Elbert restarts the plugin and reopens its page
where you were, in under a second. If the code doesn't build, the `dev` terminal and an overlay on the page
say where (`src/index.tsx:42:7`) and the last good build keeps running.

`console.log` prints to the `dev` terminal. More on what a save does, and how to keep state across reloads,
is in [The development loop](dev-loop.md).

### What's in the project

```
my-plugin/
  elbert-plugin.json   the manifest: id, name, version, permissions (manifest.md)
  src/index.tsx        your code: a page, a route and a sidebar entry
  src/app.css          with --react: the page's stylesheet
  package.json         scripts: dev, build, check, pack
  tsconfig.json        JSX, and the types of the `elbert` global
  vendor/              the SDK (and @evolvedmesh/elbert-react) as tarballs: commit them
```

### How a page works

The template with Elbert's components:

```tsx
import { Button, Card, Column, PageHeader, Row, ScrollPage, Text } from '@evolvedmesh/elbert-plugin-sdk';

interface State {
  count: number;
}

elbert.ui.page<Record<string, never>, State>('home', {
  async open(page) {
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
        <PageHeader title="Hello" subtitle="An Elbert plugin" />
        <Column gap={12}>
          <Card tone="high" padding={16}>
            <Text role="titleMedium">You pressed it {count} times.</Text>
          </Card>
          <Row gap={8}>
            <Button label="Press" icon="plus" onPress={bump} />
            <Button label="Say hello" variant="tonal" onPress={() => elbert.ui.toast('Hello')} />
          </Row>
        </Column>
      </ScrollPage>
    );
  },
});

elbert.onActivate(async () => {
  await elbert.ui.setNavigation({ destinations: [{ label: 'Hello', icon: 'hand', route: '/hello' }] });
  await elbert.ui.setRoutes([{ path: '/hello', page: 'home', transition: 'fade' }]);
});
```

A **page controller** (`elbert.ui.page`) is the code, the **tree** its `render` returns is the look, and a
**route** ties a path to a controller. The components (`ScrollPage`, `Card`, `Button`…) are Elbert's own: a
plugin page follows the theme, AMOLED mode, the wallpaper palette, the phone dock and the edge-bleed rules
without trying. You don't pass colours; you name a _role_ (`color="primary"`, `role="titleMedium"`). They
are all in [components.md](components.md).

1. The user opens a route. Elbert calls the controller's `open(page)`. What it returns (and every later
   `page.set(patch)`) lands in `page.data`; `page.setState(patch)` changes `page.state`, your own per-page
   state.
2. `render(page)` runs, and returns the tree. It runs again after every `set`, `setState` and `refresh`.
   Changes made in one turn of the event loop are drawn once.
3. A function in the tree (`onPress`, `onChange`…) is a **handler**. When the user presses the button,
   Elbert calls your function. Handlers belong to the render that produced them: after a redraw the old ones
   are gone.
4. When the user leaves, `close(page)` runs and `page.closed` becomes true. Check it before updating after
   an `await`.

Keep `open` fast: return what you have at once and load the rest with `page.set` or `page.setState`, so the
page appears immediately with a loading state. Your own components are plain functions that return
components. There are no hooks here; keep per-page state on `page.state`, which also survives a development
reload.

**With `--react`** the page is a React component instead, and you have React's hooks, your own CSS and any
React UI library. `page('home', Home)` takes the place of `elbert.ui.page`; the rest of the plugin is the
same. See [React and CSS](react.md).

## 4. Do something with Elbert

The `elbert` global is the whole API: the player, the library, playlists, history, the network, files,
dialogs and more ([api.md](api.md) has a table of "I want to… / use…"). Calls that reach outside the plugin
need a **permission** in the manifest, which the user approves when they install it.

Here is a page that shows what's playing and can pause and skip. First ask for the `player` permission in
`elbert-plugin.json`:

```json
"permissions": ["player"]
```

With Elbert's components, `src/index.tsx`:

```tsx
import { Button, Card, Column, PageHeader, Row, ScrollPage, Text } from '@evolvedmesh/elbert-plugin-sdk';

interface NowPlaying {
  title: string;
  artist: string;
  playing: boolean;
}

async function nowPlaying(): Promise<NowPlaying> {
  const { current, playing } = await elbert.player.state();
  return { title: current?.title ?? 'Nothing is playing', artist: current?.artist ?? '', playing };
}

// What each open page listens to, so `close` can stop it.
const listening = new Map<string, () => void>();

elbert.ui.page<NowPlaying>('home', {
  open(page) {
    // Draw again whenever the track changes or the music starts or stops.
    listening.set(
      page.id,
      elbert.player.onChange(async () => page.set(await nowPlaying())),
    );
    return nowPlaying();
  },
  close(page) {
    listening.get(page.id)?.();
    listening.delete(page.id);
  },
  render(page) {
    const { title = '…', artist = '', playing = false } = page.data;
    return (
      <ScrollPage>
        <PageHeader title="Now playing" />
        <Column gap={12}>
          <Card tone="high" padding={16}>
            <Text role="titleLarge">{title}</Text>
            <Text role="bodyMedium" color="onSurfaceVariant">
              {artist}
            </Text>
          </Card>
          <Row gap={8}>
            <Button
              label={playing ? 'Pause' : 'Play'}
              icon={playing ? 'pause' : 'play'}
              onPress={() => elbert.player.togglePlayPause()}
            />
            <Button label="Next" icon="skip-forward" variant="tonal" onPress={() => elbert.player.next()} />
          </Row>
        </Column>
      </ScrollPage>
    );
  },
});
```

With React, `usePlayer()` does the listening:

```tsx
import { page, usePlayer } from '@evolvedmesh/elbert-react';
import './app.css';

function NowPlaying() {
  // The current track, again on every change, and play/pause and the position every second.
  const player = usePlayer();
  const track = player.state?.current;
  return (
    <main className="page">
      <h1>Now playing</h1>
      <div className="card">
        <h2>{track?.title ?? 'Nothing is playing'}</h2>
        <p>{track?.artist}</p>
      </div>
      <div className="row">
        <button type="button" className="press" onClick={() => player.togglePlayPause()}>
          {player.playing ? 'Pause' : 'Play'}
        </button>
        <button type="button" className="press" onClick={() => player.next()}>
          Next
        </button>
      </div>
    </main>
  );
}

page('home', NowPlaying);
```

and in `src/app.css`, to put the buttons side by side:

```css
.row {
  display: flex;
  gap: 8px;
}
```

Keep the `elbert.onActivate` block from the template in either version: it adds the sidebar entry and the
route. When you save the manifest, the plugin stops until you allow what it now asks for: choose
**Allow and start** on it in Settings → Plugins. (A device connected to `dev` asks you there and then.)

There is no `fetch` in a plugin: call web APIs with `elbert.http.request` (permission `network`), which has
no CORS limits either. Files go through `elbert.fs`. See [api.md](api.md).

## 5. Check, pack and share

```shell
bun run check    # the manifest as Elbert reads it, a lint of src/, and the type check
bun run pack     # writes com.you.my-plugin-1.0.0.elbx
```

`check` also tells you when your code calls something the manifest doesn't ask permission for (the call
would be refused), asks for a permission it never uses (the user is shown it at install), or names an icon
Elbert can't draw.

The `.elbx` installs by dropping it on Elbert or opening it. To share it, attach it to a GitHub release and
add the topic `elbert-plugin` to the repository: Elbert's **Discover** page lists it, and users install and
update it from there. See [Packaging and releasing](packaging.md).

## Make a theme

A theme changes how Elbert looks: colours, fonts, corners, components, an animated background, and the
full-screen player if you want. It is the same kind of package, made the same way:

```shell
curl -fsSL https://raw.githubusercontent.com/evolvedmesh/elbert-plugin-sdk/main/create.ts | bun run - night-owl --theme
cd night-owl && bun install && bun run dev
```

```
night-owl/
  elbert-plugin.json   the manifest, with "type": "theme"
  theme.json           the look: colours, fonts, corners, components, text
  background.json      an animated backdrop (optional; delete it and its theme.json entry to skip)
```

Load `night-owl/dist` as in [step 2](#2-run-it-in-elbert) and choose it under **Look** in **Settings → Appearance**. Change
`"seed"` in `theme.json` to another colour and save: Elbert repaints within a second. Your editor completes and
checks `theme.json` as you type, because the file points at the SDK's JSON Schema. Everything a theme can
change is in [themes.md](themes.md); redrawing the full-screen player, with a WGSL shader behind it, is in
[player-themes.md](player-themes.md).

## Commands

Run them through `bun run <script>` in a project, or `bunx elbert-plugin <command>`.

| Command   | Does                                                                                                                                               |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `init`    | Makes a project in `[dir]`: `--react`, `--theme`, `--name`, `--id`, `--sdk <spec>`, `--force` (into a folder that isn't empty, keeping its files). |
| `dev`     | Builds, then rebuilds on every save and serves the plugin to Elbert: `--port` (7357), `--host`, `--no-lan` (this computer only), `--open [route]`. |
| `build`   | Bundles `src/index.tsx` into `dist/`, with the manifest, `assets/` and the stylesheet: `--minify`, `--out <dir>`, `--entry <file>`.                |
| `check`   | Validates the manifest the way Elbert does at install, and lints `src/`.                                                                           |
| `pack`    | Zips `dist/` into `<id>-<version>.elbx` (builds first if needed): `--to <dir>`.                                                                    |
| `version` | Sets the manifest's version: `elbert-plugin version 1.1.0`.                                                                                        |

The create script itself takes `[dir]`, `--react`, `--theme`, `--name`, `--id`, `--ref <branch or tag>`, `--update`, `--force`,
`--repo <owner/name>` (a fork) and `--from <clone>`; `bun create.ts --help` lists them.

## Troubleshooting

| You see                                                 | It means                                                                                                                                                                                  |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The create script: `not found`                          | The branch or tag doesn't exist, or (with `main`) the SDK isn't in a release yet: try `--ref dev`.                                                                                        |
| The create script: GitHub `refused (403)`               | GitHub allows 60 API requests an hour without signing in, and the script makes two. Wait, or set `GITHUB_TOKEN` to a token of yours.                                                      |
| `bun install`: `@evolvedmesh/elbert-plugin-sdk … failed to resolve` | `package.json` names an SDK that isn't there: a missing `vendor/` file (commit the folder), or a project made another way. Run the create script with `--update` in the project's folder. |
| `elbert-plugin: command not found`                      | `bun install` hasn't run in the project, or failed.                                                                                                                                       |
| The plugin isn't in the sidebar                         | It is stopped: look in Settings → Plugins. It is waiting for **Allow and start**, its last build failed, or it threw while starting (its **Log** says why).                               |
| `check` says a manifest field is wrong                  | Elbert is strict by design, and the message names the field. [manifest.md](manifest.md) lists them.                                                                                       |
| The page is blank or shows an error box                 | `render` threw. The overlay on the page and the `dev` terminal show the stack, as `src/index.tsx:42:7`.                                                                                   |
| `Can't render … as a child`                             | An object that isn't a component was put in the tree. Render strings, numbers or components.                                                                                              |
| A button does nothing after a redraw                    | A handler from an earlier render. Keep the state in `page.state` and read it in the handler through `page`.                                                                               |
| `permission_denied` in the log                          | The call needs a permission the manifest doesn't list, or the user hasn't allowed it ([permissions.md](permissions.md)).                                                                  |
| Nothing happens after a change                          | The build failed; the last good one keeps running. The `dev` terminal and the page overlay say why.                                                                                       |
| `fetch is not defined`, `XMLHttpRequest is not defined` | A plugin has no browser networking. Use `elbert.http.request` ([api.md](api.md#network)).                                                                                                 |
| `Maximum call stack`, or a call "timed out"             | One call into your plugin may run for about ten seconds. Break long loops into awaited steps.                                                                                             |
| A React page: `Invalid hook call`                       | Two copies of React in the bundle. Keep `react` and `react-dom` in your own `dependencies` and nowhere else ([react.md](react.md#troubleshooting)).                                       |

The plugin's log (Settings → Plugins → the plugin → **Log**) has everything it printed with `console.log`,
and uncaught errors.

## Next steps

- [React and CSS](react.md): React pages, your own CSS, Material UI and other libraries.
- [Components](components.md): every component and what it's for.
- [The `elbert` API](api.md): player, library, network, files, dialogs, what a plugin can add.
- [Permissions](permissions.md) and [the manifest](manifest.md).
- [Player themes](player-themes.md): redraw the full-screen player, its lyrics and its background.
- [Packaging and releasing](packaging.md): the `.elbx`, GitHub releases, the marketplace, updates.
- The samples in [the SDK's `examples/`](https://github.com/evolvedmesh/elbert-plugin-sdk/tree/main/examples): `radio-browser` (a streaming service),
  `gallery` (every component), `react-demo` and `mui-demo` (Material UI), `dusk-theme` and `theme-nebula` (a
  player theme).
