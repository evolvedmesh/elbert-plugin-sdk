# The `elbert` API

`types/elbert.d.ts` is the contract; this page explains how the pieces fit and what the types do
not say. The components a page is drawn with are in [components.md](components.md).

## Find the call you need

| I want to...                                           | Use                                                   | Needs                                                |
| ------------------------------------------------------ | ----------------------------------------------------- | ---------------------------------------------------- |
| Run code when the plugin starts / stops                | `elbert.onActivate`, `elbert.onDeactivate`            |                                                      |
| Add a page and open it                                 | `ui.page`, `ui.setRoutes`, `ui.navigate`              |                                                      |
| Add a sidebar entry (and a phone dock)                 | `ui.setNavigation`                                    |                                                      |
| Put a page in Settings                                 | `ui.setSettings`                                      |                                                      |
| Add an item to a song's ⋯ menu                         | `ui.setTrackActions`                                  |                                                      |
| Add a button to a synced playlist's page               | `ui.setPlaylistActions`                               |                                                      |
| Put a count on a navigation entry                      | `ui.setBadge`                                         |                                                      |
| Show a toast, ask yes/no, ask for text, pick a file    | `ui.toast`, `ui.confirm`, `ui.prompt`, `ui.pickFiles` |                                                      |
| Open a page in a bottom sheet                          | `ui.sheet`                                            |                                                      |
| Remember something                                     | `storage.get/set`                                     |                                                      |
| Keep a password or token                               | `secrets.get/set`                                     |                                                      |
| Call a web API / download a file                       | `http.request`, `http.download`                       | `network`                                            |
| Read or write files, read a big CSV, unpack an archive | `fs.*`                                                | `storage` for paths outside the plugin's own folders |
| Play a stream or a library track, control the queue    | `player.play`, `player.next`, ...                     | `player`                                             |
| Know what is playing                                   | `player.state`, `player.onChange`, `player.onTick`    | `player`                                             |
| Read the library, add a downloaded file                | `library.*`                                           | `library`                                            |
| Create or update a playlist                            | `playlists.upsertLinked`                              | `playlists`                                          |
| Supply lyrics for your streams                         | `lyrics.provide`                                      | `lyrics`                                             |
| Read or add to listening history                       | `history.*`                                           | `history`                                            |
| Summaries of Elbert's own listening (a month, a year)  | `history.stats`, `history.periods`                    | `history`                                            |
| Write listening time as the user prefers (hours/min)   | `stats.timeUnit`, `stats.onTimeUnitChange`            |                                                      |
| Run a program                                          | `process.run`, `process.start`                        | `process`                                            |
| Keep my state across dev reloads                       | `page.state`, `dev.persist`, `dev.restore`            |                                                      |

Every call into the host returns a promise and may reject with an `ElbertError` whose `code` names
the reason: `permission_denied`, `bad_args`, `not_found`, `network`, `timeout`, `http_<status>`,
`not_allowed`, `stopped`, `unknown_method`, `host_error`. The codes are part of the API.

```ts
try {
  await elbert.player.play([{ libraryId: 'missing' }]);
} catch (e) {
  if ((e as ElbertError).code === 'not_found') {
    /* … */
  }
}
```

## The runtime

- Plugins run in **QuickJS-ng** (ES2023), one engine per plugin, each on its own thread. A busy or
  hung plugin never touches the UI thread.
- There is **no event loop beyond promises**, and no Node or browser globals. `setTimeout`,
  `setInterval`, `queueMicrotask` and `console` are provided by the host; `fetch` and `URL` do not
  exist.
- Limits: 256 MB heap, 512 KB stack, and **10 s per entry into your code**, enforced by a watchdog.
  Do long work in many short awaits, not one long synchronous loop. A call that blows its budget
  fails with `timeout`; the plugin keeps running.
- Unhandled promise rejections are reported in the plugin's log.
- Everything you register (pages, routes, actions, listeners, processes) is removed when the plugin
  stops. `elbert.onDeactivate` gets about two seconds to flush state first.

```ts
elbert.onActivate(async () => {
  // register navigation, routes, settings and actions here
});
elbert.onDeactivate(async () => {
  // flush anything you were holding back
});
```

`elbert.plugin` has `id`, `name`, `version`, `platform` (`linux`, `windows`, `macos`, `android`,
`ios`) and `permissions` (what is granted). `elbert.apiVersion` is the API version this Elbert
implements.

## Events

`elbert.on(name, fn)` subscribes to a host event and returns an unsubscribe function. Producers are
wired on first subscription, so an idle plugin costs nothing.

| Event            | Payload                                             | Also                                                                      |
| ---------------- | --------------------------------------------------- | ------------------------------------------------------------------------- |
| `app.lifecycle`  | `{ state: 'paused' \| 'detached' }`                 | Flush pending writes here; on mobile `paused` is all the warning you get. |
| `player.change`  | `{ currentId, playing, durationMs, queue, index }`  | `player.onChange(fn)`                                                     |
| `player.tick`    | `{ currentId, positionMs, playing }`, once a second | `player.onTick(fn)`                                                       |
| `library.change` | `{ tracks, playlists }`                             | `library.onChange(fn)`                                                    |
| `stats.timeUnit` | `{ unit }`                                          | `stats.onTimeUnitChange(fn)`                                              |

Subscribe to `player.tick` only while something needs it.

## Storage and secrets

```ts
await elbert.storage.set('favourites', list); // JSON, private to the plugin, kept across updates
const list = await elbert.storage.get<Station[]>('favourites'); // null when absent
await elbert.secrets.set('token', value); // platform secure storage, plugin.<id>.<key>
```

`storage` is a JSON key/value store (`get`, `set`, `remove`, `all`) in the plugin's data folder.
Values must survive JSON. `secrets` is for credentials only. Neither needs a permission.

## Network

Needs `network`. Requests never reject on an HTTP status; check `status`.

```ts
const res = await elbert.http.request<Station[]>({
  url: 'https://example.com/api/stations',
  headers: { 'User-Agent': `${elbert.plugin.name}/${elbert.plugin.version}` },
  responseType: 'json', // 'text' (default) | 'json' | 'none'
  timeoutMs: 15000, // default 120 s
});
if (res.status !== 200) throw new elbert.ElbertError('network', `HTTP ${res.status}`);
```

`json: {…}` sends a JSON body; `body: '…'` sends raw text. With `responseType: 'json'`, `body` is
`null` when the answer wasn't JSON and `text` holds the raw text. Header names in the response are
lower-case (repeated headers are joined with `, `). Only `http://` and `https://` URLs are
requested; redirects are followed. A refused connection or a DNS failure rejects with `network`, a
slow server with `timeout`.

`http.download({ url, path, onProgress })` streams a response straight to a file, natively; the
bytes never pass through the plugin. The path is checked like any `fs` write. It writes to
`<path>.part` and renames it into place only when the body arrived whole. It rejects with
`http_<status>` on a non-2xx answer and leaves nothing behind. `onProgress(received, total)` runs
at most four times a second (`total` is `-1` when the server sent no length), and `timeoutMs` is how
long a stalled stream may be quiet (default 5 min).

## Files

`fs.paths()` returns `data` and `cache` (the plugin's own, always writable; the cache may be
cleared), `assets` (its package, read-only), `appSupport`, `downloads`, `temp`, `music` (the library's
folders) and the path `separator`. Relative paths resolve against `data`.

Without `storage`, a plugin may **write** only inside `data` and `cache`, and **read** those, its
own package, and any file the user picked for it with `ui.pickFiles`. With `storage`, anywhere the
app can. `..` is resolved before the check, and so are symbolic links: a link inside `data` can't
lead out of it.

```ts
await elbert.fs.writeText('notes/today.txt', 'hello');
await elbert.fs.writeText('notes/today.txt', ' again', { append: true });
const text = await elbert.fs.readText('notes/today.txt'); // null when absent
const files = await elbert.fs.list('notes'); // [{ name, path, type }]
await elbert.fs.extract(archivePath, destFolder); // .zip, .tar, .tar.gz → { files }
```

**Big CSV files** are read a chunk at a time and never held whole, on either side of the channel:

```ts
const csv = await elbert.fs.openCsv(path); // csv.header is the first row
for (;;) {
  const { rows, done } = await csv.read(1000, [0, 2]); // up to 1000 rows, only columns 0 and 2
  for (const [artist, title] of rows) {
    /* … */
  }
  if (done) break; // the cursor closes itself at the end
}
```

The reader follows RFC 4180: quoted fields, `""` for a quote, newlines inside quotes, `\n`, `\r\n` or `\r`
line ends, a byte-order mark dropped. A cursor also closes on `csv.close()` and when the plugin stops.
Never `readText` a file that may be large: a 145 MB string would blow the engine's heap.

## Processes

Needs `process`. On Android only executables inside a runtime pack are allowed
([runtime-packs.md](runtime-packs.md)).

```ts
const r = await elbert.process.run('ffmpeg', ['-version'], { timeoutMs: 5000 }); // { exitCode, stdout, stderr }
const proc = await elbert.process.start('server', ['--port', '8080'], { cwd, env });
proc.onOutput((line, stream) => console.log(stream, line)); // one call per line
proc.onExit((code) => console.log('exited', code)); // a signal death is the negated signal number
await proc.kill(); // 'term' (default) | 'kill'
```

Every process a plugin starts is killed when the plugin stops, so a server it started can't outlive
it. `cwd` is checked like a read path. A program that can't be found rejects with `not_found`.

## Player and library

A queue entry is a **library track** (`{ libraryId }`) or a **stream**: an ephemeral `StreamTrack`
with an `http(s)` `url`, which exists only in the queue and is never written to the library, the
listening history or disk (its URL may carry credentials).

```ts
await elbert.player.play(stations.map(toStream), { startIndex: 3 });
elbert.player.onChange((e) => {
  /* currentId, playing, queue, index */
});
```

- `library.match(songs)` finds the library track that is the same recording (by ISRC, then
  title/artist/duration), so you can play a copy the user owns instead of streaming.
- `library.add(track)` imports a file you downloaded, reading its ISRC from the file. `id` must be stable.
- `playlists.upsertLinked({ remoteId, name, trackIds })` creates or updates the library playlist
  mirroring one of your service's playlists, matched by link first and by name second.
- `lyrics.provide(fn)` supplies lyrics (LRC or plain text) for your own streams.
- `player.resumeStream(fn)` gives a stream of yours from an earlier launch a fresh URL: Elbert
  remembers the last queue across launches but never a stream's URL.

Listening history records a stream under its `providerName`, so statistics split by provider.

## Pages

```ts
elbert.ui.page<Data, State>('name', {
  open(page)   { … },     // optional: return the initial data
  render(page) { … },     // required: return the tree
  close(page)  { … },     // optional
});
```

| `page`                     |                                                                                         |
| -------------------------- | --------------------------------------------------------------------------------------- |
| `id`, `name`               | The open instance and its controller. Several instances of one controller can be open.  |
| `route`, `params`, `query` | Where it was opened: `/radio/stations/:id` gives `params.id`.                           |
| `layout`                   | `compact` (< 600 dp), `medium` (< 840) or `expanded`; the page redraws when it changes. |
| `data`, `set(patch)`       | What the page shows, merged at the top level.                                           |
| `state`, `setState(patch)` | Your per-page state. Keep it JSON: it survives a development reload.                    |
| `refresh()`                | Redraws after you changed `data` or `state` in place.                                   |
| `restored`                 | True when this page reopened after a development reload with its earlier `state`.       |
| `closed`                   | True once the user left.                                                                |
| `dismiss(value)`           | For a page shown with `ui.sheet`: closes it, resolving the sheet with `value`.          |

`render` should be a pure function of `page.data` and `page.state`. A function anywhere in the
props becomes a handler; the tree is serialised after `render` returns, `null`, `undefined` and
booleans vanish (so `{cond && <X />}` works), and strings and numbers become text. Give list
children a `key` so a component keeps its own local state (scroll, hover, animation) across renders.

`ui.sheet({ page, params })` opens one of your pages in a bottom sheet and resolves with what the page
`dismiss`es (`null` if swiped away). `ui.confirm`, `ui.prompt` and `ui.toast` cover the small
cases; `ui.details` opens Elbert's About sheet for an album, artist or playlist; `ui.showTrackInfo`
the Track Info sheet; `ui.pickFiles` the system file picker (picked files can be read without `storage`).

## What a plugin contributes

Each `set…` call states what you want and replaces the earlier one; everything is dropped when the
plugin stops.

```ts
await elbert.ui.setNavigation({
  destinations: [{ label: 'Radio', icon: 'radio', route: '/radio' }], // sidebar, rail, a card on a phone's Home
  compact: {
    prefix: '/radio',
    destinations: [
      /* 2 to 5 */
    ],
  }, // the phone dock while inside /radio
});
await elbert.ui.setRoutes([
  { path: '/radio', page: 'top' }, // fade (a tab) by default
  { path: '/radio/stations/:id', page: 'station', transition: 'slide' },
  { path: '/radio/settings', host: 'settings' }, // Elbert's Settings, inside your section
]);
await elbert.ui.setSettings({ title: 'Radio', subtitle: 'Country', icon: 'radio', page: 'settings' });
await elbert.ui.setTrackActions([
  { id: 'fav', label: 'Favourite', icon: 'heart', when: { idPrefix: ['radio:'] }, run: (t) => 'Done' },
]);
await elbert.ui.setPlaylistActions([{ id: 'sync', label: 'Sync now', run: (p) => 'Synced' }]);
await elbert.ui.setBadge('/radio', 3); // 0 clears it
```

- A route's path is absolute and starts with a segment of your own. The first segments `search`,
  `albums`, `artists`, `songs`, `playlists`, `stats`, `settings`, `folders` and `plugins` (and `/`)
  belong to Elbert and are refused. The most specific matching route wins (`/x/library` over `/x/:id`).
- Entering your section is `ui.navigate(route, { mode: 'go' })`, not `push`, so the dock follows.
- `host: 'settings'` mounts Elbert's Settings index under your section, `host: 'settingsSection'`
  (a path ending in `:section`) one Settings page, so opening Settings doesn't leave the section.
- A track action is offered on tracks whose id starts with one of `idPrefix` (every track if absent);
  a playlist action only on playlists linked to your plugin. What `run` returns, if it is a string, is shown.
- Icons are [Lucide](https://lucide.dev/icons) names. `check` warns about one Elbert can't draw.

## Statistics

Elbert's own listening statistics, computed by Elbert from its log, so a year of listening never has
to cross into the plugin as raw rows. Needs `history`; `elbert.stats` existing tells you this Elbert
has all of it.

```ts
const year = await elbert.history.stats?.({ period: 'year-2026' }); // also 'all', 'month-2026-8', 'week-2026-9-14'
const periods = await elbert.history.periods?.(); // which years and months have listening
const unit = await elbert.stats?.timeUnit(); // 'auto' | 'hours' | 'minutes'
```

A listening is counted for the album artist when there is one. "Time" is time actually spent
playing; a _play_ needs half the track or four minutes. Elbert's figures are for this app only: a
streaming service counts every device, and the two should not be added.

`history.import(plays, { lastFm, history })` adds plays made elsewhere (duplicates are skipped) and,
when the user chose, sends the ones Last.fm still accepts (it only takes plays from the last 14
days: `history.lastFm()` tells you the cutoff).

## Development

`elbert.dev.isDev` is true for a plugin loaded from a folder or a dev server. A code change restarts
it; [dev-loop.md](dev-loop.md) says what is carried over and how to carry more:

```ts
elbert.dev.persist('queue', () => queue); // saved just before a reload…
const queue = elbert.dev.restore<Track[]>('queue') ?? []; // …handed to the next engine, once
```
