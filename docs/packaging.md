# Packaging and releasing

## Build

```shell
bunx elbert-plugin build          # validate, bundle plugin.js, copy assets into dist/
bunx elbert-plugin build --minify
bunx elbert-plugin dev            # build, then rebuild on every change (see dev-loop.md)
bunx elbert-plugin check          # manifest rules, and a lint of src/
```

`build` bundles your TypeScript and TSX with Bun's bundler (`Bun.build`) into a single self-contained
script (IIFE) with the production JSX runtime, because the plugin runs in QuickJS-ng (ES2023): there
are no modules, no Node or Bun built-ins and no browser globals. Anything you `import` from
`node_modules` is bundled in, so it must not need `fs`, `fetch`, `URL` or other host objects. Network
and files go through `elbert.http` and `elbert.fs`.

The entry defaults to `src/index.tsx`, then `src/index.ts`; pass `--entry` to choose another.
`--out` changes the output folder (default `dist`). A source map is written beside the bundle
(`plugin.js.map`) so a development Elbert can map stacks to your sources; `pack` leaves it out.

## Pack

```shell
bunx elbert-plugin pack --to release
```

Zips `dist/` into `<id>-<version>.elbx` (building first when `dist/` is missing), in the folder
`--to` names. Already-compressed assets such as a bundled `.tar.gz` are stored without recompressing.
A `.elbx` is an ordinary zip; open it to see exactly what ships. It may be at most 64 MB and may
unpack to at most 512 MB, and Elbert refuses an entry that would land outside the plugin's folder.

`pack` reuses an existing `dist/`. Run `build` first when you have changed anything, or release
tooling can pack stale files.

## Install and try

A plugin is one file, and every way of adding it ends at the same review screen. That screen
shows who made it, where it runs, what it may do and, for an update, what changes ("Updates 1.0.0 →
1.1.0", new permissions marked **New**). Nothing runs until it is allowed.

- **Open it with Elbert**: double-click an `.elbx` on the desktop, or _Open with_ / _Share_ to
  Elbert on Android. If Elbert is already running, the file goes to that window.
- **Drop it** anywhere on Elbert's window (desktop).
- **From GitHub**: Settings → Plugins → Add a plugin → _From GitHub or a link_, then paste the
  repository (`owner/repo`, or any github.com link to it). Elbert installs the `.elbx` attached to
  its latest release. If that release has none, it uses the newest prerelease that does, and a
  `…/releases/tag/<tag>` link pins one release. A direct link to an `.elbx` file works too.
- **Settings → Plugins → Add a plugin → _Choose file_**.

Installing a newer version of an installed id replaces the package and keeps the plugin's data.

For development, see [dev-loop.md](dev-loop.md): _Load development folder_ (this computer) and
_Connect to a dev server_ (any device on the network).

## Getting listed in the marketplace

Elbert's **Discover** page (Settings → Plugins → _Browse the marketplace_, or "Discover plugins" in the
sidebar) lists public GitHub repositories. There is no registry to submit to; a repository lists itself:

1. Add the topic **`elbert-plugin`** to the repository: the gear next to **About** on its GitHub
   page. `init` reminds you in the generated README.
2. Keep it **public** and attach the `.elbx` to a **release** (see below). A repository without a package on
   a release can be found but not opened: Elbert checks for the package when someone taps it, and says
   there is nothing to install yet.
3. Write a good **description** (the one-line "About" text shows on the card) and a good **README**. The
   README is shown on the plugin's page, rendered as Markdown. Relative image paths work; put screenshots
   in the repository.
4. Optional but useful: more topics (`radio`, `lyrics`, `dark`...). The commonest ones become filter chips.

New topics can take a little while to show up in GitHub's search, and Elbert refreshes its list at most every
few hours, so a freshly tagged repository may not appear straight away.

## Versioning and releases

**Attach the `.elbx` to every GitHub release.** That is all "install from GitHub" needs: users
paste your repository and Elbert takes the package from the latest release (public repositories
only, since Elbert asks GitHub anonymously). Attach one `.elbx` per release; if there are several,
Elbert takes the first.

`elbert-plugin version <semver>` rewrites `version` in `elbert-plugin.json`, which is what release
tooling calls. A typical semantic-release setup:

```json
{
  "plugins": [
    "@semantic-release/commit-analyzer",
    "@semantic-release/release-notes-generator",
    [
      "@semantic-release/exec",
      {
        "prepareCmd": "bunx elbert-plugin version ${nextRelease.version} && bun run build && bunx elbert-plugin pack --to release"
      }
    ],
    [
      "@semantic-release/git",
      { "assets": ["elbert-plugin.json"], "message": "ci(release): ${nextRelease.version} [skip ci]" }
    ],
    ["@semantic-release/github", { "assets": [{ "path": "release/*.elbx" }] }]
  ]
}
```

Run it with `bunx --bun semantic-release`.

## Compatibility

- The plugin API only grows within an `apiVersion`; you do not need to republish for a newer
  Elbert.
- A plugin never changes its `id`, because the id names its data and secrets.
- A track id you hand to the library (`library.add`) or the queue is stored in users' libraries
  and listening history. Changing your id scheme later orphans their data.
