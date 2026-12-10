/**
 * The page in HTML and CSS: its own controls for the player, a form, a grid of cards and a few
 * animations. The `<div>`s, `<button>`s and `<input>`s are drawn by Elbert from the styles in app.css,
 * card.module.css and the `<style>` below; Elbert's own components (`@evolvedmesh/elbert-react/components`) mix in
 * where they help.
 */
import { usePage, usePlayer } from '@evolvedmesh/elbert-react';
import { Button as ElbertButton } from '@evolvedmesh/elbert-react/components';
import { useMemo, useState } from 'react';
import './app.css';
import card from './card.module.css';

const time = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function Icon({ d, label }: { d: string; label: string }) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-label={label}>
      <path d={d} />
    </svg>
  );
}

const PLAY = 'M8 5v14l11-7z';
const PAUSE = 'M6 5h4v14H6zM14 5h4v14h-4z';
const PREV = 'M6 6h2v12H6zM9.5 12 18 18V6z';
const NEXT = 'M16 6h2v12h-2zM6 18l8.5-6L6 6z';

function NowPlaying() {
  const player = usePlayer();
  const track = player.state?.current;
  const duration = player.state?.durationMs || track?.durationMs || 0;
  const progress = duration > 0 ? Math.min(1, player.positionMs / duration) : 0;
  return (
    <section className="now-playing">
      <div className="art" data-playing={player.playing}>
        <div className="disc" />
      </div>
      <div className="meta">
        <span className="eyebrow">Now playing</span>
        <h2 title={track?.title}>{track?.title ?? 'Nothing yet'}</h2>
        <p className="muted">{track ? `${track.artist} · ${track.album}` : 'Play something from your library.'}</p>
        <div
          className="track"
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            if (duration > 0 && box.width > 0) player.seek(((e.clientX - box.left) / box.width) * duration);
          }}
        >
          <div className="fill" style={{ width: `${progress * 100}%` }} />
        </div>
        <div className="times">
          <span>{time(player.positionMs)}</span>
          <span>{time(duration)}</span>
        </div>
        <div className="controls">
          <button type="button" className="round" onClick={() => player.previous()} title="Previous">
            <Icon d={PREV} label="Previous" />
          </button>
          <button type="button" className="round primary" onClick={() => player.togglePlayPause()}>
            <Icon d={player.playing ? PAUSE : PLAY} label={player.playing ? 'Pause' : 'Play'} />
          </button>
          <button type="button" className="round" onClick={() => player.next()} title="Next">
            <Icon d={NEXT} label="Next" />
          </button>
        </div>
      </div>
    </section>
  );
}

interface Note {
  id: number;
  text: string;
  mood: string;
  pinned: boolean;
}

function Notes() {
  const [notes, setNotes] = useState<Note[]>([
    { id: 1, text: 'Write a page in React', mood: 'happy', pinned: true },
    { id: 2, text: 'Style it with CSS', mood: 'calm', pinned: false },
  ]);
  const [text, setText] = useState('');
  const [mood, setMood] = useState('calm');
  const [pinned, setPinned] = useState(false);
  const [size, setSize] = useState(160);
  const sorted = useMemo(() => [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned)), [notes]);
  return (
    <section>
      <h3>Notes</h3>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          setNotes((n) => [...n, { id: Date.now(), text: text.trim(), mood, pinned }]);
          setText('');
        }}
      >
        <input placeholder="Something to remember" value={text} onChange={(e) => setText(e.target.value)} />
        <select value={mood} onChange={(e) => setMood(e.target.value)}>
          <option value="calm">Calm</option>
          <option value="happy">Happy</option>
          <option value="loud">Loud</option>
        </select>
        <label className="check">
          <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
          Pin
        </label>
        <button type="submit" className="pill" disabled={!text.trim()}>
          Add
        </button>
      </form>
      <label className="slider">
        Card width{' '}
        <input type="range" min={120} max={260} value={size} onChange={(e) => setSize(Number(e.target.value))} />
        <output>{size}px</output>
      </label>
      <ul className="grid" style={{ '--card': `${size}px` } as React.CSSProperties}>
        {sorted.map((n) => (
          <li key={n.id} className={`${card.card} ${card[n.mood] ?? ''}`}>
            {n.pinned && <span className={card.pin}>Pinned</span>}
            <p>{n.text}</p>
            <button
              type="button"
              className={card.remove}
              title="Remove"
              onClick={() => setNotes((all) => all.filter((x) => x.id !== n.id))}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function HtmlPage() {
  const p = usePage();
  const [open, setOpen] = useState(false);
  return (
    <main className={`page ${p.layout}`}>
      <style>{`
        .hero h1 { background: linear-gradient(90deg, var(--elbert-primary), var(--elbert-tertiary)); }
      `}</style>
      <header className="hero">
        <h1>React on Elbert</h1>
        <p className="muted">
          Everything here is a React component styled with CSS, using <code>elbert.*</code> to drive the app.
        </p>
      </header>
      <NowPlaying />
      <Notes />
      <section>
        <button type="button" className="disclosure" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Hide' : 'Show'} Elbert's own components
        </button>
        {open && (
          <div className="fade-in">
            <ElbertButton label="An Elbert button" icon="sparkles" onPress={() => elbert.ui.toast('Pressed')} />
          </div>
        )}
      </section>
    </main>
  );
}
