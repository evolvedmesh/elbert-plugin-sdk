# Components

A page's `render` returns a tree of these. Each is drawn by the same component in Elbert's UI
library as Elbert's own pages use, so a plugin page follows the theme without trying — AMOLED, the
wallpaper palette, the phone dock, the desktop wheel glide.

```tsx
import { Card, Column, ScrollPage, Text } from '@evolvedmesh/elbert-plugin-sdk';
```

Three rules hold throughout:

- **No colours.** You name a _role_: `color="primary"`, `tone="high"`. A role resolves against the
  user's theme (light, dark, AMOLED, a theme plugin's), so the page is right in all of them.
- **Handlers run in your plugin.** `onPress`, `onChange` and the rest are ordinary functions. What
  they return is ignored unless noted, and a thrown error goes to the plugin's log. They belong to
  the render that produced them (see [api.md](api.md#pages)).
- **Every component takes `key`** (a string or number), which keeps its local state — scroll
  position, hover, whether it is expanded, an animation — across renders. Give list items one.

`Insets` (padding) is a number for all sides, `[vertical, horizontal]` or `[top, right, bottom, left]`,
in dp. The exact types are in [`src/components.ts`](../src/components.ts), which is what your editor
completes from.

**Images** (`src`, `coverUrl`, `heroUrl`, `art`) are an `http(s)` URL or an asset of the plugin
(`assets/…`).

## Roles

**Colour** (`SchemeRole`): `primary`, `onPrimary`, `primaryContainer`, `onPrimaryContainer`,
`secondary`, `onSecondary`, `secondaryContainer`, `onSecondaryContainer`, `tertiary`, `onTertiary`,
`tertiaryContainer`, `onTertiaryContainer`, `error`, `onError`, `errorContainer`, `onErrorContainer`,
`surface`, `onSurface`, `onSurfaceVariant`, `surfaceDim`, `surfaceBright`, `surfaceContainerLowest`,
`surfaceContainerLow`, `surfaceContainer`, `surfaceContainerHigh`, `surfaceContainerHighest`,
`outline`, `outlineVariant`, `inverseSurface`, `inversePrimary`.

**Text** (`TextRole`, the Material type scale): `displayLarge`, `displayMedium`, `displaySmall`,
`headlineLarge`, `headlineMedium`, `headlineSmall`, `titleLarge`, `titleMedium`, `titleSmall`,
`bodyLarge`, `bodyMedium`, `bodySmall`, `labelLarge`, `labelMedium`, `labelSmall`.

**Surface tone** (`SurfaceTone`): `low`, `base`, `high`, `highest` — the container ramp.
**Corner** (`Corner`): `small`, `medium`, `large`, `extraLarge`.

## Layout

| Component    | Props                                                                                                                                                                                                                                                                        |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Column`     | `gap`, `padding`, `align` (`start` \| `center` \| `end` \| `stretch`), `justify` (`start` \| `center` \| `end` \| `between` \| `around`), `flex`, `wrap`                                                                                                                     |
| `Row`        | The same.                                                                                                                                                                                                                                                                    |
| `Stack`      | `padding`. Children painted on top of each other. With `fit="expand"` each takes the whole box, which takes the room it is given (or `height`).                                                                                                                              |
| `Spacer`     | `size` (a fixed gap) or `flex` (push siblings apart).                                                                                                                                                                                                                        |
| `Divider`    | `inset`.                                                                                                                                                                                                                                                                     |
| `ScrollPage` | `padding`, `onEndReached` (near the end: load more; once for each length of the content, so rows added at the end make it ready again), `onRefresh` (pull to refresh; the spinner stays until the returned promise settles), `topInset`, `bottomInset` (`scroll` \| `none`). |

Put a `ScrollPage` at the root of a page. It gives the phone page inset, room for the dock at the
end, and the desktop wheel glide. A `SectionScaffold`, a `StoryPager` or a decorated `Stack` goes at
the root instead.

## Text and icons

| Component | Props                                                                                                                                                                                              |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Text`    | children (strings and numbers), `role`, `color`, `weight` (100–900), `align`, `maxLines`, `size`, `upper`, `letterSpacing`, `lineHeight`, `mono`, `selectable` (right click or long press to copy) |
| `Icon`    | `name` (a [Lucide](https://lucide.dev/icons) name) or `src` (an `.svg` of the plugin's own, tinted), `size`, `color`, `label` (else decoration)                                                    |

## Buttons

| Component    | Props                                                                                                                                                           |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`     | `label`, `icon`, `variant` (`filled` \| `tonal` \| `outlined` \| `text` \| `danger` \| `chip`), `onPress`, `disabled`, `busy`, `iconSize`, `wide`               |
| `IconButton` | `icon`, `label` (the tooltip and accessibility text), `variant` (`standard` \| `filled` \| `tonal`), `onPress`, `disabled`, `size`, `color`, `compact`, `badge` |

Buttons are the expressive pill that squeezes while pressed; don't try to restyle them.

## Surfaces and media

| Component | Props                                                                                                                                         |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `Card`    | children, `tone`, `padding`, `radius` (a `Corner`), `onPress` (a tappable card)                                                               |
| `Image`   | `src`, `width`, `height`, `radius`, `fit` (`cover` \| `contain`), `label`                                                                     |
| `Cover`   | `src`, `size`, `radius`, `icon` (drawn without a `src`), `fit`, `label`. Elbert's placeholder, corner and resize-on-decode rules: for covers. |

## Lists and collections

| Component  | Props                                                                                                                                          |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `ListTile` | `title`, `subtitle`, `icon`, `image`, `trailing` (a child: an `IconButton`, say), `onPress`                                                    |
| `CardGrid` | `items: CardItem[]`, `onOpen(index)`, `onPlay(index)`, `titleLines`: a responsive grid                                                         |
| `CardRail` | The same tiles in a horizontal rail that scrolls edge to edge on a phone. `size` (`home` \| `artist` \| `replay` \| `compact`) or `cardWidth`. |

A `CardItem` is `{ id, title, subtitle?, coverUrl?, round?, placeholderIcon?, titleLines? }` (`round`
for an artist). `onPlay` raises a Play button over the artwork on hover.

## Tracks

| Component              | Props                                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `TrackList`            | `items: TrackItem[]`, `numbered`, `table` (default `true`), `onPlay(index)`, `onArtist(index)`, `menu`, `hasMore`, `onLoadMore` |
| `CompactTrackList`     | Denser rows with the same trailing marks: `items`, `onPlay`, `menu`, `hasMore`, `onLoadMore`                                    |
| `TracksHeading`        | `text` (`Tracks`), `toggle` (the cards/table switch), children (buttons beside the title)                                       |
| `ReorderableTrackList` | `items`, `removeLabel`, `onReorder(from, to)`, `onRemove(index)`. Apply the change and render the new list.                     |

`TrackList` is Elbert's own: virtualised, with the now-playing bars, quality badge, status icon,
row menu, and the user's track table where they turned it on.

A `TrackItem` is `{ id, title, artist, durationMs?, coverUrl?, matchIds?, explicit?, lossless?,
badge?, status?, statusError?, isLocal?, artistLink?, menu?, album?, year?, genre?, trackNumber?,
discNumber?, isrc? }`.

- Pass `matchIds` — the library ids this row also plays as — when a row can play a local copy
  (`library.match`): without them the now-playing marker silently stops appearing on exactly the
  rows that play best.
- `status` is `working`, `failed` or `saved`.
- A menu entry is `{ label, icon?, destructive?, run(index) }` or `{ divider: true }`. A row shows
  its own entries first, then the list's.

## Headers

| Component        | Props                                                                                                                                                                                                                                                                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PageHeader`     | `title`, `subtitle`, `actions: Action[]`, `above` (a component over the title). A library page's header, with Back when there is somewhere to go.                                                                                                                                                                                        |
| `StickyHeader`   | `title`, `subtitle`, `onSubtitle`, `type`, `coverUrl`, `heroUrl`, `heroPhoto`, `summary`, `onSummary`, `info: { label, value }[]`, `onPlay`, `onShuffle`, `onDownload`, `downloadLabel`, `downloadBusy`, `menu`, `back`. A detail page's header: the cover over a wash of its colours (full-bleed on a phone). It scrolls with the page. |
| `SectionHeading` | `title`, `caption`, `actionLabel`, `onAction`                                                                                                                                                                                                                                                                                            |

An `Action` is `{ label, icon, onPress?, primary?, destructive?, busy?, disabled? }`. Actions on the
whole collection that aren't playing it (add, rename, delete, a re-sync) belong in `StickyHeader`'s
`menu`, not in a row of buttons under it.

## Section chrome

| Component         | Props                                                                      |
| ----------------- | -------------------------------------------------------------------------- |
| `SectionScaffold` | `tabs: Tab[]`, `current` (this page's route), `title`, `actions`, children |
| `SubNav`          | `tabs`, `current`, `actions`: just the tab bar                             |
| `FloatingActions` | `actions`, children. On a phone they float above the dock.                 |
| `FloatingBar`     | `floating` (a component), children. The same for a component of your own.  |
| `ActionRow`       | `actions`, `floating` (the pill of icons), `gap`                           |

A `Tab` is `{ label, icon?, route, badge? }`. On desktop and tablet `SectionScaffold` draws the
tabs as a pill bar; on a phone the dock carries them (`ui.setNavigation`'s `compact`), so it draws
`title` instead. Selecting a tab navigates with `go`.

## Entrances

| Component | Props                                                                                    |
| --------- | ---------------------------------------------------------------------------------------- |
| `Stagger` | `durationMs` (500), `restartKey` (change it to replay), children: one timeline           |
| `SlideIn` | `delayMs`, children: slides and fades in, on the nearest `Stagger`'s timeline or its own |

## Cards and rows

| Component        | Props                                                                                                                                                                                   |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SpotlightCard`  | `title`, `subtitle`, `eyebrow`, `coverUrl`, `icon`, `onPress`, `onPlay`, `busy`, `openLabel`, `openIcon`, `onOpen`                                                                      |
| `HeroCard`       | `title`, `caption`, `coverUrl`, `height` (132), `onPress`                                                                                                                               |
| `HeroStrip`      | `hero: { title, caption?, coverUrl? }`, `pins: CardItem[]`, `onHero`, `onPin(index)`                                                                                                    |
| `PinStrip`       | `items`, `onOpen(index)`                                                                                                                                                                |
| `CategoryTiles`  | `items: { id, icon, label, trailing? }[]`, `onOpen(index)`                                                                                                                              |
| `MediaRow`       | `title`, `subtitle`, `coverUrl`, `onPress`                                                                                                                                              |
| `MediaRowList`   | `items`, `onOpen(index)`, `hasMore`, `onLoadMore` (virtualised)                                                                                                                         |
| `ChoiceCard`     | `icon`, `title`, `subtitle`, `busy`, `disabled`, `onPress`                                                                                                                              |
| `ResultTile`     | `title`, `subtitle`, `coverUrl`, `typeIcon`, `actionIcon`, `actionLabel`, `busy`, `onAction`                                                                                            |
| `FeatureCard`    | `title`, `subtitle`, `coverUrl`, `badge`, `badgeIcon`, `note`, `buttonLabel`, `buttonIcon`, `busy`, `onPress`                                                                           |
| `JobCard`        | `title`, `subtitle`, `coverUrl`, `status`, `statusIcon`, `statusTone`, `progress` (0–1), `failed`, `lines: { icon?, tone?, text, trailing? }[]`, `onViewFiles`, `onCancel`, `onDismiss` |
| `LinkCard`       | `icon`, `title`, `subtitle`, `onPress`                                                                                                                                                  |
| `NoteCard`       | `icon`, `title`, `text`, `buttonLabel`, `buttonIcon`, `onPress`                                                                                                                         |
| `EmptyCard`      | `icon`, `title`, `text`                                                                                                                                                                 |
| `StatusLine`     | `text`, `icon`, `iconSize`, `tone`, `textColor`, `role`, `spinner`, `gap`                                                                                                               |
| `ProgressLine`   | `value` (0–1), `color`, `caption`, `maxWidth`                                                                                                                                           |
| `ExpandableText` | `text`, `credit`, `collapsedLines` (3), `threshold` (200), `maxWidth`                                                                                                                   |

## Statistics

| Component    | Props                                                                                                             |
| ------------ | ----------------------------------------------------------------------------------------------------------------- |
| `StatHero`   | `caption`, `value`, `unit`, `note`, `icon`: a number that counts up                                               |
| `CountTiles` | `tiles: { icon, label, value }[]`                                                                                 |
| `BarChart`   | `bars: { id, label, value, tooltip? }[]`, `caption`, `height`, `animationKey`, `onOpen(index)`                    |
| `RankList`   | `items: { id, title, subtitle?, coverUrl?, caption?, disabled? }[]`, `collapsed` (10), `padding`, `onOpen(index)` |
| `ShareBars`  | `items: { name, value, caption? }[]`                                                                              |
| `BadgeRail`  | `items: { art?, artDark?, label, caption? }[]`                                                                    |
| `ChipPicker` | `options: { value, label }[]`, `value`, `onChange(value)`                                                         |

Numbers are plain data; every animation is Elbert's. The figures themselves come from
`history.stats` ([api.md](api.md#statistics)).

## Stories

| Component    | Props                                                                                                            |
| ------------ | ---------------------------------------------------------------------------------------------------------------- |
| `StoryPager` | children (one per page), `backgrounds` (one per page), `restartKey`, `showDots`, `onPage(index)`                 |
| `CountUp`    | `value`, `decimals`, `prefix`, `suffix`, `size` (96), `weight`, `color`, `align`, `delayMs`, `durationMs` (1400) |
| `Reveal`     | children, `delayMs`, `durationMs` (700), `dy`, `scale`                                                           |
| `FitText`    | `text`, `size` (48), `minSize`, `weight`, `color`, `align`, `maxLines`, `upper`, `letterSpacing`                 |

`StoryPager` turns one page per wheel notch, swipe or arrow key. A page is built only while it is
on screen, so its `Reveal`s, `CountUp`s and charts play when it arrives.

```tsx
<StoryPager backgrounds={[<GradientFill colors={['primaryContainer', 'surface']} />]}>
  <Column padding={32}>
    <Reveal>
      <Text role="titleLarge">This year you listened for</Text>
    </Reveal>
    <CountUp value={24750} delayMs={300} />
  </Column>
</StoryPager>;
```

## Decoration

| Component      | Props                                                                                                                                                                |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GradientFill` | `colors` (two or more roles), `kind` (`linear` \| `radial` \| `sweep`), `stops`, `opacity`, `angle` (turns), `spin` (seconds a turn), `centerX`, `centerY`, `radius` |
| `Orb`          | `color`, `opacity`, `size`, `x`, `y`, `driftX`, `driftY`, `seconds`, `phase`                                                                                         |
| `Particles`    | `color`, `opacity`, `count` (≤ 300), `size`, `speed`, `seed`                                                                                                         |
| `Waves`        | `colors` (a layer each), `opacity`, `baseline`, `amplitude`, `wavelength`, `seconds`                                                                                 |
| `Spin`         | `seconds`, `reverse`, children                                                                                                                                       |
| `Drift`        | `dx`, `dy`, `seconds`, children                                                                                                                                      |
| `Pulse`        | `minOpacity`, `maxOpacity`, `minScale`, `maxScale`, `seconds`, children                                                                                              |

Each animates itself from its props and stops while the system asks for reduced motion.
Decorations take the room they are given, so put them in a `<Stack fit="expand">`:

```tsx
<Stack fit="expand">
  <GradientFill colors={['primaryContainer', 'surface']} />
  <Pulse seconds={8} minOpacity={0.3} maxOpacity={0.7}>
    <Orb color="tertiary" />
  </Pulse>
  <ScrollPage>…</ScrollPage>
</Stack>;
```

`Spin` turns the decorations, images and covers inside it, and a `Pulse`'s or `Reveal`'s scale
reaches those and icons. Text and layout are never turned or scaled.

A theme's animated background is the same tree written as JSON, with no handlers.

## Layout pages

| Component      | Props                                                  |
| -------------- | ------------------------------------------------------ |
| `LayoutBlocks` | `blocks: PageRow[]`, `widgets`, `onEvent(event, args)` |

A page built from the layout format Home uses: rows of blocks side by side, which stack on narrow
pages. Every Home block works (`libraryTiles`, `recentlyAdded`, `pinned`, `topTracks`, `note`,
`shortcut`…), plus two of a page's own:

- `{ type: 'cards', title?, cards, display?, tileSize? }`: your tiles. A card's `route` opens on tap;
  its `event` calls `onEvent` with the card's `args`.
- `{ type: 'widget', widget: 'name' }`: the component you pass as `widgets.name`.

```tsx
<ScrollPage>
  <LayoutBlocks
    blocks={[
      { blocks: [{ type: 'note', title: 'Radio', text: 'Stations near you' }], spaceBefore: 0 },
      { blocks: [{ type: 'cards', title: 'Popular', cards: [{ title: 'Jazz FM', event: 'play', args: { id: 1 } }] }] },
      { blocks: [{ type: 'widget', widget: 'onAir' }] },
    ]}
    widgets={{ onAir: <NowOnAir /> }}
    onEvent={(event, args) => play(args)}
  />
</ScrollPage>;
```

Rows that Elbert can't read are reported in the plugin's log (and the development overlay), and the
page keeps showing the last ones it could.

## Forms

| Component        | Props                                                                                                                                                                            |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TextField`      | `value`, `placeholder`, `label` (shown, floating), `icon`, `onChange(value)` (every keystroke), `onSubmit(value)`, `autofocus`, `obscure`, `digitsOnly`, `maxLength`, `disabled` |
| `SearchField`    | `placeholder`, `debounceMs` (400), `resetKey`, `autofocus`, `onQuery(query)`, `onClear`                                                                                          |
| `Switch`         | `value`, `label`, `onChange(value)`, `disabled`                                                                                                                                  |
| `SwitchRow`      | `title`, `subtitle`, `value`, `disabled`, `onChange(value)`                                                                                                                      |
| `SettingsHeader` | `icon`, `title`, `description`, `value` (a master switch when given), `onChange(value)`                                                                                          |
| `Segmented`      | `options: { value, label?, icon?, tooltip? }[]`, `value`, `onChange(value)`                                                                                                      |
| `Slider`         | `value`, `min`, `max`, `label`, `onChange(value)`                                                                                                                                |
| `SetupShell`     | `icon`, `title`, `message`, `tone` (`error`), `busy`, children                                                                                                                   |
| `LogBox`         | `text`, `maxHeight` (180)                                                                                                                                                        |

`TextField`, `Switch`, `Segmented` and `Slider` are controlled: pass the current `value` from your
state and update it in `onChange`. `SearchField` keeps its own text and tells you what to look for.

## The full-screen player (themes)

Drawn only inside a theme's player ([player themes](player-themes.md)); anywhere else they draw nothing.
Colours there may be `#hex` as well as roles, and any prop or child may be `bind('track.title')` or
`fmt('{track.artist} · {track.album}')`, filled in from what is playing each time the player redraws. Any
component takes `when` / `unless` (a binding path) to be shown only while it is true / false. Any handler there may
be `action('next')` (one of the player's actions, run by Elbert: no script needed), and `bindAs` / `choose` turn a
binding into another value (an icon name, a percentage). To build your own controls, see
[your own player controls](player-themes.md#your-own-controls).

| Component       | Props                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Box`           | A free box (anywhere, not only the player): `width`/`height` (dp, `fill`, `fit`), `widthFraction`/`heightFraction` (0-1 of the parent), min/max sizes, `aspectRatio`, `direction`, `gap`, `padding`, `margin` (may be negative), `align`, `justify`, `radius`, `background`, `gradient` (`from`, `to`, `angle`), `borderWidth`, `borderColor`, `shadow`, `opacity`, `clip`, `position` (`absolute` with `top`/`left`/`right`/`bottom` or `leftFraction`/`topFraction`), `flex` |
| `Pressable`     | A `Box` that does something when pressed (click, Enter/Space, a remote's OK): `label` (what a screen reader says), `onPress`, `tooltip`, `toggled`, `selected`, `disabled`, and every `Box` prop. Anywhere                                                                                                                                                                                                                                                                     |
| `Scrub`         | A slider drawn by its children (a `Box`): `action` (`seek`/`volume`, in the player) or `onChange`/`onChangeEnd` (0-1), `value`, `axis` (`horizontal`/`vertical`), `label`, `valueText`, `step`; drag, touch, keys, a remote and screen readers work. Anywhere                                                                                                                                                                                                                  |
| `Each`          | Its children once per item of a list (`items`: a binding path such as `queue.upcoming`, `lyrics.lines`, `music.bands`, or an array), with `item`, `item.<field>` and `index` inside; `offset`, `limit`, `around` + `before`/`after`. Player only                                                                                                                                                                                                                               |
| `PlayerCover`   | `size` (else it fills its box), `radius`, `fit`, `shadow`                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `PlayerButton`  | `action` (any player action), `value`, `variant`, `icon`, `label`, `size`, `iconSize`, `color`, `background`, `radius`; with children a pressable box                                                                                                                                                                                                                                                                                                                          |
| `PlayerSeekBar` | `variant` (`slider`/`line`), `thumb`, `thickness`, `color`, `trackColor`, `times` (`below`/`sides`/`none`), `timeRole`, `timeSize`, `timeColor`                                                                                                                                                                                                                                                                                                                                |
| `PlayerVolume`  | `variant` (`button`/`slider`), `color`, `trackColor`                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `PlayerBadges`  | `align`                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `PlayerLyrics`  | Elbert's synced lyrics, styled: see [player themes](player-themes.md#lyrics)                                                                                                                                                                                                                                                                                                                                                                                                   |
| `PlayerQueue`   | The queue                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `PlayerExtras`  | Listen together and Play on                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `Visualizer`    | `kind` (`bars`/`mirror`/`wave`/`dots`), `bands` (4-16), `color`, `peakColor`, `gap`, `radius`, `smoothing`, `height`                                                                                                                                                                                                                                                                                                                                                           |
| `Shader`        | `shader` (a `.wgsl` file of the theme), `params`, `scale`, `feedback`, `height`, `radius`                                                                                                                                                                                                                                                                                                                                                                                      |

## Feedback

| Component    | Props                                                                  |
| ------------ | ---------------------------------------------------------------------- |
| `Loader`     | `size`. Elbert's expressive loader, for page- and section-level waits. |
| `Spinner`    | `size`, `color`: a small inline spinner                                |
| `EmptyState` | `icon`, `title`, `message`, `actionLabel`, `onAction`                  |
| `ErrorView`  | `message`, `back`                                                      |

A spinner redraws every frame for as long as it is on screen: show one only while you are waiting.

## Your own components

A component of your own is a plain function that returns components. It is called while `render`
runs, so there are no hooks and no lifecycle:

```tsx
function Stat(props: { label: string; value: number }) {
  return (
    <Column gap={2}>
      <Text role="headlineSmall">{props.value}</Text>
      <Text role="labelMedium" color="onSurfaceVariant">
        {props.label}
      </Text>
    </Column>
  );
}
```

Use `<>…</>` to return several. A long list of tracks should be a `TrackList` rather than a `Column`
of hundreds of children: it virtualises.
