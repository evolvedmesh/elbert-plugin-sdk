# Permissions

A plugin lists the permissions it wants in its manifest. Elbert shows them in the install review and
on the Plugins settings page, and the plugin starts only after the user chooses **Allow and start**.
Every host call checks the granted permissions **on the host side**, in Rust, before it runs; the
JavaScript prelude is not a security boundary.

Without any permission a plugin can still keep its own `storage` and `secrets`, add pages,
navigation, settings and actions, and write to its log.

| Permission  | Allows                                                                                                                                                                                                                               | Calls it unlocks                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| `network`   | HTTP(S) requests and downloads to any host.                                                                                                                                                                                          | `http.request`, `http.download`                         |
| `storage`   | Files outside the plugin's own folders: Downloads, the music folders, Elbert's data folder. Without it a plugin may write only its own `data` and `cache` folders, and read those, its own package and files the user picked for it. | Wider `fs.*` paths, `ui.reveal`, `LibraryTrack.path`    |
| `process`   | Starting programs on the device (Docker on desktop, a runtime pack's binaries on Android), and installing a runtime pack.                                                                                                            | `process.run`, `process.start`, `native.installRuntime` |
| `player`    | Seeing what plays and controlling the player and queue.                                                                                                                                                                              | `player.*`                                              |
| `library`   | Reading the library and adding tracks.                                                                                                                                                                                               | `library.*`                                             |
| `playlists` | Creating and updating library playlists.                                                                                                                                                                                             | `playlists.*`                                           |
| `lyrics`    | Supplying lyrics for the plugin's own streams.                                                                                                                                                                                       | `lyrics.provide`                                        |
| `history`   | Reading Elbert's own listening history and adding plays to it — and, when the user chooses, sending added plays on to their Last.fm account.                                                                                         | `history.*`                                             |

A call without its permission rejects with `code: 'permission_denied'` and never reaches the app.
A plugin is only ever given the **intersection** of what the user granted and what the manifest asks
for: a manifest that asks for less than was granted loses the difference, and one that asks for
more is **stopped until the user grants the new ones** (an update shows them marked **New**).

## Rules worth knowing

- Ask only for what you use. The user sees the list, and `elbert-plugin check` warns when the code
  needs a permission the manifest lacks (the call will be refused) or asks for one it never uses.
- Secrets go in `elbert.secrets`, which uses the platform's secure storage under
  `plugin.<id>.<key>`. Never put a credential in `storage` or in a log line.
- A file the user picked for the plugin with `ui.pickFiles` may be read without `storage`.
- Paths are checked after `..` and symbolic links are resolved, so neither leads out of the plugin's folders.
- On Android, `process` may exec only files inside a runtime pack the manifest names. Every process a
  plugin starts is killed when the plugin stops.
- A stream's `url` may contain credentials. Elbert keeps stream tracks only in the queue and never
  writes one to the library, listening history or disk.
- A **theme** (`"type": "theme"`) runs no code and may ask for no permissions, unless it has a script (`"entry"`,
  see [player themes](player-themes.md#scripts)): then it asks for what its script uses, and the script runs only while
  the theme is the one in use.
