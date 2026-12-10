# React and CSS

A plugin page can be written in React and styled with CSS. React runs in the plugin's own engine
(QuickJS) with **react-dom**, rendering into a document of the plugin's own, and Elbert draws that document:
HTML elements such as `div`, `button`, `input` and `svg`, styled by your stylesheets, mixed with Elbert's own
components. There is no web view: Elbert is the browser. Pointer, keys, focus, text input and layout go to
the document as DOM events, so React UI libraries that need a DOM, such as Material UI, work as they are
(see [UI libraries](#ui-libraries)). The code calls the same `elbert.*` API as any plugin, so a button you
design can play, seek, queue or open a page.

## Quick start

Make a project whose page is React (Bun 1.3 or newer; [Getting started](getting-started.md) has the details):

```shell
curl -fsSL https://raw.githubusercontent.com/evolvedmesh/elbert-plugin-sdk/main/create.ts | bun run - my-plugin --react
cd my-plugin
bun install
bun run dev
```

(On Windows, save the script first: `irm <the same URL> -OutFile create.ts`, then `bun create.ts my-plugin --react`.)

Load `dist/` in Elbert (**Settings → Plugins → Developer → Load development folder**, then **Allow and start**)
and the page is in the sidebar under **Other Services**. Every save reloads it.

`src/index.tsx` is an ordinary React component, registered as a page:

```tsx
import { page, usePlayer } from '@evolvedmesh/elbert-react';
import './app.css';

function NowPlaying() {
  const player = usePlayer();
  return (
    <div className="card">
      <h2>{player.state?.current?.title ?? 'Nothing playing'}</h2>
      <button type="button" onClick={() => player.togglePlayPause()}>
        {player.playing ? 'Pause' : 'Play'}
      </button>
    </div>
  );
}

page('now', NowPlaying);

elbert.onActivate(async () => {
  await elbert.ui.setNavigation({ destinations: [{ label: 'Now', icon: 'music', route: '/now' }] });
  await elbert.ui.setRoutes([{ path: '/now', page: 'now' }]);
});
```

`usePlayer` needs the `player` permission in `elbert-plugin.json` (`"permissions": ["player"]`). From there,
use any React you know: state, effects, context, your own components, a UI library.

### Adding React to an existing plugin

Run the create script in the plugin's folder with `--update --react`: it packs `@evolvedmesh/elbert-react` into `vendor/` beside
the SDK and adds it to `package.json`. Then add React and its types:

```shell
curl -fsSL https://raw.githubusercontent.com/evolvedmesh/elbert-plugin-sdk/main/create.ts | bun run - . --update --react
bun add react react-dom
bun add -d @types/react @types/react-dom
```

and set `tsconfig.json`'s JSX to React's, with the DOM's types:

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "react",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "moduleResolution": "Bundler",
    "strict": true
  },
  "include": ["src"]
}
```

`elbert-plugin build` sees `@evolvedmesh/elbert-react` in `package.json` and sets the document up before your code runs.
The pages you already have keep working beside the React ones: start each of their files with
`/** @jsxImportSource @evolvedmesh/elbert-plugin-sdk */`, so their JSX stays the SDK's. A React page uses Elbert's
components from `@evolvedmesh/elbert-react/components`, under the same names.

## The samples

[`examples/react-demo`](https://github.com/evolvedmesh/elbert-plugin-sdk/tree/main/examples/react-demo) is a complete sample. Every page in it is a React component:

- `/react-demo` in the sidebar, in HTML and CSS: its own player controls with a seek bar, a form, a grid of
  cards from a CSS module, and animations.
- `/react-demo/kit` in the sidebar, in Elbert's components only (`ScrollPage`, `PageHeader`, `Card`,
  `TextField`, `Segmented`, `Switch`…), with React state, plus one block of HTML inside a card.
- Its section in Settings, with Elbert's tiles and an HTML preview.
- A page shown in a sheet (`elbert.ui.sheet({ page: 'note' })`) that closes with what was typed.

## Where a React page can be

A React `page()` is an ordinary page controller, so it can be anything `elbert.ui.page` can:

- **A route in the sidebar**, the rail or the phone's dock: `setNavigation` and `setRoutes` name it as
  they name any page.
- **The plugin's section in Settings**: `setSettings({ title, page })`.
- **A sheet**: `elbert.ui.sheet({ page, params })`. `usePage().dismiss(value)` closes it with `value`.
- **A detail page** that a route with parameters opens (`/stations/:id`). `usePage().params.id` is the
  parameter.
- **A theme's full-screen player**: a scripted theme's `{ "page": "player" }` (see
  [player themes](player-themes.md) and [below](#in-a-themes-player)).

## Elbert's components, HTML, or both

A page can be written three ways, and each way is a complete page:

- **Elbert's components only.** Write the page from `@evolvedmesh/elbert-react/components` (`ScrollPage`,
  `PageHeader`, `TrackList`, `Card`, `TextField`…). It looks and behaves exactly like a page written with
  the SDK's JSX and like Elbert's own pages, and needs no CSS. React adds state, effects, context and your
  own components.
- **HTML and CSS only.** The whole page is your design. A root element (`<main>`) becomes the page's
  document: it scrolls as a whole, runs under the docked player bar and clears it at its end.
- **Both.** An HTML element can hold Elbert's components and an Elbert component can hold HTML elements, at
  any depth. HTML inside Elbert's components is styled by the same sheets. A page whose root is one of
  Elbert's components (`ScrollPage`) keeps that component's scrolling and insets.

## How it works

- `page(name, Component, options?)` registers a page, as `elbert.ui.page` does. When the page opens, React
  renders the component, and that first render is ready when Elbert draws the page. `options.open` runs
  first and its result becomes `page.data`. `options.close` runs when the page closes.
- After every React commit, the page is drawn again. State, effects, context, refs, `useTransition`,
  `useDeferredValue`, `Suspense` and keys work as on the web. The root is a concurrent root, as
  `createRoot` makes.
- When Elbert draws the page for its own reasons, such as `page.set`, `page.setState` or a change of
  `page.layout`, the components render again and can read the new values.
- React renders with react-dom into the page's container in the document (`body > div[data-elbert-page]`);
  a portal into `document.body` (a dialog, a menu, a tooltip) belongs to the page that made it and is drawn
  over it. After each change the page's part of the document is drawn again; only the elements that changed
  are serialised anew.
- Handlers run in the plugin, as React's own event system runs them in a browser: capture and bubble,
  `stopPropagation`, `preventDefault`, synthetic events.

## Hooks

| Hook                       | What it gives                                                                                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `usePage()`                | The open `Page`: `id`, `params`, `query`, `layout`, `data`, `state`, `dismiss`.                                                                                                      |
| `usePlayer()`              | `state` (`elbert.player.state()`, again on every change), `positionMs` and `playing` every second, and `togglePlayPause`, `next`, `previous`, `seek`. Needs the `player` permission. |
| `useElbertEvent(name, fn)` | `elbert.on(name, fn)` for as long as the component is mounted.                                                                                                                       |
| `useAsync(fn, deps)`       | `[value, error, loading]` for a promise, run again when `deps` change.                                                                                                               |
| `useRedraw()`              | A function that renders the page again, after you change `page.data` in place.                                                                                                       |

## Elbert's components

Every component of `@evolvedmesh/elbert-plugin-sdk` is in `@evolvedmesh/elbert-react/components` under the same name, with the
same props. Children and element props (`trailing`, `floating`) take React elements. Use them where
Elbert's own look and behaviour help, such as track lists, covers and buttons that follow the theme.

```tsx
import { Button, TrackList } from '@evolvedmesh/elbert-react/components';

<div className="toolbar">
  <Button label="Shuffle" icon="shuffle" onPress={() => shuffle()} />
</div>;
```

## UI libraries

Libraries written for react-dom work: they find a `document`, a `window` and elements that behave as a
browser's. Material UI (`@mui/material` with Emotion), Radix and Headless UI need nothing special; the SDK's
tests drive each of them (the React package's `test/libraries.test.tsx`), and `examples/mui-demo` runs Material UI
in the app. Other libraries built on the same browser APIs (React Aria, Mantine, Chakra, styled-components)
should work the same way, but nothing tests them yet.

```shell
bun add @mui/material @mui/icons-material @emotion/react @emotion/styled
```

```tsx
import { Button, Slider, ThemeProvider, createTheme } from '@mui/material';

function Volume() {
  const [v, setV] = useState(60);
  return (
    <ThemeProvider theme={createTheme({ palette: { mode: 'dark' } })}>
      <Slider value={v} onChange={(_, n) => setV(n as number)} />
      <Button variant="contained" onClick={() => elbert.player.next()}>
        Next
      </Button>
    </ThemeProvider>
  );
}
```

What they rely on is there:

- **Styles injected at run time.** `<style>` elements, `CSSStyleSheet.insertRule` (CSS-in-JS in
  production), `adoptedStyleSheets` and inline `style` all reach Elbert's cascade.
- **Measuring.** `getBoundingClientRect`, `offsetWidth`/`offsetTop`/`offsetParent`, `clientWidth`,
  `scrollHeight`, `getComputedStyle`, `ResizeObserver`, `IntersectionObserver`, `matchMedia`, `innerWidth`.
  Elbert reports every element's box after it lays the page out, so a popover lands next to its anchor, and
  an observer hears of a new element only once it has been laid out, as in a browser.
- **Focus.** `focus()`, `document.activeElement`, Tab order with `tabIndex`, focus traps, `:focus-visible`.
- **Events.** Pointer and mouse events with hover (`mouseenter`, `pointerover`…), `click`, `dblclick`,
  `contextmenu`, keys, `input` and `change`, `focusin`/`focusout`, `scroll`, `resize`, pointer capture.
- **Portals** into `document.body`, drawn over the page, with `position: fixed` placed in the page's area.
  A portal root that a library shares between pages (Headless UI's) gives each page only its own part.

[`examples/mui-demo`](https://github.com/evolvedmesh/elbert-plugin-sdk/tree/main/examples/mui-demo) is a page built with Material UI's components (buttons, switches, sliders, text fields,
select, autocomplete, menus, a dialog, tooltips, tabs, a snackbar, progress, lists, an accordion) that
controls the player. Its bundle is 1.9 MB without `--minify`.

### Material UI, step by step

1. `bun add @mui/material @emotion/react @emotion/styled` (and `@mui/icons-material` for its icons).
2. Wrap the page in a `ThemeProvider`. Follow Elbert's light or dark mode with
   `useMediaQuery('(prefers-color-scheme: dark)')`; a palette needs real colours (MUI computes shades from
   them), so pick your accent, or read the user's from Elbert's components instead of MUI's where it matters.
3. Add `<CssBaseline />` for MUI's own base styles. Everything Emotion injects reaches Elbert's cascade.
4. Ship with `elbert-plugin build --minify` (`"build": "elbert-plugin build --minify"` in `package.json`): MUI
   is large: minified, the demo's bundle goes from 1.9 MB to 0.8 MB.

```tsx
import { Button, CssBaseline, createTheme, Slider, ThemeProvider, useMediaQuery } from '@mui/material';
import { useMemo, useState } from 'react';

function Volume() {
  const dark = useMediaQuery('(prefers-color-scheme: dark)');
  const theme = useMemo(
    () => createTheme({ palette: { mode: dark ? 'dark' : 'light', primary: { main: '#7c4dff' } } }),
    [dark],
  );
  const [v, setV] = useState(60);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Slider value={v} onChange={(_, n) => setV(n as number)} />
      <Button variant="contained" onClick={() => elbert.player.next()}>
        Next
      </Button>
    </ThemeProvider>
  );
}
```

### What a page doesn't have

A plugin's document is a browser's DOM without the parts that reach outside the page. A library that needs
one of them fails or falls back, as in a browser without that feature:

| Missing                                                              | Use instead                                                                                                 |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `fetch`, `XMLHttpRequest`, `WebSocket`                               | `elbert.http.request` (no CORS limits; permission `network`).                                               |
| `<canvas>` drawing (`getContext` returns `null`), WebGL              | SVG, CSS, or Elbert's components: charts (`BarChart`, `RankList`…), covers, visualisers in themes.          |
| Web Workers                                                          | `async` steps: one call into the plugin may run for about ten seconds.                                      |
| `<input type="file">`, downloads (`Blob`, `URL.createObjectURL`)     | `elbert.ui.pickFiles`, `elbert.fs`, `elbert.http.download`.                                                 |
| `localStorage` that lasts                                            | `elbert.storage` (it is kept across restarts and updates); `localStorage` lives as long as the plugin runs. |
| Shadow DOM (`attachShadow`), so most Web Components (Lit)            | React components.                                                                                           |
| `<iframe>`, `<video>`, `<audio>`                                     | `elbert.ui.openUrl` for a web page; the player (`elbert.player`) for sound.                                 |
| HTML5 drag and drop (`draggable`, `dragstart`)                       | Pointer events: `onPointerDown`, `onPointerMove`, `onPointerUp`, `setPointerCapture`.                       |
| Text selection outside fields, `contenteditable` (rich-text editors) | `<textarea>`, or Elbert's `TextField`.                                                                      |

A library can't get what Elbert can't draw either (see [below](#what-elbert-cant-draw)); it degrades the way a
browser without that feature would.

## In a theme's player

A scripted player theme can draw its player with a React `page()`. Its HTML elements are styled by the
theme's `plugin.css` and its `<style>`s, as on any page, and give the root `height: 100%` to fill the
player. Two things are specific to the player:

- `onClick={action('next')}` (and any other handler) runs one of the player's actions in Elbert, with no
  round trip through the script. `action`, `bind`, `bindAs`, `choose` and `fmt` are exported by
  `@evolvedmesh/elbert-react`.
- A value the player fills in at every frame, such as the position, can't be a React child, because React
  only renders strings and elements. `<Bound value={bind('player.position')} />` and
  `<Bound value={fmt('{track.artist} · {track.album}')} />` carry it. Elbert's player components
  (`PlayerSeekBar`, `PlayerLyrics`…) read the player themselves.

`usePlayer()` works in the player too, but it updates once a second. Use bindings for what moves.

## Elements

`div`, `span`, `p`, `section`, `article`, `header`, `footer`, `main`, `nav`, `aside`, `h1` to `h6`, `ul`,
`ol`, `li`, `a`, `button`, `form`, `label`, `input` (text, password, search, email, number, checkbox,
radio, range), `textarea`, `select` with `option`, `progress`, `meter`, `img`, `svg` and its shapes, `table`
and its rows and cells, `pre`, `code`, `blockquote`, `hr`, `br`, `strong`, `em`, `b`, `i`, `u`, `s`,
`small`, `mark`, `sub`, `sup` and `style`. Any other lowercase tag is drawn as a box with the styles you
give it.

- An `<img src>` takes an `http(s)` URL or a file of the plugin's.
- An `<svg>` is rendered from its markup at its laid-out size. `currentColor` and CSS `fill`, `stroke`
  and `stroke-width` work. `<text>` inside an SVG is not drawn.
- Text fields are Elbert's (with its caret, selection, IME and soft keyboard), and what is typed reaches the
  element as a browser would put it there: the value changes, then `input` (React's `onChange`). A
  controlled field keeps what was typed while the page catches up.
- A checkbox or radio button is toggled by a click on it or on its `<label>`, as in a browser.
- `<a>` does nothing on its own. Give it an `onClick` that calls `elbert.ui.navigate` or
  `elbert.ui.openUrl`.

## Events

Every React event prop works, because the events are the DOM's: `onClick`, `onDoubleClick`,
`onContextMenu`, `onMouseDown`/`Up`/`Move`/`Enter`/`Leave`/`Over`/`Out`, the `onPointer*` set, `onKeyDown`,
`onKeyUp`, `onFocus`, `onBlur`, `onChange`, `onInput`, `onSubmit`, `onScroll`, their `Capture` forms, and
`addEventListener` on elements, `document` and `window`.

Elbert hit-tests the pointer against every element's box (the topmost one under it, skipping
`pointer-events: none`) and sends presses, releases and the moves that change what the pointer is over.
Every move goes only while someone listens for `mousemove` or `pointermove` (a slider being dragged). A
press focuses what it lands on unless a `mousedown` handler calls `preventDefault()` (MUI's Select does, and
focuses its menu instead), and a release over the same element clicks it, as in a browser. The strip under
Elbert's docked player bar is not part of the page. A pointer event
has `clientX`, `clientY` (in the page's area), `button`, `buttons`, `detail` (the click count) and the
modifier keys. `e.currentTarget.getBoundingClientRect()` is the element's box as it was laid out, which is
how a seek bar turns a click into a position:

```tsx
<div
  className="track"
  onClick={(e) => {
    const box = e.currentTarget.getBoundingClientRect();
    player.seek(((e.clientX - box.left) / box.width) * durationMs);
  }}
/>;
```

Keys go to the focused element with the DOM's `key` and `code` (`Enter`, `Escape`, `ArrowUp`, `a`, ` `):
all of them while something on the page listens for keys, otherwise Enter and Space, which press buttons
and submit forms. While a page that listens for keys has focus, Elbert's own one-key shortcuts (Space, `m`,
`s`, `/`…) stand down, and Escape reaches the page unless one of Elbert's dialogs is open. Tab moves focus
through the page's tab stops in Elbert's order, and out of the page at its ends.

Typing into a field sends each change with a number; a draw made before the page handled the latest one
leaves the field as the user sees it, so a fast typist never loses a letter, and a page that changes what
was typed (upper case, a mask) is shown as it changed it.

## Stylesheets

A stylesheet can come from four places, and they cascade together:

- `import './app.css'` in your code. The build bundles every imported file into `plugin.css` next to
  `plugin.js`.
- CSS modules: `import styles from './card.module.css'` gives class names unique to the file
  (`className={styles.card}`).
- `<style>` elements anywhere in the tree.
- The `style` prop, as an object in React's camelCase (`{ marginTop: 8, '--gap': '4px' }`). Numbers are
  pixels except for unitless properties such as `opacity`, `flexGrow`, `zIndex` and `lineHeight`.

Elbert's theme is in custom properties on `:root`, and they follow the user's theme, accent, contrast and
light or dark mode:

```css
.card {
  background: var(--elbert-surface-container-high);
  color: var(--elbert-on-surface);
  border-radius: var(--elbert-radius-large);
  font-family: var(--elbert-font);
}
```

Every colour role is `--elbert-<role>` in kebab case (`--elbert-primary`, `--elbert-on-primary-container`,
`--elbert-surface-container-lowest`, `--elbert-outline-variant`). The radii are
`--elbert-radius-small`, `-medium`, `-large` and `-extra-large`. `color-scheme` on `:root` is `light` or
`dark`. A built-in stylesheet gives headings, lists, links, buttons and fields a look from the theme; your
rules override it.

`@font-face` with a `url()` to a font file in the plugin loads that font (TTF or OTF; WOFF2 is not
supported). `font-family: monospace`, `serif` and `sans-serif` pick the system's font for that family.

## CSS support

**Selectors.** Type, class, id, `*`, attributes (`[a]`, `=`, `~=`, `^=`, `$=`, `*=`, `|=`), descendant,
child (`>`), next sibling (`+`), later sibling (`~`), `:hover`, `:active`, `:focus`, `:focus-visible`,
`:focus-within`, `:disabled`, `:enabled`, `:checked`, `:first-child`, `:last-child`, `:only-child`,
`:nth-child(an+b)`, `:nth-last-child`, `:root`, `:empty`, `:not()`, `:is()`, `:where()` and
`::placeholder`. Specificity, `!important`, source order and inheritance follow CSS's cascade.

**At-rules.** `@media` (width, height, their `min-` and `max-` forms and range syntax, `orientation`,
`prefers-color-scheme`, `prefers-reduced-motion`, `hover`, `pointer`), `@supports`, `@layer` (as plain
rules), `@container` (against the window), `@keyframes` and `@font-face`.

**Values.** `px`, `em`, `rem`, `%`, `vw`, `vh`, `vmin`, `vmax`, `ch`, `ex`, `pt`, `cm`, `mm`, `in`;
`calc()`, `min()`, `max()`, `clamp()`; `var()` with fallbacks; colours as hex, names, `rgb()`, `hsl()`,
`hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`, `color-mix()` and relative colours
(`rgb(from var(--elbert-primary) r g b / 0.5)`); `inherit`, `initial`, `unset` and `revert`.

**Layout.**

- `display`: `block`, `inline`, `inline-block`, `flex`, `inline-flex`, `grid`, `inline-grid`,
  `list-item`, `table`, `table-row`, `table-cell`, `contents` and `none`.
- Flexbox, complete: direction, wrap, grow, shrink, basis, `order`, alignment and `gap`.
- Grid: `grid-template-columns` with any track list (`px`, `%`, `fr`, `auto`, `minmax()`, `repeat()`,
  `repeat(auto-fill | auto-fit, minmax())`), `grid-template-rows`, `grid-auto-rows`,
  `grid-template-areas`, `grid-template`, `grid-column` and its `-start` and `-end` forms, `grid-row`,
  `grid-area`, `align-items` and `justify-items`.
- Box: `width` and `height` with their `min-` and `max-` forms, `aspect-ratio`, `margin` (with `auto`),
  `padding`, logical properties (`margin-inline`, `padding-block`, `inset-inline`, `inline-size`).
- `position`: `static`, `relative`, `absolute` and `fixed`, with `top`, `right`, `bottom`, `left`,
  `inset` and `z-index`. `sticky` is drawn as `relative`.
- `overflow` (`hidden`, `auto` and `scroll` scroll the box), `visibility`.

**Box decoration.** `background-color`, `background-image` and `background` (linear, radial, conic and
repeating gradients with any number of stops, and `url()`), `background-size`, `border` and every side,
`border-radius` and every corner, `box-shadow` (several, `inset`), `outline` and `outline-offset`,
`opacity` and `object-fit`.

**Text.** `color`, `font`, `font-family`, `font-size`, `font-weight`, `font-style`, `line-height`,
`text-align`, `text-transform`, `letter-spacing`, `white-space`, `text-overflow: ellipsis`,
`-webkit-line-clamp`, `text-decoration` (`underline`, `line-through`, `wavy`, a colour), `list-style`,
`caret-color` and `accent-color`. Right-to-left text in Hebrew and Arabic is laid out as elsewhere in
Elbert.

**Motion.** `transition` and `animation` with `@keyframes` on colours, opacity, sizes, insets, margins,
padding, radii, gap, font size, letter spacing and `translate`. Timing functions are `ease`, `linear`,
`ease-in`, `ease-out`, `ease-in-out`, `cubic-bezier()` and `steps()`. Iterations, direction, fill mode and
`animation-play-state` work. Under the system's reduced motion, transitions take 1/20 of their time, as
Elbert's own animations do, and animations stand still: an endless one at its first frame, any other at its
last. A page with nothing moving draws no frames.

**Interaction.** `cursor`, `pointer-events: none` and `:hover` and `:active` styles.

### What Elbert can't draw

Elbert draws with GPUI, which has no element transforms, filters or blend modes. These are ignored:

- `skew()`, and `rotate()` on anything but an `<svg>` (an SVG is turned when it or its parent is rotated: a
  spinner, an expand arrow).
- `filter`, `backdrop-filter`, `mix-blend-mode` and `mask`.
- `float`, multi-column layout and `grid-auto-flow: column` and `dense`.

These work with limits:

- `scale()` (also `scale`, `scaleX`/`scaleY` and a `matrix()` without rotation): a box with nothing inside
  it is drawn that much smaller about its middle (a ripple), a box with content keeps its size and its text is
  drawn at the scale (a floating label), and a scale of 0 hides the box (a badge with nothing to count).
- `clip-path` hides a box only when it clips everything (`inset(50%)`, `circle(0)`, the visually hidden
  pattern); `clip: rect()` the same.
- `box-sizing: content-box` adds padding and border to a width or height given in pixels; a percentage is
  always the border box.
- An `<input>` or `<textarea>` with no width of its own is `size` (or `cols`) letters wide, 20 by default,
  as in a browser.
- An item in a grid with tracks of their own sizes spans columns, never rows. An area taller than one row
  keeps its first row. `auto` columns follow each row's own content, so they line up only when the rows'
  content is the same width.
- `calc()` that mixes `%` with other units is resolved against the parent's size in the previous frame.
- `position: absolute` is placed against the parent box, positioned or not.
- One font size per run of inline text: a `<small>` inside a paragraph keeps the paragraph's size.
- `.a + .b .c`, a sibling step before a descendant step, does not match.

## Troubleshooting

| You see                                                       | It means                                                                                                                                                                             |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Invalid hook call`, or hooks that lose their state           | Two copies of React in the bundle. Keep `react` and `react-dom` only in your own `dependencies` (not a second copy pulled in by a folder link). `bun pm ls react` lists them.        |
| `document is not defined` or `window is not defined` at start | `@evolvedmesh/elbert-react` isn't in `package.json`'s `dependencies`, so the build didn't set the document up first. Add it there.                                                               |
| The page is empty                                             | Nothing called `page(name, Component)` for the route's `page`, or the component threw: the `dev` terminal and the overlay on the page show the error.                                |
| Styles from `app.css` don't apply                             | The file isn't imported (`import './app.css'`), or a rule uses something on the [list Elbert can't draw](#what-elbert-cant-draw). `dist/plugin.css` is what the build bundled.       |
| An element is placed or sized differently than in a browser   | Look for its properties under [CSS support](#css-support) and its limits. Grid and tables are the usual suspects: give columns a width.                                              |
| A library throws on a browser API                             | It needs something a page [doesn't have](#what-a-page-doesnt-have). Look for an option that avoids it, or another library.                                                           |
| Keys don't reach the page                                     | Something in the page must have focus: a click focuses what it lands on, or call `focus()`. Elbert's own shortcuts stand down while it does.                                         |
| The page is slow to update                                    | A render does too much: React's usual fixes (`memo`, `useMemo`, smaller state) apply. QuickJS has no JIT, so JavaScript runs well below a browser's speed: keep long lists windowed. |

## Size and speed

React and react-dom add about 145 KB to a minified plugin (`elbert-plugin build --minify`) and 470 KB
without `--minify`; Material UI's demo is 1.9 MB unminified. Stylesheets are parsed once per content, and an
element's computed style is kept until its rules, inline style, states or parent change, so a page that
redraws (a spinner, the player's tick) does not cascade every element again. A transition is drawn every
frame while it runs; an `infinite` animation (a spinner) at 30 frames a second, as Elbert's own decoration.

Measured on the Material UI demo (about 300 elements, 106 KB of CSS, release build, 1400x900): its first
render took 90 ms in QuickJS, and handling a click 20 ms. With its spinner turning a frame takes
about 5.5 ms to draw and the app uses 21-23 % of a core; with nothing moving it draws nothing. Opening it adds
6-9 MB of private memory over Home.
