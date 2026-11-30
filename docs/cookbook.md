# Cookbook

Short, complete answers to "how do I...". Every code block here is compiled against the SDK by
`bun run check`, so the calls, the components and their props are real. The components are listed in
[components.md](components.md); theme recipes are in [themes.md](themes.md#recipes).

Each snippet goes in `src/index.tsx`, with the permissions it names in your manifest.

## Show a list from a web API

Needs `network`. Open the page at once and fill it in with `page.set`, so it appears immediately with
a loader instead of waiting on the request.

```tsx
import { ErrorView, Loader, MediaRowList, ScrollPage } from '@evolvedmesh/elbert-plugin-sdk';

interface Station {
  stationuuid: string;
  name: string;
  country: string;
  favicon: string;
}

interface Data {
  stations?: Station[];
  error?: string;
}

async function load(set: (patch: Data) => void) {
  try {
    const res = await elbert.http.request<Station[]>({
      url: 'https://de1.api.radio-browser.info/json/stations/topvote/30',
      responseType: 'json',
      timeoutMs: 15000,
    });
    if (res.status !== 200 || !res.body) throw new Error(`HTTP ${res.status}`);
    set({ stations: res.body, error: undefined });
  } catch (e) {
    set({ error: String(e) });
  }
}

elbert.ui.page<Data>('stations', {
  open(page) {
    // Not awaited: the page shows while this runs. Check `closed` before updating.
    void load((patch) => {
      if (!page.closed) page.set(patch);
    });
  },
  render(page) {
    const { stations, error } = page.data;
    if (error) return <ErrorView message={error} />;
    if (!stations) return <Loader />;
    return (
      <ScrollPage onRefresh={() => load((patch) => page.set(patch))}>
        <MediaRowList
          items={stations.map((s) => ({ id: s.stationuuid, title: s.name, subtitle: s.country, coverUrl: s.favicon }))}
          onOpen={(index) => elbert.ui.toast(stations[index]?.name ?? '')}
        />
      </ScrollPage>
    );
  },
});
```

## Play something when a row is tapped

Needs `player`. A stream's `id` must be stable and unique, so prefix it with something of your own.

```tsx
import { ScrollPage, TrackList } from '@evolvedmesh/elbert-plugin-sdk';

const stations = [{ id: 'one', name: 'Example FM', url: 'https://example.com/stream.mp3' }];

elbert.ui.page('radio', {
  render: () => (
    <ScrollPage>
      <TrackList
        items={stations.map((s) => ({ id: `example:${s.id}`, title: s.name, artist: 'Live radio' }))}
        onPlay={(index) =>
          elbert.player.play(
            stations.map((s) => ({ id: `example:${s.id}`, url: s.url, title: s.name, artist: 'Live radio' })),
            { startIndex: index },
          )
        }
      />
    </ScrollPage>
  ),
});
```

To play a file the user already owns instead, pass `{ libraryId }`; `elbert.library.match(songs)`
finds the library track for a song you know by ISRC or title. Pass that id in the row's `matchIds` so
the now-playing marker follows the local copy.

## Remember something

`storage` is private to the plugin, needs no permission, and survives updates. Values must be JSON.

```ts
interface Prefs {
  country: string;
  favourites: string[];
}

const DEFAULTS: Prefs = { country: 'DE', favourites: [] };

async function prefs(): Promise<Prefs> {
  return { ...DEFAULTS, ...((await elbert.storage.get<Prefs>('prefs')) ?? {}) };
}

async function toggleFavourite(id: string) {
  const p = await prefs();
  const favourites = p.favourites.includes(id) ? p.favourites.filter((f) => f !== id) : [...p.favourites, id];
  await elbert.storage.set('prefs', { ...p, favourites });
}
```

Credentials go in `elbert.secrets` instead, never in `storage` or a log line.

## Add an action to song menus

Shows in the ⋯ menu of a song row. Leave `when` out to offer it on every track, or limit it to tracks
your plugin owns with an id prefix.

```ts
elbert.onActivate(async () => {
  await elbert.ui.setTrackActions([
    {
      id: 'copy-title',
      label: 'Show title',
      icon: 'info',
      run: (track) => `${track.artist} - ${track.title}`, // a returned string is shown as a snackbar
    },
  ]);
});
```

## Ask the user something

```ts
async function rename(current: string): Promise<string | null> {
  const name = await elbert.ui.prompt({ title: 'Rename', hint: 'New name', initial: current });
  if (name === null) return null; // cancelled
  if (name === current) return null;
  const ok = await elbert.ui.confirm({ title: `Rename to "${name}"?`, destructive: false });
  return ok ? name : null;
}
```

## React to what is playing

Needs `player`. Subscribe only while you need it; `player.onTick` fires every second.

```ts
elbert.onActivate(() => {
  const off = elbert.player.onChange(async (e) => {
    if (e.currentId?.startsWith('example:')) await elbert.ui.setBadge('/example', e.queue.length);
  });
  elbert.onDeactivate(() => off());
});
```

## Open one page from another

Give the detail route a `:param`, then `navigate` to it. The detail controller reads
`page.params`.

```tsx
import { ListTile, ScrollPage, StickyHeader } from '@evolvedmesh/elbert-plugin-sdk';

elbert.ui.page('list', {
  render: () => (
    <ScrollPage>
      <ListTile title="Item 1" onPress={() => elbert.ui.navigate('/example/items/1')} />
    </ScrollPage>
  ),
});

elbert.ui.page('detail', {
  render: (page) => (
    <ScrollPage>
      <StickyHeader title={`Item ${page.params.id}`} />
    </ScrollPage>
  ),
});

elbert.onActivate(async () => {
  await elbert.ui.setRoutes([
    { path: '/example', page: 'list', transition: 'fade' },
    { path: '/example/items/:id', page: 'detail', transition: 'slide' },
  ]);
});
```

## Give the plugin its own settings page

Inputs are controlled: keep their value in the page's state and update it when they change.

```tsx
import { ScrollPage, SettingsHeader, TextField } from '@evolvedmesh/elbert-plugin-sdk';

elbert.ui.page<Record<string, never>, { country?: string }>('settings', {
  async open(page) {
    page.setState({ country: (await elbert.storage.get<string>('country')) ?? 'DE' });
  },
  render: (page) => (
    <ScrollPage>
      <SettingsHeader icon="radio" title="Example" description="Where to look for stations." />
      <TextField
        label="Country"
        value={page.state.country ?? ''}
        maxLength={2}
        onChange={async (country) => {
          page.setState({ country });
          await elbert.storage.set('country', country);
        }}
      />
    </ScrollPage>
  ),
});

elbert.onActivate(async () => {
  await elbert.ui.setSettings({ title: 'Example', subtitle: 'Country', icon: 'settings', page: 'settings' });
});
```

## Show a chart of what was played

Needs `history`. `history.stats` returns Elbert's own summary of a period; the statistics components
draw it.

```tsx
import { BarChart, Loader, RankList, ScrollPage, StatHero } from '@evolvedmesh/elbert-plugin-sdk';
import type { HistoryStats } from '@evolvedmesh/elbert-plugin-sdk';

elbert.ui.page<{ stats?: HistoryStats | null }>('year', {
  async open() {
    return { stats: (await elbert.history.stats?.({ period: 'year-2026' })) ?? null };
  },
  render(page) {
    const { stats } = page.data;
    if (!stats) return <Loader />;
    return (
      <ScrollPage>
        <StatHero caption="TIME LISTENED" value={Math.round(stats.listenedMs / 60000)} unit="minutes" />
        <BarChart bars={stats.buckets.map((b, i) => ({ id: String(i), label: b.label, value: b.listenedMs }))} />
        <RankList
          items={stats.topArtists.map((a) => ({ id: a.name, title: a.name, caption: `${a.plays} plays` }))}
          collapsed={5}
        />
      </ScrollPage>
    );
  },
});
```

## Do work in the background without freezing

One call into your plugin may run about ten seconds. Break long work into awaited steps; each `await`
on a host call gives the engine back.

```ts
async function importAll(ids: string[], onProgress: (done: number) => void) {
  let done = 0;
  for (const id of ids) {
    await elbert.http.request({ url: `https://example.com/items/${id}`, responseType: 'none' });
    onProgress(++done);
  }
}
```
