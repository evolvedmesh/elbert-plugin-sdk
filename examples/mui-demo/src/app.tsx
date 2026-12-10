import { usePlayer } from '@evolvedmesh/elbert-react';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import SkipNextIcon from '@mui/icons-material/SkipNext';
import SkipPreviousIcon from '@mui/icons-material/SkipPrevious';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Autocomplete,
  Avatar,
  Badge,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  CssBaseline,
  createTheme,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  LinearProgress,
  List,
  ListItemAvatar,
  ListItemButton,
  ListItemText,
  Menu,
  MenuItem,
  Radio,
  RadioGroup,
  Rating,
  Select,
  Slider,
  Snackbar,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  ThemeProvider,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useMemo, useState } from 'react';

const GENRES = ['Ambient', 'Blues', 'Classical', 'Electronic', 'Folk', 'Hip-hop', 'Jazz', 'Pop', 'Rock', 'Soul'];

function time(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function MuiPage() {
  const dark = useMediaQuery('(prefers-color-scheme: dark)');
  const theme = useMemo(
    () => createTheme({ palette: { mode: dark ? 'dark' : 'light', primary: { main: '#7c4dff' } } }),
    [dark],
  );
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box sx={{ p: 3, maxWidth: 960, mx: 'auto' }}>
        <Typography variant="h4" gutterBottom>
          Material UI
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ mb: 3 }}>
          MUI's own components, as they are, on Elbert.
        </Typography>
        <Stack spacing={3}>
          <NowPlaying />
          <Controls />
          <Fields />
          <Overlays />
          <More />
        </Stack>
      </Box>
    </ThemeProvider>
  );
}

function NowPlaying() {
  const player = usePlayer();
  const track = player.state?.current;
  const duration = player.state?.durationMs || track?.durationMs || 0;
  const [dragging, setDragging] = useState<number | null>(null);
  return (
    <Card>
      <CardContent>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
          <Avatar variant="rounded" sx={{ width: 64, height: 64, bgcolor: 'primary.main' }}>
            {(track?.title ?? '♪').slice(0, 1)}
          </Avatar>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="h6" noWrap>
              {track?.title ?? 'Nothing playing'}
            </Typography>
            <Typography variant="body2" color="text.secondary" noWrap>
              {track ? `${track.artist} — ${track.album}` : 'Play something from your library'}
            </Typography>
          </Box>
          <Tooltip title="Previous">
            <IconButton aria-label="Previous" onClick={() => player.previous()}>
              <SkipPreviousIcon />
            </IconButton>
          </Tooltip>
          <IconButton
            aria-label={player.playing ? 'Pause' : 'Play'}
            color="primary"
            size="large"
            onClick={() => player.togglePlayPause()}
          >
            {player.playing ? <PauseIcon fontSize="large" /> : <PlayArrowIcon fontSize="large" />}
          </IconButton>
          <Tooltip title="Next">
            <IconButton aria-label="Next" onClick={() => player.next()}>
              <SkipNextIcon />
            </IconButton>
          </Tooltip>
        </Stack>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center', mt: 1 }}>
          <Typography variant="caption">{time(dragging ?? player.positionMs)}</Typography>
          <Slider
            aria-label="Position"
            size="small"
            min={0}
            max={Math.max(1, duration)}
            value={dragging ?? player.positionMs}
            disabled={!duration}
            onChange={(_, v) => setDragging(v as number)}
            onChangeCommitted={(_, v) => {
              setDragging(null);
              player.seek(v as number);
            }}
          />
          <Typography variant="caption">{time(duration)}</Typography>
        </Stack>
        <LinearProgress
          variant="determinate"
          value={duration ? (100 * player.positionMs) / duration : 0}
          sx={{ mt: 1, borderRadius: 1 }}
        />
      </CardContent>
    </Card>
  );
}

function Controls() {
  const [on, setOn] = useState(true);
  const [checked, setChecked] = useState(false);
  const [radio, setRadio] = useState('album');
  const [volume, setVolume] = useState(60);
  const [align, setAlign] = useState<string | null>('left');
  const [rating, setRating] = useState<number | null>(3);
  const [count, setCount] = useState(0);
  return (
    <Card>
      <CardContent>
        <Typography variant="h6" gutterBottom>
          Controls
        </Typography>
        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', mb: 2 }}>
          <Button variant="contained" onClick={() => setCount((c) => c + 1)}>
            Contained {count}
          </Button>
          <Button variant="outlined" onClick={() => setCount(0)}>
            Reset
          </Button>
          <Button variant="text">Text</Button>
          <Button variant="contained" disabled>
            Disabled
          </Button>
          <Badge badgeContent={count} color="secondary">
            <Chip label="Badge" />
          </Badge>
        </Stack>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <FormControlLabel
            control={<Switch checked={on} onChange={(e) => setOn(e.target.checked)} />}
            label="Switch"
          />
          <FormControlLabel
            control={<Checkbox checked={checked} onChange={(e) => setChecked(e.target.checked)} />}
            label="Checkbox"
          />
          <RadioGroup row value={radio} onChange={(e) => setRadio(e.target.value)}>
            <FormControlLabel value="album" control={<Radio />} label="Album" />
            <FormControlLabel value="track" control={<Radio />} label="Track" />
          </RadioGroup>
        </Stack>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center', mt: 2 }}>
          <Typography>Volume</Typography>
          <Slider
            value={volume}
            onChange={(_, v) => setVolume(v as number)}
            valueLabelDisplay="auto"
            sx={{ maxWidth: 240 }}
          />
          <ToggleButtonGroup exclusive size="small" value={align} onChange={(_, v) => setAlign(v)}>
            <ToggleButton value="left">Left</ToggleButton>
            <ToggleButton value="center">Center</ToggleButton>
            <ToggleButton value="right">Right</ToggleButton>
          </ToggleButtonGroup>
          <Rating value={rating} onChange={(_, v) => setRating(v)} />
        </Stack>
        <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
          {['Rock', 'Jazz', 'Folk'].map((g) => (
            <Chip key={g} label={g} onClick={() => {}} onDelete={() => {}} />
          ))}
        </Stack>
      </CardContent>
    </Card>
  );
}

function Fields() {
  const [name, setName] = useState('');
  const [genre, setGenre] = useState('Jazz');
  const [tags, setTags] = useState<string | null>(null);
  return (
    <Card>
      <CardContent>
        <Typography variant="h6" gutterBottom>
          Fields
        </Typography>
        <Stack direction="row" spacing={2} sx={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <TextField
            label="Playlist name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            helperText={name ? `${name.length} characters` : 'Give it a name'}
          />
          <TextField label="Filled" variant="filled" />
          <FormControl sx={{ minWidth: 160 }}>
            <InputLabel id="genre-label">Genre</InputLabel>
            <Select labelId="genre-label" label="Genre" value={genre} onChange={(e) => setGenre(e.target.value)}>
              {GENRES.map((g) => (
                <MenuItem key={g} value={g}>
                  {g}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <Autocomplete
            sx={{ width: 220 }}
            options={GENRES}
            value={tags}
            onChange={(_, v) => setTags(v)}
            renderInput={(params) => <TextField {...params} label="Autocomplete" />}
          />
        </Stack>
      </CardContent>
    </Card>
  );
}

function Overlays() {
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [dialog, setDialog] = useState(false);
  const [snack, setSnack] = useState<string | null>(null);
  const [tab, setTab] = useState(0);
  return (
    <Card>
      <CardContent>
        <Typography variant="h6" gutterBottom>
          Menus, dialogs and tabs
        </Typography>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 2 }}>
          <IconButton aria-label="More" onClick={(e) => setMenu(e.currentTarget)}>
            <MoreVertIcon />
          </IconButton>
          <Menu anchorEl={menu} open={!!menu} onClose={() => setMenu(null)}>
            {['Play next', 'Add to queue', 'Go to album'].map((item) => (
              <MenuItem
                key={item}
                onClick={() => {
                  setMenu(null);
                  setSnack(item);
                }}
              >
                {item}
              </MenuItem>
            ))}
          </Menu>
          <Button variant="outlined" onClick={() => setDialog(true)}>
            Open dialog
          </Button>
          <Button onClick={() => setSnack('Hello from MUI')}>Snackbar</Button>
          <CircularProgress size={28} />
        </Stack>
        <Tabs value={tab} onChange={(_, v) => setTab(v)}>
          <Tab label="Songs" />
          <Tab label="Albums" />
          <Tab label="Artists" />
        </Tabs>
        <Box sx={{ p: 2 }}>
          <Typography>{['Every song you have.', 'Albums, newest first.', 'Artists A to Z.'][tab]}</Typography>
        </Box>
        <Dialog open={dialog} onClose={() => setDialog(false)}>
          <DialogTitle>Clear the queue?</DialogTitle>
          <DialogContent>
            <DialogContentText>
              This is MUI's Dialog: a portal, a backdrop, a focus trap and Escape to close.
            </DialogContentText>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDialog(false)}>Cancel</Button>
            <Button
              variant="contained"
              onClick={() => {
                setDialog(false);
                setSnack('Cleared');
              }}
            >
              Clear
            </Button>
          </DialogActions>
        </Dialog>
        <Snackbar open={!!snack} autoHideDuration={2500} onClose={() => setSnack(null)} message={snack ?? ''} />
      </CardContent>
    </Card>
  );
}

function More() {
  const [selected, setSelected] = useState(0);
  return (
    <Card>
      <CardContent>
        <Alert severity="info" sx={{ mb: 2 }}>
          Alerts, lists and accordions too.
        </Alert>
        <List>
          {['Kind of Blue', 'Blue Train', 'Moanin’'].map((album, i) => (
            <ListItemButton key={album} selected={selected === i} onClick={() => setSelected(i)}>
              <ListItemAvatar>
                <Avatar>{album[0]}</Avatar>
              </ListItemAvatar>
              <ListItemText primary={album} secondary={`Album ${i + 1}`} />
            </ListItemButton>
          ))}
        </List>
        <Accordion>
          <AccordionSummary>About this page</AccordionSummary>
          <AccordionDetails>
            <Typography>
              React renders into a document in the plugin; Elbert lays it out with its CSS engine and sends the pointer,
              keys and layout back.
            </Typography>
          </AccordionDetails>
        </Accordion>
      </CardContent>
    </Card>
  );
}
