// Radio Browser — a sample Elbert plugin.
//
// It shows the whole shape of a plugin in one file: a section of the app with
// its own navigation (and phone dock), pages drawn with Elbert's components,
// live streams played through Elbert's player, a settings page, a track-menu
// action, and state kept in plugin storage. Read it alongside
// docs/getting-started.md.
//
// The directory is https://www.radio-browser.info — free, community-run, no
// key. Be a good citizen: identify yourself and cache what you can.

import {
  Button,
  CardGrid,
  type CardItem,
  Column,
  EmptyState,
  IconButton,
  ListTile,
  Loader,
  type Page,
  PageHeader,
  Row,
  ScrollPage,
  Segmented,
  StickyHeader,
  type StreamTrack,
  Switch,
  Text,
  TextField,
} from '@evolvedmesh/elbert-plugin-sdk';

const API = 'https://de1.api.radio-browser.info/json';
const ID_PREFIX = 'radio:';
const SECTION = '/radio';

interface Station {
  stationuuid: string;
  name: string;
  url_resolved: string;
  favicon: string;
  tags: string;
  country: string;
  countrycode: string;
  codec: string;
  bitrate: number;
  votes: number;
  homepage: string;
}

interface Settings {
  country: string;
  minBitrate: number;
}

// ---- Data -------------------------------------------------------------------

async function api<T>(path: string): Promise<T> {
  const res = await elbert.http.request<T>({
    url: `${API}${path}`,
    headers: { 'User-Agent': `Elbert/${elbert.plugin.name} ${elbert.plugin.version}` },
    responseType: 'json',
    timeoutMs: 15000,
  });
  if (res.status !== 200 || res.body == null) {
    throw new elbert.ElbertError('network', `Radio Browser answered ${res.status}.`);
  }
  return res.body;
}

async function settings(): Promise<Settings> {
  return {
    country: (await elbert.storage.get<string>('country')) ?? '',
    minBitrate: (await elbert.storage.get<number>('minBitrate')) ?? 0,
  };
}

async function topStations(): Promise<Station[]> {
  const s = await settings();
  const q = s.country
    ? `/stations/search?countrycode=${encodeURIComponent(s.country)}&order=votes&reverse=true&limit=40&hidebroken=true`
    : '/stations/topvote/40';
  return (await api<Station[]>(q)).filter((st) => st.bitrate >= s.minBitrate);
}

async function search(query: string): Promise<Station[]> {
  return api<Station[]>(`/stations/search?name=${encodeURIComponent(query)}&order=votes&reverse=true&limit=40&hidebroken=true`);
}

async function favourites(): Promise<Station[]> {
  return (await elbert.storage.get<Station[]>('favourites')) ?? [];
}

async function setFavourite(station: Station, on: boolean): Promise<void> {
  const list = (await favourites()).filter((s) => s.stationuuid !== station.stationuuid);
  if (on) list.unshift(station);
  await elbert.storage.set('favourites', list);
}

const title = (st: Station) => st.name.trim() || 'Unnamed station';

const subtitle = (st: Station) => [st.country, st.bitrate ? `${st.bitrate} kbps` : '', st.codec].filter(Boolean).join(' · ');

/** What a station is as a tile in a grid. */
function card(st: Station): CardItem {
  return { id: st.stationuuid, title: title(st), subtitle: subtitle(st), coverUrl: st.favicon || undefined };
}

function track(st: Station): StreamTrack {
  return {
    id: `${ID_PREFIX}${st.stationuuid}`,
    url: st.url_resolved,
    title: st.name.trim(),
    artist: st.tags.split(',').filter(Boolean).slice(0, 3).join(', ') || st.country,
    album: 'Radio Browser',
    coverUrl: st.favicon || undefined,
    providerName: 'Radio Browser',
    artistRoute: `${SECTION}/stations/${encodeURIComponent(st.stationuuid)}`,
  };
}

/** Plays [stations] from [index]: a "queue" of stations, so next/previous zap. */
async function play(stations: Station[], index: number) {
  await elbert.player.play(stations.map(track), { startIndex: index });
}

const openStation = (st: Station) => elbert.ui.navigate(`${SECTION}/stations/${encodeURIComponent(st.stationuuid)}`);

// ---- Chrome shared by the section's pages -------------------------------------

const tabs = [
  { value: SECTION, label: 'Top', icon: 'trophy' },
  { value: `${SECTION}/search`, label: 'Search', icon: 'search' },
  { value: `${SECTION}/favourites`, label: 'Favourites', icon: 'heart' },
];

/** The section's header: a title and the tabs, switching between the section's pages. */
function SectionHeader(props: { title: string; current: string }) {
  return (
    <Column gap={12}>
      <PageHeader title={props.title} />
      <Segmented options={tabs} value={props.current} onChange={(route) => elbert.ui.navigate(route, { mode: 'go' })} />
    </Column>
  );
}

// ---- List pages: top, search, favourites -------------------------------------------

/** What a list page keeps in `page.state`, so a development reload can reopen it as it was. */
type ListState = {
  status: 'loading' | 'error' | 'empty' | 'ready';
  stations: Station[];
  error?: string;
  query?: string;
};
type ListPage = Page<Record<string, never>, ListState>;

async function loadInto(page: ListPage, load: () => Promise<Station[]>) {
  page.setState({ status: 'loading' });
  try {
    const stations = await load();
    page.setState({ stations, status: stations.length ? 'ready' : 'empty', error: undefined });
  } catch (e) {
    page.setState({ status: 'error', error: e instanceof Error ? e.message : String(e) });
  }
}

/** The part of a list page under its header: a spinner, an error, an empty message, or the grid. */
function Stations(props: { page: ListPage; empty: { icon: string; title: string; message?: string }; onRefresh?: () => unknown }) {
  const { status, stations, error } = props.page.state;
  switch (status) {
    case 'loading':
      return <Loader />;
    case 'error':
      return <EmptyState icon="wifi-off" title="Couldn't reach Radio Browser" message={error} actionLabel="Try again" onAction={props.onRefresh} />;
    case 'empty':
      return <EmptyState {...props.empty} />;
    default:
      return <CardGrid items={stations.map(card)} onOpen={(i) => openStation(stations[i] as Station)} onPlay={(i) => play(stations, i)} />;
  }
}

elbert.ui.page<Record<string, never>, ListState>('top', {
  open(page) {
    // After a development reload `page.state` comes back as it was, so the page
    // can show what it had instead of fetching again.
    if (page.restored && page.state.stations?.length) return;
    page.setState({ stations: [], status: 'loading' });
    void loadInto(page, topStations);
  },
  render(page) {
    return (
      <ScrollPage onRefresh={() => loadInto(page, topStations)}>
        <SectionHeader title="Top stations" current={SECTION} />
        <Stations page={page} empty={{ icon: 'radio', title: 'No stations match your settings.' }} onRefresh={() => loadInto(page, topStations)} />
      </ScrollPage>
    );
  },
});

/** Each search page's pending debounce, by page id. */
const searches = new Map<string, number>();

elbert.ui.page<Record<string, never>, ListState>('search', {
  open(page) {
    if (page.restored) return;
    page.setState({ stations: [], status: 'empty', query: '' });
  },
  render(page) {
    const query = page.state.query ?? '';
    const hint =
      query.trim().length >= 2
        ? { icon: 'search', title: `Nothing found for "${query.trim()}".` }
        : { icon: 'search', title: 'Search over 50,000 stations by name.' };
    const onChange = (value: string) => {
      page.setState({ query: value });
      clearTimeout(searches.get(page.id));
      const q = value.trim();
      if (q.length < 2) {
        page.setState({ stations: [], status: 'empty' });
        return;
      }
      searches.set(
        page.id,
        setTimeout(() => void loadInto(page, () => search(q)), 300),
      );
    };
    return (
      <ScrollPage>
        <SectionHeader title="Search" current={`${SECTION}/search`} />
        <TextField value={query} placeholder="Search stations…" icon="search" onChange={onChange} autofocus />
        <Stations page={page} empty={hint} onRefresh={() => loadInto(page, () => search(query.trim()))} />
      </ScrollPage>
    );
  },
  close(page) {
    clearTimeout(searches.get(page.id));
    searches.delete(page.id);
  },
});

elbert.ui.page<Record<string, never>, ListState>('favourites', {
  async open(page) {
    const stations = await favourites();
    page.setState({ stations, status: stations.length ? 'ready' : 'empty' });
  },
  render(page) {
    const { stations, status } = page.state;
    const remove = async (station: Station) => {
      await setFavourite(station, false);
      const left = await favourites();
      page.setState({ stations: left, status: left.length ? 'ready' : 'empty' });
    };
    return (
      <ScrollPage>
        <SectionHeader title="Favourites" current={`${SECTION}/favourites`} />
        {status === 'empty' ? (
          <EmptyState icon="heart" title="No favourites yet" message="Open a station and tap Favourite, or use a playing station's ⋯ menu." />
        ) : (
          <Column gap={8}>
            {stations.map((st, i) => (
              <ListTile
                key={st.stationuuid}
                title={title(st)}
                subtitle={subtitle(st)}
                image={st.favicon || undefined}
                icon="radio"
                onPress={() => play(stations, i)}
                trailing={<IconButton icon="x" label="Remove" onPress={() => remove(st)} />}
              />
            ))}
          </Column>
        )}
      </ScrollPage>
    );
  },
});

// ---- A station -----------------------------------------------------------------------

type StationState = { station?: Station; favourite: boolean };
type StationPage = Page<Record<string, never>, StationState>;

elbert.ui.page<Record<string, never>, StationState>('station', {
  async open(page: StationPage) {
    const id = page.params.id as string;
    const found = page.restored && page.state.station ? page.state.station : (await api<Station[]>(`/stations/byuuid/${encodeURIComponent(id)}`))[0];
    if (!found) throw new elbert.ElbertError('not_found', 'That station is no longer listed.');
    page.setState({ station: found, favourite: (await favourites()).some((s) => s.stationuuid === id) });
  },
  render(page) {
    const st = page.state.station;
    if (!st) return <Loader />;
    const { favourite } = page.state;
    const toggle = async () => {
      page.setState({ favourite: !favourite });
      await setFavourite(st, !favourite);
      await elbert.ui.toast(!favourite ? 'Added to favourites' : 'Removed from favourites');
    };
    const quality = st.bitrate ? `${st.bitrate} kbps ${st.codec}` : st.codec || '—';
    return (
      <ScrollPage>
        <StickyHeader
          title={title(st)}
          subtitle={st.tags.split(',').filter(Boolean).slice(0, 4).join(' · ')}
          coverUrl={st.favicon || undefined}
          summary={`${st.country || 'Worldwide'} · ${quality}`}
          onSummary={() =>
            elbert.ui.details({
              title: title(st),
              facts: [
                { label: 'Country', value: st.country || '—' },
                { label: 'Quality', value: quality },
                { label: 'Votes', value: `${st.votes}` },
              ],
              sourceUrl: st.homepage || undefined,
            })
          }
          onPlay={() => play([st], 0)}
        />
        <Row gap={8}>
          <Button label={favourite ? 'Favourite' : 'Add to favourites'} icon={favourite ? 'heart-off' : 'heart'} variant="tonal" onPress={toggle} />
          {st.homepage ? <Button label="Website" icon="external-link" variant="text" onPress={() => elbert.ui.openUrl(st.homepage)} /> : null}
        </Row>
      </ScrollPage>
    );
  },
});

// ---- Settings (Settings → Radio Browser) -----------------------------------------------

type SettingsState = { country: string; highQuality: boolean };

elbert.ui.page<Record<string, never>, SettingsState>('settings', {
  async open(page) {
    const s = await settings();
    page.setState({ country: s.country, highQuality: s.minBitrate >= 128 });
  },
  render(page) {
    const { country = '', highQuality = false } = page.state;
    return (
      <Column gap={16}>
        <Text role="bodyMedium" color="onSurfaceVariant">
          Stations come from radio-browser.info, a free directory run by its community.
        </Text>
        <TextField
          value={country}
          placeholder="Country: a two-letter code, e.g. DE — empty for worldwide"
          icon="globe"
          onChange={async (value) => {
            const code = value.trim().toUpperCase().slice(0, 2);
            page.setState({ country: value });
            await elbert.storage.set('country', code);
          }}
        />
        <Switch
          value={highQuality}
          label="High-quality streams only (hides stations under 128 kbps from Top)"
          onChange={async (on) => {
            page.setState({ highQuality: on });
            await elbert.storage.set('minBitrate', on ? 128 : 0);
          }}
        />
      </Column>
    );
  },
});

// ---- Wiring -------------------------------------------------------------------------

elbert.onActivate(async () => {
  await elbert.ui.setNavigation({
    destinations: [{ label: 'Radio', icon: 'radio', route: SECTION }],
    // On a phone the dock becomes the section's while you're in it.
    compact: {
      prefix: SECTION,
      destinations: [
        ...tabs.map((t) => ({ label: t.label, icon: t.icon, route: t.value })),
        { label: 'Settings', icon: 'settings', route: `${SECTION}/settings` },
      ],
    },
  });

  await elbert.ui.setRoutes([
    { path: SECTION, page: 'top' },
    { path: `${SECTION}/search`, page: 'search' },
    { path: `${SECTION}/favourites`, page: 'favourites' },
    { path: `${SECTION}/stations/:id`, page: 'station', transition: 'slide' },
    // Elbert's own Settings, mounted inside the section for the phone dock.
    { path: `${SECTION}/settings`, host: 'settings' },
    { path: `${SECTION}/settings/:section`, host: 'settingsSection', transition: 'slide' },
  ]);

  await elbert.ui.setSettings({
    title: 'Radio Browser',
    subtitle: 'Country and stream quality',
    icon: 'radio',
    page: 'settings',
  });

  await elbert.ui.setTrackActions([
    {
      id: 'favourite',
      label: 'Add station to favourites',
      icon: 'heart',
      when: { idPrefix: [ID_PREFIX] },
      async run(t) {
        const uuid = t.id.slice(ID_PREFIX.length);
        const found = (await api<Station[]>(`/stations/byuuid/${encodeURIComponent(uuid)}`))[0];
        if (!found) return 'That station is no longer listed.';
        await setFavourite(found, true);
        return `Added "${found.name.trim()}" to favourites.`;
      },
    },
  ]);

  console.log('Radio Browser ready');
});
