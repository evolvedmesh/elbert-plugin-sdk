# Elbert plugin SDK

Types, components, build tooling and documentation for writing plugins for
[Elbert](https://github.com/evolvedmesh/elbert), a cross-platform music player. Everything here runs on
[Bun](https://bun.sh) — package manager, runtime and bundler.

A plugin adds pages, navigation, settings, track and playlist actions, lyrics and playback sources to
Elbert at runtime. It is one JavaScript file written in TypeScript and TSX, whose pages are drawn with
Elbert's own components, so it needs no app update and no native build. A **theme** is the same kind
of package with no code at all: colours, fonts, shapes and an animated background, declared as data.

> **This is plugin API 2**, for Elbert's Rust + GPUI rewrite. Plugins for the Flutter app (API 1,
> Remote Flutter Widgets templates) are built with the 1.x releases of this SDK. See
> [Porting an API 1 plugin](docs/getting-started.md#porting-an-api-1-plugin).

```shell
bunx @evolvedmesh/elbert-plugin-sdk init my-plugin            # a plugin...
bunx @evolvedmesh/elbert-plugin-sdk init my-theme --theme     # ...or a theme
cd my-plugin && bun install && bun run dev                    # builds, rebuilds on save, tells you how to load it
```

```tsx
import { Button, ScrollPage, Text } from '@evolvedmesh/elbert-plugin-sdk';

elbert.ui.page<Record<string, never>, { count?: number }>('home', {
  render(page) {
    const count = page.state.count ?? 0;
    return (
      <ScrollPage>
        <Text role="titleMedium">Pressed {count} times</Text>
        <Button label="Press" onPress={() => page.setState({ count: count + 1 })} />
      </ScrollPage>
    );
  },
});
```

| Command                          | Does                                                                                                                 |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `elbert-plugin init [dir]`       | Creates a working project that already builds and loads. `--theme` makes a theme, `--id`/`--name` set its identity.  |
| `elbert-plugin build`            | Validates the manifest and bundles `src/index.tsx` into `dist/plugin.js`, copying assets (a theme: its files).       |
| `elbert-plugin dev`              | The same, live: Elbert reloads as you save, keeps your place, and its errors show here. Loads on this computer or a phone. |
| `elbert-plugin check`            | The manifest rules, a theme's rules, and a lint of `src/` (permissions, icon names).                                 |
| `elbert-plugin pack`             | Zips `dist/` into `<id>-<version>.elbx`.                                                                             |
| `elbert-plugin version <semver>` | Sets the manifest's version, for release tooling.                                                                    |

## Documentation

- [Getting started](docs/getting-started.md) - a plugin or a theme running in Elbert in a few minutes
- [Components](docs/components.md) - what a page is drawn with
- [The `elbert` API](docs/api.md)
- [Cookbook](docs/cookbook.md) - short answers to "how do I..."
- [The development loop](docs/dev-loop.md)
- [The manifest](docs/manifest.md)
- [Writing a theme](docs/themes.md) - styling Elbert, and arranging it
- [Layouts](docs/layouts.md) - the format behind Home, the sidebar and the dock, for themes and plugin pages
- [Permissions](docs/permissions.md)
- [Packaging and releasing](docs/packaging.md)
- [Runtime packs for native programs on Android](docs/runtime-packs.md)

`types/elbert.d.ts` is the API contract, `src/components.ts` the components and their props,
`types/theme.d.ts` describes `theme.json` and `types/layout.d.ts` the layout format. `schemas/` has
JSON Schemas for `elbert-plugin.json`, `theme.json` and layout files (exported from Elbert's
Settings → Layout), which `init` wires up so your editor completes and checks them.

| Example                  | Shows                                                                              |
| ------------------------ | ---------------------------------------------------------------------------------- |
| `examples/radio-browser` | A small complete plugin: a section, pages, streams, settings, a song-menu action.  |
| `examples/gallery`       | Every component, a page to a family.                                               |
| `examples/dusk-theme`    | A complete theme with an animated background.                                      |

## Developing the SDK

```shell
bun install
bun run check            # tsc, Biome, schemas, docs snippets, the sample builds and the tests
bun run fix              # apply Biome's fixes and formatting
bun run example:pack     # writes dist/
```

Commit messages are [Conventional Commits](https://www.conventionalcommits.org); releases are cut by
semantic-release.

## License

MIT
