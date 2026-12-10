/// <reference path="../types/css.d.ts" />
/**
 * React for Elbert plugin pages.
 *
 * ```tsx
 * import { page, usePlayer } from '@evolvedmesh/elbert-react';
 * import './app.css';
 *
 * function NowPlaying() {
 *   const player = usePlayer();
 *   return (
 *     <div className="card">
 *       <h2>{player.state?.current?.title ?? 'Nothing playing'}</h2>
 *       <button onClick={() => elbert.player.togglePlayPause()}>Play / pause</button>
 *     </div>
 *   );
 * }
 *
 * page('home', NowPlaying);
 * ```
 *
 * This is React DOM, on a document of the plugin's own (`./dom`): elements, events, focus, `<style>` and the
 * CSSOM, portals, refs and layout reads (`getBoundingClientRect`, `ResizeObserver`) behave as in a browser,
 * so UI libraries built on React DOM run unchanged (MUI, Radix and Headless UI are tested). Elbert
 * draws the document with its own renderer (no web view) and sends its input back as DOM events. Elbert's
 * own components (`@evolvedmesh/elbert-react/components`) mix with the elements freely.
 */

import './dom/install';
import type { Page, PageController, PlayerState } from '@evolvedmesh/elbert-plugin-sdk/types';
import { createContext, createElement, type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import * as host from './dom/host';

// ---- Pages -----------------------------------------------------------------------------------------

const PageContext = createContext<Page | null>(null);

/** The page this component is drawn in. */
export function usePage<D extends object = Record<string, unknown>, S extends object = Record<string, unknown>>(): Page<
  D,
  S
> {
  const p = useContext(PageContext);
  if (!p) throw new Error('usePage() is only for components inside a page(...)');
  return p as Page<D, S>;
}

interface Mounted {
  root: Root;
  /** Redraws the components when Elbert changes something they read (`page.layout`, `page.data`). */
  bump: () => void;
  /** Elbert's input for the page (the same function every draw). */
  dispatch: (ev: host.HostEvent) => void;
}

const mounted = new Map<string, Mounted>();

function Shell(props: {
  page: Page;
  component: (props: { page: Page }) => ReactNode;
  onBump: (f: () => void) => void;
}) {
  const [, setTick] = useState(0);
  props.onBump(() => setTick((t) => t + 1));
  return createElement(
    PageContext.Provider,
    { value: props.page },
    createElement(props.component, { page: props.page }),
  );
}

export interface PageOptions<D extends object> {
  /** Called as the page opens, before the first draw: its result becomes `page.data`. */
  open?(page: Page<D>): D | undefined | Promise<D | undefined>;
  close?(page: Page<D>): void | Promise<void>;
}

/**
 * Registers a page drawn by a React component (at the top level, as `elbert.ui.page`). The component gets the
 * page as a prop (and `usePage()`); it redraws on its own state, and when `page.layout`, `page.set` or
 * `page.setState` change what it may read.
 */
export function page<D extends object = Record<string, unknown>>(
  name: string,
  component: (props: { page: Page<D> }) => ReactNode,
  options: PageOptions<D> = {},
): void {
  const controller: PageController<D> = {
    async open(p) {
      const initial = options.open ? await options.open(p) : undefined;
      if (initial && typeof initial === 'object') Object.assign(p.data, initial);
      const container = host.openPage(p as Page);
      const root = createRoot(container as unknown as Parameters<typeof createRoot>[0], {
        identifierPrefix: `${p.id}:`,
        onUncaughtError: (e) => console.error(`[${name}]`, e),
        onCaughtError: (e) => console.error(`[${name}]`, e),
        onRecoverableError: (e) => console.error(`[${name}]`, e),
      });
      const m: Mounted = { root, bump: () => {}, dispatch: (ev) => host.dispatch(p.id, ev) };
      mounted.set(p.id, m);
      // The first draw is ready when `open` returns: Elbert renders the page right after it.
      host.within(p.id, () =>
        flushSync(() =>
          root.render(
            createElement(Shell, {
              page: p as Page,
              component: component as (props: { page: Page }) => ReactNode,
              onBump: (f) => {
                m.bump = f;
              },
            }),
          ),
        ),
      );
      return undefined;
    },
    render(p) {
      const m = mounted.get(p.id);
      if (!m) return null;
      // A draw the document didn't ask for (`page.set`, `setState`, a layout change): the components may read
      // what changed, so they render again, and that change asks for the next draw.
      if (!host.takeRequested(p.id)) m.bump();
      return host.serialize(p.id, m.dispatch) as never;
    },
    async close(p) {
      const m = mounted.get(p.id);
      if (m) {
        host.within(p.id, () => m.root.unmount());
        mounted.delete(p.id);
        host.closePage(p.id);
      }
      if (options.close) await options.close(p);
    },
  };
  elbert.ui.page(name, controller);
}

/** Redraws every component of the page (after changing `page.data` in place, say). */
export function useRedraw(): () => void {
  const p = usePage();
  return () => mounted.get(p.id)?.bump();
}

// ---- Hooks over Elbert's API -----------------------------------------------------------------------

/** Subscribes to a host event (`elbert.on`) for as long as the component is drawn. */
export function useElbertEvent<T = unknown>(event: string, fn: (data: T) => void): void {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => elbert.on(event, (d: T) => latest.current(d)), [event]);
}

export interface PlayerView {
  /** What `elbert.player.state()` last said (`null` until it has answered). */
  state: PlayerState | null;
  /** The playing track's position, from the once-a-second tick. */
  positionMs: number;
  playing: boolean;
  togglePlayPause(): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  seek(ms: number): Promise<void>;
}

/** The player, kept current: its state on every change and its position every second. */
export function usePlayer(): PlayerView {
  const [state, setState] = useState<PlayerState | null>(null);
  const [tick, setTick] = useState<{ positionMs: number; playing: boolean }>({ positionMs: 0, playing: false });
  useEffect(() => {
    let live = true;
    const load = () =>
      elbert.player.state().then(
        (s) => {
          if (!live || !s) return;
          setState(s);
          setTick({ positionMs: s.positionMs, playing: s.playing });
        },
        () => {},
      );
    load();
    const offChange = elbert.player.onChange(() => load());
    const offTick = elbert.player.onTick((e) => setTick({ positionMs: e.positionMs, playing: e.playing }));
    return () => {
      live = false;
      offChange();
      offTick();
    };
  }, []);
  return {
    state,
    positionMs: tick.positionMs,
    playing: tick.playing,
    togglePlayPause: () => elbert.player.togglePlayPause(),
    next: () => elbert.player.next(),
    previous: () => elbert.player.previous(),
    seek: (ms) => elbert.player.seek(ms),
  };
}

/** A promise's result as state: `[value, error, loading]`, run again when `deps` change. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []): [T | undefined, unknown, boolean] {
  const [out, setOut] = useState<[T | undefined, unknown, boolean]>([undefined, undefined, true]);
  useEffect(() => {
    let live = true;
    setOut((o) => [o[0], undefined, true]);
    fn().then(
      (v) => live && setOut([v, undefined, false]),
      (e) => live && setOut([undefined, e, false]),
    );
    return () => {
      live = false;
    };
    // biome-ignore lint/correctness/useExhaustiveDependencies: the caller names what it depends on.
  }, deps);
  return out;
}

// ---- Inside a theme's player ---------------------------------------------------------------------

export { action, bind, bindAs, choose, fmt } from '@evolvedmesh/elbert-plugin-sdk';

/**
 * A value of the player's, as text that Elbert fills in each time the player redraws (no render of
 * yours): `<Bound value={fmt('{track.artist} · {track.album}')} />`, `<Bound value={bind('player.position')} />`.
 * React can't take `bind(...)` as a child, so this carries it. Only inside a theme's player
 * (docs/player-themes.md lists the paths); anywhere else it shows nothing.
 */
export function Bound(props: { value: string }): ReactNode {
  return createElement('elbert-bound', { value: props.value });
}
