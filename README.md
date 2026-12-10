# Elbert plugin SDK

Build plugins for [Elbert](https://github.com/evolvedmesh/elbert), the music player for your own library,
Subsonic servers and more. A plugin is TypeScript: it adds pages, settings, song-menu actions, streaming
services, lyrics and themes to Elbert on desktop, Android and TV, without an app update.

```shell
curl -fsSL https://raw.githubusercontent.com/evolvedmesh/elbert-plugin-sdk/main/create.ts | bun run - my-plugin
cd my-plugin && bun install && bun run dev
```

(On Windows: `irm <the same URL> -OutFile create.ts`, then `bun create.ts my-plugin`. Add `--react` for a React page,
`--theme` for a theme.)

Then in Elbert: **Settings → Plugins → Developer → Load development folder**, pick `my-plugin/dist`, and
**Allow and start**. Your page is in the sidebar, and every save reloads it.
[Getting started](docs/getting-started.md) walks through it in five minutes.

## Draw pages your way

**With Elbert's components.** The page looks and behaves like the rest of the app, in every theme, light or
dark, on a phone or a TV, with no CSS:

```tsx
elbert.ui.page('home', {
  render: () => (
    <ScrollPage>
      <PageHeader title="Hello" />
      <Button label="Next track" icon="skip-forward" onPress={() => elbert.player.next()} />
    </ScrollPage>
  ),
});
```

**With React and CSS** (`init --react`). Real React DOM, HTML elements, your own stylesheets, Elbert's
components where you want them, and React UI libraries such as Material UI, Radix and Headless UI. No web
view: Elbert draws the page natively.

```tsx
function Home() {
  const player = usePlayer();
  return (
    <button type="button" className="big-play" onClick={() => player.togglePlayPause()}>
      {player.playing ? 'Pause' : 'Play'}
    </button>
  );
}
page('home', Home);
```

Either way the page calls the same `elbert` API: the player and the queue, the library, playlists, listening
history, the network, files, dialogs.

## What a plugin can do

- **Pages** in the sidebar, the phone's dock, a sheet, or its own section in Settings.
- **Actions** in a song's ⋯ menu and on synced playlists, and badges on its sidebar entry.
- **Streaming services**: play streams, supply their lyrics, resume them, sync playlists.
- **Layout pages** made of Home-style rows of cards, with widgets of your own (`LayoutBlocks`).
- **Themes**: colours, shapes and fonts for the whole app, and the full-screen player redrawn your way, with
  a WGSL shader or a visualiser behind it ([player themes](docs/player-themes.md)).
- **Programs and files**: run a program, read and write files, unpack archives (each behind a permission the
  user grants).

## Documentation

**Start here**

- [Getting started](docs/getting-started.md): from nothing to a plugin running in Elbert, then a page that
  shows what's playing.
- [React and CSS](docs/react.md): React pages, CSS support, Material UI and other libraries, what a page
  doesn't have.
- [The development loop](docs/dev-loop.md): live reload that keeps your place, on this computer or a phone.

**Reference**

- [Components](docs/components.md): every component Elbert draws a page with.
- [Cookbook](docs/cookbook.md): short answers to "how do I...".
- [The `elbert` API](docs/api.md): storage, network, files, processes, player, library, pages, what a plugin
  contributes.
- [Permissions](docs/permissions.md) and [the manifest](docs/manifest.md).
- [Writing a theme](docs/themes.md), [player themes](docs/player-themes.md) and [layouts](docs/layouts.md) (Home,
  the sidebar and the dock as data).
- [Runtime packs](docs/runtime-packs.md): native programs on Android.

**Ship it**

- [Packaging and releasing](docs/packaging.md): the `.elbx`, GitHub releases, getting listed in Elbert's
  Discover page, updates.
- [Porting an API 1 plugin](docs/porting-api-1.md).

## Samples

In [`examples/`](examples):

| Sample                   | Shows                                                                                         |
| ------------------------ | --------------------------------------------------------------------------------------------- |
| `examples/radio-browser` | A streaming service: search, stations, playback, a settings page, a song-menu action.         |
| `examples/gallery`       | Every component, a page per family. Run it to see what's there.                               |
| `examples/react-demo`    | React pages: HTML and CSS, Elbert's components with React state, a settings section, a sheet. |
| `examples/mui-demo`      | Material UI controlling the player: buttons, sliders, fields, menus, dialogs, tabs.           |
| `examples/dusk-theme`    | A theme: colours, shapes, fonts and an animated background.                                   |
| `examples/theme-nebula`  | A player theme: its own controls, a WGSL background, a TV page from its script.               |

To run one, clone this repository, `bun install` at its root, then `bun run examples:build` (or
`bun ../../bin/elbert-plugin.ts dev` in the sample's folder) and load the sample's `dist/` as a development folder.

## The package

Bun 1.3 or newer is the whole toolchain: package manager, runtime and bundler. Nothing is published to npm: the
create script takes the SDK from this repository on GitHub, and every release carries it as
`elbert-plugin-sdk.tgz` and `elbert-react.tgz`.

| Path                | What it is                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------- |
| `types/elbert.d.ts` | The contract with Elbert: the global `elbert` object a plugin calls.                              |
| `src/`              | The JSX runtime and Elbert's components.                                                          |
| `bin/`              | The `elbert-plugin` CLI: `init`, `dev`, `build`, `check`, `pack`, `version`.                      |
| `react/`            | `@evolvedmesh/elbert-react`: React DOM on a document of its own, for React and CSS pages.         |
| `create.ts`         | The create script: copies both packages into a new project's `vendor/` from a branch or tag here. |
| `schemas/`          | JSON Schemas for `elbert-plugin.json`, `theme.json` and layouts, which editors use.               |

Working on the SDK itself:

```shell
bun install
bun run check            # tsc, Biome, schemas, doc snippets, every sample's build, the tests, the React package's checks
bun run try-init         # new projects made every way the docs give (create.ts, init, --update), both templates
bun run fix              # apply Biome's fixes and formatting
```

Commit messages are [Conventional Commits](https://www.conventionalcommits.org); releases are cut by
semantic-release (`main`, and `dev` as prereleases).

## License

MIT
