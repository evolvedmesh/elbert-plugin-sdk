# Theming the full-screen player

A theme can replace the whole full-screen player: the layout, every control's look, the lyrics, and the background
behind it all, including a visualiser of its own. Each of the three players (wide, phone, TV) can be replaced on its
own, and what a theme leaves out stays Elbert's.

There are three levels, and a theme can mix them:

| Level       | What it is                                                                                          | Runs code?      |
| ----------- | --------------------------------------------------------------------------------------------------- | --------------- |
| **Trees**   | A component tree in JSON, with **bindings** to what is playing (`{"$bind": "track.title"}`)         | no              |
| **Shaders** | A WGSL fragment shader that draws a background or any box, fed the music, the cover and the time    | on the GPU only |
| **Scripts** | The theme's `plugin.js` renders the player as a page (TSX), reacts to events, uses the `elbert` API | yes             |

A theme with a script runs it **only while it is the theme in use**, and asks for permissions like any plugin. Elbert
shows the permissions before the theme is installed. A theme without a script needs none.

## `theme.json`

```jsonc
{
  "seed": "#7A5AF8",
  "player": {
    // Applies to every layout unless the layout names its own.
    "background": { "type": "shader", "shader": "player/nebula.wgsl", "params": [0.6, 2.0] },
    "artworkColors": true,
    "wide": "player/wide.json", // a tree...
    "phone": { "tree": "player/phone.json", "background": { "type": "aurora", "speed": 0.5 } },
    "tv": { "page": "tvPlayer" } // ...or a page the theme's script renders
  }
}
```

| Key                   |                                                                                                                                                                                                                                                                             |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wide`, `phone`, `tv` | A tree file (`"player/wide.json"`), or `{ "tree" }`, or `{ "page" }` (needs `entry`), with an optional `background` of its own. A layout left out is Elbert's own, drawn over the theme's background (wide and TV: the phone's own player is a plain surface and keeps it). |
| `background`          | What is drawn behind the player (below).                                                                                                                                                                                                                                    |
| `artworkColors`       | Whether the cover recolours the player (its roles follow the artwork, as in Elbert's own wide player). Default: the user's setting.                                                                                                                                         |

### Backgrounds

| `type`   | Keys                                                                                                                                                                                      |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `aurora` | Elbert's aurora. `colors`: `cover` (default) or `theme`; `speed` 0.1-4 (1); `intensity` 0-2 (1, how strongly it follows the music); `grain` (true); `dim` 0-1                             |
| `shader` | `shader`: a `.wgsl` file; `params`: up to 16 numbers; `scale` 0.25-1 (the share of the screen's resolution it draws at, 1); `feedback`: the previous frame is readable (false); `dim` 0-1 |
| `tree`   | `tree`: a component tree file (the decoration components animate themselves); `dim` 0-1                                                                                                   |
| `none`   | `color`: a role or `#hex` (`surface`)                                                                                                                                                     |

A shader that fails to compile, hangs the GPU or can't run here (CPU rendering, no GPU) falls back to the aurora, and
Elbert's log says why (naga's message, at your file's own lines).

## Trees and bindings

A tree is the JSON a page's `render` produces (`t` the component, `p` its props, `c` its children):

```json
{
  "t": "Column",
  "p": { "align": "center", "gap": 16, "padding": 32 },
  "c": [
    { "t": "PlayerCover", "p": { "size": 360, "radius": 28 } },
    {
      "t": "Text",
      "p": { "role": "headlineSmall", "weight": 700 },
      "c": [{ "t": "#text", "p": { "v": { "$bind": "track.title" } } }]
    },
    { "t": "Text", "p": { "color": "#B3FFFFFF", "text": { "$fmt": "{track.artist} · {track.album}" } } },
    { "t": "PlayerSeekBar", "p": { "variant": "line", "times": "sides" } },
    {
      "t": "Row",
      "p": { "gap": 12 },
      "c": [
        { "t": "PlayerButton", "p": { "action": "previous" } },
        { "t": "PlayerButton", "p": { "action": "playPause", "variant": "filled", "size": 72 } },
        { "t": "PlayerButton", "p": { "action": "next" } }
      ]
    }
  ]
}
```

- Any prop, and any text, can be `{"$bind": "<path>"}` or `{"$fmt": "text with {path} in it"}`. A binding is read
  every time the player redraws, so a tree never needs to be sent again because the track changed.
- `$bind` can turn the value into another: `"map"` looks it up by its text (`"true"`/`"false"` for a flag, `"*"` for
  anything else), `"scale"` multiplies a number, `"default"` stands in for nothing:
  `{"$bind": "player.playing", "map": {"true": "pause", "false": "play"}}` is an icon name.
- `{"$if": "<path>", "then": …, "else": …}` is one value or the other (either may be a binding).
- Any node can have `"when": "<path>"` or `"unless": "<path>"`: it is drawn only while the value is truthy (or not).
- Inside the player, colours can be `#RRGGBB`/`#AARRGGBB` as well as roles. Roles follow the cover when
  `artworkColors` is on.

In TSX these are `bind(path, fallback?)`, `fmt(template)`, `bindAs(path, { map, scale, fallback })` and
`choose(path, then, otherwise)`.

| Path                                                                                                            | Value                                                                                        |
| --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `track.title`, `.artist`, `.album`, `.albumArtist`, `.genre`, `.year`, `.trackNumber`, `.discNumber`            | the playing track; empty when nothing plays                                                  |
| `track.format`, `.bitrate`, `.sampleRate`, `.lossless`, `.liked`, `.hasCover`, `.id`, `.durationMs`             |                                                                                              |
| `track.source` (`local`/`subsonic`/`plugin`), `track.provider`                                                  | where it comes from                                                                          |
| `player.hasTrack`, `.playing`, `.shuffle`, `.repeat` (`off`/`all`/`one`)                                        |                                                                                              |
| `player.volume` (0-1), `.muted`, `.volumeLocked`                                                                | `volumeLocked`: bit-perfect output, the volume can't change                                  |
| `player.positionMs`, `.durationMs`, `.progress` (0-1), `.position`, `.duration`, `.remaining` (`3:07`, `-1:12`) | where a seek bar is dragged to, while it is (`ui.seeking`)                                   |
| `player.speed`, `.sleeping`, `.sleepTimer` (`12:40`, `end of track`)                                            |                                                                                              |
| `player.canPrevious`, `.canNext`                                                                                |                                                                                              |
| `queue.index`, `.length`, `previous.title`, `.artist`, `next.title`, `.artist`                                  | `queue.index` counts from 1                                                                  |
| `queue.upcoming`                                                                                                | a list (up to 50): `position` (in the queue, from 1), `title`, `artist`, `album`, `duration` |
| `lyrics.available`, `.synced`, `.text`, `.line`, `.previousLine`, `.nextLine`, `.index`, `.count`               | the line being sung, its neighbours and its index from 0                                     |
| `lyrics.lineProgress`                                                                                           | how far through the current line the music is, 0-1                                           |
| `lyrics.lines`                                                                                                  | a list: `text`, `timeMs`, `active`, `past`, `distance` (lines from the current one)          |
| `music.level`, `.beat`, `.drive`, `.brightness`, `.bass`, `.mid`, `.treble`, `.live`                            | the music as the aurora hears it, 0-1 (`live`: the track is analysed)                        |
| `music.bands`                                                                                                   | a list of 16 numbers, 0-1, from 30 Hz to 8 kHz                                               |
| `ui.layout` (`wide`/`phone`/`tv`), `ui.lyrics`, `ui.queue`, `ui.live`, `ui.seeking`                             | what the player shows; the `lyrics`/`queue`/`live` actions toggle them                       |

`player.progress`, `player.positionMs`, `lyrics.lineProgress` and `music.*` move between the player's ticks: a tree
that reads one is redrawn every frame while the music plays (and only then), so its bars and dots move smoothly.
That costs about a millisecond of the processor a frame; a tree that reads none redraws four times a second.

## The player components

Every component of a plugin page works in the player. These are the player's own; each keeps Elbert's behaviour
(taps, keyboard, D-pad focus on a TV, screen readers) and lets the theme decide how it looks.

| Component       | Props                                                                                                                                                                 |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PlayerCover`   | `size` (or it fills its box), `radius`, `fit` (`cover`/`contain`), `shadow`                                                                                           |
| `PlayerButton`  | `action`, `value`, `variant` (`filled`/`tonal`/`standard`/`plain`), `size`, `icon`, `color`, `background`, `label`; with children it is a pressable box drawn by them |
| `PlayerSeekBar` | `variant` (`slider`/`line`), `color`, `trackColor`, `thickness`, `thumb`, `times` (`below`/`sides`/`none`), `timeRole`, `timeColor`                                   |
| `PlayerVolume`  | `variant` (`button`/`slider`), `color`, `trackColor`                                                                                                                  |
| `PlayerBadges`  | `align` (`start`/`center`/`end`): format, quality and output                                                                                                          |
| `PlayerLyrics`  | below                                                                                                                                                                 |
| `PlayerQueue`   | the queue, reorderable                                                                                                                                                |
| `PlayerExtras`  | the listen-together and cast buttons, when Elbert offers them                                                                                                         |
| `Visualizer`    | `kind` (`bars`/`mirror`/`wave`/`dots`), `bands` (4-16), `color`, `peakColor`, `gap`, `radius`, `smoothing` (0-1)                                                      |
| `Shader`        | `shader`, `params`, `scale`, `feedback`: a shader in any box                                                                                                          |

`PlayerButton`'s `action` is any of the actions below; its icon and name follow the action unless the theme gives its
own.

## Your own controls

Nothing in the player has to be Elbert's: a theme can draw its own seek bar, buttons, icons, queue and lyrics from
`Box`, `Text`, `Icon`, `Pressable`, `Scrub` and `Each`, with the data above and the player's actions.

### Actions

Any handler inside the player (`onPress`, `onChange`…) can be an action instead of a script function:
`{"$action": "next"}` in a tree, `action('next')` in TSX. Elbert runs it, so a theme without a script can use every
one, and a script needs no permission for them. `value` is the action's; without one it takes what the component
handed its handler (a `Scrub`'s or a `Slider`'s value).

| Action                                           | Does                                                                      |
| ------------------------------------------------ | ------------------------------------------------------------------------- |
| `playPause`, `play`, `pause`, `previous`, `next` |                                                                           |
| `seek`                                           | to `value` 0-1 of the track                                               |
| `seekTo`, `seekBy`                               | to `value` ms; by `value` seconds (negative goes back)                    |
| `volume`, `volumeBy`, `mute`                     | to `value` 0-1; by `value`; mute or unmute (nothing while `volumeLocked`) |
| `shuffle`, `repeat`                              | toggle shuffle; off → all → one                                           |
| `favourite`                                      | add to or remove from favourites                                          |
| `jump`                                           | play the queue's track at `value` (from 1: `queue.upcoming`'s `position`) |
| `lyrics`, `queue`, `live`                        | show or hide the lyrics, the queue; synced or plain lyrics (`ui.*`)       |
| `close`, `options`, `artist`, `album`            | close the player; speed and sleep timer; open the artist, the album       |
| `more`                                           | the ⋯ menu, only as a `PlayerButton` (it opens at the button)             |

### Pressable, Scrub, Each

- **`Pressable`** is a `Box` with `onPress`: a click, Enter or Space, a remote's OK. It draws nothing of its own.
  Give it a `label` (what a screen reader says) and `toggled`/`selected` for its state.
- **`Scrub`** is a slider the theme draws: its children are the look, it reads a press or a drag across its whole
  box (or up it, with `axis: "vertical"`), and it keeps the arrow keys, a remote's Left/Right and the screen
  reader's adjust. `action: "seek"` moves the track: while it is dragged, `player.progress` and the times follow
  the finger and `ui.seeking` is true; the seek happens when it is let go. `action: "volume"` sets the volume as it
  moves. Elsewhere `onChange`/`onChangeEnd` get the value, 0-1.
- **`Each`** repeats its children for every item of a list. `items` is a path (`queue.upcoming`, `lyrics.lines`,
  `music.bands`); inside, `item`, `item.<field>` and `index` name the one being drawn. `offset` and `limit` cut the
  list; `around` (a path holding an index, such as `lyrics.index`) with `before` and `after` keeps what is near it.
- `Box` sizes and places by share of its parent: `widthFraction`, `heightFraction`, and with `position: "absolute"`,
  `leftFraction`/`topFraction`; a negative `margin` moves it back by dp (to centre a thumb on its point).
- `Icon` takes an `.svg` of the theme's own (`src`), tinted with `color`, as well as a Lucide `name`.

A seek bar with a glowing fill and a round thumb:

```json
{
  "t": "Scrub",
  "p": { "action": "seek", "height": 28, "justify": "center", "radius": 14 },
  "c": [
    {
      "t": "Box",
      "p": { "height": 6, "radius": 3, "background": "#33FFFFFF" },
      "c": [
        {
          "t": "Box",
          "p": { "widthFraction": { "$bind": "player.progress" }, "height": 6, "radius": 3, "background": "primary" }
        },
        {
          "t": "Box",
          "p": {
            "position": "absolute",
            "leftFraction": { "$bind": "player.progress" },
            "top": -5,
            "margin": [0, 0, 0, -8],
            "width": 16,
            "height": 16,
            "radius": 8,
            "background": "#FFFFFF"
          }
        }
      ]
    }
  ]
}
```

A play button of the theme's own drawing, and the next three tracks, each a button:

```tsx
<Pressable label={choose('player.playing', 'Pause', 'Play')} onPress={action('playPause')} radius={36}
  width={72} height={72} align="center" justify="center" background="primary">
  <Icon src={choose('player.playing', 'player/pause.svg', 'player/play.svg')} size={32} color="onPrimary" />
</Pressable>
<Each items="queue.upcoming" limit={3}>
  <Pressable label={fmt('Play {item.title}')} onPress={action('jump', bind('item.position'))} padding={8}>
    <Text>{fmt('{item.title} · {item.artist}')}</Text>
  </Pressable>
</Each>
```

Lyrics of the theme's own, five lines around the one being sung, the sung one lit:

```json
{
  "t": "Each",
  "p": { "items": "lyrics.lines", "around": "lyrics.index", "before": 2, "after": 2 },
  "c": [
    {
      "t": "Text",
      "p": {
        "role": "headlineSmall",
        "color": { "$if": "item.active", "then": "primary", "else": "#80FFFFFF" }
      },
      "c": [{ "t": "#text", "p": { "v": { "$bind": "item.text" } } }]
    }
  ]
}
```

A spectrum of its own: `Each` over `music.bands` with a `Box` whose `heightFraction` is `{"$bind": "item"}`.

### Lyrics

`PlayerLyrics` is Elbert's synced lyrics (word by word where the lyrics have words), styled by the theme:

| Prop                                   | Default                        |                                                                     |
| -------------------------------------- | ------------------------------ | ------------------------------------------------------------------- |
| `header`                               | `true`                         | the "Lyrics" title and the Text/Live switch                         |
| `mode`                                 | `auto`                         | `live`, `plain` or `auto` (live when the lyrics are synced)         |
| `align`                                | `center`                       | `left`, `center`, `right`                                           |
| `role`, `size`, `weight`, `lineHeight` | `headlineMedium`, 600          | the text of a line                                                  |
| `spacing`                              | 72                             | the height of a line's slot, dp                                     |
| `anchor`                               | 0.5                            | where the current line sits, 0 (top) to 1 (bottom)                  |
| `activeColor`, `inactiveColor`         | `primary`, `onSurface`         | the current line and the rest                                       |
| `activeScale`, `activeWeight`          | 1.06, 800                      | how the current line grows                                          |
| `sungColor`, `unsungColor`             | `primary`, `onSurface` at 50 % | word by word                                                        |
| `dimming`                              | 1                              | how quickly lines further from the current one fade, 0 (never) to 2 |
| `edgeFade`                             | `true`                         | lines fade out at the top and bottom edges                          |
| `padding`                              | 0                              | around the lines                                                    |
| `emptyText`                            |                                | instead of "Lyrics not available for this track."                   |

## Shaders

A shader is WGSL with one function, `shade`, called for every pixel. It returns a colour with straight
(not premultiplied) alpha. Elbert adds everything else:

```wgsl
fn shade(uv: vec2<f32>, frag: vec2<f32>) -> vec4<f32> {
    let beat = elbert.beat;
    let ring = abs(length(uv - 0.5) - 0.25 - 0.05 * beat);
    let glow = 0.004 / max(ring, 0.001);
    let tint = mix(elbert.colors[0].rgb, elbert.colors[2].rgb, uv.y);
    return vec4<f32>(tint * glow, 1.0);
}
```

What `shade` can read:

```wgsl
struct Elbert {
    resolution: vec2<f32>,  // pixels
    time: f32,              // seconds; stands still under reduced motion
    delta: f32,             // seconds since the last frame
    position: f32,          // seconds into the track
    duration: f32,
    progress: f32,          // 0-1
    playing: f32,           // 1 or 0
    level: f32, beat: f32, drive: f32, brightness: f32,   // the music, 0-1, smoothed
    bass: f32, mid: f32, treble: f32, live: f32,          // live: 1 once the track is analysed
    bands: array<vec4<f32>, 4>,   // 16 bands from 30 Hz to 8 kHz, 0-1: bands[i / 4][i % 4]
    colors: array<vec4<f32>, 8>,  // primary, secondary, tertiary, surface, onSurface, cover accents 1-3
    params: array<vec4<f32>, 4>,  // the 16 numbers of `params`
    pointer: vec4<f32>,           // x, y (0-1), pressed (0/1), 0
};
var<uniform> elbert: Elbert;
var cover: texture_2d<f32>;       // the playing track's cover (a grey square without one)
var previous: texture_2d<f32>;    // the last frame, with `feedback` (else black)
var smooth_sampler: sampler;      // linear, clamped
```

- `uv` is 0-1 from the top left, `frag` is in pixels.
- It draws at most 1280 pixels on its longest side (times `scale`), stretched to the screen; draw soft shapes.
- Elbert declares these (with `@group`/`@binding`) after your source: don't declare them yourself. Names starting with
  `elbert` are Elbert's.
- A shader is checked when the theme loads; the error says where.
- No storage, compute or extra textures: the shader can read the music, the cover and its last frame, nothing else.

## Scripts

A theme with `"entry": "plugin.js"` in its manifest is started when it becomes the theme in use and stopped when it
stops being it. It has the whole `elbert` API its permissions allow. A layout named `{ "page": "player" }` is drawn by
the page `player`:

```tsx
import { bind, Column, PlayerCover, PlayerLyrics, Shader } from '@evolvedmesh/elbert-plugin-sdk';

elbert.ui.page('player', {
  render: (page) => (
    <Column flex={1} align="center">
      <Shader shader="player/rings.wgsl" params={[page.state.speed ?? 1]} flex={1} />
      <PlayerCover size={240} />
      <PlayerLyrics header={false} align="left" activeColor="#FFD166" />
    </Column>
  ),
});
```

- `page.params.layout` is `wide`, `phone` or `tv`; the page is opened when the player opens and closed when it closes.
- Bindings work in a script's tree too, so the page need not redraw for every position tick. Redraw only when the
  page itself changes.
- Until the script has drawn, and if it fails, Elbert's own player is shown.

## Rules

- A theme's images, trees and shaders come from its own folder, never a URL.
- The player stays usable: Back, a drag down and Escape still close it, and a layout that draws no `close` button gets
  none drawn for it.
- Reduced motion stops a shader's clock and the visualisers, as it holds the aurora.
