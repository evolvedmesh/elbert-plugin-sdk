/**
 * The browser globals a React UI library expects (`window`, `document`, `navigator`, `matchMedia`,
 * `getComputedStyle`, observers, storage…), installed on the plugin engine's global object before any of the
 * plugin's modules run. Layout and focus come from Elbert through `layout` (see `host.ts`).
 */

import * as core from './core';
import { CSSRule, CSSStyleDeclaration, CSSStyleSheet, camel, kebab } from './css';
import * as events from './events';

const g = globalThis as unknown as Record<string, unknown>;

// ---- Layout, as Elbert last reported it ---------------------------------------------------------------

/** What an element's box looks like beyond its rect (for `getComputedStyle`). */
export interface Metrics {
  display: string;
  position: string;
  overflowX: string;
  overflowY: string;
  visibility: string;
  padding: [number, number, number, number];
}

export const layout = {
  /** The page's size (what `innerWidth`/`innerHeight` say). */
  width: 0,
  height: 0,
  /** The document's own scroll. */
  scrollX: 0,
  scrollY: 0,
  scrollWidth: 0,
  scrollHeight: 0,
  dark: false,
  reducedMotion: false,
  boxes: new Map<number, core.Box>(),
  metrics: new Map<number, Metrics>(),
};

// ---- Window ---------------------------------------------------------------------------------------------

/** The window's own event target (globalThis can't be one: it isn't made by a class). */
const windowEvents = new events.EventTarget();

function on(type: string, fn: unknown, options?: unknown): void {
  windowEvents.addEventListener(type, fn as never, options as never);
}
function off(type: string, fn: unknown, options?: unknown): void {
  windowEvents.removeEventListener(type, fn as never, options as never);
}

export function dispatchWindow(e: events.Event): boolean {
  return windowEvents.dispatchEvent(e);
}

export function windowListens(type: string): boolean {
  return windowEvents.hasListener(type);
}

// ---- getComputedStyle ------------------------------------------------------------------------------------

const DEFAULT_DISPLAY: Record<string, string> = {
  span: 'inline',
  a: 'inline',
  b: 'inline',
  i: 'inline',
  em: 'inline',
  strong: 'inline',
  label: 'inline',
  button: 'inline-block',
  input: 'inline-block',
  select: 'inline-block',
  textarea: 'inline-block',
  img: 'inline',
  svg: 'inline',
  li: 'list-item',
  table: 'table',
  tr: 'table-row',
  td: 'table-cell',
  th: 'table-cell',
  style: 'none',
  script: 'none',
  head: 'none',
  template: 'none',
};

/** A read-only style: what Elbert measured, then the element's inline style, then defaults. */
function computedStyle(el: core.Element, pseudo?: string | null): CSSStyleDeclaration {
  const out = new CSSStyleDeclaration(null, false);
  if (pseudo) {
    out._readOnly = true;
    return out;
  }
  const set = (k: string, v: string) => out._decls.set(k, [v, '']);
  const inline = el._style ? el._style._decls : null;
  if (inline) for (const [k, [v]] of inline) set(k, v);
  const m = layout.metrics.get(el._id);
  const b = layout.boxes.get(el._id);
  const tag = el.localName;
  set('display', m?.display ?? (b ? (inline?.get('display')?.[0] ?? DEFAULT_DISPLAY[tag] ?? 'block') : 'none'));
  set('position', m?.position ?? inline?.get('position')?.[0] ?? 'static');
  set('overflow-x', m?.overflowX ?? 'visible');
  set('overflow-y', m?.overflowY ?? 'visible');
  set('overflow', m ? (m.overflowX === m.overflowY ? m.overflowX : `${m.overflowX} ${m.overflowY}`) : 'visible');
  set('visibility', m?.visibility ?? 'visible');
  const pad = m?.padding ?? [0, 0, 0, 0];
  const border = b?.border ?? [0, 0, 0, 0];
  ['top', 'right', 'bottom', 'left'].forEach((side, i) => {
    set(`padding-${side}`, `${pad[i]}px`);
    set(`border-${side}-width`, `${border[i]}px`);
    if (!inline?.has(`margin-${side}`)) set(`margin-${side}`, '0px');
  });
  if (b) {
    set('width', `${b.width}px`);
    set('height', `${b.height}px`);
  } else {
    set('width', 'auto');
    set('height', 'auto');
  }
  set('box-sizing', 'border-box');
  for (const [k, v] of [
    ['transform', 'none'],
    ['direction', el.closest('[dir="rtl"]') ? 'rtl' : 'ltr'],
    ['opacity', '1'],
    ['z-index', 'auto'],
    ['transition-duration', '0s'],
    ['transition-delay', '0s'],
    ['animation-duration', '0s'],
    ['animation-name', 'none'],
    ['font-size', '16px'],
    ['line-height', 'normal'],
    ['letter-spacing', 'normal'],
    ['text-transform', 'none'],
    ['text-indent', '0px'],
    ['font-family', 'sans-serif'],
    ['font-weight', '400'],
    ['font-style', 'normal'],
    ['white-space', 'normal'],
    ['word-break', 'normal'],
    ['tab-size', '8'],
    ['pointer-events', 'auto'],
    ['will-change', 'auto'],
    ['filter', 'none'],
    ['perspective', 'none'],
    ['contain', 'none'],
    ['content-visibility', 'visible'],
    ['scroll-behavior', 'auto'],
    ['color', 'rgb(0, 0, 0)'],
    ['background-color', 'rgba(0, 0, 0, 0)'],
  ] as const) {
    if (!out._decls.has(k)) set(k, v);
  }
  out._readOnly = true;
  return out;
}

// ---- matchMedia --------------------------------------------------------------------------------------------

/** Whether a media query holds for the page (width and height are the page's, as Elbert's CSS sees them). */
export function mediaMatches(query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q || q === 'all' || q === 'screen') return true;
  return q.split(',').some((part) => {
    let p = part.trim();
    let negate = false;
    if (p.startsWith('not ')) {
      negate = true;
      p = p.slice(4);
    }
    p = p.replace(/^only\s+/, '');
    const ok = p.split(/\s+and\s+/).every((cond) => feature(cond.trim()));
    return negate ? !ok : ok;
  });
}

function px(v: string): number {
  const m = /^(-?[\d.]+)\s*(px|em|rem)?$/.exec(v.trim());
  if (!m) return Number.NaN;
  const n = Number.parseFloat(m[1]);
  return m[2] === 'em' || m[2] === 'rem' ? n * 16 : n;
}

function feature(cond: string): boolean {
  if (cond === 'screen' || cond === 'all') return true;
  if (cond === 'print' || cond === 'speech') return false;
  const m = /^\(\s*([\w-]+)\s*(?::\s*(.+?))?\s*\)$/.exec(cond);
  if (!m) {
    // Range syntax: `(width >= 600px)`, `(400px <= width < 900px)`.
    const r = /^\(\s*(?:([\d.]+\w*)\s*(<=?|>=?)\s*)?(width|height)\s*(?:(<=?|>=?|=)\s*([\d.]+\w*))?\s*\)$/.exec(cond);
    if (!r) return false;
    const v = r[3] === 'width' ? layout.width : layout.height;
    const cmp = (a: number, op: string, b: number) =>
      op === '<' ? a < b : op === '<=' ? a <= b : op === '>' ? a > b : op === '>=' ? a >= b : a === b;
    if (r[1] && !cmp(px(r[1]), r[2], v)) return false;
    if (r[5] && !cmp(v, r[4], px(r[5]))) return false;
    return true;
  }
  const [, name, value = ''] = m;
  switch (name) {
    case 'min-width':
      return layout.width >= px(value);
    case 'max-width':
      return layout.width <= px(value);
    case 'width':
      return layout.width === px(value);
    case 'min-height':
      return layout.height >= px(value);
    case 'max-height':
      return layout.height <= px(value);
    case 'height':
      return layout.height === px(value);
    case 'orientation':
      return (layout.width >= layout.height ? 'landscape' : 'portrait') === value;
    case 'prefers-color-scheme':
      return (layout.dark ? 'dark' : 'light') === value;
    case 'prefers-reduced-motion':
      return value === '' ? layout.reducedMotion : (layout.reducedMotion ? 'reduce' : 'no-preference') === value;
    case 'prefers-contrast':
      return value === 'no-preference';
    case 'hover':
    case 'any-hover':
      return value === 'hover' || value === '';
    case 'pointer':
    case 'any-pointer':
      return value === 'fine' || value === '';
    case 'color':
      return true;
    case 'forced-colors':
      return value === 'none';
    case 'display-mode':
      return value === 'browser';
    case 'min-resolution':
    case 'max-resolution':
      return true;
    default:
      return false;
  }
}

export class MediaQueryList extends events.EventTarget {
  matches: boolean;
  onchange: ((e: events.MediaQueryListEvent) => void) | null = null;
  constructor(readonly media: string) {
    super();
    this.matches = mediaMatches(media);
    queries.add(new WeakRef(this));
  }
  addListener(fn: (e: events.MediaQueryListEvent) => void): void {
    this.addEventListener('change', fn as never);
  }
  removeListener(fn: (e: events.MediaQueryListEvent) => void): void {
    this.removeEventListener('change', fn as never);
  }
}

const queries = new Set<WeakRef<MediaQueryList>>();

/** The page's size, theme or motion changed: queries that now say otherwise tell their listeners. */
export function mediaChanged(): void {
  for (const ref of queries) {
    const q = ref.deref();
    if (!q) {
      queries.delete(ref);
      continue;
    }
    const now = mediaMatches(q.media);
    if (now !== q.matches) {
      q.matches = now;
      q.dispatchEvent(new events.MediaQueryListEvent('change', { matches: now, media: q.media }));
    }
  }
}

// ---- Observers --------------------------------------------------------------------------------------------

interface ResizeEntry {
  target: core.Element;
  contentRect: core.DOMRectReadOnly;
  borderBoxSize: { inlineSize: number; blockSize: number }[];
  contentBoxSize: { inlineSize: number; blockSize: number }[];
  devicePixelContentBoxSize: { inlineSize: number; blockSize: number }[];
}

const resizeObservers = new Set<ResizeObserver>();
/** Layout reports so far: an element observed since the last one has not been laid out yet. */
let layoutSeq = 0;

export class ResizeObserver {
  /** Each target and the size last reported (`null`: not yet). */
  _targets = new Map<core.Element, [number, number] | null>();
  /** The layout report each target was observed after. */
  _since = new Map<core.Element, number>();
  constructor(readonly _callback: (entries: ResizeEntry[], o: ResizeObserver) => void) {}
  observe(target: core.Element): void {
    if (!this._targets.has(target)) this._targets.set(target, null);
    this._since.set(target, layoutSeq);
    resizeObservers.add(this);
    // The first size is reported at the next opportunity, as a browser does after layout.
    setTimeout(() => this._check(), 0);
  }
  unobserve(target: core.Element): void {
    this._targets.delete(target);
    this._since.delete(target);
    if (this._targets.size === 0) resizeObservers.delete(this);
  }
  disconnect(): void {
    this._targets.clear();
    resizeObservers.delete(this);
  }
  _check(): void {
    const entries: ResizeEntry[] = [];
    for (const [el, last] of this._targets) {
      const b = layout.boxes.get(el._id);
      const w = b ? b.width : 0;
      const h = b ? b.height : 0;
      if (last && last[0] === w && last[1] === h) continue;
      // A browser reports the first size after layout: an element Elbert has not laid out yet waits for it
      // (Headless UI closes a dialog whose panel measures 0 x 0).
      if (!last && !b && (!el.isConnected || this._since.get(el) === layoutSeq)) continue;
      this._targets.set(el, [w, h]);
      const m = layout.metrics.get(el._id);
      const pad = m?.padding ?? [0, 0, 0, 0];
      const border = b?.border ?? [0, 0, 0, 0];
      const cw = Math.max(0, w - pad[1] - pad[3] - border[1] - border[3]);
      const ch = Math.max(0, h - pad[0] - pad[2] - border[0] - border[2]);
      entries.push({
        target: el,
        contentRect: new core.DOMRectReadOnly(pad[3], pad[0], cw, ch),
        borderBoxSize: [{ inlineSize: w, blockSize: h }],
        contentBoxSize: [{ inlineSize: cw, blockSize: ch }],
        devicePixelContentBoxSize: [{ inlineSize: cw, blockSize: ch }],
      });
    }
    if (entries.length) {
      try {
        this._callback(entries, this);
      } catch (e) {
        console.error(e);
      }
    }
  }
}

interface IntersectionEntry {
  target: core.Element;
  isIntersecting: boolean;
  intersectionRatio: number;
  boundingClientRect: core.DOMRectReadOnly;
  intersectionRect: core.DOMRectReadOnly;
  rootBounds: core.DOMRectReadOnly | null;
  time: number;
}

const intersectionObservers = new Set<IntersectionObserver>();

export class IntersectionObserver {
  readonly root: core.Element | core.Document | null;
  readonly rootMargin: string;
  readonly thresholds: number[];
  _targets = new Map<core.Element, number>();
  _since = new Map<core.Element, number>();
  constructor(
    readonly _callback: (entries: IntersectionEntry[], o: IntersectionObserver) => void,
    options: { root?: core.Element | core.Document | null; rootMargin?: string; threshold?: number | number[] } = {},
  ) {
    this.root = options.root ?? null;
    this.rootMargin = options.rootMargin ?? '0px';
    const t = options.threshold ?? 0;
    this.thresholds = Array.isArray(t) ? t : [t];
  }
  observe(target: core.Element): void {
    if (!this._targets.has(target)) this._targets.set(target, -1);
    this._since.set(target, layoutSeq);
    intersectionObservers.add(this);
    setTimeout(() => this._check(), 0);
  }
  unobserve(target: core.Element): void {
    this._targets.delete(target);
  }
  disconnect(): void {
    this._targets.clear();
    intersectionObservers.delete(this);
  }
  takeRecords(): IntersectionEntry[] {
    return [];
  }
  _check(): void {
    const margin = px(this.rootMargin.split(/\s+/)[0] ?? '0') || 0;
    // The viewport, unless the root is an element (a document root is the viewport too).
    const rb =
      this.root instanceof core.Element
        ? this.root.getBoundingClientRect()
        : new core.DOMRect(0, 0, layout.width, layout.height);
    const root = new core.DOMRectReadOnly(rb.x - margin, rb.y - margin, rb.width + 2 * margin, rb.height + 2 * margin);
    const entries: IntersectionEntry[] = [];
    for (const [el, last] of this._targets) {
      if (last === -1 && !layout.boxes.has(el._id) && this._since.get(el) === layoutSeq) continue;
      const b = el.getBoundingClientRect();
      const x0 = Math.max(b.left, root.left);
      const y0 = Math.max(b.top, root.top);
      const x1 = Math.min(b.right, root.right);
      const y1 = Math.min(b.bottom, root.bottom);
      const hit = layout.boxes.has(el._id) && x1 >= x0 && y1 >= y0;
      const area = b.width * b.height;
      const ratio = hit ? (area > 0 ? ((x1 - x0) * (y1 - y0)) / area : 1) : 0;
      // The threshold band the ratio falls in: a crossing is what is reported.
      const band = this.thresholds.filter((t) => (t === 0 ? hit : ratio >= t)).length;
      if (band === last) continue;
      this._targets.set(el, band);
      entries.push({
        target: el,
        isIntersecting: hit,
        intersectionRatio: ratio,
        boundingClientRect: b,
        intersectionRect: hit ? new core.DOMRectReadOnly(x0, y0, x1 - x0, y1 - y0) : new core.DOMRectReadOnly(),
        rootBounds: root,
        time: performance.now(),
      });
    }
    if (entries.length) {
      try {
        this._callback(entries, this);
      } catch (e) {
        console.error(e);
      }
    }
  }
}

/** After a layout report: observers hear what changed. */
export function layoutChanged(): void {
  layoutSeq++;
  for (const o of [...resizeObservers]) o._check();
  for (const o of [...intersectionObservers]) o._check();
}

// ---- Storage, location, history ----------------------------------------------------------------------------

export class Storage {
  _m = new Map<string, string>();
  get length(): number {
    return this._m.size;
  }
  key(i: number): string | null {
    return [...this._m.keys()][i] ?? null;
  }
  getItem(k: string): string | null {
    return this._m.get(String(k)) ?? null;
  }
  setItem(k: string, v: unknown): void {
    this._m.set(String(k), String(v));
  }
  removeItem(k: string): void {
    this._m.delete(String(k));
  }
  clear(): void {
    this._m.clear();
  }
}

class Location {
  href = 'elbert://plugin/';
  get protocol(): string {
    return 'elbert:';
  }
  get host(): string {
    return 'plugin';
  }
  get hostname(): string {
    return 'plugin';
  }
  get port(): string {
    return '';
  }
  get origin(): string {
    return 'elbert://plugin';
  }
  get pathname(): string {
    return this.href.replace(/^elbert:\/\/plugin/, '').split(/[?#]/)[0] || '/';
  }
  get search(): string {
    const m = /\?[^#]*/.exec(this.href);
    return m ? m[0] : '';
  }
  get hash(): string {
    const i = this.href.indexOf('#');
    return i >= 0 ? this.href.slice(i) : '';
  }
  set hash(v: string) {
    const base = this.href.split('#')[0];
    this.href = v ? `${base}#${v.replace(/^#/, '')}` : base;
    dispatchWindow(new events.Event('hashchange'));
  }
  assign(url: string): void {
    this.href = resolve(url);
  }
  replace(url: string): void {
    this.href = resolve(url);
  }
  reload(): void {}
  toString(): string {
    return this.href;
  }
}

const location = new Location();

function resolve(url: string): string {
  const u = String(url);
  if (/^\w+:/.test(u)) return u;
  if (u.startsWith('/')) return `elbert://plugin${u}`;
  if (u.startsWith('?') || u.startsWith('#')) return location.href.split(u[0])[0] + u;
  return `elbert://plugin/${u}`;
}

class History {
  _stack: [unknown, string][] = [[null, location.href]];
  _at = 0;
  scrollRestoration = 'auto';
  get length(): number {
    return this._stack.length;
  }
  get state(): unknown {
    return this._stack[this._at][0];
  }
  pushState(state: unknown, _title: string, url?: string): void {
    this._stack.length = this._at + 1;
    if (url !== undefined && url !== null) location.href = resolve(url);
    this._stack.push([state, location.href]);
    this._at++;
  }
  replaceState(state: unknown, _title: string, url?: string): void {
    if (url !== undefined && url !== null) location.href = resolve(url);
    this._stack[this._at] = [state, location.href];
  }
  go(n = 0): void {
    const at = Math.max(0, Math.min(this._stack.length - 1, this._at + n));
    if (at === this._at) return;
    this._at = at;
    location.href = this._stack[at][1];
    setTimeout(() => dispatchWindow(Object.assign(new events.Event('popstate'), { state: this._stack[at][0] })), 0);
  }
  back(): void {
    this.go(-1);
  }
  forward(): void {
    this.go(1);
  }
}

// ---- What the engine lacks --------------------------------------------------------------------------------

/** `URL` and `URLSearchParams` (QuickJS has neither). */
class URLSearchParamsShim {
  _list: [string, string][] = [];
  constructor(init?: string | Record<string, string> | [string, string][] | URLSearchParamsShim) {
    if (typeof init === 'string') {
      for (const part of init.replace(/^\?/, '').split('&')) {
        if (!part) continue;
        const i = part.indexOf('=');
        const dec = (s: string) => decodeURIComponent(s.replace(/\+/g, ' '));
        this._list.push(i < 0 ? [dec(part), ''] : [dec(part.slice(0, i)), dec(part.slice(i + 1))]);
      }
    } else if (Array.isArray(init)) this._list = init.map(([k, v]) => [String(k), String(v)]);
    else if (init instanceof URLSearchParamsShim) this._list = init._list.slice();
    else if (init) for (const [k, v] of Object.entries(init)) this._list.push([k, String(v)]);
  }
  get size(): number {
    return this._list.length;
  }
  append(k: string, v: string): void {
    this._list.push([String(k), String(v)]);
  }
  delete(k: string): void {
    this._list = this._list.filter(([n]) => n !== k);
  }
  get(k: string): string | null {
    return this._list.find(([n]) => n === k)?.[1] ?? null;
  }
  getAll(k: string): string[] {
    return this._list.filter(([n]) => n === k).map(([, v]) => v);
  }
  has(k: string): boolean {
    return this._list.some(([n]) => n === k);
  }
  set(k: string, v: string): void {
    const i = this._list.findIndex(([n]) => n === k);
    if (i < 0) this._list.push([k, String(v)]);
    else {
      this._list[i] = [k, String(v)];
      this._list = this._list.filter(([n], j) => n !== k || j === i);
    }
  }
  sort(): void {
    this._list.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  }
  forEach(fn: (v: string, k: string) => void): void {
    for (const [k, v] of this._list) fn(v, k);
  }
  keys(): IterableIterator<string> {
    return this._list.map(([k]) => k)[Symbol.iterator]();
  }
  values(): IterableIterator<string> {
    return this._list.map(([, v]) => v)[Symbol.iterator]();
  }
  entries(): IterableIterator<[string, string]> {
    return this._list.slice()[Symbol.iterator]();
  }
  [Symbol.iterator](): IterableIterator<[string, string]> {
    return this.entries();
  }
  toString(): string {
    const enc = (s: string) => encodeURIComponent(s).replace(/%20/g, '+');
    return this._list.map(([k, v]) => `${enc(k)}=${enc(v)}`).join('&');
  }
}

class URLShim {
  protocol = '';
  username = '';
  password = '';
  hostname = '';
  port = '';
  pathname = '/';
  hash = '';
  searchParams: URLSearchParamsShim;
  constructor(url: string | URLShim, base?: string | URLShim) {
    let s = String(url);
    if (!/^[a-zA-Z][\w+.-]*:/.test(s)) {
      if (base === undefined) throw new TypeError(`Invalid URL: ${s}`);
      const b = new URLShim(String(base));
      if (s.startsWith('//')) s = `${b.protocol}${s}`;
      else if (s.startsWith('/')) s = `${b.origin}${s}`;
      else if (s.startsWith('?')) s = `${b.origin}${b.pathname}${s}`;
      else if (s.startsWith('#')) s = `${b.origin}${b.pathname}${b.search}${s}`;
      else s = `${b.origin}${b.pathname.replace(/[^/]*$/, '')}${s}`;
    }
    const m =
      /^([a-zA-Z][\w+.-]*:)(?:\/\/(?:([^:@/]*)(?::([^@/]*))?@)?([^:/?#]*)(?::(\d+))?)?([^?#]*)(\?[^#]*)?(#.*)?$/.exec(
        s,
      );
    if (!m) throw new TypeError(`Invalid URL: ${s}`);
    this.protocol = m[1].toLowerCase();
    this.username = m[2] ?? '';
    this.password = m[3] ?? '';
    this.hostname = (m[4] ?? '').toLowerCase();
    this.port = m[5] ?? '';
    // `a/./b/../c` → `a/c`.
    const parts: string[] = [];
    for (const p of (m[6] || '/').split('/')) {
      if (p === '..') parts.pop();
      else if (p !== '.') parts.push(p);
    }
    this.pathname = parts.join('/') || '/';
    if (!this.pathname.startsWith('/') && this.hostname) this.pathname = `/${this.pathname}`;
    this.searchParams = new URLSearchParamsShim(m[7] ?? '');
    this.hash = m[8] ?? '';
  }
  get host(): string {
    return this.port ? `${this.hostname}:${this.port}` : this.hostname;
  }
  get origin(): string {
    return this.hostname ? `${this.protocol}//${this.host}` : 'null';
  }
  get search(): string {
    const s = this.searchParams.toString();
    return s ? `?${s}` : '';
  }
  set search(v: string) {
    this.searchParams = new URLSearchParamsShim(v);
  }
  get href(): string {
    const auth = this.username ? `${this.username}${this.password ? `:${this.password}` : ''}@` : '';
    const slashes = this.hostname || this.protocol === 'file:' ? '//' : '';
    return `${this.protocol}${slashes}${auth}${this.host}${this.pathname}${this.search}${this.hash}`;
  }
  toString(): string {
    return this.href;
  }
  toJSON(): string {
    return this.href;
  }
  static canParse(url: string, base?: string): boolean {
    try {
      new URLShim(url, base);
      return true;
    } catch {
      return false;
    }
  }
  static createObjectURL(): string {
    return 'blob:elbert://plugin/0';
  }
  static revokeObjectURL(): void {}
}

class TextEncoderShim {
  readonly encoding = 'utf-8';
  encode(s = ''): Uint8Array {
    const out: number[] = [];
    for (const ch of String(s)) {
      const c = ch.codePointAt(0) ?? 0;
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return new Uint8Array(out);
  }
}

class TextDecoderShim {
  readonly encoding = 'utf-8';
  decode(bytes?: ArrayBufferView | ArrayBuffer): string {
    if (!bytes) return '';
    const b =
      bytes instanceof ArrayBuffer
        ? new Uint8Array(bytes)
        : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let s = '';
    for (let i = 0; i < b.length; ) {
      const c = b[i++];
      let cp = c;
      if (c >= 0xf0) cp = ((c & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
      else if (c >= 0xe0) cp = ((c & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
      else if (c >= 0xc0) cp = ((c & 31) << 6) | (b[i++] & 63);
      s += String.fromCodePoint(cp);
    }
    return s;
  }
}

class AbortSignalShim extends events.EventTarget {
  aborted = false;
  reason: unknown = undefined;
  onabort: ((e: events.Event) => void) | null = null;
  throwIfAborted(): void {
    if (this.aborted) throw this.reason;
  }
  static abort(reason?: unknown): AbortSignalShim {
    const c = new AbortControllerShim();
    c.abort(reason);
    return c.signal;
  }
  static timeout(ms: number): AbortSignalShim {
    const c = new AbortControllerShim();
    setTimeout(() => c.abort(new core.DOMException('The operation timed out.', 'TimeoutError')), ms);
    return c.signal;
  }
}

class AbortControllerShim {
  readonly signal = new AbortSignalShim();
  abort(reason?: unknown): void {
    if (this.signal.aborted) return;
    this.signal.aborted = true;
    this.signal.reason = reason ?? new core.DOMException('This operation was aborted', 'AbortError');
    this.signal.dispatchEvent(new events.Event('abort'));
  }
}

/** `MessageChannel`: React's scheduler posts to itself through one to yield between tasks. */
class MessagePortShim extends events.EventTarget {
  _other: MessagePortShim | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  postMessage(data: unknown): void {
    const to = this._other;
    if (!to) return;
    setTimeout(() => {
      const e = Object.assign(new events.Event('message'), { data });
      to.dispatchEvent(e);
    }, 0);
  }
  start(): void {}
  close(): void {
    this._other = null;
  }
}

class MessageChannelShim {
  readonly port1 = new MessagePortShim();
  readonly port2 = new MessagePortShim();
  constructor() {
    this.port1._other = this.port2;
    this.port2._other = this.port1;
  }
}

/** Enough of `Intl` for what UI libraries format (QuickJS-ng has none). */
function intlShim(): unknown {
  class NumberFormat {
    _o: Record<string, unknown>;
    constructor(_locale?: string | string[], options: Record<string, unknown> = {}) {
      this._o = options;
    }
    format(n: number): string {
      const o = this._o;
      let v = Number(n);
      if (o.style === 'percent') v *= 100;
      const min = (o.minimumFractionDigits as number | undefined) ?? (o.style === 'currency' ? 2 : 0);
      const max = Math.max(min, (o.maximumFractionDigits as number | undefined) ?? (o.style === 'percent' ? 0 : 3));
      let s = v.toFixed(max);
      if (max > min) s = s.replace(new RegExp(`(\\.\\d{${min}}\\d*?)0+$`), '$1').replace(/\.$/, '');
      if (o.useGrouping !== false) {
        const [i, f] = s.split('.');
        s = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f ? `.${f}` : '');
      }
      if (o.style === 'percent') s += '%';
      if (o.style === 'currency') s = `${o.currency === 'EUR' ? '€' : o.currency === 'GBP' ? '£' : '$'}${s}`;
      return s;
    }
    formatToParts(n: number): { type: string; value: string }[] {
      return [{ type: 'integer', value: this.format(n) }];
    }
    resolvedOptions(): Record<string, unknown> {
      return { locale: 'en-US', numberingSystem: 'latn', ...this._o };
    }
    static supportedLocalesOf(l: string | string[]): string[] {
      return Array.isArray(l) ? l : [l];
    }
  }
  const MONTHS = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  class DateTimeFormat {
    _o: Record<string, string>;
    constructor(_locale?: string | string[], options: Record<string, string> = {}) {
      this._o = options;
    }
    formatToParts(d: Date | number = new Date()): { type: string; value: string }[] {
      const date = new Date(d);
      const o = this._o;
      const none =
        !o.year &&
        !o.month &&
        !o.day &&
        !o.weekday &&
        !o.hour &&
        !o.minute &&
        !o.second &&
        !o.dateStyle &&
        !o.timeStyle;
      const parts: { type: string; value: string }[] = [];
      const lit = (v: string) => parts.length && parts.push({ type: 'literal', value: v });
      if (o.weekday) {
        const w = DAYS[date.getDay()];
        parts.push({
          type: 'weekday',
          value: o.weekday === 'long' ? w : o.weekday === 'narrow' ? w[0] : w.slice(0, 3),
        });
      }
      if (o.month || o.dateStyle || none) {
        lit(', ');
        const m = date.getMonth();
        const kind =
          o.month ??
          (o.dateStyle === 'long' || o.dateStyle === 'full' ? 'long' : o.dateStyle === 'medium' ? 'short' : 'numeric');
        parts.push({
          type: 'month',
          value:
            kind === 'long'
              ? MONTHS[m]
              : kind === 'short'
                ? MONTHS[m].slice(0, 3)
                : kind === 'narrow'
                  ? MONTHS[m][0]
                  : kind === '2-digit'
                    ? String(m + 1).padStart(2, '0')
                    : String(m + 1),
        });
      }
      if (o.day || o.dateStyle || none) {
        lit(parts[parts.length - 1]?.type === 'month' && /\D/.test(parts[parts.length - 1].value) ? ' ' : '/');
        parts.push({
          type: 'day',
          value: o.day === '2-digit' ? String(date.getDate()).padStart(2, '0') : String(date.getDate()),
        });
      }
      if (o.year || o.dateStyle || none) {
        lit(
          parts[parts.length - 1]?.type === 'day' && parts.some((p) => p.type === 'month' && /\D/.test(p.value))
            ? ', '
            : '/',
        );
        const y = date.getFullYear();
        parts.push({ type: 'year', value: o.year === '2-digit' ? String(y % 100).padStart(2, '0') : String(y) });
      }
      if (o.hour || o.timeStyle) {
        lit(', ');
        const h24 = o.hour12 === 'false' || (o as Record<string, unknown>).hour12 === false || o.hourCycle === 'h23';
        const h = date.getHours();
        parts.push({ type: 'hour', value: String(h24 ? h : h % 12 || 12).padStart(o.hour === '2-digit' ? 2 : 1, '0') });
        if (o.minute || o.timeStyle) {
          parts.push({ type: 'literal', value: ':' });
          parts.push({ type: 'minute', value: String(date.getMinutes()).padStart(2, '0') });
        }
        if (o.second || o.timeStyle === 'medium' || o.timeStyle === 'long') {
          parts.push({ type: 'literal', value: ':' });
          parts.push({ type: 'second', value: String(date.getSeconds()).padStart(2, '0') });
        }
        if (!h24) {
          parts.push({ type: 'literal', value: ' ' });
          parts.push({ type: 'dayPeriod', value: h < 12 ? 'AM' : 'PM' });
        }
      } else if (o.minute) {
        parts.push({ type: 'minute', value: String(date.getMinutes()).padStart(2, '0') });
      }
      return parts;
    }
    format(d?: Date | number): string {
      return this.formatToParts(d)
        .map((p) => p.value)
        .join('');
    }
    formatRange(a: Date, b: Date): string {
      return `${this.format(a)} – ${this.format(b)}`;
    }
    resolvedOptions(): Record<string, unknown> {
      return { locale: 'en-US', calendar: 'gregory', numberingSystem: 'latn', timeZone: 'UTC', ...this._o };
    }
    static supportedLocalesOf(l: string | string[]): string[] {
      return Array.isArray(l) ? l : [l];
    }
  }
  class Collator {
    _o: { sensitivity?: string; numeric?: boolean };
    constructor(_l?: string | string[], o: { sensitivity?: string; numeric?: boolean } = {}) {
      this._o = o;
    }
    compare = (a: string, b: string): number => {
      let x = String(a);
      let y = String(b);
      if (this._o.sensitivity === 'base' || this._o.sensitivity === 'accent') {
        x = x.toLowerCase();
        y = y.toLowerCase();
      }
      if (this._o.numeric) {
        const nx = Number(x);
        const ny = Number(y);
        if (!Number.isNaN(nx) && !Number.isNaN(ny)) return nx - ny;
      }
      return x < y ? -1 : x > y ? 1 : 0;
    };
    resolvedOptions(): Record<string, unknown> {
      return { locale: 'en-US', ...this._o };
    }
  }
  class PluralRules {
    select(n: number): string {
      return n === 1 ? 'one' : 'other';
    }
    resolvedOptions(): Record<string, unknown> {
      return { locale: 'en-US', pluralCategories: ['one', 'other'] };
    }
  }
  class ListFormat {
    _o: { type?: string };
    constructor(_l?: string, o: { type?: string } = {}) {
      this._o = o;
    }
    format(list: string[]): string {
      const l = [...list];
      if (l.length < 2) return l.join('');
      const last = l.pop();
      return `${l.join(', ')}${l.length > 1 ? ',' : ''} ${this._o.type === 'disjunction' ? 'or' : 'and'} ${last}`;
    }
  }
  class RelativeTimeFormat {
    format(v: number, unit: string): string {
      const u = unit.replace(/s$/, '');
      const n = Math.abs(v);
      const word = `${n} ${u}${n === 1 ? '' : 's'}`;
      return v < 0 ? `${word} ago` : `in ${word}`;
    }
  }
  class Segmenter {
    segment(s: string): Iterable<{ segment: string; index: number }> {
      let i = 0;
      return [...String(s)].map((segment) => {
        const out = { segment, index: i };
        i += segment.length;
        return out;
      });
    }
  }
  class Locale {
    constructor(readonly baseName = 'en-US') {}
    get language(): string {
      return this.baseName.split('-')[0];
    }
    toString(): string {
      return this.baseName;
    }
  }
  return {
    NumberFormat,
    DateTimeFormat,
    Collator,
    PluralRules,
    ListFormat,
    RelativeTimeFormat,
    Segmenter,
    Locale,
    getCanonicalLocales: (l: string | string[]) => (Array.isArray(l) ? l : [l]),
    supportedValuesOf: () => [],
  };
}

// ---- Installing -------------------------------------------------------------------------------------------

let installed = false;

/** Makes the engine's global object a browser window with an empty document. Idempotent. */
export function install(): core.Document {
  if (installed) return g.document as core.Document;
  installed = true;

  // What a library may find missing before it looks at the document.
  const missing: Record<string, unknown> = {
    URL: URLShim,
    URLSearchParams: URLSearchParamsShim,
    TextEncoder: TextEncoderShim,
    TextDecoder: TextDecoderShim,
    AbortController: AbortControllerShim,
    AbortSignal: AbortSignalShim,
    MessageChannel: MessageChannelShim,
    MessagePort: MessagePortShim,
    Intl: intlShim(),
    structuredClone: (v: unknown) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v))),
  };
  for (const [k, v] of Object.entries(missing)) if (typeof g[k] === 'undefined') g[k] = v;
  if (typeof g.performance === 'undefined') {
    const origin = Date.now();
    g.performance = {
      timeOrigin: origin,
      now: () => Date.now() - origin,
      mark: () => undefined,
      measure: () => undefined,
      clearMarks: () => {},
      clearMeasures: () => {},
      getEntriesByName: () => [],
      getEntriesByType: () => [],
    };
  }
  if (typeof g.crypto === 'undefined') {
    g.crypto = {
      getRandomValues<T extends ArrayBufferView>(a: T): T {
        const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
        for (let i = 0; i < b.length; i++) b[i] = Math.floor(Math.random() * 256);
        return a;
      },
      randomUUID(): string {
        const h = [...Array(32)].map(() => Math.floor(Math.random() * 16).toString(16));
        h[12] = '4';
        h[16] = ((Number.parseInt(h[16], 16) & 3) | 8).toString(16);
        const s = h.join('');
        return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
      },
    };
  }
  // The prelude's console is frozen and small: libraries call more of it.
  const base = g.console as Record<string, (...a: unknown[]) => void>;
  if (base && typeof base.group !== 'function') {
    const log = base.log;
    const timers = new Map<string, number>();
    const counts = new Map<string, number>();
    g.console = {
      ...base,
      trace: base.debug ?? log,
      dir: log,
      dirxml: log,
      table: log,
      group: log,
      groupCollapsed: log,
      groupEnd: () => {},
      assert: (ok: unknown, ...a: unknown[]) => {
        if (!ok) base.error('Assertion failed:', ...a);
      },
      count: (l = 'default') => {
        counts.set(l, (counts.get(l) ?? 0) + 1);
        log(`${l}: ${counts.get(l)}`);
      },
      countReset: (l = 'default') => counts.delete(l),
      time: (l = 'default') => timers.set(l, Date.now()),
      timeLog: (l = 'default') => log(`${l}: ${Date.now() - (timers.get(l) ?? Date.now())}ms`),
      timeEnd: (l = 'default') => {
        log(`${l}: ${Date.now() - (timers.get(l) ?? Date.now())}ms`);
        timers.delete(l);
      },
    };
  }

  const document = new core.Document();
  core.currentDocument.current = document;
  core.windowTarget.current = windowEvents;

  const classes: Record<string, unknown> = {
    Node: core.Node,
    CharacterData: core.CharacterData,
    Text: core.Text,
    Comment: core.Comment,
    DocumentFragment: core.DocumentFragment,
    Document: core.Document,
    HTMLDocument: core.Document,
    Element: core.Element,
    HTMLElement: core.HTMLElement,
    SVGElement: core.SVGElement,
    SVGSVGElement: core.SVGSVGElement,
    SVGGraphicsElement: core.SVGGraphicsElement,
    SVGPathElement: core.SVGPathElement,
    MathMLElement: core.MathMLElement,
    Attr: core.Attr,
    DOMTokenList: core.DOMTokenList,
    DOMRect: core.DOMRect,
    DOMRectReadOnly: core.DOMRectReadOnly,
    DOMException: core.DOMException,
    MutationObserver: core.MutationObserver,
    NodeList: core.NodeList,
    HTMLCollection: core.NodeList,
    NodeFilter: core.NodeFilter,
    TreeWalker: core.TreeWalker,
    NodeIterator: core.NodeIterator,
    Range: core.Range,
    Selection: core.Selection,
    Animation: core.Animation,
    ShadowRoot: class ShadowRoot {},
    CSSStyleDeclaration,
    CSSStyleSheet,
    CSSRule,
    CSSStyleRule: CSSRule,
    CSSMediaRule: CSSRule,
    MediaQueryList,
    ResizeObserver,
    IntersectionObserver,
    Storage,
  };
  for (const [name, value] of Object.entries(core)) {
    if (/^(HTML|SVG)\w*Element$/.test(name)) classes[name] = value;
  }
  for (const [name, value] of Object.entries(events)) {
    if (/Event$|^EventTarget$/.test(name) && typeof value === 'function') classes[name] = value;
  }
  for (const [k, v] of Object.entries(classes)) g[k] = v;

  const localStorage = new Storage();
  const sessionStorage = new Storage();
  const history = new History();
  const customElements = {
    define(name: string, ctor: new () => core.HTMLElement) {
      core.customRegistry.set(name, ctor);
    },
    get: (name: string) => core.customRegistry.get(name),
    getName: () => null,
    whenDefined: () => Promise.resolve(),
    upgrade: () => {},
  };
  let rafId = 0;
  const rafs = new Map<number, ReturnType<typeof setTimeout>>();
  const win: Record<string, unknown> = {
    window: globalThis,
    self: globalThis,
    top: globalThis,
    parent: globalThis,
    frames: globalThis,
    opener: null,
    frameElement: null,
    closed: false,
    name: '',
    length: 0,
    document,
    location,
    history,
    localStorage,
    sessionStorage,
    customElements,
    navigator: {
      userAgent: 'Mozilla/5.0 (Elbert) AppleWebKit/537.36 (KHTML, like Gecko) Elbert/2',
      appName: 'Netscape',
      appVersion: '5.0 (Elbert)',
      platform: 'Elbert',
      vendor: '',
      product: 'Gecko',
      language: 'en-US',
      languages: ['en-US', 'en'],
      onLine: true,
      cookieEnabled: false,
      doNotTrack: null,
      hardwareConcurrency: 4,
      maxTouchPoints: 0,
      pdfViewerEnabled: false,
      webdriver: false,
      userAgentData: { mobile: false, platform: 'Elbert', brands: [] },
      clipboard: {
        writeText: (t: string) =>
          (g.elbert as { clipboard?: { write?: (t: string) => Promise<void> } } | undefined)?.clipboard?.write?.(t) ??
          Promise.resolve(),
        readText: () => Promise.resolve(''),
      },
      mediaDevices: undefined,
      permissions: { query: () => Promise.resolve({ state: 'denied', addEventListener() {} }) },
      sendBeacon: () => false,
      vibrate: () => false,
      share: undefined,
    },
    screen: {
      get width() {
        return layout.width;
      },
      get height() {
        return layout.height;
      },
      get availWidth() {
        return layout.width;
      },
      get availHeight() {
        return layout.height;
      },
      colorDepth: 24,
      pixelDepth: 24,
      orientation: { type: 'landscape-primary', angle: 0, addEventListener() {}, removeEventListener() {} },
    },
    devicePixelRatio: 1,
    isSecureContext: true,
    origin: 'elbert://plugin',
    crossOriginIsolated: false,
    addEventListener: on,
    removeEventListener: off,
    dispatchEvent: dispatchWindow,
    getComputedStyle: (el: core.Element, pseudo?: string | null) => computedStyle(el, pseudo),
    matchMedia: (q: string) => new MediaQueryList(q),
    requestAnimationFrame: (fn: (t: number) => void) => {
      const id = ++rafId;
      rafs.set(
        id,
        setTimeout(() => {
          rafs.delete(id);
          fn(performance.now());
        }, 16),
      );
      return id;
    },
    cancelAnimationFrame: (id: number) => {
      const t = rafs.get(id);
      if (t !== undefined) clearTimeout(t);
      rafs.delete(id);
    },
    requestIdleCallback: (fn: (d: { didTimeout: boolean; timeRemaining(): number }) => void) =>
      setTimeout(() => fn({ didTimeout: false, timeRemaining: () => 8 }), 1),
    cancelIdleCallback: (id: number) => clearTimeout(id),
    getSelection: () => document.getSelection(),
    scrollTo: (x?: number | { left?: number; top?: number }, y?: number) => document.documentElement.scrollTo(x, y),
    scroll: (x?: number | { left?: number; top?: number }, y?: number) => document.documentElement.scrollTo(x, y),
    scrollBy: (x?: number | { left?: number; top?: number }, y?: number) => document.documentElement.scrollBy(x, y),
    focus: () => {},
    blur: () => {},
    print: () => {},
    stop: () => {},
    alert: (m: unknown) => console.warn('[alert]', m),
    confirm: () => false,
    prompt: () => null,
    open: () => null,
    close: () => {},
    postMessage: (data: unknown) =>
      setTimeout(
        () =>
          dispatchWindow(
            Object.assign(new events.Event('message'), { data, origin: 'elbert://plugin', source: globalThis }),
          ),
        0,
      ),
    CSS: {
      supports: (a: string, b?: string) => {
        const text = b === undefined ? a : `${a}: ${b}`;
        return !/\b(backdrop-filter|filter|mask|clip-path|mix-blend-mode)\b/.test(text);
      },
      escape: (s: string) =>
        String(s)
          .replace(/([^\w-])/g, '\\$1')
          .replace(/^(\d)/, '\\3$1 '),
      registerProperty: () => {},
    },
    Image: function Image(width?: number, height?: number) {
      const img = document.createElement('img') as core.HTMLImageElement;
      if (width !== undefined) img.setAttribute('width', String(width));
      if (height !== undefined) img.setAttribute('height', String(height));
      return img;
    },
    Option: function Option(text = '', value?: string, defaultSelected = false, selected = false) {
      const o = document.createElement('option') as core.HTMLOptionElement;
      o.textContent = text;
      if (value !== undefined) o.setAttribute('value', value);
      if (defaultSelected) o.setAttribute('selected', '');
      if (selected) o.selected = true;
      return o;
    },
    DOMParser: class DOMParser {
      parseFromString(text: string): core.Document {
        const d = new core.Document();
        d.body.innerHTML = text;
        return d;
      }
    },
    XMLSerializer: class XMLSerializer {
      serializeToString(n: core.Node): string {
        return core.serialize(n);
      }
    },
    visualViewport: {
      get width() {
        return layout.width;
      },
      get height() {
        return layout.height;
      },
      scale: 1,
      offsetLeft: 0,
      offsetTop: 0,
      pageLeft: 0,
      pageTop: 0,
      addEventListener: on,
      removeEventListener: off,
    },
    onerror: null,
    onresize: null,
    onscroll: null,
  };
  for (const [k, v] of Object.entries(win)) {
    try {
      g[k] = v;
    } catch {
      // A built-in the engine won't let go of.
    }
  }
  const view: Record<string, () => number> = {
    innerWidth: () => layout.width,
    innerHeight: () => layout.height,
    outerWidth: () => layout.width,
    outerHeight: () => layout.height,
    scrollX: () => layout.scrollX,
    scrollY: () => layout.scrollY,
    pageXOffset: () => layout.scrollX,
    pageYOffset: () => layout.scrollY,
    screenX: () => 0,
    screenY: () => 0,
    screenLeft: () => 0,
    screenTop: () => 0,
  };
  for (const [k, get] of Object.entries(view)) Object.defineProperty(globalThis, k, { get, configurable: true });
  Object.defineProperty(globalThis, 'event', { value: undefined, writable: true, configurable: true });
  return document;
}

export { camel, kebab };
