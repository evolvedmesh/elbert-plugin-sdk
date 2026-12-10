/**
 * The page in Elbert's own components, written in React: the same state, effects and hooks as the HTML
 * page, drawn by the components Elbert's pages use, so it looks like the rest of the app without a line
 * of CSS. One card holds HTML of its own, to show the two mix.
 */
import { useAsync, usePlayer } from '@evolvedmesh/elbert-react';
import {
  Button,
  Card,
  Column,
  ListTile,
  PageHeader,
  Row,
  ScrollPage,
  SectionHeading,
  Segmented,
  Slider,
  Switch,
  Text,
  TextField,
} from '@evolvedmesh/elbert-react/components';
import { useState } from 'react';
import { loadNotes, saveNotes } from './notes';

export function KitPage() {
  const player = usePlayer();
  const [saved, error] = useAsync(loadNotes, []);
  const [notes, setNotes] = useState<string[] | null>(null);
  const list = notes ?? saved ?? [];
  const [draft, setDraft] = useState('');
  const [view, setView] = useState('all');
  const [loud, setLoud] = useState(false);
  const [volume, setVolume] = useState(50);

  // A note is its own key, so the same text is kept once.
  const store = (next: string[]) => {
    const unique = [...new Set(next)];
    setNotes(unique);
    saveNotes(unique);
  };
  const shown = view === 'all' ? list : list.filter((n) => n.length > 20);

  return (
    <ScrollPage>
      <PageHeader
        title="React with Elbert's components"
        subtitle="React state and hooks, drawn by the same components as Elbert's own pages"
        actions={[
          {
            label: 'Write in a sheet',
            icon: 'square-pen',
            primary: true,
            onPress: async () => {
              const text = await elbert.ui.sheet<string>({ page: 'note' });
              if (text) store([...list, text]);
            },
          },
        ]}
      />
      <Column gap={16}>
        <Card tone="high" padding={16}>
          <Column gap={8}>
            <Text role="labelLarge" color="primary" upper>
              Now playing
            </Text>
            <Text role="titleLarge">{player.state?.current?.title ?? 'Nothing yet'}</Text>
            <Row gap={8}>
              <Button label="Previous" icon="skip-back" variant="tonal" onPress={() => player.previous()} />
              <Button
                label={player.playing ? 'Pause' : 'Play'}
                icon={player.playing ? 'pause' : 'play'}
                onPress={() => player.togglePlayPause()}
              />
              <Button label="Next" icon="skip-forward" variant="tonal" onPress={() => player.next()} />
            </Row>
          </Column>
        </Card>

        <SectionHeading title="Notes" caption={`${list.length} saved in the plugin's storage`} />
        <Row gap={8} align="center">
          <Column flex={1}>
            <TextField
              label="A note"
              value={draft}
              onChange={setDraft}
              onSubmit={(v) => {
                if (v.trim()) store([...list, v.trim()]);
                setDraft('');
              }}
            />
          </Column>
          <Button
            label="Add"
            icon="plus"
            disabled={!draft.trim()}
            onPress={() => {
              store([...list, draft.trim()]);
              setDraft('');
            }}
          />
        </Row>
        <Segmented
          value={view}
          onChange={setView}
          options={[
            { value: 'all', label: 'All' },
            { value: 'long', label: 'Long ones' },
          ]}
        />
        {error ? <Text color="error">Couldn't read the notes.</Text> : null}
        <Column>
          {shown.map((n) => (
            <ListTile
              key={n}
              title={n}
              icon="sticky-note"
              trailing={<Button label="Remove" variant="text" onPress={() => store(list.filter((x) => x !== n))} />}
            />
          ))}
        </Column>

        <SectionHeading title="Controls" />
        <Card padding={16}>
          <Column gap={12}>
            <Switch label="Loud mode" value={loud} onChange={setLoud} />
            <Slider label="Level" value={volume} min={0} max={100} onChange={(v) => setVolume(Math.round(v))} />
            {/* HTML inside Elbert's components, styled by app.css. */}
            <div className="meter" data-loud={loud}>
              <div className="meter-fill" style={{ width: `${volume}%` }} />
              <span>{loud ? `${volume} and loud` : volume}</span>
            </div>
          </Column>
        </Card>
      </Column>
    </ScrollPage>
  );
}
