// The TV player of the Nebula theme, drawn by its script: a big cover beside the lyrics, a spectrum
// under it, and the transport. Bindings fill in what is playing, so the page is drawn once.
import {
  action,
  Box,
  bind,
  bindAs,
  Column,
  choose,
  fmt,
  Icon,
  PlayerButton,
  PlayerCover,
  PlayerLyrics,
  Pressable,
  Row,
  Scrub,
  Text,
  Visualizer,
} from '@evolvedmesh/elbert-plugin-sdk';

elbert.ui.page('player', {
  render: () => (
    <Column padding={[48, 72, 40, 72]} gap={24} flex={1}>
      <Row gap={56} flex={1} align="center">
        <Column gap={16} align="center">
          <PlayerCover size={360} radius={32} shadow />
          <Visualizer kind="bars" bands={12} height={48} gap={8} radius={4} peakColor="onSurface" />
        </Column>
        <Box flex={1} height="fill">
          <PlayerLyrics
            header={false}
            align="left"
            size={34}
            spacing={88}
            anchor={0.35}
            emptyText="No words for this one."
          />
        </Box>
      </Row>
      <Column gap={4}>
        <Text role="headlineMedium" weight={700} maxLines={1}>
          {bind('track.title', 'Nothing playing')}
        </Text>
        <Text role="titleLarge" color="onSurfaceVariant" maxLines={1}>
          {fmt('{track.artist} · {track.album}')}
        </Text>
      </Column>
      {/* A seek bar of the theme's own: a Scrub drawn by its children, the fill bound to the progress. */}
      <Row gap={16} align="center">
        <Text role="labelLarge" color="onSurfaceVariant">
          {bind('player.position')}
        </Text>
        <Scrub action="seek" flex={1} height={32} justify="center" radius={16}>
          <Box height={8} radius={4} background="#2EFFFFFF">
            <Box widthFraction={bind<number>('player.progress')} height={8} radius={4} background="primary" />
          </Box>
        </Scrub>
        <Text role="labelLarge" color="onSurfaceVariant">
          {bind('player.duration')}
        </Text>
      </Row>
      <Row gap={24} justify="center" align="center">
        <PlayerButton action="shuffle" variant="standard" />
        <PlayerButton action="previous" variant="tonal" size={64} />
        <Pressable
          label={choose('player.playing', 'Pause', 'Play')}
          onPress={action('playPause')}
          width={88}
          height={88}
          radius={44}
          align="center"
          justify="center"
          background="primary"
        >
          <Icon
            name={bindAs('player.playing', { map: { true: 'pause', false: 'play' } })}
            size={40}
            color="onPrimary"
          />
        </Pressable>
        <PlayerButton action="next" variant="tonal" size={64} />
        <PlayerButton action="repeat" variant="standard" />
      </Row>
    </Column>
  ),
});
