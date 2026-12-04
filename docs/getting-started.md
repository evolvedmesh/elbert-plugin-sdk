# Getting started

A plugin adds pages, navigation, settings, song-menu actions, streams and lyrics to Elbert with no
app update. It is **data, not a binary**: one bundled JavaScript file plus a manifest and assets,
written in TypeScript and TSX, shipped as a single `.elbx` file the user installs by dropping it on
Elbert, opening it, or pasting your GitHub repository's address.

Add the topic `elbert-plugin` to your repository and it is also listed in Elbert's **Discover**
page: see [Getting listed in the marketplace](packaging.md#getting-listed-in-the-marketplace).

You need [Bun](https://bun.sh) 1.3 or newer and an Elbert build with plugin support. Bun is the whole
toolchain: package manager, the CLI's runtime and the bundler.

> **Coming from plugin API 1** (Remote Flutter Widgets templates)? Pages are TSX now; see
> [Porting an API 1 plugin](#porting-an-api-1-plugin). An API 1 package still lists in Elbert, with
> a note that it needs rebuilding, and never starts.

## Make a plugin

```shell
bunx @evolvedmesh/elbert-plugin-sdk init hello       # creates ./hello
cd hello
bun install
bun run dev
```

`init` writes a project that already builds and loads:

```
hello/
  elbert-plugin.json   the manifest: id, name, version, permissions
  src/index.tsx        your code: a page, a route and a nav entry
  tsconfig.json        JSX and the types for the `elbert` global
  package.json         scripts: dev, build, check, pack
```

Pass `--id com.you.hello` and `--name "Hello"` to choose them (the id is a lower-case reverse-DNS
name and **can never change** once published). `src/index.tsx`:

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
**route** ties a path to a controller. The components (`ScrollPage`, `Card`, `Button`…) are Elbert's
own: a plugin page follows the theme, AMOLED mode, the wallpaper palette, the phone dock and the
edge-bleed rules without trying. There is no way to pass a colour: you name a _role_
(`color="primary"`, `role="titleMedium"`). All of them are in [components.md](components.md).

### How a page works

1. The user opens a route. Elbert calls the controller's `open(page)`. What it returns (and every
   later `page.set(patch)`) lands in `page.data`; `page.setState(patch)` changes `page.state`, your
   own per-page state.
2. `render(page)` runs, and returns the tree. It runs again after every `set`, `setState` and
   `refresh`. Changes made in one turn of the event loop are drawn once.
3. A function in the tree (`onPress`, `onChange`…) is a **handler**. Elbert draws the tree, and when
   the user presses the button it calls your function. Handlers belong to the render that produced
   them: after a redraw the old ones are gone.
4. When the user leaves, `close(page)` runs and `page.closed` becomes true. Check it before
   updating after an `await`.

Keep `open` fast. Return the initial data immediately and load the rest asynchronously with
`page.set` or `page.setState`, so the page appears at once with a loading state.

Your own components are plain functions: `function Row(props) { return <Row …/> }`. There are **no
hooks**; keep per-page state on `page.state`, which is also what survives a development reload.

## Make a theme

```shell
bunx @evolvedmesh/elbert-plugin-sdk init night-owl --theme
cd night-owl
bun install
bun run dev
```

```
night-owl/
  elbert-plugin.json   the manifest, with "type": "theme"
  theme.json           the look: colours, fonts, corners, components, text
  background.json      an animated backdrop (optional; delete it and its theme.json entry to skip)
```

Open `theme.json`, change `"seed"` to another colour and save: Elbert repaints within a second. Your
editor completes and checks `theme.json` as you type, because the file points at the SDK's JSON Schema.
Everything a theme can change, with examples, is in [themes.md](themes.md).

## Load it in Elbert

`bun run dev` builds into `dist/`, rebuilds on every save, and prints how to load it. Two ways:

- **On this computer**: in Elbert open **Settings → Plugins → Developer → Load development
  folder** and pick the `dist/` folder it names. Allow the permissions it asks for. Elbert
  remembers the folder, so you only do this once.
- **On a phone or another computer** on the same network: **Settings → Plugins → Developer →
  Connect to a dev server**, then type the address and the six-digit pairing code `dev` printed.
  It runs there until you disconnect, and a "DEV" badge stays at the top of every page. Paired
  devices stay paired across restarts of `dev` for a day.

From then on every save reloads your work and keeps you where you were. How, and what you can do to
help it, is in [dev-loop.md](dev-loop.md).

`bunx elbert-plugin check` validates the manifest the way Elbert does at install and lints `src/`:
a permission your code needs but the manifest doesn't ask for (the call would be refused), one it asks
for but never uses (the user is shown it at install), an icon Elbert can't draw.

## Troubleshooting

| You see                                     | It means                                                                                                                          |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `check` says a manifest field is wrong      | Elbert is strict by design; the message names the field. Section [manifest.md](manifest.md) lists them.                           |
| The page is blank or shows an error box     | `render` threw. The overlay inside the page (development plugins) and the `dev` terminal show the stack, as `src/index.tsx:42:7`. |
| `Can't render … as a child`                 | An object that isn't a component was put in the tree. Render strings, numbers or SDK components.                                  |
| A button does nothing after a redraw        | A handler from an earlier render. Keep the state in `page.state` and read it in the handler through `page`.                       |
| `permission_denied` in the log              | The call needs a permission the manifest doesn't list, or the user hasn't allowed it ([permissions.md](permissions.md)).          |
| Nothing happens after a change              | The build failed; the last good one keeps running. The `dev` terminal and the page overlay show why.                              |
| `Maximum call stack`, or a call "timed out" | One call into your plugin may run about ten seconds. Break long loops into awaited steps.                                         |

The plugin's log (Settings → Plugins → the plugin → Log) has everything it printed with
`console.log`, plus uncaught errors.

## Porting an API 1 plugin

| API 1 (RFW templates)                                   | API 2 (TSX)                                                                           |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `"apiVersion": 1`, `"ui": { … }` in the manifest        | `"apiVersion": 2`, no `ui`                                                            |
| `ui/page.rfwtxt` widgets, `widget: 'lib:Widget'` routes | A `render` that returns components; routes name only the `page`                       |
| `open` returns `data.*`, templates read it              | `page.data` (what `open` returned and `page.set` merged) and `page.state` in `render` |
| `events: { name(page, args) }` and `event "name" {}`    | Handlers: `onPress={() => …}`, `onChange={(value) => …}`                              |
| Flutter's `rfw` widgets (`core`, `material`)            | Not available: only the SDK's components                                              |

Everything else — `elbert.storage`, `http`, `player`, `library`, permissions, track actions, the
manifest's other fields, runtime packs — is unchanged.

### Widgets and their components

Most widgets kept their names ([components.md](components.md)). Three things change everywhere:

- Artwork is `coverUrl` (`Cover` and `Image` take `src`), where it was `cover` or `path`.
- A handler gets a row's **index** (`onPlay(index)`, `onOpen(index)`), not `{ index, id }`: look the
  item up in the list you passed.
- Slivers are gone. Put components in a `ScrollPage`, in order.

| API 1 widget                                        | API 2                                                           |
| --------------------------------------------------- | --------------------------------------------------------------- |
| `ThemedText`, `SelectableText`                      | `Text` (`role` for `style`; `selectable`, `mono`)               |
| `ThemedIcon`                                        | `Icon`                                                          |
| `Surface`, `Panel`                                  | `Card` (`onPress` for `onTap`)                                  |
| `AlbumCard`                                         | an item of `CardGrid` or `CardRail`                             |
| `ScrollList`, `SliverBox`, `SliverPad`, `SliverGap` | `ScrollPage`, `Column`, `Spacer`                                |
| `TopInset`, `PageInset`, `BleedClip`                | `ScrollPage` (`topInset`, `padding`); the rest is automatic     |
| `TextInput`                                         | `TextField` (controlled: pass `value`, update it in `onChange`) |
| `Message`                                           | `<Text align="center">`                                         |
| `EmptyState` `text`                                 | `EmptyState` `message`                                          |
| `Button` `onPressed`, `tonalFilled`                 | `Button` `onPress`, `variant="tonal"`                           |
| `IconButton` `tooltip`                              | `IconButton` `label`                                            |
| `Segmented`, `ChipPicker` `selected`/`onSelect`     | `value`/`onChange`; options are `{ value, label }`              |
| `PageHeader` `caption`, `actions` + `onAction`      | `subtitle`; each action has its own `onPress`                   |
| `SectionHeading` `seeAllLabel`/`onSeeAll`           | `actionLabel`/`onAction`                                        |
| `CardGrid` `hasMore`/`onLoadMore`                   | the `ScrollPage`'s `onEndReached`                               |
| `BarChart`, `RankList` `onTap`                      | `onOpen(index)`                                                 |
| `TrackList` item `duration` (a string)              | `durationMs`                                                    |
| `TrackList` item `localId`                          | add it to `matchIds`                                            |
| `TrackList` item `menu` + `onMenu`                  | each entry has `run(index)`                                     |
| `StickyHeader` `info`, `menu` + `onMenu`            | `info`; each menu entry has `run`                               |
| a route with `layout: true` and `data.blocks`       | `<LayoutBlocks blocks={…} />` on an ordinary page               |
| a `widget` block `library:Widget`                   | `widget: 'name'` and `widgets={{ name: <…/> }}`                 |
| `Stack` with `fit: "expand"`                        | `<Stack fit="expand">`                                          |
| `TrackCover`, `NowPlaying` (theme slots)            | none: themes can't replace rows or tiles yet                    |
