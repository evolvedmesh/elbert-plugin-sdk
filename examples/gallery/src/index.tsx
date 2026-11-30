/**
 * Every component a plugin page can use, a page to a family. A reference for
 * authors, and what Elbert's renderer is checked against.
 */
import {
  type Action,
  ActionRow,
  BadgeRail,
  BarChart,
  Button,
  CardGrid,
  CardRail,
  CategoryTiles,
  ChipPicker,
  ChoiceCard,
  Column,
  CompactTrackList,
  CountTiles,
  CountUp,
  Cover,
  Drift,
  EmptyCard,
  ErrorView,
  ExpandableText,
  FeatureCard,
  FitText,
  GradientFill,
  HeroCard,
  HeroStrip,
  IconButton,
  JobCard,
  LayoutBlocks,
  LinkCard,
  LogBox,
  MediaRow,
  MediaRowList,
  NoteCard,
  Orb,
  Particles,
  PinStrip,
  ProgressLine,
  Pulse,
  RankList,
  ReorderableTrackList,
  ResultTile,
  Reveal,
  Row,
  ScrollPage,
  SearchField,
  SectionHeading,
  SectionScaffold,
  SettingsHeader,
  SetupShell,
  ShareBars,
  SlideIn,
  Spin,
  Spinner,
  SpotlightCard,
  Stack,
  Stagger,
  StatHero,
  StatusLine,
  StickyHeader,
  StoryPager,
  SwitchRow,
  type Tab,
  Text,
  TextField,
  type TrackItem,
  TrackList,
  TracksHeading,
  Waves,
} from '@evolvedmesh/elbert-plugin-sdk';

const cover = (i: number) => `assets/cover${i % 6}.png`;

const NAMES = ['Glass Harbour', 'Night Signals', 'Paper Lanterns', 'Low Tide', 'Copper Sky', 'Afterglow'];
const ARTISTS = ['Mira Vale', 'The Quiet Rooms', 'Orrin', 'Salt & Cedar', 'Juno Park', 'Field Notes'];

const tabs = (): Tab[] => [
  { label: 'Cards', icon: 'layout-grid', route: '/gallery' },
  { label: 'Statistics', icon: 'chart-column', route: '/gallery/stats' },
  { label: 'Tracks', icon: 'list-music', route: '/gallery/tracks', badge: 3 },
  { label: 'Forms', icon: 'text-cursor-input', route: '/gallery/forms' },
  { label: 'Blocks', icon: 'blocks', route: '/gallery/blocks' },
  { label: 'Story', icon: 'sparkles', route: '/gallery/story' },
  { label: 'Decoration', icon: 'palette', route: '/gallery/decor' },
  { label: 'Header', icon: 'panel-top', route: '/gallery/header' },
];

const say = (what: string) => () => elbert.ui.toast(what);

const actions: Action[] = [
  { label: 'New', icon: 'plus', primary: true, onPress: say('New') },
  { label: 'Refresh', icon: 'refresh-cw', onPress: say('Refresh') },
];

const cards = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `c${i}`,
    title: NAMES[i % 6] as string,
    subtitle: ARTISTS[i % 6] as string,
    coverUrl: cover(i),
  }));

const tracks: TrackItem[] = NAMES.map((title, i) => ({
  id: `t${i}`,
  title,
  artist: ARTISTS[i] as string,
  album: 'Gallery Sessions',
  durationMs: 150_000 + i * 17_000,
  coverUrl: cover(i),
  badge: i === 0 ? 'ALAC' : undefined,
  lossless: i === 1,
  explicit: i === 2,
  status: i === 3 ? 'working' : i === 4 ? 'failed' : i === 5 ? 'saved' : undefined,
  statusError: 'The server refused it',
  artistLink: true,
  menu: [{ label: 'Say hello', icon: 'hand', run: say(title) }, { divider: true }],
}));

function cardsPage(state: { section: number }) {
  return (
    <SectionScaffold tabs={tabs()} current="/gallery" title="Gallery" actions={actions}>
      <ScrollPage padding={[0, 20]}>
        <Stagger durationMs={700} restartKey={String(state.section)}>
          <Column gap={16}>
            <SlideIn>
              <SpotlightCard
                eyebrow="STATION OF THE DAY"
                title="Glass Harbour Radio"
                subtitle="Mira Vale · 128 kbps"
                coverUrl={cover(0)}
                onPlay={say('Play')}
                onOpen={say('Open')}
              />
            </SlideIn>
            <SlideIn delayMs={80}>
              <HeroStrip
                hero={{ title: 'New this week', caption: 'Picked for you', coverUrl: cover(1) }}
                pins={cards(6)}
                onHero={say('Hero')}
                onPin={say('Pin')}
              />
            </SlideIn>
            <SlideIn delayMs={160}>
              <Column gap={12}>
                <SectionHeading title="Pins" caption="Shortcuts" actionLabel="See all" onAction={say('All')} />
                <PinStrip items={cards(8)} onOpen={say('Pin')} />
                <CategoryTiles
                  items={[
                    { id: 'a', icon: 'music', label: 'Songs', trailing: '1,240' },
                    { id: 'b', icon: 'disc-3', label: 'Albums', trailing: '86' },
                    { id: 'c', icon: 'download', label: 'Downloads' },
                    { id: 'd', icon: 'heart', label: 'Favourites' },
                  ]}
                  onOpen={say('Tile')}
                />
                <CardRail size="home" items={cards(10)} onOpen={say('Open')} onPlay={say('Play')} />
                <HeroCard title="A hero card" caption="Square cover, title and caption" coverUrl={cover(2)} onPress={say('Hero')} />
                <ChoiceCard icon="globe" title="Connect to a server" subtitle="Use a server you already run." onPress={say('Choose')} />
                <ResultTile title="Jazz FM" subtitle="Station" coverUrl={cover(3)} typeIcon="radio" onAction={say('Save')} />
                <FeatureCard
                  title="Copper Sky"
                  subtitle="Juno Park"
                  coverUrl={cover(4)}
                  badge="Album"
                  note="From a link you pasted"
                  buttonLabel="Save"
                  buttonIcon="heart"
                  onPress={say('Saved')}
                />
                <JobCard
                  title="Downloading Low Tide"
                  subtitle="Salt & Cedar"
                  coverUrl={cover(3)}
                  status="7 of 12 songs"
                  statusIcon="download"
                  statusTone="primary"
                  progress={0.58}
                  lines={[
                    { icon: 'check', tone: 'primary', text: 'Harbour', trailing: 'Done' },
                    { icon: 'clock', text: 'Lanterns', trailing: 'Waiting' },
                  ]}
                  onCancel={say('Cancel')}
                />
                <LinkCard icon="list-music" title="Most played" subtitle="Your playlist" onPress={say('Link')} />
                <NoteCard title="Rankings are yearly" text="Open the year to see top stations." buttonLabel="Open the year" onPress={say('Year')} />
                <EmptyCard icon="radio" title="No stations yet" text="Search above to find one." />
                <StatusLine icon="check" tone="primary" text="Connected" />
                <StatusLine spinner text="Looking for stations…" />
                <ProgressLine value={0.3} caption="12 of 40 saved" />
                <Row gap={12}>
                  <Spinner />
                  <IconButton icon="folder-down" label="Downloads" badge={4} onPress={say('Downloads')} />
                  <Button label="Delete" variant="danger" icon="trash-2" onPress={say('Delete')} />
                  <Button label="Library" variant="chip" icon="arrow-left" onPress={say('Back')} />
                </Row>
                <ExpandableText text={'A long note about the collection. '.repeat(12)} credit="Written for the gallery" />
                <MediaRow title="A media row" subtitle="With a small cover" coverUrl={cover(5)} onPress={say('Row')} />
                <MediaRowList items={cards(4)} onOpen={say('Row')} />
                <CardGrid items={[...cards(3), { id: 'p', title: 'No cover', placeholderIcon: 'radio' }]} onOpen={say('Grid')} />
                <ActionRow actions={[...actions, { label: 'Remove', icon: 'x', destructive: true, onPress: say('Remove') }]} />
              </Column>
            </SlideIn>
          </Column>
        </Stagger>
      </ScrollPage>
    </SectionScaffold>
  );
}

function statsPage(state: { year: string }, set: (year: string) => void) {
  const months = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  return (
    <SectionScaffold tabs={tabs()} current="/gallery/stats" title="Statistics">
      <ScrollPage padding={[0, 20]}>
        <Column gap={16}>
          <ChipPicker options={['2026', '2025', '2024'].map((y) => ({ value: y, label: y }))} value={state.year} onChange={set} />
          <StatHero caption="TIME LISTENED" value={24750} unit="minutes" note="Across everything you played here" />
          <CountTiles
            tiles={[
              { icon: 'music', label: 'Songs', value: 1240 },
              { icon: 'disc-3', label: 'Albums', value: 86 },
              { icon: 'mic-vocal', label: 'Artists', value: 41 },
              { icon: 'play', label: 'Plays', value: 3120 },
            ]}
          />
          <BarChart
            caption="Listening by month"
            animationKey={state.year}
            bars={months.map((label, i) => ({
              id: String(i),
              label,
              value: ((i * 37) % 11) + 1,
              tooltip: `Month ${i + 1}`,
            }))}
            onOpen={say('Month')}
          />
          <RankList
            collapsed={3}
            items={NAMES.map((title, i) => ({
              id: String(i),
              title,
              subtitle: ARTISTS[i] as string,
              coverUrl: cover(i),
              caption: `${60 - i * 7} plays`,
            }))}
            onOpen={say('Rank')}
          />
          <ShareBars
            items={[
              { name: 'Ambient', value: 42, caption: '42%' },
              { name: 'Jazz', value: 31, caption: '31%' },
              { name: 'Folk', value: 12, caption: '12%' },
            ]}
          />
          <BadgeRail items={NAMES.map((label, i) => ({ art: cover(i), label, caption: `${(i + 1) * 100} plays` }))} />
        </Column>
      </ScrollPage>
    </SectionScaffold>
  );
}

function tracksPage(state: { order: number[] }, set: (order: number[]) => void) {
  return (
    <SectionScaffold tabs={tabs()} current="/gallery/tracks" title="Tracks">
      <ScrollPage padding={[0, 20]}>
        <Column gap={12}>
          <TracksHeading>
            <Button label="Shuffle" variant="tonal" icon="shuffle" onPress={say('Shuffle')} />
          </TracksHeading>
          <TrackList
            items={tracks}
            onPlay={say('Play')}
            onArtist={say('Artist')}
            menu={[{ label: 'Remove', icon: 'x', destructive: true, run: say('Remove') }]}
          />
          <SectionHeading title="Compact" />
          <CompactTrackList items={tracks.slice(0, 3)} onPlay={say('Play')} />
          <SectionHeading title="Reorder" />
          <ReorderableTrackList
            items={state.order.map((i) => tracks[i] as TrackItem)}
            onReorder={(from, to) => {
              const next = [...state.order];
              const [moved] = next.splice(from, 1);
              next.splice(to, 0, moved as number);
              set(next);
            }}
            onRemove={(index) => set(state.order.filter((_, i) => i !== index))}
          />
        </Column>
      </ScrollPage>
    </SectionScaffold>
  );
}

function formsPage(state: { name: string; port: string; query: string; on: boolean }, set: (patch: object) => void) {
  return (
    <SectionScaffold tabs={tabs()} current="/gallery/forms" title="Forms">
      <ScrollPage padding={[0, 20]}>
        <Column gap={16}>
          <SettingsHeader icon="radio" title="Gallery" description="A master switch, when it has a value." value={state.on} onChange={(on) => set({ on })} />
          <SearchField placeholder="Search stations…" onQuery={(query) => set({ query })} />
          <Text role="bodySmall" color="onSurfaceVariant">
            {state.query ? `Looking for “${state.query}”` : 'Type to search'}
          </Text>
          <TextField label="Name" placeholder="Your name" icon="user" value={state.name} onChange={(name) => set({ name })} />
          <TextField label="Password" placeholder="Secret" value="hunter2" obscure />
          <TextField label="Port" placeholder="4040" value={state.port} digitsOnly maxLength={5} onChange={(port) => set({ port })} />
          <SwitchRow title="High-quality streams only" subtitle="Hide stations under 128 kbps." value={state.on} onChange={(on) => set({ on })} />
          <LogBox text={'[info] connecting\n[info] 24 stations\n[warn] one has no logo\n'.repeat(3)} maxHeight={140} />
          <SetupShell icon="plug" title="Connect" message="Enter your server address.">
            <TextField label="Server URL" placeholder="https://…" value="" />
            <Button label="Sign in" wide onPress={say('Sign in')} />
          </SetupShell>
          <Text selectable mono>
            https://example.com/stream.mp3
          </Text>
        </Column>
      </ScrollPage>
    </SectionScaffold>
  );
}

function blocksPage() {
  return (
    <SectionScaffold tabs={tabs()} current="/gallery/blocks" title="Blocks">
      <ScrollPage padding={[0, 20]}>
        <LayoutBlocks
          blocks={[
            {
              blocks: [
                {
                  type: 'note',
                  title: 'A page of blocks',
                  text: 'Elbert’s blocks, your cards and your own components.',
                },
              ],
              spaceBefore: 0,
            },
            {
              stackBelow: 600,
              blocks: [
                { type: 'libraryTiles', span: 6 },
                { type: 'widget', widget: 'onAir', span: 6 },
              ],
            },
            {
              blocks: [
                {
                  type: 'cards',
                  title: 'Popular',
                  cards: NAMES.map((title, i) => ({
                    title,
                    subtitle: ARTISTS[i],
                    image: i < 4 ? cover(i) : undefined,
                    icon: 'radio',
                    event: 'play',
                    args: { i },
                  })),
                },
              ],
            },
            {
              blocks: [
                {
                  type: 'shortcut',
                  title: 'Search',
                  text: 'Find something',
                  icon: 'search',
                  route: '/search',
                  style: { accent: '#E91E63' },
                },
              ],
            },
          ]}
          widgets={{ onAir: <StatHero caption="ON AIR" value={128} unit="listeners" icon="radio" /> }}
          onEvent={(event, args) => elbert.ui.toast(`${event} ${JSON.stringify(args)}`)}
        />
      </ScrollPage>
    </SectionScaffold>
  );
}

function storyPage() {
  const slide = (title: string, value: number, unit: string) => (
    <Column padding={32} gap={8}>
      <Reveal>
        <Text role="titleLarge" color="onSurfaceVariant">
          {title}
        </Text>
      </Reveal>
      <CountUp value={value} delayMs={300} />
      <Reveal delayMs={900}>
        <FitText text={unit} size={40} upper />
      </Reveal>
    </Column>
  );
  return (
    <StoryPager
      backgrounds={[
        <Stack fit="expand">
          <GradientFill colors={['primaryContainer', 'surface']} />
          <Orb color="primary" x={0.6} y={-0.5} />
        </Stack>,
        <Stack fit="expand">
          <GradientFill kind="radial" colors={['tertiaryContainer', 'surface']} centerY={0.4} />
          <Particles color="tertiary" count={60} />
        </Stack>,
        <Stack fit="expand">
          <GradientFill colors={['secondaryContainer', 'surface']} angle={0.5} />
          <Waves colors={['secondary', 'primary']} />
        </Stack>,
      ]}
    >
      {slide('This year you listened for', 24750, 'minutes of music')}
      {slide('You played', 1240, 'different songs')}
      {slide('Across', 86, 'albums')}
    </StoryPager>
  );
}

function decorPage() {
  return (
    <Stack fit="expand">
      <GradientFill kind="sweep" colors={['primaryContainer', 'surface', 'tertiaryContainer', 'primaryContainer']} spin={60} opacity={0.7} />
      <Spin seconds={40}>
        <Orb color="tertiary" x={0.5} y={0} driftX={0} driftY={0} />
      </Spin>
      <Pulse seconds={6} minOpacity={0.3} maxOpacity={0.8}>
        <Orb color="primary" x={-0.4} y={-0.3} />
      </Pulse>
      <Particles count={80} />
      <Waves colors={['primary', 'secondary', 'tertiary']} baseline={0.75} />
      <Column padding={32} gap={16} align="center" justify="center" flex={1}>
        <Spin seconds={8}>
          <Cover src={cover(0)} size={180} radius={90} />
        </Spin>
        <Drift dy={0.2} seconds={5}>
          <Text role="headlineSmall">Decoration</Text>
        </Drift>
      </Column>
    </Stack>
  );
}

function headerPage() {
  return (
    <ScrollPage>
      <StickyHeader
        type="STATION"
        title="Glass Harbour Radio"
        subtitle="Mira Vale"
        coverUrl={cover(0)}
        summary="6 songs · 21 min"
        onSummary={say('About')}
        info={[
          { label: 'Bitrate', value: '128 kbps' },
          { label: 'Country', value: 'NO' },
        ]}
        onPlay={say('Play')}
        onShuffle={say('Shuffle')}
        onDownload={say('Download')}
        menu={[
          { label: 'Rename', icon: 'pencil', run: say('Rename') },
          { label: 'Delete', icon: 'trash-2', destructive: true, run: say('Delete') },
        ]}
      />
      <TrackList items={tracks} numbered onPlay={say('Play')} />
      <ErrorView message="This is what a failed page looks like." back={false} />
    </ScrollPage>
  );
}

elbert.ui.page('cards', { render: () => cardsPage({ section: 0 }) });
elbert.ui.page<Record<string, never>, { year?: string }>('stats', {
  render: (page) => statsPage({ year: page.state.year ?? '2026' }, (year) => page.setState({ year })),
});
elbert.ui.page<Record<string, never>, { order?: number[] }>('tracks', {
  render: (page) => tracksPage({ order: page.state.order ?? [0, 1, 2, 3] }, (order) => page.setState({ order })),
});
elbert.ui.page<Record<string, never>, { name?: string; port?: string; query?: string; on?: boolean }>('forms', {
  render: (page) =>
    formsPage(
      {
        name: page.state.name ?? '',
        port: page.state.port ?? '404',
        query: page.state.query ?? '',
        on: page.state.on ?? true,
      },
      (patch) => page.setState(patch),
    ),
});
elbert.ui.page('blocks', { render: blocksPage });
elbert.ui.page('story', { render: storyPage });
elbert.ui.page('decor', { render: decorPage });
elbert.ui.page('header', { render: headerPage });

elbert.onActivate(async () => {
  await elbert.ui.setNavigation({
    destinations: [{ label: 'Gallery', icon: 'layout-grid', route: '/gallery' }],
    compact: {
      prefix: '/gallery',
      destinations: tabs()
        .slice(0, 5)
        .map(({ label, icon = 'square', route }) => ({ label, icon, route })),
    },
  });
  await elbert.ui.setRoutes([
    { path: '/gallery', page: 'cards', transition: 'fade' },
    ...['stats', 'tracks', 'forms', 'blocks', 'story', 'decor', 'header'].map((page) => ({
      path: `/gallery/${page}`,
      page,
      transition: 'fade' as const,
    })),
  ]);
});
