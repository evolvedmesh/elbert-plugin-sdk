# Porting an API 1 plugin

Plugin API 1 drew pages with Remote Flutter Widgets templates (`.rfwtxt`). API 2 draws them from TSX that returns
Elbert's components, or from React (see [React and CSS](react.md)). An API 1 package still lists in Elbert, with a note
that it needs rebuilding, and never starts.

| API 1 (RFW templates)                                   | API 2 (TSX)                                                                           |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `"apiVersion": 1`, `"ui": { … }` in the manifest        | `"apiVersion": 2`, no `ui`                                                            |
| `ui/page.rfwtxt` widgets, `widget: 'lib:Widget'` routes | A `render` that returns components; routes name only the `page`                       |
| `open` returns `data.*`, templates read it              | `page.data` (what `open` returned and `page.set` merged) and `page.state` in `render` |
| `events: { name(page, args) }` and `event "name" {}`    | Handlers: `onPress={() => …}`, `onChange={(value) => …}`                              |
| Flutter's `rfw` widgets (`core`, `material`)            | The SDK's components, or HTML and CSS in React ([react.md](react.md))                 |

Everything else — `elbert.storage`, `http`, `player`, `library`, permissions, track actions, the
manifest's other fields, runtime packs — is unchanged.

## Widgets and their components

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
