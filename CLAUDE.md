# Elbert plugin SDK

Types, components, build tooling, documentation and samples for writing
[Elbert](https://github.com/evolvedmesh/elbert) plugins and themes. This is **plugin API 2**, for
Elbert's Rust + GPUI rewrite (its `rewrite/gpui` branch): pages are TSX drawn with Elbert's own
components, or React and CSS through `react/` (`@evolvedmesh/elbert-react`). API 1 (the Flutter app, Remote Flutter Widgets templates) belongs to the 1.x releases;
don't bring `.rfwtxt` or Dart references back here.

The package is `@evolvedmesh/elbert-plugin-sdk`, **never published to npm** (the user's decision of
2026-12-09): authors get it from GitHub with `create.ts` (below), and every release carries
`elbert-plugin-sdk.tgz` and `elbert-react.tgz` (`scripts/pack-release.ts`, attached by
`@semantic-release/github`). Releases are cut by semantic-release (`main`, and `dev` as a prerelease;
`scripts/set-version.ts` versions both packages together), so commit messages must be Conventional
Commits. Don't commit or push unless asked.

## The host, and what mirrors it

`types/elbert.d.ts` is **the** API contract: the global `elbert` object a plugin calls. Everything
below mirrors code in Elbert's rewrite (paths relative to a checkout of it); change both sides
together.

| Here | In Elbert |
|-|-|
| `types/elbert.d.ts` | `crates/elbert-plugins/src/prelude.js` (the JS surface), `host.rs` and `api/` (calls the plugin crate answers), `crates/elbert-app/src/plugins/calls.rs` (calls that need the running app) |
| `src/components.ts`, `src/jsx-runtime.ts` | `crates/elbert-app/src/plugins/render/` |
| `bin/manifest.ts`, `test/manifest-cases.json` | `crates/elbert-plugins/src/manifest.rs`; `tests/manifest_cases.rs` runs the same cases |
| `types/theme.d.ts`, `bin/theme.ts` | `crates/elbert-ui/src/theme/pack.rs` |
| `types/layout.d.ts`, `bin/layout.ts` | `crates/elbert-services/src/layout/` |
| `bin/lucide-names.ts` (generated) | `crates/elbert-ui/assets/icons/codepoints.json` |
| the protocol in `bin/dev.ts` | `crates/elbert-plugins/src/dev/` |
| `react/` (`@evolvedmesh/elbert-react`) | `packages/react` (`@elbert/react`); its pages are drawn by `crates/elbert-app/src/plugins/render/web/` |
| `types/theme.d.ts` `player`, the `player` checks in `bin/theme.ts` | `crates/elbert-ui/src/theme/player_pack.rs` |

- Prefer adding to changing: installed plugins depend on every name, prop and error code. A breaking
  change bumps the host's API version and `apiVersion` here.
- **A new component** is an export in `src/components.ts` with typed props, a case in the host's
  renderer, a section in `docs/components.md` (a test checks every export is named there) and,
  ideally, a use in `examples/gallery`.
- Elbert's repository keeps its own copy of the SDK at `packages/plugin-sdk` (`@elbert/plugin-sdk`)
  and `packages/react` (`@elbert/react`), which its bundled plugins and host tests use: the host checks
  that every component *that* copy exports is drawn, and runs *that* copy's manifest cases. This
  repository is the published one and also has the theme templates and validator, the layout
  validator, the schemas and the cookbook. Shared files differ only in the package names and
  formatting (`create.ts` and `scripts/try-init.ts` are the same file in both, apart from names), so
  carry a change to both. `react/`, `examples/react-demo`, `examples/mui-demo` and
  `examples/theme-nebula` are copies of Elbert's and formatted at its 120 columns (`biome.json`'s
  override) so they stay byte-for-byte comparable.

## Commands

**Bun is the whole toolchain**: package manager (`bun install`, `bun.lock`), runtime, bundler and
test runner. Don't introduce npm/pnpm/yarn, Node-only tooling or esbuild.

```shell
bun install
bun run check            # what CI runs: tsc, Biome, schemas, doc snippets, every sample built, tests, react/'s check
bun run try-init         # also in CI: new projects every way the docs give (create.ts, init, --react, --theme, --update)
bun run fix              # biome check --write
bun run schemas          # rewrite schemas/ from the tables in bin/
bun run icons            # rewrite bin/lucide-names.ts; ELBERT_DIR=<rewrite checkout> (default ../elbert)
bun run example:pack     # → dist/
```

- `schemas/*.schema.json` are **generated** by `scripts/gen-schemas.ts` and `check` fails if they are
  stale. Biome ignores the folder. `init` points new projects' `$schema` at them.
- `scripts/check-docs.ts` compiles every `ts`/`tsx` block in `docs/cookbook.md` and
  `docs/layouts.md` against the SDK, validates the JSON layouts in `docs/layouts.md`, and runs the
  background example and the "Recipes" of `docs/themes.md` through the theme rules. A snippet that
  stops compiling or validating is a docs bug.
- `biome.json` turns the `a11y` rules off (a component's `role` prop is a text style, not ARIA), and
  `types/` is exempt from `noExplicitAny`/`noConfusingVoidType` on purpose.
- Releases run semantic-release under `bunx --bun`; the version bump is `scripts/set-version.ts`
  (no `@semantic-release/npm`).
- Bun workspaces: the root (the SDK), `react/` and the samples that have a `package.json`. `react/`'s
  dev dependency on the SDK is `workspace:*` (Bun resolves the root only that way); its peer
  dependency is `*`. Biome doesn't format Markdown (2.6 reflowed code blocks to 160 columns).

## Getting the SDK (`create.ts`)

`curl -fsSL https://raw.githubusercontent.com/evolvedmesh/elbert-plugin-sdk/main/create.ts | bun run - my-plugin [--react | --theme]`
(`docs/getting-started.md`). It lists the tree at `--ref` (default `main`, the latest release; two
GitHub API calls, 60 an hour without `GITHUB_TOKEN`), finds the SDK wherever `bin/init.ts` is (the
root here, `packages/plugin-sdk` in Elbert's repository) and React beside or inside it, fetches both
packages' `files` from raw.githubusercontent at that commit into a temporary folder, turns
`workspace:` specs into `*` there, and runs the downloaded `init`, which **packs them into the
project's `vendor/`** as `<name>-<version>-<sha256 8>.tgz` (Bun installs a `file:` folder
dependency's dev dependencies, and never reinstalls a `file:` tarball that keeps its name). Projects
commit `vendor/`. `--update [--react]` re-vendors in an existing project (the SDK may be a dev
dependency: a theme's) and removes the tarballs it replaced; `--from <clone>` skips GitHub. `init`
alone depends on the SDK from where it came (`defaultSdk`: a checkout → vendor/, `bunx -p <tgz>` →
that tarball, else `^version`). A theme's package is every file of the project but its sources, the
tooling's files, `vendor/` and its papers (`themeFiles`).

## The CLI (`bin/elbert-plugin.ts`)

A Bun script with `fflate` (zip) as the package's only dependency.

- `build`: validates, then `Bun.build` → one IIFE (`format: 'iife'`, `target: 'browser'`) at the
  manifest's `entry` in `dist/`, from `src/index.tsx` (or `.ts`). A theme has no code: its files are
  copied. `dist/` is emptied but the folder and `.elbert/` are kept, because a running Elbert may be
  watching it. `Bun.build` is always called with `throw: false`; otherwise a failed build throws,
  which once killed the `dev` loop on the first typo.
- `check`: the manifest rules, a theme's rules, and a lint of `src/` (a call whose permission isn't
  asked for, a permission never used, an icon name Elbert can't draw).
- `pack`: zips `dist/` into `<id>-<version>.elbx`, skipping dot entries and `*.map`.
- `init`: scaffolds a plugin (a React one with `--react`, a theme with `--theme`) from the templates in `bin/init.ts`, which
  must always produce a project that passes `check`, builds and packs (the tests do this) and loads
  in Elbert. It never overwrites a file.
- `dev` (`bin/dev.ts`), `version`.

## The dev loop (`bin/dev.ts`)

Builds into `dist/` and rebuilds on any change under the project. It writes a file **only when its
bytes changed**, atomically by rename; an edit with no effect on the output reloads nothing, which is
correct.

In Elbert, a change to anything but a source map restarts the plugin's engine (pages reopen on the
same route with their `page.state` and `elbert.dev.persist` values); a theme is applied again.

Two transports, both active at once:

- **This machine, through `dist/.elbert/`:** Elbert writes `log.jsonl` (log lines, dev issues, reload
  results), which the CLI tails; the CLI writes `open` (`--open`) and `build-error` (present while
  the last build failed).
- **LAN, `Bun.serve` on port 7357:** `POST /pair {code}` → session token (kept in
  `.elbert/sessions.json`, so restarting `dev` doesn't force re-pairing); `GET /files`, `GET /file`,
  `/ws`. Elbert always connects out. `--no-lan` serves nothing.

## Samples

- `examples/radio-browser`: a small complete plugin (section, pages, streams, settings, a track
  action, storage).
- `examples/gallery`: every component, a page to a family. The quickest way to see a renderer change.
- `examples/dusk-theme`: a theme with an animated background.
- `examples/react-demo`: React pages (HTML and CSS, Elbert's components with React state, a settings
  section, a sheet). `examples/mui-demo`: Material UI controlling the player.
- `examples/theme-nebula`: a player theme (its own trees, a WGSL background, a TV page from its
  script).

To see one in the app, load its `dist/` from Settings → Plugins → Developer.

## Facts worth knowing when documenting or changing the API

- **Runtime:** QuickJS-ng, one engine per plugin on its own thread. No Node, browser or `URL`
  globals; timers and `console` come from the host. 256 MB heap, 512 KB stack, 10 s per call.
- **Pages:** `render(page)` returns a tree of components. State lives in `page.data` and
  `page.state`. Functions in the tree become handler ids; list handlers receive an **index**. Inputs
  are controlled. A React page (`docs/react.md`) is real react-dom 19 on `react/`'s own DOM in
  QuickJS, drawn natively by Elbert: no webview, and no `fetch`, canvas, workers or Shadow DOM.
- **Colours and text** are named by role, never by value.
- **Permissions:** `network`, `storage`, `process`, `player`, `library`, `playlists`, `lyrics`,
  `history`. The host checks them; the JS surface is not a security boundary.
- **Streams** live only in the queue and are never persisted, so their URLs may carry credentials.
- **Themes** are data, and may bring a script (`entry`, permissions only for it) that runs only while
  the theme is in use, for the full-screen player (`docs/player-themes.md`: trees bound to the
  player, a WGSL background, pages of the script). `theme.json`, and optionally a background
  `{ "tree": "background.json", "dim": … }` whose tree is components as JSON (`t`, `p`, `c`), with no
  handlers and no web images. Replacing a song row or
  album card (`templates.songRow`/`albumCard`) is not supported by the rewrite yet, and `check`
  refuses it.
- **Layouts** (`docs/layouts.md`): Home, the sidebar and the dock as data. Themes ship them as
  `layouts` in `theme.json`; a plugin page draws one with `<LayoutBlocks>`, whose `widgets` supply
  its `widget` blocks. Keep the block catalogue, ranges and error wording the same on both sides.
- **Android:** executables must come from a **runtime pack**, a companion APK with the intent action
  `com.evolvedmesh.elbert.action.RUNTIME_PACK` listed under `android.runtimePackages`.
