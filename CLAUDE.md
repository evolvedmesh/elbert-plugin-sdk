# Elbert plugin SDK

Types, components, build tooling, documentation and samples for writing
[Elbert](https://github.com/evolvedmesh/elbert) plugins and themes. This is **plugin API 2**, for
Elbert's Rust + GPUI rewrite (its `rewrite/gpui` branch): pages are TSX drawn with Elbert's own
components. API 1 (the Flutter app, Remote Flutter Widgets templates) belongs to the 1.x releases;
don't bring `.rfwtxt` or Dart references back here.

Published as `@evolvedmesh/elbert-plugin-sdk`. Releases are cut by semantic-release (`main`, and
`dev` as a prerelease), so commit messages must be Conventional Commits. Don't commit or push unless
asked.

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

- Prefer adding to changing: installed plugins depend on every name, prop and error code. A breaking
  change bumps the host's API version and `apiVersion` here.
- **A new component** is an export in `src/components.ts` with typed props, a case in the host's
  renderer, a section in `docs/components.md` (a test checks every export is named there) and,
  ideally, a use in `examples/gallery`.
- Elbert's repository keeps its own copy of the SDK at `packages/plugin-sdk` (`@elbert/plugin-sdk`),
  which its bundled plugins and host tests use: the host checks that every component *that* copy
  exports is drawn, and runs *that* copy's manifest cases. This repository is the published one and
  also has themes, the layout validator and the cookbook. Shared files differ only in the package
  name and formatting, so carry a change to both.

## Commands

**Bun is the whole toolchain**: package manager (`bun install`, `bun.lock`), runtime, bundler and
test runner. Don't introduce npm/pnpm/yarn, Node-only tooling or esbuild.

```shell
bun install
bun run check            # what CI runs: tsc, Biome, schemas, doc snippets, the three samples, tests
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
- `init`: scaffolds a plugin (or a theme with `--theme`) from the templates in `bin/init.ts`, which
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

To see one in the app, load its `dist/` from Settings → Plugins → Developer.

## Facts worth knowing when documenting or changing the API

- **Runtime:** QuickJS-ng, one engine per plugin on its own thread. No Node, browser or `URL`
  globals; timers and `console` come from the host. 256 MB heap, 512 KB stack, 10 s per call.
- **Pages:** `render(page)` returns a tree of components; there is no React, DOM or webview, and no
  hooks. State lives in `page.data` and `page.state`. Functions in the tree become handler ids;
  list handlers receive an **index**. Inputs are controlled.
- **Colours and text** are named by role, never by value.
- **Permissions:** `network`, `storage`, `process`, `player`, `library`, `playlists`, `lyrics`,
  `history`. The host checks them; the JS surface is not a security boundary.
- **Streams** live only in the queue and are never persisted, so their URLs may carry credentials.
- **Themes** are data only: no `entry`, no permissions. `theme.json`, and optionally a background
  `{ "tree": "background.json", "dim": … }` whose tree is components as JSON (`t`, `p`, `c`), with no
  handlers and no web images. Don't add anything that needs logic or access. Replacing a song row or
  album card (`templates.songRow`/`albumCard`) is not supported by the rewrite yet, and `check`
  refuses it.
- **Layouts** (`docs/layouts.md`): Home, the sidebar and the dock as data. Themes ship them as
  `layouts` in `theme.json`; a plugin page draws one with `<LayoutBlocks>`, whose `widgets` supply
  its `widget` blocks. Keep the block catalogue, ranges and error wording the same on both sides.
- **Android:** executables must come from a **runtime pack**, a companion APK with the intent action
  `com.evolvedmesh.elbert.action.RUNTIME_PACK` listed under `android.runtimePackages`.
