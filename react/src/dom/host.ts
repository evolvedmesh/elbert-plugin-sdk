/**
 * The document as Elbert draws it, and Elbert's input as DOM events.
 *
 * Every page has a container in the one document (`document.body > div[data-elbert-page]`), where React
 * renders; what a page portals into `body` (dialogs, menus, tooltips) belongs to the page whose React root
 * made it. After any change the page is drawn again: `serialize` turns its part of the document into the
 * tree Elbert's web renderer draws (`{t: 'div', p: {className, style, …, children}}`), with
 *
 * - `$id` on every element (what Elbert names it by when it reports a box or an event),
 * - the page's `<style>` sheets as `style` nodes, the CSSOM ones (`insertRule`, as CSS-in-JS writes them in
 *   production) in chunks, so a new rule changes one chunk, not the whole sheet,
 * - Elbert's components (`elbert-<name>` elements) with the props React gave them, and
 * - on the root, `$dom`: the dispatcher Elbert sends its input to, focus and scroll requests, and what kinds
 *   of input anyone listens for.
 *
 * Elbert answers with `dispatch` calls: pointer presses, moves and releases (which become pointer, mouse and
 * click events, with hover and focus as a browser does them), keys (Tab moves focus, Enter and Space press),
 * text typed into a field, focus it moved itself, and layout (every element's box, the page's size and its
 * scroll), which `getBoundingClientRect`, `ResizeObserver` and the like read.
 */

import { NAMES } from '../components';
import * as core from './core';
import type { CSSStyleSheet } from './css';
import {
  Event,
  FocusEvent,
  InputEvent,
  KeyboardEvent,
  listenerHooks,
  MouseEvent,
  PointerEvent,
  type EventTarget as Target,
} from './events';
import { dispatchWindow, install, layout, layoutChanged, mediaChanged, windowListens } from './window';

const document = install();

/** Elbert's components by the element name React gives them (`elbert-button` → `Button`). */
const COMPONENTS = new Map<string, string>(NAMES.map((n) => [`elbert-${n.toLowerCase()}`, n]));

// ---- Pages ------------------------------------------------------------------------------------------

/** What the bridge needs of an Elbert page. */
export interface HostPage {
  id: string;
  closed: boolean;
  refresh(): void;
}

interface DomPage {
  page: HostPage;
  container: core.HTMLElement;
  /** A focus change Elbert has to make (numbered, so it is made once). */
  focus: { id: number | null; seq: number; visible: boolean; out?: 'next' | 'prev' };
  /** Scroll positions Elbert has to set. */
  scrolls: Map<number, [number, number]>;
  scrollSeq: number;
  /** A draw this bridge asked for (else Elbert or `page.set` did). */
  requested: boolean;
  scheduled: boolean;
}

const pages = new Map<string, DomPage>();

/** A page whose code is running (an event of its own, its render): what it puts in `body` is its. */
let current: DomPage | null = null;

/** Makes a page's container: where its React root renders. */
export function openPage(page: HostPage): core.HTMLElement {
  const container = document.createElement('div') as core.HTMLElement;
  container.setAttribute('data-elbert-page', page.id);
  const p: DomPage = {
    page,
    container,
    focus: { id: null, seq: 0, visible: false },
    scrolls: new Map(),
    scrollSeq: 0,
    requested: false,
    scheduled: false,
  };
  (container as Owned)._page = p;
  pages.set(page.id, p);
  document.body.appendChild(container);
  return container;
}

export function closePage(id: string): void {
  const p = pages.get(id);
  if (!p) return;
  pages.delete(id);
  for (const n of partsOf(p)) n.parentNode?.removeChild(n);
  if (current === p) current = null;
}

/** Runs `fn` as code of the page (whatever it adds to `body` is the page's). */
export function within<T>(id: string, fn: () => T): T {
  const previous = current;
  current = pages.get(id) ?? current;
  try {
    return fn();
  } finally {
    current = previous;
  }
}

/** Whether the last draw was one this bridge asked for (a change in the document); clears it. */
export function takeRequested(id: string): boolean {
  const p = pages.get(id);
  if (!p) return false;
  const r = p.requested;
  p.requested = false;
  return r;
}

type Owned = core.Node & { _page?: DomPage | null; _ownerChecked?: boolean };

/** The page whose React root rendered `n` (through a portal or not), if React did. */
function fiberPage(n: core.Node): DomPage | null {
  const fiberKey = Object.keys(n).find((k) => k.startsWith('__reactFiber$'));
  let fiber = fiberKey ? (n as unknown as Record<string, Fiber>)[fiberKey] : null;
  while (fiber?.return) fiber = fiber.return;
  return (fiber?.stateNode?.containerInfo as Owned | undefined)?._page ?? null;
}

/**
 * A node of `body` that no React root made and that holds what React roots put in it (Headless UI's
 * `#headlessui-portal-root`, one for the whole document): every page owns only its own children of it.
 */
function isShared(n: core.Node): boolean {
  return n.nodeType === 1 && !(n as Owned)._page && !fiberPage(n) && n._kids.some((k) => k.nodeType === 1);
}

/** The page a node of `body` (or of a shared node) belongs to: its container's, its React root's, or the page that made it. */
function ownerOf(node: core.Node): DomPage | null {
  const n = node as Owned;
  if (n._ownerChecked) return n._page ?? null;
  // A portal: React's fiber leads up to the root whose container is the page's. A container made outside
  // React (a library's portal element) belongs to the page of what React put in it.
  const page = n._page ?? fiberPage(n) ?? n._kids.map(fiberPage).find((p) => p) ?? null;
  if (page) {
    n._page = page;
    n._ownerChecked = true;
    return page;
  }
  // Nothing says yet: the page whose code runs (not remembered: React may fill it later).
  return current ?? pages.values().next().value ?? null;
}

/** What of `body` is the page's: its container, its portals, its children of a shared node. */
function partsOf(p: DomPage): core.Element[] {
  const out: core.Element[] = [];
  for (const n of document.body.children) {
    if (n === p.container) continue;
    if (isShared(n)) {
      for (const k of n.children) if (ownerOf(k) === p) out.push(k);
    } else if (ownerOf(n) === p) out.push(n);
  }
  return out;
}

interface Fiber {
  return: Fiber | null;
  stateNode?: { containerInfo?: unknown };
}

/** The pages a change at `node` shows on (none while it is outside the document). */
function pagesOf(node: core.Node): DomPage[] {
  for (let top = node; ; ) {
    const parent = top.parentNode;
    if (!parent) return top.nodeType === 9 ? [...pages.values()] : [];
    if (parent === document.body) {
      if (isShared(top)) {
        // A change of the shared node itself shows on every page; one inside a child of it on that child's.
        if (top === node) return [...pages.values()];
        let child = node;
        while (child.parentNode !== top) child = child.parentNode as core.Node;
        const p = ownerOf(child);
        return p ? [p] : [];
      }
      const p = ownerOf(top);
      return p ? [p] : [];
    }
    if (parent === document.head || parent === document.documentElement || parent.nodeType === 9)
      return [...pages.values()];
    top = parent;
  }
}

function schedule(p: DomPage): void {
  if (p.scheduled || p.page.closed) return;
  p.scheduled = true;
  queueMicrotask(() => {
    p.scheduled = false;
    if (p.page.closed) return;
    p.requested = true;
    p.page.refresh();
  });
}

// ---- The document's hooks -------------------------------------------------------------------------------

/** Every element Elbert was shown, by `$id` (what its events name). */
const byId = new Map<number, core.Element>();

let active: core.Element | null = null;
let focusVisible = false;
/** The elements under the pointer, innermost first. */
let hovered: core.Element[] = [];
/** The elements being pressed. */
let pressed: core.Element[] = [];
const captures = new Map<number, core.Element>();

/** `node` changed: it and everything around it are serialised again (up to the first that already will be). */
function markDirty(node: core.Node): void {
  node._dirty = true;
  for (let n = node.parentNode; n && !n._dirty; n = n.parentNode) n._dirty = true;
}

core.hooks.mutated = (node) => {
  markDirty(node);
  for (const p of pagesOf(node)) schedule(p);
  // A focused element that left the document is no longer focused.
  if (active && !active.isConnected) {
    active = null;
    requestFocus(null, false);
  }
};

/**
 * Set when a script measured an element Elbert has not laid out yet. A browser lays out before it answers, so
 * a library places a popover from that one read (MUI's Popover): the next layout report tells it with `resize`,
 * the event it repositions on.
 */
let measuredUnlaid = false;

core.hooks.box = (el) => {
  // The root element is the viewport (`documentElement.clientHeight` is its height, `scrollTop` the document's
  // scroll: Popper.js and every scroll lock read them); `body` is the document, scrolled.
  if (el === document.documentElement || (el === document.body && !layout.boxes.has(el._id))) {
    const root = el === document.documentElement;
    return {
      x: -layout.scrollX,
      y: -layout.scrollY,
      width: layout.width,
      height: root ? layout.height : Math.max(layout.height, layout.scrollHeight),
      scrollWidth: layout.scrollWidth,
      scrollHeight: layout.scrollHeight,
      scrollTop: root ? layout.scrollY : 0,
      scrollLeft: root ? layout.scrollX : 0,
      border: [0, 0, 0, 0],
    };
  }
  const b = layout.boxes.get(el._id);
  if (!b && el.isConnected) measuredUnlaid = true;
  return b ?? null;
};

core.hooks.offsetParent = (el) => {
  const m = layout.metrics.get(el._id);
  if (!layout.boxes.has(el._id) || m?.position === 'fixed') return null;
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p === document.body) return p;
    const pm = layout.metrics.get(p._id);
    if (pm && pm.position !== 'static') return p;
    if (['td', 'th', 'table'].includes(p.localName)) return p;
  }
  return document.body;
};

core.hooks.scrollTo = (el, left, top) => {
  const root = el === document.documentElement || el === document.body || el === document.scrollingElement;
  const id = root ? 0 : el._id;
  const b = root ? null : layout.boxes.get(id);
  // What a read right after sees: clamped to what can scroll.
  if (root) {
    layout.scrollX = Math.max(0, Math.min(left, layout.scrollWidth - layout.width));
    layout.scrollY = Math.max(0, Math.min(top, layout.scrollHeight - layout.height));
  } else if (b) {
    b.scrollLeft = Math.max(0, Math.min(left, b.scrollWidth - b.width));
    b.scrollTop = Math.max(0, Math.min(top, b.scrollHeight - b.height));
  }
  const targets = root ? [...pages.values()] : pagesOf(el);
  for (const p of targets) {
    p.scrolls.set(id, [left, top]);
    p.scrollSeq++;
    schedule(p);
  }
};

core.hooks.activeElement = () => (active?.isConnected ? active : null);

core.hooks.focus = (el, options) => {
  setFocus(el, { fromHost: false, visible: options?.focusVisible ?? focusVisible });
};

core.hooks.state = (el, name) => {
  switch (name) {
    case 'focus':
      return el === active;
    case 'focus-visible':
      return el === active && focusVisible;
    case 'focus-within':
      return !!active && el.contains(active);
    case 'hover':
      return hovered.includes(el);
    case 'active':
      return pressed.includes(el);
    case 'checked':
      return el instanceof core.HTMLInputElement
        ? (el.type === 'checkbox' || el.type === 'radio') && el.checked
        : el instanceof core.HTMLOptionElement && el.selected;
    case 'indeterminate':
      return el instanceof core.HTMLInputElement && el.indeterminate;
    case 'editable':
      return (
        ((el instanceof core.HTMLInputElement || el instanceof core.HTMLTextAreaElement) &&
          !el.hasAttribute('readonly') &&
          !el.disabled) ||
        (el instanceof core.HTMLElement && el.isContentEditable)
      );
    case 'empty-value':
      return (el instanceof core.HTMLInputElement || el instanceof core.HTMLTextAreaElement) && el.value === '';
    case 'open':
      return el.hasAttribute('open');
    case 'popover-open':
      return el.hasAttribute('data-popover-open');
    case 'modal':
      return el.hasAttribute('data-modal');
    case 'defined':
      return true;
    default:
      return false;
  }
};

core.hooks.navigate = (href, _target) => {
  if (!href) return;
  if (href.startsWith('#')) {
    (globalThis as unknown as { location: { hash: string } }).location.hash = href;
    return;
  }
  const api = (
    globalThis as { elbert?: { ui?: { openUrl?: (u: string) => unknown; navigate?: (r: string) => unknown } } }
  ).elbert;
  if (/^https?:/i.test(href)) api?.ui?.openUrl?.(href);
  else if (href.startsWith('/')) api?.ui?.navigate?.(href);
};

core.hooks.capturePointer = (el, id) => {
  captures.set(id, el);
  el.dispatchEvent(new PointerEvent('gotpointercapture', { bubbles: true, pointerId: id }));
};

core.hooks.releasePointer = (el, id) => {
  if (captures.get(id) !== el) return;
  captures.delete(id);
  el.dispatchEvent(new PointerEvent('lostpointercapture', { bubbles: true, pointerId: id }));
};

core.hooks.hasPointerCapture = (el, id) => captures.get(id) === el;

/** A listener added or removed may change what Elbert sends: the page is drawn again. */
listenerHooks.changed = (target) => {
  if (target instanceof core.Node) {
    for (const p of pagesOf(target)) schedule(p);
  } else {
    for (const p of pages.values()) schedule(p);
  }
};

// ---- Focus ------------------------------------------------------------------------------------------------

function requestFocus(el: core.Element | null, visible: boolean, out?: 'next' | 'prev'): void {
  const targets = el ? pagesOf(el) : [...pages.values()];
  for (const p of targets) {
    p.focus = { id: el ? el._id : null, seq: p.focus.seq + 1, visible, out };
    schedule(p);
  }
}

/** Moves focus to `el` (or nowhere) with the events a browser fires: blur, focusout, focus, focusin. */
function setFocus(el: core.Element | null, o: { fromHost: boolean; visible: boolean }): void {
  const old = active?.isConnected ? active : null;
  focusVisible = o.visible;
  if (old === el) {
    if (!o.fromHost && el) requestFocus(el, o.visible);
    return;
  }
  active = el;
  if (old) {
    old.dispatchEvent(new FocusEvent('blur', { relatedTarget: el }));
    old.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: el }));
    markDirty(old);
    for (const p of pagesOf(old)) schedule(p);
  }
  if (el && active === el) {
    el.dispatchEvent(new FocusEvent('focus', { relatedTarget: old }));
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: old }));
    markDirty(el);
  }
  if (!o.fromHost) requestFocus(active, o.visible);
}

/** Whether something can take focus by Tab (not hidden, not disabled, not inert). */
function tabbable(el: core.Element): boolean {
  const t = core.tabIndexOf(el);
  if (t === null || t < 0) return false;
  if (!layout.boxes.has(el._id)) return false;
  for (let n: core.Element | null = el; n; n = n.parentElement) {
    if (n.hasAttribute('inert') || n.hasAttribute('hidden')) return false;
    if (layout.metrics.get(n._id)?.visibility === 'hidden') return false;
  }
  if (el instanceof core.HTMLInputElement && el.type === 'radio' && !el.checked) {
    // A group is one stop: its checked button, else its first.
    const name = el.getAttribute('name');
    if (name) {
      const group = (el.form ?? document)
        .querySelectorAll(`input[type="radio"]`)
        .filter((r) => r.getAttribute('name') === name);
      if (group.some((r) => (r as core.HTMLInputElement).checked) || group[0] !== el) return false;
    }
  }
  return true;
}

/** The next (or previous) Tab stop of the page `from` is in, in the order a browser takes them. */
function nextTabStop(from: core.Element | null, back: boolean, page: DomPage | null): core.Element | null {
  const roots = page ? [page.container, ...partsOf(page)] : [document.body];
  // A modal dialog keeps Tab inside itself.
  const modal = [...roots].reverse().flatMap((r) => r.querySelectorAll('[aria-modal="true"], dialog[data-modal]'))[0];
  const scope = modal ? [modal] : roots;
  const all: core.Element[] = [];
  for (const r of scope) for (const e of r.querySelectorAll('*')) if (tabbable(e)) all.push(e);
  const index = (e: core.Element) => core.tabIndexOf(e) ?? 0;
  const positive = all.filter((e) => index(e) > 0).sort((a, b) => index(a) - index(b));
  const order = [...positive, ...all.filter((e) => core.tabIndexOf(e) === 0)];
  if (order.length === 0) return null;
  const at = from ? order.indexOf(from) : -1;
  if (at < 0) return back ? order[order.length - 1] : order[0];
  const next = at + (back ? -1 : 1);
  if (next < 0 || next >= order.length) return modal ? order[back ? order.length - 1 : 0] : null;
  return order[next];
}

// ---- Serialising ------------------------------------------------------------------------------------------

/** The kinds of input a page listens for: Elbert sends only those. */
interface Interest {
  moves: boolean;
  keys: boolean;
}

/** Listeners that need every move of the pointer. Over, out, enter and leave need only a change of what it is
 * over, which Elbert always sends. */
const MOVE_TYPES = new Set(['mousemove', 'pointermove']);

const MOVE_PROPS = new Set(['onMouseMove', 'onPointerMove', 'onMouseMoveCapture', 'onPointerMoveCapture']);

let reactPropsKey: string | null = null;

/** The props React gave an element (`__reactProps$…`), or null for one React didn't make. */
function reactProps(el: core.Node): Record<string, unknown> | null {
  if (reactPropsKey)
    return ((el as unknown as Record<string, unknown>)[reactPropsKey] as Record<string, unknown>) ?? null;
  for (const k of Object.keys(el)) {
    if (k.startsWith('__reactProps$')) {
      reactPropsKey = k;
      watchComponentProps(k);
      return (el as unknown as Record<string, unknown>)[k] as Record<string, unknown>;
    }
  }
  return null;
}

/**
 * React changes an element's props by replacing the props object it keeps on the element, with no call into
 * the document when only handlers (or an Elbert component's objects) changed: a setter on that key tells the
 * page, which serialises the element again.
 */
function watchComponentProps(key: string): void {
  const store = Symbol('reactProps');
  Object.defineProperty(core.Element.prototype, key, {
    configurable: true,
    get(this: Record<symbol, unknown>) {
      return this[store];
    },
    set(this: core.Element & Record<symbol, unknown>, v: unknown) {
      this[store] = v;
      core.hooks.mutated(this);
    },
  });
  // The components made before the key was known keep their props as plain properties: move them.
  const walk = (n: core.Node) => {
    for (const k of n._kids) {
      if (Object.hasOwn(k, key)) {
        const v = (k as unknown as Record<string, unknown>)[key];
        delete (k as unknown as Record<string, unknown>)[key];
        (k as unknown as Record<string, unknown>)[key] = v;
      }
      walk(k);
    }
  };
  walk(document);
}

/** An Elbert component's element (`elbert-button`): its props are React's, not attributes. */
export class ElbertComponent extends core.HTMLElement {}

// React sets a custom element's prop as a property when the element has one by that name (`title`, `hidden`,
// `disabled`…): the read-only ones take the value and drop it (the props are read from React, not from here).
for (
  let proto = core.HTMLElement.prototype;
  proto && proto !== Object.prototype;
  proto = Object.getPrototypeOf(proto)
) {
  for (const [name, d] of Object.entries(Object.getOwnPropertyDescriptors(proto))) {
    if (d.get && !d.set && !Object.hasOwn(ElbertComponent.prototype, name)) {
      Object.defineProperty(ElbertComponent.prototype, name, { get: d.get, set() {}, configurable: true });
    }
  }
}

/** `<Bound value={…}/>`: a value of the player's, as text. */
export class ElbertBound extends core.HTMLElement {}

const originalCreate = core.Document.prototype.createElement;
core.Document.prototype.createElement = function (
  this: core.Document,
  name: string,
  options?: { is?: string },
): core.Element {
  const lower = String(name).toLowerCase();
  if (lower === 'elbert-bound') return new ElbertBound(this, lower, core.HTML_NS);
  if (COMPONENTS.has(lower)) return new ElbertComponent(this, lower, core.HTML_NS);
  return originalCreate.call(this, name, options);
};

const BOOLEAN_ATTRS = new Set([
  'disabled',
  'checked',
  'selected',
  'readonly',
  'required',
  'hidden',
  'multiple',
  'open',
  'autofocus',
  'inert',
  'novalidate',
  'controls',
  'loop',
  'muted',
  'reversed',
  'async',
  'defer',
  'nomodule',
  'allowfullscreen',
  'formnovalidate',
  'default',
  'ismap',
]);

const ATTR_PROPS: Record<string, string> = {
  class: 'className',
  for: 'htmlFor',
  tabindex: 'tabIndex',
  readonly: 'readOnly',
  maxlength: 'maxLength',
  minlength: 'minLength',
  autofocus: 'autoFocus',
  contenteditable: 'contentEditable',
  colspan: 'colSpan',
  rowspan: 'rowSpan',
  autocomplete: 'autoComplete',
  enterkeyhint: 'enterKeyHint',
  inputmode: 'inputMode',
  spellcheck: 'spellCheck',
  crossorigin: 'crossOrigin',
  srcset: 'srcSet',
  accesskey: 'accessKey',
};

/** Rules a chunk of a CSSOM sheet holds. */
const CHUNK = 96;

type Out = { t: string; k?: string; p: Record<string, unknown> & { children?: Out[] } };

/**
 * The page's part of the document, as the tree Elbert draws: a document (its container and the portals it
 * made, under `body`), or, for a page whose only content is one of Elbert's components (a `ScrollPage` with
 * React inside), that component, so it lays the page out as it would without React; its portals are then
 * drawn over it (`$dom.portals`). Either way the root carries `$dom`.
 */
export function serialize(id: string, dispatch: (ev: HostEvent) => unknown): Out {
  const p = pages.get(id);
  if (!p) return { t: 'Fragment', p: { children: [] } };
  const interest: Interest = { moves: false, keys: false };
  // Sheets: every `<style>` in the document and the adopted ones.
  const sheets: string[] = [];
  for (const s of document.getElementsByTagName('style')) sheetTexts(s as core.HTMLStyleElement, sheets);
  for (const s of document.adoptedStyleSheets) chunkSheet(s, sheets);
  const previous = current;
  current = p;
  let main: Out;
  const portals: Out[] = [];
  try {
    const only = p.container.children.length === 1 ? p.container.children[0] : null;
    const alone =
      only instanceof ElbertComponent &&
      p.container._kids.every((k) => k === only || (k.nodeType === 3 && !(k as core.Text).data.trim()));
    main = (alone ? element(only, interest) : element(p.container, interest)) as Out;
    if (alone) byId.set(p.container._id, p.container);
    for (const n of partsOf(p)) {
      const out = node(n, interest);
      if (out) portals.push({ ...out, p: { ...out.p, $portal: true } });
    }
    for (const t of [document, document.body, document.documentElement] as core.Node[]) {
      for (const type of t.listenedTypes()) if (MOVE_TYPES.has(type)) interest.moves = true;
    }
    for (const type of MOVE_TYPES) if (windowListens(type)) interest.moves = true;
    if (captures.size) interest.moves = true;
    interest.keys = listensForKeys(active);
    const scroll = [...p.scrolls].map(([id, [l, t]]) => [id, l, t]);
    p.scrolls.clear();
    const dom = {
      dispatch,
      sheets,
      focus: p.focus.id,
      focusSeq: p.focus.seq,
      focusVisible: p.focus.visible,
      focusOut: p.focus.out ?? null,
      scroll,
      scrollSeq: p.scrollSeq,
      moves: interest.moves,
      keys: interest.keys,
      title: document.title,
      portals: [] as Out[],
    };
    if (main.t !== 'div' || main.p.$id !== p.container._id) {
      // One of Elbert's components is the page.
      dom.portals = portals;
      return { ...main, p: { ...main.p, $dom: dom } };
    }
    return { t: 'Fragment', p: { $dom: dom, children: [main, ...portals] } };
  } finally {
    current = previous;
  }
}

/** Whether a key pressed now has anyone to hear it beyond React's own root. */
function listensForKeys(from: core.Element | null): boolean {
  for (const t of [document, document.body, document.documentElement] as core.Node[]) {
    if (t.hasListener('keydown')) return true;
  }
  if (windowListens('keydown')) return true;
  for (let n: core.Element | null = from; n; n = n.parentElement) {
    const props = reactProps(n);
    if (props && (props.onKeyDown || props.onKeyDownCapture || props.onKeyUp)) return true;
    if (n.hasListener('keydown') && !(n as Owned)._page) return true;
  }
  return false;
}

function sheetTexts(s: core.HTMLStyleElement, out: string[]): void {
  if (s._cssom && s._sheet) {
    chunkSheet(s._sheet, out);
    return;
  }
  const text = s.textContent ?? '';
  if (text.trim()) out.push(text);
}

/** A CSSOM sheet in chunks of rules: a rule added changes only the last chunk's text (Elbert parses a text it
 * has seen once only once). */
function chunkSheet(sheet: CSSStyleSheet, out: string[]): void {
  const rules = sheet._rules;
  for (let i = 0; i < rules.length; i += CHUNK) {
    let text = '';
    for (const r of rules.slice(i, i + CHUNK)) text += `${r.cssText}\n`;
    out.push(text);
  }
}

function node(n: core.Node, interest: Interest): Out | null {
  if (n.nodeType === 3) {
    n._dirty = false;
    return { t: '#text', p: { v: (n as core.Text).data } };
  }
  if (n.nodeType !== 1) return null;
  return element(n as core.Element, interest);
}

function element(el: core.Element, interest: Interest): Out | null {
  const tag = el.localName;
  if (tag === 'style' || tag === 'script' || tag === 'template' || tag === 'link' || tag === 'meta' || tag === 'title')
    return null;
  byId.set(el._id, el);
  const props = reactProps(el);
  if (el instanceof ElbertBound) {
    el._dirty = false;
    return { t: '#text', p: { v: (props?.value as string) ?? '' } };
  }
  if (!el._dirty && el._ser) {
    if (el._moves) interest.moves = true;
    return el._ser as Out;
  }
  // What this element and the ones inside it listen for, kept with what it serialised to.
  const sub: Interest = { moves: false, keys: false };
  if (props) for (const k in props) if (MOVE_PROPS.has(k)) sub.moves = true;
  for (const t of el.listenedTypes()) if (MOVE_TYPES.has(t) && !(el as Owned)._page) sub.moves = true;
  const name = COMPONENTS.get(tag);
  const out =
    name && el instanceof ElbertComponent ? component(el, name, props ?? {}, sub) : plain(el, tag, props, sub);
  el._moves = sub.moves;
  if (sub.moves) interest.moves = true;
  el._dirty = false;
  el._ser = out;
  return out;
}

function plain(el: core.Element, tag: string, props: Record<string, unknown> | null, interest: Interest): Out {
  const p: Out['p'] = { $id: el._id };
  const svg = el.namespaceURI === core.SVG_NS;
  for (const a of el._attrs.values()) {
    const n = a.name;
    if (n === 'style') continue;
    if (svg) {
      p[n === 'class' ? 'className' : n] = a.value;
      continue;
    }
    const prop = ATTR_PROPS[n] ?? n;
    if (prop === 'tabIndex') p.tabIndex = Number(a.value);
    else if (BOOLEAN_ATTRS.has(n)) p[prop] = true;
    else p[prop] = a.value;
  }
  if (el._style?.length) p.style = el._style.toObject();
  // Live state a browser keeps on the element, not in its attributes.
  if (el instanceof core.HTMLInputElement) {
    if (el.type === 'checkbox' || el.type === 'radio') {
      p.checked = el.checked;
      if (el.indeterminate) p.indeterminate = true;
    } else p.value = el.value;
  } else if (el instanceof core.HTMLTextAreaElement || el instanceof core.HTMLSelectElement) {
    p.value = el.value;
  } else if (el instanceof core.HTMLOptionElement) {
    if (el.selected) p.selected = true;
    else delete p.selected;
  }
  // `onClick={action('next')}` inside a theme's player.
  const click = props?.onClick as { $action?: string } | undefined;
  if (click && typeof click === 'object' && typeof click.$action === 'string') p.onClick = click;
  if (el === active) p.$focused = true;
  const seq = (el as Typed)._inputSeq;
  if (seq !== undefined) p.$seq = seq;

  const kids: Out[] = [];
  const source = el instanceof core.HTMLTemplateElement ? [] : el._kids;
  for (const k of source) {
    const o = node(k, interest);
    if (o) kids.push(o);
  }
  p.children = kids;
  return { t: tag, k: String(el._id), p };
}

/** An Elbert component with React's props: handlers run as a discrete event (so React draws at once). */
function component(el: core.Element, name: string, props: Record<string, unknown>, interest: Interest): Out {
  const p: Out['p'] = {};
  for (const k of Object.keys(props)) {
    if (k === 'children' || k === 'ref' || k === 'key') continue;
    const v = props[k];
    if (v === undefined) continue;
    p[k] = prop(v);
  }
  const kids: Out[] = [];
  for (const k of el._kids) {
    const o = node(k, interest);
    if (o) kids.push(o);
  }
  p.children = kids;
  return { t: name, k: String(el._id), p };
}

/** A handler of an Elbert component, run as a discrete event (one per function, so it keeps its identity). */
const discrete = new WeakMap<(...a: unknown[]) => unknown, (...a: unknown[]) => unknown>();

/** A prop of an Elbert component: functions as discrete handlers, React elements as nodes. What holds neither
 * is passed as it is (a track list's thousands of rows are only walked, a `Date` is left alone). */
function prop(v: unknown): unknown {
  if (typeof v === 'function') {
    const fn = v as (...a: unknown[]) => unknown;
    let w = discrete.get(fn);
    if (!w) {
      w = (...args: unknown[]) => asEvent('click', () => fn(...args));
      discrete.set(fn, w);
    }
    return w;
  }
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) {
    let out: unknown[] | undefined;
    v.forEach((x, i) => {
      const n = prop(x);
      if (n !== x) {
        out ??= v.slice();
        out[i] = n;
      }
    });
    return out ?? v;
  }
  const el = v as { $$typeof?: symbol };
  if (typeof el.$$typeof === 'symbol') return toNode(el);
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return v;
  let out: Record<string, unknown> | undefined;
  for (const [k, x] of Object.entries(v)) {
    const n = prop(x);
    if (n !== x) {
      out ??= { ...(v as Record<string, unknown>) };
      out[k] = n;
    }
  }
  return out ?? v;
}

/** A React element given as a component's prop (`trailing={<Icon/>}`), as a node: its function components
 * are called as plain functions (their hooks don't run there), host elements become nodes. */
function toNode(value: unknown): unknown {
  if (value === null || value === undefined || typeof value === 'boolean') return null;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(toNode).filter((x) => x !== null);
  const el = value as { $$typeof?: symbol; type?: unknown; props?: Record<string, unknown>; key?: string | null };
  if (typeof el.$$typeof !== 'symbol') return prop(value);
  const props = el.props ?? {};
  if (typeof el.type === 'string') {
    const type = COMPONENTS.get(el.type) ?? el.type;
    const out: Out = { t: type, p: {} };
    for (const [k, v] of Object.entries(props)) {
      if (k === 'children' || k === 'ref' || k === 'key') continue;
      out.p[k] = prop(v);
    }
    const kids: Out[] = [];
    const flat = (c: unknown): void => {
      if (c === null || c === undefined || typeof c === 'boolean') return;
      if (Array.isArray(c)) c.forEach(flat);
      else if (typeof c === 'string' || typeof c === 'number') kids.push({ t: '#text', p: { v: String(c) } });
      else {
        const n = toNode(c);
        if (Array.isArray(n)) for (const x of n) kids.push(x as Out);
        else if (n) kids.push(n as Out);
      }
    };
    flat(props.children);
    out.p.children = kids;
    if (el.key != null) out.k = String(el.key);
    return out;
  }
  if (typeof el.type === 'function') return toNode((el.type as (p: unknown) => unknown)(props));
  // A fragment or a context provider: its children.
  const kids = props.children;
  return Array.isArray(kids) ? kids.map(toNode).filter((x) => x !== null) : toNode(kids);
}

// ---- Input from Elbert ------------------------------------------------------------------------------------

interface Mods {
  shift?: boolean;
  ctrl?: boolean;
  alt?: boolean;
  meta?: boolean;
}

export type HostEvent =
  | ({
      type: 'pointer';
      kind: 'down' | 'up' | 'move' | 'leave';
      target: number | null;
      x: number;
      y: number;
      button?: number;
      detail?: number;
    } & Mods)
  | ({ type: 'key'; kind: 'down' | 'up'; key: string; code?: string; repeat?: boolean } & Mods)
  | { type: 'input'; target: number; value: string; seq?: number }
  | { type: 'change'; target: number; value: string }
  | { type: 'focus'; target: number | null; visible?: boolean }
  | { type: 'wheel'; target: number | null; x: number; y: number; dx: number; dy: number }
  | {
      type: 'layout';
      vp: [number, number, number, number, number, number, number?, number?];
      boxes: number[][];
      gone?: number[];
    };

/** Runs `fn` as a DOM event of `type` (React reads `window.event` for how urgent its updates are). */
function asEvent<T>(type: string, fn: () => T): T {
  const g = globalThis as { event?: unknown };
  const previous = g.event;
  g.event = { type };
  try {
    return fn();
  } finally {
    g.event = previous;
  }
}

/** Elbert's input for a page. */
export function dispatch(id: string, ev: HostEvent): void {
  const p = pages.get(id);
  if (!p) return;
  const previous = current;
  current = p;
  try {
    switch (ev.type) {
      case 'pointer':
        pointer(p, ev);
        break;
      case 'key':
        key(p, ev);
        break;
      case 'input':
      case 'change':
        typed(ev);
        break;
      case 'focus': {
        const el = ev.target === null ? null : (byId.get(ev.target) ?? null);
        if (el !== active) setFocus(el, { fromHost: true, visible: ev.visible ?? false });
        break;
      }
      case 'wheel': {
        const el = (ev.target !== null && byId.get(ev.target)) || document.body;
        el.dispatchEvent(
          new (globalThis as unknown as { WheelEvent: typeof MouseEvent }).WheelEvent('wheel', {
            bubbles: true,
            cancelable: true,
            clientX: ev.x,
            clientY: ev.y,
            deltaX: ev.dx,
            deltaY: ev.dy,
          } as never),
        );
        break;
      }
      case 'layout':
        report(ev);
        break;
    }
  } finally {
    current = previous;
  }
}

const POSITIONS = ['static', 'relative', 'absolute', 'fixed', 'sticky'];
const DISPLAYS = [
  'block',
  'inline',
  'inline-block',
  'flex',
  'inline-flex',
  'grid',
  'inline-grid',
  'none',
  'list-item',
  'table',
  'contents',
];
const OVERFLOWS = ['visible', 'hidden', 'scroll', 'auto', 'clip'];

/** A layout report: boxes, the page's size and scroll. */
function report(ev: Extract<HostEvent, { type: 'layout' }>): void {
  const [w, h, sx, sy, sw, sh, dark, reduced] = ev.vp;
  const resized = w !== layout.width || h !== layout.height;
  const themed =
    (dark !== undefined && !!dark !== layout.dark) || (reduced !== undefined && !!reduced !== layout.reducedMotion);
  const docScrolled = sx !== layout.scrollX || sy !== layout.scrollY;
  layout.width = w;
  layout.height = h;
  layout.scrollX = sx;
  layout.scrollY = sy;
  layout.scrollWidth = sw;
  layout.scrollHeight = sh;
  if (dark !== undefined) layout.dark = !!dark;
  if (reduced !== undefined) layout.reducedMotion = !!reduced;
  const scrolled: core.Element[] = [];
  let appeared = false;
  for (const b of ev.boxes) {
    // [id, x, y, w, h, scrollW, scrollH, scrollTop, scrollLeft, border×4, padding×4, position, display, overflowX, overflowY, hidden]
    const id = b[0];
    const old = layout.boxes.get(id);
    if (!old) appeared = true;
    const box: core.Box = {
      x: b[1],
      y: b[2],
      width: b[3],
      height: b[4],
      scrollWidth: b[5],
      scrollHeight: b[6],
      scrollTop: b[7],
      scrollLeft: b[8],
      border: [b[9], b[10], b[11], b[12]],
    };
    if (old && (old.scrollTop !== box.scrollTop || old.scrollLeft !== box.scrollLeft)) {
      const el = byId.get(id);
      if (el) scrolled.push(el);
    }
    layout.boxes.set(id, box);
    layout.metrics.set(id, {
      padding: [b[13], b[14], b[15], b[16]],
      position: POSITIONS[b[17]] ?? 'static',
      display: DISPLAYS[b[18]] ?? 'block',
      overflowX: OVERFLOWS[b[19]] ?? 'visible',
      overflowY: OVERFLOWS[b[20]] ?? 'visible',
      visibility: b[21] ? 'hidden' : 'visible',
    });
  }
  for (const id of ev.gone ?? []) {
    layout.boxes.delete(id);
    layout.metrics.delete(id);
  }
  // Elements that are gone for good.
  if (byId.size > 4 * (layout.boxes.size + 64)) {
    for (const [id, el] of byId) if (!el.isConnected) byId.delete(id);
  }
  for (const el of scrolled) el.dispatchEvent(new Event('scroll'));
  if (docScrolled) document.dispatchEvent(new Event('scroll', { bubbles: true }));
  // Only for elements that are new in this report: what was measured too early has a size now.
  const late = measuredUnlaid && appeared;
  measuredUnlaid = false;
  if (resized || late) dispatchWindow(new Event('resize'));
  if (resized || themed) mediaChanged();
  layoutChanged();
}

function mouseInit(
  ev: Extract<HostEvent, { type: 'pointer' }>,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX: ev.x,
    clientY: ev.y,
    screenX: ev.x,
    screenY: ev.y,
    button: ev.button ?? 0,
    buttons: buttonsDown,
    detail: ev.detail ?? 0,
    shiftKey: !!ev.shift,
    ctrlKey: !!ev.ctrl,
    altKey: !!ev.alt,
    metaKey: !!ev.meta,
    pointerId: 1,
    pointerType: 'mouse',
    isPrimary: true,
    width: 1,
    height: 1,
    pressure: buttonsDown ? 0.5 : 0,
    view: globalThis,
    ...extra,
  };
}

let buttonsDown = 0;
let downTarget: core.Element | null = null;
let lastPointer: { x: number; y: number } | null = null;

function chainOf(el: core.Element | null): core.Element[] {
  const out: core.Element[] = [];
  for (let n = el; n; n = n.parentElement) out.push(n);
  return out;
}

function commonAncestor(a: core.Element, b: core.Element): core.Element | null {
  const chain = chainOf(a);
  for (let n: core.Element | null = b; n; n = n.parentElement) if (chain.includes(n)) return n;
  return null;
}

/** The pointer moved onto `target`: out/leave on what it left, over/enter on what it reached. */
function hoverTo(target: core.Element | null, ev: Extract<HostEvent, { type: 'pointer' }>): void {
  const old = hovered[0] ?? null;
  if (old === target) return;
  const next = chainOf(target);
  const left = hovered.filter((e) => !next.includes(e));
  const entered = next.filter((e) => !hovered.includes(e));
  hovered = next;
  if (old?.isConnected) {
    old.dispatchEvent(new PointerEvent('pointerout', mouseInit(ev, { relatedTarget: target }) as never));
    old.dispatchEvent(new MouseEvent('mouseout', mouseInit(ev, { relatedTarget: target }) as never));
  }
  for (const e of left) {
    e.dispatchEvent(
      new PointerEvent(
        'pointerleave',
        mouseInit(ev, { bubbles: false, cancelable: false, relatedTarget: target }) as never,
      ),
    );
    e.dispatchEvent(
      new MouseEvent(
        'mouseleave',
        mouseInit(ev, { bubbles: false, cancelable: false, relatedTarget: target }) as never,
      ),
    );
  }
  if (target) {
    target.dispatchEvent(new PointerEvent('pointerover', mouseInit(ev, { relatedTarget: old }) as never));
    target.dispatchEvent(new MouseEvent('mouseover', mouseInit(ev, { relatedTarget: old }) as never));
  }
  for (const e of entered.reverse()) {
    e.dispatchEvent(
      new PointerEvent(
        'pointerenter',
        mouseInit(ev, { bubbles: false, cancelable: false, relatedTarget: old }) as never,
      ),
    );
    e.dispatchEvent(
      new MouseEvent('mouseenter', mouseInit(ev, { bubbles: false, cancelable: false, relatedTarget: old }) as never),
    );
  }
}

/** The element a press makes focused: the target or the nearest one around it that takes focus. */
function focusableFrom(el: core.Element | null): core.Element | null {
  for (let n = el; n; n = n.parentElement) {
    if (n.hasAttribute('disabled') && n instanceof core.HTMLElement && n.disabled) return null;
    const t = core.tabIndexOf(n);
    if (t !== null) return n;
  }
  return null;
}

function pointer(p: DomPage, ev: Extract<HostEvent, { type: 'pointer' }>): void {
  const hit = ev.target === null ? null : (byId.get(ev.target) ?? null);
  const target = captures.get(1) ?? (hit?.isConnected ? hit : hit ? null : document.body) ?? document.body;
  lastPointer = { x: ev.x, y: ev.y };
  const bit = ev.button === 2 ? 2 : ev.button === 1 ? 4 : 1;
  switch (ev.kind) {
    case 'move': {
      if (!captures.size) hoverTo(hit, ev);
      target.dispatchEvent(new PointerEvent('pointermove', mouseInit(ev) as never));
      target.dispatchEvent(new MouseEvent('mousemove', mouseInit(ev) as never));
      break;
    }
    case 'leave':
      hoverTo(null, ev);
      break;
    case 'down': {
      hoverTo(hit, ev);
      buttonsDown |= bit;
      pressed = chainOf(target);
      downTarget = target;
      const pe = new PointerEvent('pointerdown', mouseInit(ev) as never);
      const go = target.dispatchEvent(pe);
      const md = new MouseEvent('mousedown', mouseInit(ev) as never);
      const ok = go ? target.dispatchEvent(md) : false;
      if (ok) {
        // A press focuses what it lands on (or what takes focus around it), else blurs.
        const f = focusableFrom(target);
        if (f !== active) setFocus(f, { fromHost: false, visible: false });
        else if (f && focusVisible) {
          focusVisible = false;
          requestFocus(f, false);
        }
      }
      if (ev.button === 2) {
        target.dispatchEvent(new MouseEvent('contextmenu', mouseInit(ev) as never));
      }
      markDirty(target);
      schedule(p);
      break;
    }
    case 'up': {
      buttonsDown &= ~bit;
      target.dispatchEvent(new PointerEvent('pointerup', mouseInit(ev) as never));
      target.dispatchEvent(new MouseEvent('mouseup', mouseInit(ev) as never));
      const from = downTarget;
      downTarget = null;
      pressed = [];
      for (const [id, el] of [...captures]) {
        captures.delete(id);
        el.dispatchEvent(new PointerEvent('lostpointercapture', { bubbles: true, pointerId: id }));
      }
      if (from?.isConnected) {
        const at = commonAncestor(from, target);
        if (at) {
          if (ev.button === 0 || ev.button === undefined) {
            core.dispatchClick(at, new MouseEvent('click', mouseInit(ev) as never));
            if ((ev.detail ?? 1) === 2) at.dispatchEvent(new MouseEvent('dblclick', mouseInit(ev) as never));
          } else {
            at.dispatchEvent(new MouseEvent('auxclick', mouseInit(ev) as never));
          }
        }
      }
      schedule(p);
      break;
    }
  }
}

function key(p: DomPage, ev: Extract<HostEvent, { type: 'key' }>): void {
  const target = (active?.isConnected ? active : null) ?? document.body;
  const init = {
    bubbles: true,
    cancelable: true,
    composed: true,
    key: ev.key,
    code: ev.code ?? codeOf(ev.key),
    repeat: !!ev.repeat,
    shiftKey: !!ev.shift,
    ctrlKey: !!ev.ctrl,
    altKey: !!ev.alt,
    metaKey: !!ev.meta,
    view: globalThis,
  };
  const ok = target.dispatchEvent(new KeyboardEvent(ev.kind === 'down' ? 'keydown' : 'keyup', init));
  if (!ok) return;
  const tag = target.localName;
  const type = target instanceof core.HTMLInputElement ? target.type : '';
  if (ev.kind === 'down') {
    if (ev.key === 'Tab' && !ev.ctrl && !ev.alt && !ev.meta) {
      const next = nextTabStop(target === document.body ? null : target, !!ev.shift, p);
      if (next) setFocus(next, { fromHost: false, visible: true });
      else {
        setFocus(null, { fromHost: true, visible: true });
        requestFocus(null, true, ev.shift ? 'prev' : 'next');
      }
      return;
    }
    if (ev.key === 'Enter') {
      const pressable =
        tag === 'button' ||
        tag === 'summary' ||
        (tag === 'a' && target.hasAttribute('href')) ||
        (tag === 'input' && ['button', 'submit', 'reset', 'image'].includes(type));
      if (pressable) {
        (target as core.HTMLElement).click();
      } else if (tag === 'input' && (target as core.HTMLInputElement).form) {
        const form = (target as core.HTMLInputElement).form as core.HTMLFormElement;
        const submitter = form.querySelector('button:not([type]), button[type="submit"], input[type="submit"]');
        if (submitter) (submitter as core.HTMLElement).click();
        else form.requestSubmit();
      }
    }
    if (
      ev.key === ' ' &&
      (tag === 'button' || (tag === 'input' && ['checkbox', 'radio', 'button', 'submit', 'reset'].includes(type)))
    ) {
      pressed = chainOf(target);
    }
  } else if (
    ev.key === ' ' &&
    (tag === 'button' || (tag === 'input' && ['checkbox', 'radio', 'button', 'submit', 'reset'].includes(type)))
  ) {
    pressed = [];
    (target as core.HTMLElement).click();
  }
}

const CODES: Record<string, string> = {
  ' ': 'Space',
  Enter: 'Enter',
  Escape: 'Escape',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Delete',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
};

function codeOf(key: string): string {
  if (CODES[key]) return CODES[key];
  if (/^[a-z]$/i.test(key)) return `Key${key.toUpperCase()}`;
  if (/^\d$/.test(key)) return `Digit${key}`;
  return key;
}

type Typed = core.Element & { _inputSeq?: number };

/** Text typed into a field, or an option picked: the value changes as typing would change it (not through the
 * element's own `value`, which React watches), then `input` (and `change`) say so. */
function typed(ev: { type: 'input' | 'change'; target: number; value: string; seq?: number }): void {
  const el = byId.get(ev.target);
  if (!el) return;
  // Which keystroke the value answers: a draw made before it reached the document is older than the field.
  if (typeof ev.seq === 'number') (el as Typed)._inputSeq = ev.seq;
  const proto =
    el instanceof core.HTMLInputElement
      ? core.HTMLInputElement.prototype
      : el instanceof core.HTMLTextAreaElement
        ? core.HTMLTextAreaElement.prototype
        : el instanceof core.HTMLSelectElement
          ? core.HTMLSelectElement.prototype
          : null;
  if (!proto) return;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter?.call(el, ev.value);
  el.dispatchEvent(
    new InputEvent('input', { bubbles: true, composed: true, data: ev.value, inputType: 'insertText' } as never),
  );
  if (
    ev.type === 'change' ||
    el instanceof core.HTMLSelectElement ||
    (el instanceof core.HTMLInputElement && el.type === 'range')
  ) {
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

/** For tests: where the pointer last was. */
export function pointerPosition(): { x: number; y: number } | null {
  return lastPointer;
}

/** For tests and the dev tools: an element by the id Elbert knows it by. */
export function elementById(id: number): core.Element | undefined {
  return byId.get(id);
}

export type { Target };
export { document, layout };
