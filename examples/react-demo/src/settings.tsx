/**
 * The plugin's section in Settings (`elbert.ui.setSettings`), in React: Elbert's tiles and switches, with
 * an HTML preview styled by app.css.
 */
import { useAsync } from '@evolvedmesh/elbert-react';
import { Card, Column, ListTile, SectionHeading, Segmented, Switch } from '@evolvedmesh/elbert-react/components';
import { useEffect, useState } from 'react';

interface Prefs {
  compact: boolean;
  accent: string;
}

const DEFAULTS: Prefs = { compact: false, accent: 'primary' };

export function SettingsPage() {
  const [loaded] = useAsync(async () => ({ ...DEFAULTS, ...((await elbert.storage.get<Prefs>('prefs')) ?? {}) }), []);
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  useEffect(() => {
    if (loaded) setPrefs(loaded);
  }, [loaded]);
  const change = (patch: Partial<Prefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    elbert.storage.set('prefs', next);
  };
  return (
    <Column gap={16}>
      <SectionHeading title="Look" caption="Saved in the plugin's storage" />
      <Card padding={0}>
        <ListTile
          title="Compact cards"
          subtitle="Less room around each note"
          icon="rows-3"
          onPress={() => change({ compact: !prefs.compact })}
          trailing={<Switch value={prefs.compact} onChange={(v) => change({ compact: v })} />}
        />
      </Card>
      <Segmented
        value={prefs.accent}
        onChange={(v) => change({ accent: v })}
        options={[
          { value: 'primary', label: 'Primary' },
          { value: 'tertiary', label: 'Tertiary' },
          { value: 'error', label: 'Loud' },
        ]}
      />
      <div className={`preview ${prefs.compact ? 'compact' : ''}`} data-accent={prefs.accent}>
        <strong>Preview</strong>
        <p>A note, as the cards will show it.</p>
      </div>
    </Column>
  );
}
