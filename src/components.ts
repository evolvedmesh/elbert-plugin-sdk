/**
 * Elbert's components, for plugin pages. Each is drawn by the same component
 * in Elbert's UI library as Elbert's own pages use, so a plugin page follows
 * the theme without trying. Colours and text styles are named by role — there
 * is no way to pass a colour.
 *
 * Handlers (`onPress`, `onChange`…) run in the plugin. Anything they return
 * is ignored unless noted; a thrown error is shown in the plugin's log.
 */
import type { Child, IconName, UiElement } from '../types/elbert';
import type { PageRow } from '../types/layout';
import { HOST, type HostComponent } from './jsx-runtime';

function host<P>(name: string): HostComponent<P> {
  const fn = ((props: P) => ({ t: name, p: props as Record<string, unknown> })) as HostComponent<P>;
  Object.defineProperty(fn, HOST, { value: name });
  return fn;
}

type Handler<A extends unknown[] = []> = (...args: A) => unknown;
type WithChildren = { children?: Child };
type Key = {
  key?: string | number;
  /** Inside a theme's player: shown only while this binding path is true (`when`) or false (`unless`). */
  when?: string;
  unless?: string;
};

/** Material colour roles (`Theme.of(context).colorScheme.*`). */
export type SchemeRole =
  | 'primary'
  | 'onPrimary'
  | 'primaryContainer'
  | 'onPrimaryContainer'
  | 'secondary'
  | 'onSecondary'
  | 'secondaryContainer'
  | 'onSecondaryContainer'
  | 'tertiary'
  | 'onTertiary'
  | 'tertiaryContainer'
  | 'onTertiaryContainer'
  | 'error'
  | 'onError'
  | 'errorContainer'
  | 'onErrorContainer'
  | 'surface'
  | 'onSurface'
  | 'onSurfaceVariant'
  | 'surfaceDim'
  | 'surfaceBright'
  | 'surfaceContainerLowest'
  | 'surfaceContainerLow'
  | 'surfaceContainer'
  | 'surfaceContainerHigh'
  | 'surfaceContainerHighest'
  | 'outline'
  | 'outlineVariant'
  | 'inverseSurface'
  | 'inversePrimary';

export type Weight = 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;

/** A theme's corner preset. */
export type Corner = 'small' | 'medium' | 'large' | 'extraLarge';

/** The Material type scale. */
export type TextRole =
  | 'displayLarge'
  | 'displayMedium'
  | 'displaySmall'
  | 'headlineLarge'
  | 'headlineMedium'
  | 'headlineSmall'
  | 'titleLarge'
  | 'titleMedium'
  | 'titleSmall'
  | 'bodyLarge'
  | 'bodyMedium'
  | 'bodySmall'
  | 'labelLarge'
  | 'labelMedium'
  | 'labelSmall';

/** Surface tones of the container ramp, as `AppCard` takes them. */
export type SurfaceTone = 'low' | 'base' | 'high' | 'highest';

/** Padding in dp: all sides, `[vertical, horizontal]` or `[top, right, bottom, left]`. */
export type Insets = number | [number, number] | [number, number, number, number];

type Flex = {
  gap?: number;
  padding?: Insets;
  /** Cross-axis alignment. */
  align?: 'start' | 'center' | 'end' | 'stretch';
  /** Main-axis distribution. */
  justify?: 'start' | 'center' | 'end' | 'between' | 'around';
  /** Grow to fill the parent's main axis by this weight. */
  flex?: number;
  wrap?: boolean;
};

// ---- Layout ---------------------------------------------------------------

export const Column = host<Flex & WithChildren & Key>('Column');
export const Row = host<Flex & WithChildren & Key>('Row');
/**
 * Children painted on top of each other. With `fit="expand"` each takes the whole box, which
 * takes the room it is given (or `height`): a decoration behind a page's content.
 */
export const Stack = host<WithChildren & Key & { padding?: Insets; fit?: 'expand'; height?: number }>('Stack');
/** Empty space; `flex` to push siblings apart. */
export const Spacer = host<{ size?: number; flex?: number } & Key>('Spacer');
export const Divider = host<{ inset?: number } & Key>('Divider');
/**
 * A page's scroll view: phone page inset, room for the dock at the end,
 * desktop wheel glide. Put it at the root of a page.
 */
export const ScrollPage = host<
  WithChildren &
    Key & {
      padding?: Insets;
      /** Called when the user scrolls near the end (to load more). */
      onEndReached?: Handler;
      /** Pull to refresh; the spinner stays until the returned promise settles. */
      onRefresh?: Handler;
      /** `false` under a fixed header of your own: no room for the top bar above the content. */
      topInset?: boolean;
      /** `none` adds no room after the content; otherwise it clears the dock and the player. */
      bottomInset?: 'scroll' | 'none';
    }
>('ScrollPage');

// ---- Text and icons -------------------------------------------------------

export const Text = host<
  {
    children?: Child;
    role?: TextRole;
    color?: SchemeRole;
    weight?: Weight;
    align?: 'start' | 'center' | 'end';
    maxLines?: number;
    /** A right click (or a long press) offers Copy. */
    selectable?: boolean;
    /** Font size in dp, in place of the role's; scaled down on narrow windows as Elbert's headings are. */
    size?: number;
    upper?: boolean;
    letterSpacing?: number;
    /** A multiple of the font size. */
    lineHeight?: number;
    /** A monospaced face. `maxLines` and `align` are not applied to it. */
    mono?: boolean;
  } & Key
>('Text');

export const Icon = host<
  {
    name?: IconName;
    /** An `.svg` of the plugin's own (`assets/play.svg`), drawn in `color` instead of a Lucide icon. */
    src?: string;
    size?: number;
    color?: SchemeRole | Color;
    /** What a screen reader calls it; without one it is decoration. */
    label?: string;
  } & Key
>('Icon');

// ---- Buttons --------------------------------------------------------------

/** `danger` is drawn in the error colours; `chip` is a small secondary action. */
export type ButtonVariant = 'filled' | 'tonal' | 'outlined' | 'text' | 'danger' | 'chip';

/** The expressive button: a pill that squeezes while pressed. */
export const Button = host<
  {
    label: string;
    icon?: IconName;
    variant?: ButtonVariant;
    onPress?: Handler;
    disabled?: boolean;
    /** Shows a spinner in place of the icon. */
    busy?: boolean;
    iconSize?: number;
    /** Stretch across the parent. */
    wide?: boolean;
  } & Key
>('Button');

export const IconButton = host<
  {
    icon: IconName;
    /** Tooltip and accessibility label. */
    label: string;
    variant?: 'standard' | 'filled' | 'tonal';
    onPress?: Handler;
    disabled?: boolean;
    /** The icon's size in dp. */
    size?: number;
    color?: SchemeRole;
    compact?: boolean;
    /** A count on the button, drawn when above 0. */
    badge?: number;
  } & Key
>('IconButton');

// ---- Surfaces -------------------------------------------------------------

export const Card = host<WithChildren & Key & { tone?: SurfaceTone; padding?: Insets; radius?: Corner; onPress?: Handler }>('Card');

// ---- Media ----------------------------------------------------------------

/** An image from a URL or an asset of the plugin (`assets/…`). */
export const Image = host<
  {
    src: string;
    width?: number;
    height?: number;
    radius?: number;
    fit?: 'cover' | 'contain';
    /** What the picture shows, for a screen reader. Without one it is decoration. */
    label?: string;
  } & Key
>('Image');

/** Artwork with Elbert's placeholder, corner and resize-on-decode rules. */
export const Cover = host<
  {
    src?: string;
    size: number;
    radius?: number;
    /** Drawn on the placeholder when there is no `src`. */
    icon?: IconName;
    fit?: 'cover' | 'contain';
    /** What the artwork shows, for a screen reader. Without one it is decoration. */
    label?: string;
  } & Key
>('Cover');

// ---- Lists and collections ------------------------------------------------

export const ListTile = host<
  {
    title: string;
    subtitle?: string;
    icon?: IconName;
    image?: string;
    trailing?: Child;
    onPress?: Handler;
  } & Key
>('ListTile');

/** An entry of a ⋯ menu; `{ divider: true }` is a rule between groups. */
export type RowMenuItem = { label: string; icon?: IconName; destructive?: boolean; run: Handler<[index: number]>; divider?: never } | { divider: true };

/** A track row's data, as `SongCard` draws it. */
export interface TrackItem {
  id: string;
  title: string;
  artist: string;
  durationMs?: number;
  coverUrl?: string;
  /** Library ids this row also plays as (so the now-playing marker shows on the local copy). */
  matchIds?: string[];
  /** Marks the row with an E. */
  explicit?: boolean;
  /** Shows "Lossless" when there is no `badge`. */
  lossless?: boolean;
  /** A quality label such as `ALAC`. */
  badge?: string;
  /** `working` (a spinner), `failed` (an error icon) or `saved` (the in-library marker). */
  status?: 'working' | 'failed' | 'saved';
  /** Why it failed, on the error icon. */
  statusError?: string;
  /** Shows the in-library marker. */
  isLocal?: boolean;
  /** Makes the artist's name tappable (`TrackList` only; calls `onArtist`). */
  artistLink?: boolean;
  /** This row's own ⋯ entries, before the list's. */
  menu?: RowMenuItem[];
  // What the user's track table shows in its columns.
  album?: string;
  year?: number;
  genre?: string;
  trackNumber?: number;
  discNumber?: number;
  isrc?: string;
}

type TrackListProps = {
  items: TrackItem[];
  onPlay?: Handler<[index: number]>;
  /** Entries for every row's ⋯ menu; `run` gets the row's index. */
  menu?: RowMenuItem[];
  /** With `onLoadMore`: a spinner at the end that asks for more once it is in view. */
  hasMore?: boolean;
  onLoadMore?: Handler;
};

/** Elbert's track list: virtualised, now-playing bars, the row menu, and the user's track table. */
export const TrackList = host<
  TrackListProps &
    Key & {
      /** Number the rows (an album). */
      numbered?: boolean;
      /** `false` keeps cards even when the user has the table on. */
      table?: boolean;
      onArtist?: Handler<[index: number]>;
    }
>('TrackList');

/** Denser rows (cover, title, artist) with the same trailing marks as `TrackList`. */
export const CompactTrackList = host<TrackListProps & Key>('CompactTrackList');

/** The title over a detail page's tracks, with the cards/table switch; children are buttons beside it. */
export const TracksHeading = host<WithChildren & Key & { text?: string; toggle?: boolean }>('TracksHeading');

/** Drag to reorder, ✕ to remove. Apply the change and render the new list. */
export const ReorderableTrackList = host<
  {
    items: Pick<TrackItem, 'id' | 'title' | 'artist' | 'coverUrl' | 'durationMs'>[];
    removeLabel?: string;
    /** `to` is where the row ends up, with it already taken out of `from`. */
    onReorder?: Handler<[from: number, to: number]>;
    onRemove?: Handler<[index: number]>;
  } & Key
>('ReorderableTrackList');

// ---- Collections ----------------------------------------------------------

export interface CardItem {
  id: string;
  title: string;
  subtitle?: string;
  coverUrl?: string;
  /** A round tile (an artist). */
  round?: boolean;
  /** Drawn in place of artwork when there is no `coverUrl`. */
  placeholderIcon?: IconName;
  titleLines?: number;
}

type CardsProps = {
  items: CardItem[];
  onOpen?: Handler<[index: number]>;
  onPlay?: Handler<[index: number]>;
  titleLines?: number;
};

/** Album/artist/playlist tiles in a responsive grid. */
export const CardGrid = host<CardsProps & Key>('CardGrid');
/** The same tiles in a horizontal rail that scrolls edge to edge on a phone. */
export const CardRail = host<
  CardsProps &
    Key & {
      /** A tile width preset; `cardWidth` wins over it. */
      size?: 'home' | 'artist' | 'replay' | 'compact';
      cardWidth?: number;
    }
>('CardRail');

// ---- Headers --------------------------------------------------------------

/** A page action. `primary` is the one the page is for. */
export interface Action {
  label: string;
  icon: IconName;
  onPress?: Handler;
  primary?: boolean;
  /** Drawn in the error colours. */
  destructive?: boolean;
  /** A spinner in place of the icon. */
  busy?: boolean;
  disabled?: boolean;
}

/** A library page's header: title, count, actions, and Back when there is somewhere to go. */
export const PageHeader = host<
  {
    title: string;
    subtitle?: string;
    actions?: Action[];
    /** A full-width component above the title. */
    above?: Child;
  } & Key
>('PageHeader');

/** A detail page's header: the cover over a wash of its colours, Play, and a ⋯ menu. */
export const StickyHeader = host<
  {
    title: string;
    subtitle?: string;
    onSubtitle?: Handler;
    /** The small label over the title (`ALBUM`, `STATION`). */
    type?: string;
    coverUrl?: string;
    /** A large picture across the whole header in place of the cover and its wash. */
    heroUrl?: string;
    /** Keep the upper part of `heroUrl`, where a photo's faces are. */
    heroPhoto?: boolean;
    /** One quiet line (`12 songs · 48 min`) that opens `onSummary`. */
    summary?: string;
    onSummary?: Handler;
    /** Labelled facts in columns. */
    info?: { label: string; value: string }[];
    onPlay?: Handler;
    onShuffle?: Handler;
    onDownload?: Handler;
    downloadLabel?: string;
    downloadBusy?: boolean;
    menu?: { label: string; icon?: IconName; destructive?: boolean; run: Handler }[];
    /** `false` hides the Back button. */
    back?: boolean;
  } & Key
>('StickyHeader');

export const SectionHeading = host<{ title: string; caption?: string; actionLabel?: string; onAction?: Handler } & Key>('SectionHeading');

// ---- Section chrome --------------------------------------------------------

/** A tab of a section: selecting it replaces the page with its `route`. */
export interface Tab {
  label: string;
  icon?: IconName;
  route: string;
  /** A count, drawn when above 0. */
  badge?: number;
}

/**
 * The standard section page. On desktop and tablet: a pill bar of tabs with the actions at its
 * end, then the page. On a phone the dock carries the tabs, so the page gets `title` as its
 * header and the actions float above the dock. Put it at the root of a page.
 */
export const SectionScaffold = host<
  WithChildren &
    Key & {
      tabs: Tab[];
      /** The route of this page, so its tab reads as selected. */
      current: string;
      title?: string;
      actions?: Action[];
    }
>('SectionScaffold');

/** Just the tab bar of `SectionScaffold`. */
export const SubNav = host<{ tabs: Tab[]; current: string; actions?: Action[] } & Key>('SubNav');

/** On a phone, floats the actions above the dock over its children; elsewhere just the children. */
export const FloatingActions = host<WithChildren & Key & { actions: Action[] }>('FloatingActions');

/** On a phone, floats `floating` above the dock over its children. */
export const FloatingBar = host<WithChildren & Key & { floating?: Child }>('FloatingBar');

/** A row of page actions; with `floating`, the compact pill of icons. */
export const ActionRow = host<{ actions: Action[]; floating?: boolean; gap?: number } & Key>('ActionRow');

// ---- Entrances -------------------------------------------------------------

/** One timeline for the `SlideIn`s below it; changing `restartKey` plays it again. */
export const Stagger = host<WithChildren & Key & { durationMs?: number; restartKey?: string }>('Stagger');
/** Slides and fades its children in, on the nearest `Stagger`'s timeline or its own. */
export const SlideIn = host<WithChildren & Key & { delayMs?: number }>('SlideIn');

// ---- Cards and rows ---------------------------------------------------------

/** Home's big card for one thing: its cover glowing in its own colour, Play and a second button. */
export const SpotlightCard = host<
  {
    title: string;
    subtitle?: string;
    /** A small coloured label over the title. */
    eyebrow?: string;
    coverUrl?: string;
    /** The placeholder's icon without a cover. */
    icon?: IconName;
    onPress?: Handler;
    onPlay?: Handler;
    /** A spinner in place of Play. */
    busy?: boolean;
    openLabel?: string;
    openIcon?: IconName;
    onOpen?: Handler;
  } & Key
>('SpotlightCard');

/** A wide card: a square cover on the left, a title and caption beside it. */
export const HeroCard = host<{ title: string; caption?: string; coverUrl?: string; height?: number; onPress?: Handler } & Key>('HeroCard');

/** A hero card followed by shortcut tiles in one row; on a phone, the hero alone. */
export const HeroStrip = host<
  {
    hero?: { title: string; caption?: string; coverUrl?: string };
    pins?: CardItem[];
    onHero?: Handler;
    onPin?: Handler<[index: number]>;
  } & Key
>('HeroStrip');

/** A row of compact shortcut chips. */
export const PinStrip = host<{ items: Pick<CardItem, 'id' | 'title' | 'coverUrl'>[]; onOpen?: Handler<[index: number]> } & Key>('PinStrip');

/** Shortcut tiles: one per row on a phone, two or four wider. */
export const CategoryTiles = host<
  {
    items: { id: string; icon: IconName; label: string; trailing?: string }[];
    onOpen?: Handler<[index: number]>;
  } & Key
>('CategoryTiles');

export interface MediaItem {
  id: string;
  title: string;
  subtitle?: string;
  coverUrl?: string;
}

/** A list row: a small cover, a title and a subtitle. */
export const MediaRow = host<{ title: string; subtitle?: string; coverUrl?: string; onPress?: Handler } & Key>('MediaRow');

/** A virtualised list of `MediaRow`s. */
export const MediaRowList = host<{ items: MediaItem[]; onOpen?: Handler<[index: number]>; hasMore?: boolean; onLoadMore?: Handler } & Key>('MediaRowList');

/** A large choice: an icon, a title, an explanation. */
export const ChoiceCard = host<{ icon: IconName; title: string; subtitle?: string; busy?: boolean; disabled?: boolean; onPress?: Handler } & Key>('ChoiceCard');

/** A result with one action button. */
export const ResultTile = host<
  {
    title: string;
    subtitle?: string;
    coverUrl?: string;
    typeIcon?: IconName;
    actionIcon?: IconName;
    actionLabel?: string;
    busy?: boolean;
    onAction?: Handler;
  } & Key
>('ResultTile');

/** One item made much of: cover, type badge, title, note and a primary button. */
export const FeatureCard = host<
  {
    title: string;
    subtitle?: string;
    coverUrl?: string;
    badge?: string;
    badgeIcon?: IconName;
    note?: string;
    buttonLabel?: string;
    buttonIcon?: IconName;
    busy?: boolean;
    onPress?: Handler;
  } & Key
>('FeatureCard');

/** A job with progress: status, a bar, its actions and per-item lines that open. */
export const JobCard = host<
  {
    title: string;
    subtitle?: string;
    coverUrl?: string;
    status: string;
    statusIcon?: IconName;
    statusTone?: SchemeRole;
    /** 0 to 1; indeterminate without it. */
    progress?: number;
    failed?: boolean;
    lines?: { icon?: IconName; tone?: SchemeRole; text: string; trailing?: string }[];
    onViewFiles?: Handler;
    onCancel?: Handler;
    /** Shown when there is no `onCancel`. */
    onDismiss?: Handler;
  } & Key
>('JobCard');

/** A card that leads somewhere. */
export const LinkCard = host<{ icon: IconName; title: string; subtitle?: string; onPress?: Handler } & Key>('LinkCard');

/** An explanation with an optional button. */
export const NoteCard = host<{ icon?: IconName; title: string; text: string; buttonLabel?: string; buttonIcon?: IconName; onPress?: Handler } & Key>(
  'NoteCard',
);

/** A card standing in for an empty list. */
export const EmptyCard = host<{ icon?: IconName; title: string; text?: string } & Key>('EmptyCard');

/** An icon (or a spinner) and a line of text. */
export const StatusLine = host<
  {
    text: string;
    icon?: IconName;
    iconSize?: number;
    tone?: SchemeRole;
    textColor?: SchemeRole;
    role?: TextRole;
    spinner?: boolean;
    gap?: number;
  } & Key
>('StatusLine');

/** A thin progress bar with a caption. */
export const ProgressLine = host<{ value?: number; color?: SchemeRole; caption?: string; maxWidth?: number } & Key>('ProgressLine');

/** Long prose that opens: `More` appears past `threshold` characters. */
export const ExpandableText = host<{ text: string; credit?: string; collapsedLines?: number; threshold?: number; maxWidth?: number } & Key>('ExpandableText');

// ---- Statistics --------------------------------------------------------------

/** A headline number that counts up. */
export const StatHero = host<{ caption: string; value: number; unit?: string; note?: string; icon?: IconName } & Key>('StatHero');

/** Small tiles, each a number that counts up. */
export const CountTiles = host<{ tiles: { icon: IconName; label: string; value: number }[] } & Key>('CountTiles');

/** Vertical bars that grow in one after another, sized against the largest. */
export const BarChart = host<
  {
    bars: { id: string; label: string; value: number; tooltip?: string }[];
    caption?: string;
    /** The height of the bars and their labels. */
    height?: number;
    /** Changing it plays the growth again. */
    animationKey?: string;
    onOpen?: Handler<[index: number]>;
  } & Key
>('BarChart');

/** Numbered rows, the top three in the accent colour, opening past `collapsed`. */
export const RankList = host<
  {
    items: { id: string; title: string; subtitle?: string; coverUrl?: string; caption?: string; disabled?: boolean }[];
    collapsed?: number;
    /** Left and right padding. */
    padding?: number;
    onOpen?: Handler<[index: number]>;
  } & Key
>('RankList');

/** Horizontal bars of each item's share of the largest. */
export const ShareBars = host<{ items: { name: string; value: number; caption?: string }[] } & Key>('ShareBars');

/** A row of badge artwork with labels; `artDark` replaces `art` in the dark theme. */
export const BadgeRail = host<{ items: { art?: string; artDark?: string; label: string; caption?: string }[] } & Key>('BadgeRail');

/** A row of pill options (years, periods). */
export const ChipPicker = host<{ options: { value: string; label: string }[]; value: string; onChange?: Handler<[value: string]> } & Key>('ChipPicker');

// ---- Stories -----------------------------------------------------------------

/**
 * Full-size vertical pages, one per child, that snap: wheel, arrow keys, swipe and a rail of
 * dots. A page is built only while it is shown, so its entrances play when it arrives.
 * `backgrounds` (one per page) cross-fade behind them. Put it at the root of a page.
 */
export const StoryPager = host<
  WithChildren &
    Key & {
      backgrounds?: Child[];
      /** Changing it returns to the first page. */
      restartKey?: string;
      showDots?: boolean;
      onPage?: Handler<[index: number]>;
    }
>('StoryPager');

/** A big number that counts up when it appears, and again when `value` changes. */
export const CountUp = host<
  {
    value: number;
    decimals?: 0 | 1 | 2;
    prefix?: string;
    suffix?: string;
    size?: number;
    weight?: Weight;
    color?: SchemeRole;
    align?: 'start' | 'center' | 'end';
    delayMs?: number;
    durationMs?: number;
  } & Key
>('CountUp');

/** Fades and rises its children after a delay in real milliseconds. */
export const Reveal = host<
  WithChildren &
    Key & {
      delayMs?: number;
      durationMs?: number;
      /** How far it rises, as a share of its height. */
      dy?: number;
      /** The size decorations and pictures inside start from (text keeps its size). */
      scale?: number;
    }
>('Reveal');

/** Text that shrinks until it fits its width and `maxLines`. */
export const FitText = host<
  {
    text: string;
    size?: number;
    minSize?: number;
    weight?: Weight;
    color?: SchemeRole;
    align?: 'start' | 'center' | 'end';
    maxLines?: number;
    upper?: boolean;
    letterSpacing?: number;
  } & Key
>('FitText');

// ---- Decoration --------------------------------------------------------------

/**
 * A gradient filling its box. Decorations take the room they are given: put them in a
 * `<Stack fit="expand">`. They stop while the system asks for reduced motion.
 */
export const GradientFill = host<
  {
    colors: SchemeRole[];
    kind?: 'linear' | 'radial' | 'sweep';
    /** One 0..1 place per colour. */
    stops?: number[];
    opacity?: number;
    /** The starting turn, in turns. */
    angle?: number;
    /** Seconds one full turn takes; 0 keeps it still. */
    spin?: number;
    centerX?: number;
    centerY?: number;
    /** A radial gradient's radius, as a share of the box's shorter side. */
    radius?: number;
  } & Key
>('GradientFill');

/** A soft glowing circle that wanders about its resting place (`x`, `y` in -1..1). */
export const Orb = host<
  {
    color?: SchemeRole;
    opacity?: number;
    /** Its diameter as a share of the box's shorter side. */
    size?: number;
    x?: number;
    y?: number;
    driftX?: number;
    driftY?: number;
    /** How long one lap takes. */
    seconds?: number;
    /** Where in the lap it starts, 0..1. */
    phase?: number;
  } & Key
>('Orb');

/** Specks drifting upward and twinkling; at most 300. */
export const Particles = host<{ color?: SchemeRole; opacity?: number; count?: number; size?: number; speed?: number; seed?: number } & Key>('Particles');

/** Layered waves along the bottom, one per colour. */
export const Waves = host<
  {
    colors: SchemeRole[];
    opacity?: number;
    /** How far down the first crest sits, 0..1. */
    baseline?: number;
    amplitude?: number;
    wavelength?: number;
    seconds?: number;
  } & Key
>('Waves');

/** Turns the decorations and pictures inside it; text, icons and layout stay upright. */
export const Spin = host<WithChildren & Key & { seconds?: number; reverse?: boolean }>('Spin');
/** Floats its children about, by a share of their own size. */
export const Drift = host<WithChildren & Key & { dx?: number; dy?: number; seconds?: number }>('Drift');
/** Breathes between two opacities, and two sizes for the decorations, pictures and icons inside. */
export const Pulse = host<WithChildren & Key & { minOpacity?: number; maxOpacity?: number; minScale?: number; maxScale?: number; seconds?: number }>('Pulse');

// ---- Layout pages -----------------------------------------------------------

/**
 * A page built from blocks, in the layout format Home uses: Elbert's own rails, pins, notes and
 * shortcuts, your `cards`, and your own components as `widget` blocks. Put it in a `ScrollPage`.
 */
export const LayoutBlocks = host<
  {
    blocks: PageRow[];
    /** Components for the `widget` blocks, by the name each block gives. */
    widgets?: Record<string, Child>;
    /** A card with an `event` was pressed. */
    onEvent?: Handler<[event: string, args: unknown]>;
  } & Key
>('LayoutBlocks');

// ---- Forms ----------------------------------------------------------------

export const TextField = host<
  {
    value: string;
    placeholder?: string;
    /** The field's name, shown in it and floating above the text. */
    label?: string;
    icon?: IconName;
    /** Called on every keystroke with the new text. */
    onChange?: Handler<[value: string]>;
    onSubmit?: Handler<[value: string]>;
    autofocus?: boolean;
    /** Hidden, with a button that shows it. */
    obscure?: boolean;
    digitsOnly?: boolean;
    maxLength?: number;
    disabled?: boolean;
  } & Key
>('TextField');

/** Elbert's search box: `onQuery` once typing pauses, and at once when it is emptied. */
export const SearchField = host<
  {
    placeholder?: string;
    debounceMs?: number;
    /** Changing it clears the field. */
    resetKey?: string;
    autofocus?: boolean;
    onQuery?: Handler<[query: string]>;
    onClear?: Handler;
  } & Key
>('SearchField');

/** A switch with a title and an explanation beside it. */
export const SwitchRow = host<{ title: string; subtitle?: string; value: boolean; disabled?: boolean; onChange?: Handler<[value: boolean]> } & Key>(
  'SwitchRow',
);

/** A settings page's heading, with a master switch when `value` is given. */
export const SettingsHeader = host<{ icon: IconName; title: string; description?: string; value?: boolean; onChange?: Handler<[value: boolean]> } & Key>(
  'SettingsHeader',
);

/** A setup step: a large icon, a title, a message and the step's content, centred. */
export const SetupShell = host<WithChildren & Key & { icon: IconName; title: string; message?: string; tone?: 'error'; busy?: boolean }>('SetupShell');

/** Monospaced log output in a scrolling well, with a Copy button. */
export const LogBox = host<{ text: string; maxHeight?: number } & Key>('LogBox');

export const Switch = host<{ value: boolean; label?: string; onChange?: Handler<[value: boolean]>; disabled?: boolean } & Key>('Switch');

/** A pill switcher between a few options. */
export const Segmented = host<
  {
    /** An option with an icon and no label should have a `tooltip`. */
    options: { value: string; label?: string; icon?: IconName; tooltip?: string }[];
    value: string;
    onChange?: Handler<[value: string]>;
  } & Key
>('Segmented');

export const Slider = host<
  {
    value: number;
    min?: number;
    max?: number;
    /** What a screen reader calls the slider. */
    label?: string;
    onChange?: Handler<[value: number]>;
  } & Key
>('Slider');

// ---- Free layout and the full-screen player (themes) ---------------------------

/**
 * A value read from what is playing, filled in each time the player redraws: `bind('track.title')`, in
 * any prop or as a child. Only inside a theme's player (`docs/player-themes.md` lists the paths). It is
 * typed as the value it stands for, so it fits any prop of that type.
 */
export function bind<T = string>(path: string, fallback?: T): T {
  return (fallback === undefined ? { $bind: path } : { $bind: path, default: fallback }) as unknown as T;
}

/** `fmt('{track.artist} · {track.album}')`: text with binding paths in braces (`{{` and `}}` are braces). */
export function fmt(template: string): string {
  return { $fmt: template } as unknown as string;
}

/**
 * A binding turned into another value: `map` looks the value up by its text (`true`/`false` for a flag,
 * `"*"` for anything else), then `scale` multiplies a number. `bindAs('player.playing', { map: { true:
 * 'pause', false: 'play' } })` names an icon; `bindAs('player.progress', { scale: 100 })` is a percentage.
 */
export function bindAs<T = string>(path: string, options: { map?: Record<string, unknown>; scale?: number; fallback?: T }): T {
  const { fallback, ...rest } = options;
  return { $bind: path, ...rest, ...(fallback === undefined ? {} : { default: fallback }) } as unknown as T;
}

/** `choose('player.playing', 'pause', 'play')`: one value while the path is true, the other while it isn't. */
export function choose<T>(path: string, then: T, otherwise?: T): T {
  return { $if: path, then, else: otherwise } as unknown as T;
}

/**
 * One of the player's actions in place of a handler, inside a theme's player: `onPress={action('next')}`,
 * `onPress={action('seekBy', -10)}`, `onPress={action('jump', bind('item.position'))}`. With no `value`,
 * the action takes what the component hands its handler (a `Scrub`'s or a `Slider`'s value). It runs in
 * Elbert, so it needs no script and no permission.
 */
export function action<A extends unknown[] = []>(name: PlayerActionName, value?: unknown): Handler<A> {
  return (value === undefined ? { $action: name } : { $action: name, value }) as unknown as Handler<A>;
}

/** A share of the room its row or column has left. */
type Grow = { flex?: number };

/** A colour: a role, or `#rrggbb` / `#aarrggbb` inside a theme's player. */
export type Color = SchemeRole | `#${string}`;

/** A box for laying out anything: sizes, flex, padding, a fill or gradient, a border, a shadow. */
export const Box = host<
  {
    direction?: 'row' | 'column';
    /** A number of dp, or `fill` (the parent's size) or `fit` (the content's). */
    width?: number | 'fill' | 'fit';
    height?: number | 'fill' | 'fit';
    minWidth?: number;
    maxWidth?: number;
    minHeight?: number;
    maxHeight?: number;
    aspectRatio?: number;
    flex?: number;
    gap?: number;
    padding?: Insets;
    align?: 'start' | 'center' | 'end' | 'stretch';
    justify?: 'start' | 'center' | 'end' | 'between' | 'around';
    radius?: number;
    background?: Color;
    gradient?: { from: Color; to: Color; angle?: number };
    borderWidth?: number;
    borderColor?: Color;
    /** Elevation, in dp. */
    shadow?: number;
    opacity?: number;
    clip?: boolean;
    position?: 'relative' | 'absolute';
    top?: number;
    left?: number;
    right?: number;
    bottom?: number;
    /** A share of the parent's width or height, 0-1: a progress bar's fill, a band's height. */
    widthFraction?: number;
    heightFraction?: number;
    /** With `position: 'absolute'`: where across the parent, 0-1 (a thumb at the progress). */
    leftFraction?: number;
    topFraction?: number;
    /** Room outside the box, in dp; may be negative (`[0, 0, 0, -6]` centres a 12 dp thumb on its point). */
    margin?: Insets;
  } & WithChildren &
    Key
>('Box');

type BoxProps = Parameters<typeof Box>[0];

/**
 * A box that does something when pressed: a click, Enter or Space, OK on a remote. It draws only what its
 * children and its `Box` props draw. `label` is what a screen reader says; `toggled`/`selected` are its state.
 */
export const Pressable = host<
  BoxProps & {
    label: string;
    onPress?: Handler;
    tooltip?: string;
    toggled?: boolean;
    selected?: boolean;
    disabled?: boolean;
  }
>('Pressable');

/**
 * A slider drawn by its children (laid out as a `Box`). A press or drag across it, the arrow keys, a remote's
 * Left/Right and a screen reader's adjust set a value from 0 to 1. Inside a theme's player, `action: 'seek'`
 * moves the track (bindings show where it is being dragged to: `player.progress`, `ui.seeking`) and `'volume'`
 * the volume; elsewhere `onChange`/`onChangeEnd` get the value.
 */
export const Scrub = host<
  BoxProps & {
    action?: 'seek' | 'volume';
    /** 0-1; the position or the volume by default with an `action`. */
    value?: number;
    onChange?: Handler<[value: number]>;
    onChangeEnd?: Handler<[value: number]>;
    axis?: 'horizontal' | 'vertical';
    /** What a screen reader calls it ("Seek" and "Volume" by default with an `action`). */
    label?: string;
    /** What a screen reader says the value is. */
    valueText?: string;
    /** How far an arrow key moves it, 0-1 (0.05). */
    step?: number;
  }
>('Scrub');

/**
 * Its children once for every item of a list, inside a theme's player: `items` is a binding path
 * (`queue.upcoming`, `lyrics.lines`, `music.bands`) or an array. Inside, `item`, `item.<field>` and `index`
 * name the one being drawn. `offset`/`limit` cut the list; `around` (a path holding an index, such as
 * `lyrics.index`) with `before`/`after` keeps the items near it.
 */
export const Each = host<
  {
    items: string | unknown[];
    offset?: number;
    limit?: number;
    around?: string;
    before?: number;
    after?: number;
  } & WithChildren &
    Key
>('Each');

/** The cover of the track playing, a square as large as fits its box unless `size` says. */
export const PlayerCover = host<{ size?: number; radius?: number; fit?: 'cover' | 'contain'; shadow?: boolean; decodeSize?: number } & Grow & Key>(
  'PlayerCover',
);

/** What the player can be asked to do (`PlayerButton`'s `action`, or `action(name, value)` as a handler). */
export type PlayerActionName =
  | 'playPause'
  | 'play'
  | 'pause'
  | 'previous'
  | 'next'
  | 'shuffle'
  | 'repeat'
  | 'favourite'
  | 'queue'
  | 'lyrics'
  | 'live'
  | 'close'
  | 'options'
  | 'more'
  | 'artist'
  | 'album'
  | 'seek'
  | 'seekTo'
  | 'seekBy'
  | 'volume'
  | 'volumeBy'
  | 'mute'
  | 'jump';

export type PlayerAction = PlayerActionName;

/**
 * A player control. With children it is a pressable box the theme draws itself; without, an icon button
 * (`playPause` with no `variant` is Elbert's own morphing play button).
 */
export const PlayerButton = host<
  {
    action: PlayerAction;
    /** The action's value: `seekBy`'s seconds, `jump`'s queue position, `seek`'s 0-1. */
    value?: number;
    variant?: 'filled' | 'tonal' | 'outlined' | 'standard' | 'plain';
    icon?: IconName;
    /** The screen reader's name and the tooltip; the action's own by default. */
    label?: string;
    size?: number;
    iconSize?: number;
    color?: Color;
    background?: Color;
    radius?: number;
    padding?: Insets;
  } & Grow &
    WithChildren &
    Key
>('PlayerButton');

export const PlayerSeekBar = host<
  {
    variant?: 'slider' | 'line';
    thumb?: boolean;
    thickness?: number;
    color?: Color;
    trackColor?: Color;
    times?: 'below' | 'sides' | 'none';
    timeRole?: TextRole;
    timeSize?: number;
    timeColor?: Color;
  } & Grow &
    Key
>('PlayerSeekBar');

/** The volume: Elbert's button with its popup, or a slider. */
export const PlayerVolume = host<{ variant?: 'button' | 'slider'; color?: Color; trackColor?: Color } & Grow & Key>('PlayerVolume');

/** Where the sound goes and whether it is lossless. */
export const PlayerBadges = host<{ align?: 'start' | 'center' | 'end' } & Grow & Key>('PlayerBadges');

/** Elbert's synced lyrics (word by word where they have words), styled by the theme. */
export const PlayerLyrics = host<
  {
    header?: boolean;
    mode?: 'auto' | 'live' | 'plain';
    align?: 'left' | 'center' | 'right';
    role?: TextRole;
    size?: number;
    weight?: Weight;
    activeWeight?: Weight;
    lineHeight?: number;
    spacing?: number;
    anchor?: number;
    activeScale?: number;
    activeColor?: Color;
    inactiveColor?: Color;
    sungColor?: Color;
    unsungColor?: Color;
    dimming?: number;
    edgeFade?: boolean;
    padding?: Insets;
    emptyText?: string;
  } & Grow &
    Key
>('PlayerLyrics');

/** The queue, as the player shows it (reorder, remove, play from here). */
export const PlayerQueue = host<Grow & Key>('PlayerQueue');

/** Listen together and Play on (when the device can). */
export const PlayerExtras = host<Grow & Key>('PlayerExtras');

/** The music's spectrum, drawn as the theme asks. Stands still under reduced motion. */
export const Visualizer = host<
  {
    kind?: 'bars' | 'mirror' | 'wave' | 'dots';
    /** How many bars (4-16). */
    bands?: number;
    color?: Color;
    peakColor?: Color;
    gap?: number;
    radius?: number;
    /** 0 follows at once, towards 1 slower. */
    smoothing?: number;
    height?: number;
    label?: string;
  } & Grow &
    Key
>('Visualizer');

/** A shader of the theme's (a `.wgsl` file in its package) in a box of its own. */
export const Shader = host<
  {
    shader: string;
    params?: number[];
    scale?: number;
    feedback?: boolean;
    height?: number;
    radius?: number;
  } & Grow &
    Key
>('Shader');

// ---- Feedback -------------------------------------------------------------

/** Elbert's expressive loader, for page- and section-level waits. */
export const Loader = host<{ size?: number } & Key>('Loader');
/** A small inline spinner. */
export const Spinner = host<{ size?: number; color?: SchemeRole } & Key>('Spinner');
/** A page that failed: the message in the error colour, with Back. */
export const ErrorView = host<{ message: string; back?: boolean } & Key>('ErrorView');

export const EmptyState = host<
  {
    icon: IconName;
    title: string;
    message?: string;
    actionLabel?: string;
    onAction?: Handler;
  } & Key
>('EmptyState');

/** Lets a component be named in places that take one (rarely needed). */
export type Component<P> = HostComponent<P>;
export type { UiElement };
