# The development loop

`bunx elbert-plugin dev` builds your plugin into `dist/`, rebuilds it on every save, and keeps a
running Elbert in step — without losing your place. This page is what it does, what you can do to
help, and the protocol underneath for anyone writing another client.

```shell
bun run dev                    # = elbert-plugin dev
bunx elbert-plugin dev --open  # also take Elbert to the plugin's first page
```

| Flag             | Default   | Does                                                                    |
| ---------------- | --------- | ----------------------------------------------------------------------- |
| `--open [route]` |           | Navigates a connected Elbert to `route`, or to the plugin's first page. |
| `--port <n>`     | `7357`    | The dev server's port.                                                  |
| `--host <addr>`  | `0.0.0.0` | The interface it listens on.                                            |
| `--no-lan`       |           | No server at all: only _Load development folder_ on this computer.      |

## Two ways to load it

- **This computer**: Settings → Plugins → Developer → **Load development folder** → `dist/`. Elbert
  loads the plugin straight from the folder and watches it. Nothing goes over the network.
- **Another device**: Settings → Plugins → Developer → **Connect to a dev server**. `dev` prints
  `address 192.168.1.20:7357` and `code 123 456`; type both in. Elbert mirrors `dist/` into its
  own folder, loads the plugin from there _for this session only_ (it is never installed, and it
  stands in for an installed copy of the same id until you disconnect), and a "DEV" badge shows on
  every page. Connecting is never on by default and never restored at launch.

The dev server only answers a device that paired with the code it printed. That code buys a random
session token, five wrong codes replace the code, and Elbert always connects _out_ to the server,
never the other way. It serves `dist/` and nothing else, never the `.elbert/` folder. A connected
plugin still runs with only the permissions the user granted on that device for the connection; a
manifest that asks for more asks again.

## What a save does

`dev` rebuilds and writes **only the files whose bytes changed**, each by rename (so Elbert never
reads half a file). Elbert waits for a burst of changes to settle (120 ms) and decides:

| What changed                                     | What Elbert does                                                             |
| ------------------------------------------------ | ---------------------------------------------------------------------------- |
| `plugin.js`, the manifest, anything in `assets/` | Replaces the plugin's engine, **keeping you where you were** (below).        |
| `plugin.js.map` alone                            | Nothing: no source map runs.                                                 |
| The build failed                                 | Nothing. The last good build keeps running; the error is shown (see Issues). |

API 2 has no template files, so there is no lighter reload: a change is always a new engine.

### Keeping you where you were

1. Elbert asks the _old_ engine for a snapshot: every open page's `page.state`, plus whatever you
   registered with `elbert.dev.persist`.
2. Your routes, navigation and settings page **stay registered** while the new engine starts, so the
   page on screen keeps showing its last tree (with a "Reloading" chip), and the navigation stack
   under it survives.
3. The old engine stops; the new one starts with the saved values.
4. Elbert reopens each open page with the same route, parameters and query, and hands it its old
   `state`: `page.restored` is true and `page.state` is what it was. Bottom sheets are dismissed (what
   opened them was the old engine's code).

So **keep what a page needs in `page.state`** (it has to be JSON), and make `open` use it instead of
fetching again:

```tsx
open(page) {
  if (page.restored && page.state.stations?.length) return;   // back where it was: nothing to fetch
  page.setState({ status: 'loading' });
  void load(page);
},
```

For state that doesn't belong to a page, register it:

```ts
elbert.dev.persist('queue', () => queue); // called just before a reload
let queue = elbert.dev.restore<Track[]>('queue') ?? []; // handed to the next engine, once
```

Both do nothing harmful in an installed plugin (`elbert.dev.isDev` is false).

## Errors: issues, the log and source maps

Anything wrong with a development plugin is shown **inside the page you are looking at**, as an
overlay, and printed in the `dev` terminal:

| Issue            | Means                                                                             |
| ---------------- | --------------------------------------------------------------------------------- |
| JavaScript error | Your code threw: in a handler, in `render`, in `open`, or an unhandled rejection. |
| Render error     | Elbert couldn't draw a component (reported by the app).                           |
| Build failed     | The last build failed; its output is the detail.                                  |

Stack traces are mapped through `plugin.js.map`: `plugin.js:1234:17` reads `src/index.tsx:42:7`.
A plugin that throws gets exactly one report, with its stack; a plain `ElbertError` you raise on
purpose (a refusal such as `not_found`) is not a bug and isn't reported.

Everything the plugin prints with `console.log` goes to its log (Settings → Plugins → the plugin →
Log) and, for a development plugin, to the `dev` terminal.

## Talking to the terminal

A folder plugin and `dev` talk through files in `dist/.elbert/`, which Elbert's folder watch ignores
(a write there never reloads the plugin):

| File                    | Written by | Meaning                                                                                                                                                                                       |
| ----------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.elbert/log.jsonl`     | Elbert     | One JSON message per line: `log`, `issue`, `reloaded`, `state`, `opened`. Recreated (a _new_ file, not a truncated one) each time Elbert loads the plugin; `dev` follows the file's identity. |
| `.elbert/open`          | `dev`      | A route for Elbert to navigate to (`--open`); empty means the plugin's first navigation entry. Elbert deletes it once read.                                                                   |
| `.elbert/build-error`   | `dev`      | Present while the last build failed: the build's output. A build that failed before Elbert was watching still counts.                                                                         |
| `.elbert/sessions.json` | `dev`      | Paired devices, for a day, so restarting `dev` doesn't unpair a phone. Never served.                                                                                                          |

Elbert watches the folder with **one watch per directory**, because a recursive watch is blind to
subfolders on Linux; folders that appear later are added as they do. Dot-folders are skipped except
`.elbert`. A rename is reported by its destination, which is how `dev` writes.

## The LAN protocol

For anyone writing another client (the server is `bin/dev.ts`, Elbert's client is
`crates/elbert-plugins/src/dev/connection.rs`). All on one port, plain HTTP and a WebSocket:

```
POST /pair   {code, device}          → {token, id, name}              403: wrong code
GET  /files                          → {manifest, files: [{path, sha1, size}]}
GET  /file?path=…                    → the file's bytes               404: not there, or not allowed
GET  /ws                             → a WebSocket
```

Everything but `/pair` needs `Authorization: Bearer <token>` (401 otherwise, which a client takes
to mean "this server no longer knows this device": it stops instead of retrying forever).

- The client downloads `/files`, compares each file's sha1 with what it has and fetches only the
  differences, then removes files the server no longer lists.
- Server → client over the socket: `{t:'changed', files}` (fetch again), `{t:'build', ok, message?}`
  (a build result) and `{t:'open', route}`.
- Client → server: the same messages the folder log carries (`log`, `issue`, `reloaded`, `state`,
  `opened`).
- A dropped socket keeps the plugin running as it last was; the client retries with backoff
  (1, 2, 4, 8, 15 s), catches up on anything rebuilt meanwhile, and holds what the plugin said while
  away.

## Troubleshooting

- **Nothing reloads.** Look at the `dev` terminal: a failed build keeps the last good one. For a
  folder plugin, check that Elbert was given the `dist/` folder and that the plugin is enabled.
- **State is lost on reload.** It was in a variable, not in `page.state`: variables die with the
  engine. Move it to `page.state` or `elbert.dev.persist`.
- **A phone can't connect.** It must reach the address `dev` printed (same network, no client
  isolation on the Wi-Fi, a firewall that allows the port). `--host` and `--port` change both.
