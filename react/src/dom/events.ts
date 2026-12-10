/**
 * DOM events: `EventTarget` with capture, target and bubble phases, and the event classes libraries make
 * (`new MouseEvent(...)`) or read (`instanceof KeyboardEvent`).
 */

type Listener = ((e: Event) => unknown) | { handleEvent(e: Event): unknown };

interface Entry {
  fn: Listener;
  capture: boolean;
  once: boolean;
  passive: boolean;
  signal?: AbortSignalLike;
}

interface AbortSignalLike {
  aborted: boolean;
  addEventListener(type: 'abort', fn: () => void): void;
}

/** What the host listens for: called when a listener is added or removed anywhere. */
export const listenerHooks: { changed: (target: EventTarget, type: string) => void } = { changed: () => {} };

const LISTENERS = Symbol('listeners');

export class EventTarget {
  [LISTENERS]?: Map<string, Entry[]>;

  addEventListener(type: string, fn: Listener | null, options?: boolean | AddEventListenerOptionsLike): void {
    if (!fn) return;
    const o = typeof options === 'object' && options !== null ? options : { capture: options === true };
    const capture = !!o.capture;
    this[LISTENERS] ??= new Map<string, Entry[]>();
    const map = this[LISTENERS];
    const list = map.get(type) ?? [];
    if (list.some((e) => e.fn === fn && e.capture === capture)) return;
    const entry: Entry = { fn, capture, once: !!o.once, passive: !!o.passive, signal: o.signal };
    if (o.signal?.aborted) return;
    list.push(entry);
    map.set(type, list);
    o.signal?.addEventListener('abort', () => this.removeEventListener(type, fn, { capture }));
    listenerHooks.changed(this, type);
  }

  removeEventListener(type: string, fn: Listener | null, options?: boolean | { capture?: boolean }): void {
    const capture = typeof options === 'object' && options !== null ? !!options.capture : options === true;
    const list = this[LISTENERS]?.get(type);
    if (!list) return;
    const i = list.findIndex((e) => e.fn === fn && e.capture === capture);
    if (i >= 0) {
      list.splice(i, 1);
      if (list.length === 0) this[LISTENERS]?.delete(type);
      listenerHooks.changed(this, type);
    }
  }

  /** Whether anything listens for `type` here. */
  hasListener(type: string): boolean {
    return (this[LISTENERS]?.get(type)?.length ?? 0) > 0;
  }

  listenedTypes(): string[] {
    return this[LISTENERS] ? [...this[LISTENERS].keys()] : [];
  }

  /** The targets an event at this one passes through, outermost last (overridden by nodes). */
  eventParent(_e: Event): EventTarget | null {
    return null;
  }

  dispatchEvent(event: Event): boolean {
    const path: EventTarget[] = [];
    for (let t: EventTarget | null = this; t; t = t.eventParent(event)) path.push(t);
    event._path = path;
    event.target ??= this;
    event._dispatching = true;
    const g = globalThis as { event?: Event };
    const previous = g.event;
    g.event = event;
    try {
      // Capture: from the outermost down to the target's parent.
      for (let i = path.length - 1; i > 0 && !event._stop; i--) invoke(path[i], event, 1, true);
      if (!event._stop) invoke(path[0], event, 2, null);
      if (event.bubbles) for (let i = 1; i < path.length && !event._stop; i++) invoke(path[i], event, 3, false);
    } finally {
      g.event = previous;
      event._dispatching = false;
      event.eventPhase = 0;
      event.currentTarget = null;
    }
    return !event.defaultPrevented;
  }
}

interface AddEventListenerOptionsLike {
  capture?: boolean;
  once?: boolean;
  passive?: boolean;
  signal?: AbortSignalLike;
}

function invoke(target: EventTarget, event: Event, phase: number, capture: boolean | null) {
  const list = target[LISTENERS]?.get(event.type);
  // The inline `on<type>` handler (`img.onload = …`) answers in the bubble or target phase.
  const inline = capture !== true ? (target as unknown as Record<string, unknown>)[`on${event.type}`] : undefined;
  if (!list?.length && typeof inline !== 'function') return;
  event.eventPhase = phase;
  event.currentTarget = target;
  for (const entry of list ? list.slice() : []) {
    if (capture !== null && entry.capture !== capture) continue;
    if (entry.once) target.removeEventListener(event.type, entry.fn, { capture: entry.capture });
    event._passive = entry.passive;
    try {
      if (typeof entry.fn === 'function') entry.fn.call(target, event);
      else entry.fn.handleEvent(event);
    } catch (e) {
      console.error(e);
    }
    event._passive = false;
    if (event._stopNow) return;
  }
  if (typeof inline === 'function') {
    try {
      const r = (inline as (e: Event) => unknown).call(target, event);
      if (r === false) event.preventDefault();
    } catch (e) {
      console.error(e);
    }
  }
}

export interface EventInit {
  bubbles?: boolean;
  cancelable?: boolean;
  composed?: boolean;
}

export class Event {
  static readonly NONE = 0;
  static readonly CAPTURING_PHASE = 1;
  static readonly AT_TARGET = 2;
  static readonly BUBBLING_PHASE = 3;
  readonly NONE = 0;
  readonly CAPTURING_PHASE = 1;
  readonly AT_TARGET = 2;
  readonly BUBBLING_PHASE = 3;

  type: string;
  bubbles: boolean;
  cancelable: boolean;
  composed: boolean;
  defaultPrevented = false;
  eventPhase = 0;
  target: EventTarget | null = null;
  currentTarget: EventTarget | null = null;
  timeStamp: number;
  isTrusted = false;
  returnValue = true;
  _path: EventTarget[] = [];
  _stop = false;
  _stopNow = false;
  _passive = false;
  _dispatching = false;

  constructor(type: string, init: EventInit = {}) {
    this.type = String(type);
    this.bubbles = !!init.bubbles;
    this.cancelable = !!init.cancelable;
    this.composed = !!init.composed;
    this.timeStamp = typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  get srcElement(): EventTarget | null {
    return this.target;
  }

  get cancelBubble(): boolean {
    return this._stop;
  }

  set cancelBubble(v: boolean) {
    if (v) this._stop = true;
  }

  preventDefault(): void {
    if (this.cancelable && !this._passive) {
      this.defaultPrevented = true;
      this.returnValue = false;
    }
  }

  stopPropagation(): void {
    this._stop = true;
  }

  stopImmediatePropagation(): void {
    this._stop = true;
    this._stopNow = true;
  }

  composedPath(): EventTarget[] {
    return this._dispatching ? this._path.slice() : [];
  }

  /** The old way to make one (`document.createEvent('Event')`). */
  initEvent(type: string, bubbles = false, cancelable = false): void {
    this.type = type;
    this.bubbles = bubbles;
    this.cancelable = cancelable;
  }
}

export class CustomEvent<T = unknown> extends Event {
  detail: T;
  constructor(type: string, init: EventInit & { detail?: T } = {}) {
    super(type, init);
    this.detail = init.detail as T;
  }
  initCustomEvent(type: string, bubbles: boolean, cancelable: boolean, detail: T): void {
    this.initEvent(type, bubbles, cancelable);
    this.detail = detail;
  }
}

export interface UIEventInit extends EventInit {
  view?: unknown;
  detail?: number;
}

export class UIEvent extends Event {
  view: unknown;
  detail: number;
  which = 0;
  constructor(type: string, init: UIEventInit = {}) {
    super(type, init);
    this.view = init.view ?? globalThis;
    this.detail = init.detail ?? 0;
  }
}

export interface ModifierInit extends UIEventInit {
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
}

export class FocusEvent extends UIEvent {
  relatedTarget: EventTarget | null;
  constructor(type: string, init: UIEventInit & { relatedTarget?: EventTarget | null } = {}) {
    super(type, init);
    this.relatedTarget = init.relatedTarget ?? null;
  }
}

export interface MouseEventInit extends ModifierInit {
  screenX?: number;
  screenY?: number;
  clientX?: number;
  clientY?: number;
  movementX?: number;
  movementY?: number;
  button?: number;
  buttons?: number;
  relatedTarget?: EventTarget | null;
}

export class MouseEvent extends UIEvent {
  screenX: number;
  screenY: number;
  clientX: number;
  clientY: number;
  movementX: number;
  movementY: number;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  button: number;
  buttons: number;
  relatedTarget: EventTarget | null;
  constructor(type: string, init: MouseEventInit = {}) {
    super(type, init);
    this.clientX = init.clientX ?? 0;
    this.clientY = init.clientY ?? 0;
    this.screenX = init.screenX ?? this.clientX;
    this.screenY = init.screenY ?? this.clientY;
    this.movementX = init.movementX ?? 0;
    this.movementY = init.movementY ?? 0;
    this.ctrlKey = !!init.ctrlKey;
    this.shiftKey = !!init.shiftKey;
    this.altKey = !!init.altKey;
    this.metaKey = !!init.metaKey;
    this.button = init.button ?? 0;
    this.buttons = init.buttons ?? 0;
    this.relatedTarget = init.relatedTarget ?? null;
    this.which = this.button + 1;
  }
  get pageX(): number {
    return this.clientX;
  }
  get pageY(): number {
    return this.clientY;
  }
  get x(): number {
    return this.clientX;
  }
  get y(): number {
    return this.clientY;
  }
  get offsetX(): number {
    const t = this.target as { getBoundingClientRect?: () => { left: number } } | null;
    return this.clientX - (t?.getBoundingClientRect?.().left ?? 0);
  }
  get offsetY(): number {
    const t = this.target as { getBoundingClientRect?: () => { top: number } } | null;
    return this.clientY - (t?.getBoundingClientRect?.().top ?? 0);
  }
  getModifierState(key: string): boolean {
    return (
      (key === 'Control' && this.ctrlKey) ||
      (key === 'Shift' && this.shiftKey) ||
      (key === 'Alt' && this.altKey) ||
      (key === 'Meta' && this.metaKey)
    );
  }
  initMouseEvent(type: string, bubbles: boolean, cancelable: boolean): void {
    this.initEvent(type, bubbles, cancelable);
  }
}

export interface PointerEventInit extends MouseEventInit {
  pointerId?: number;
  pointerType?: string;
  isPrimary?: boolean;
  width?: number;
  height?: number;
  pressure?: number;
}

export class PointerEvent extends MouseEvent {
  pointerId: number;
  pointerType: string;
  isPrimary: boolean;
  width: number;
  height: number;
  pressure: number;
  tangentialPressure = 0;
  tiltX = 0;
  tiltY = 0;
  twist = 0;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.pointerType = init.pointerType ?? 'mouse';
    this.isPrimary = init.isPrimary ?? true;
    this.width = init.width ?? 1;
    this.height = init.height ?? 1;
    this.pressure = init.pressure ?? (this.buttons ? 0.5 : 0);
  }
  getCoalescedEvents(): PointerEvent[] {
    return [this];
  }
  getPredictedEvents(): PointerEvent[] {
    return [];
  }
}

export class WheelEvent extends MouseEvent {
  static readonly DOM_DELTA_PIXEL = 0;
  static readonly DOM_DELTA_LINE = 1;
  static readonly DOM_DELTA_PAGE = 2;
  deltaX: number;
  deltaY: number;
  deltaZ: number;
  deltaMode: number;
  constructor(
    type: string,
    init: MouseEventInit & { deltaX?: number; deltaY?: number; deltaZ?: number; deltaMode?: number } = {},
  ) {
    super(type, init);
    this.deltaX = init.deltaX ?? 0;
    this.deltaY = init.deltaY ?? 0;
    this.deltaZ = init.deltaZ ?? 0;
    this.deltaMode = init.deltaMode ?? 0;
  }
}

export interface KeyboardEventInit extends ModifierInit {
  key?: string;
  code?: string;
  location?: number;
  repeat?: boolean;
  isComposing?: boolean;
  keyCode?: number;
  charCode?: number;
}

/** The legacy `keyCode` of a key, which older libraries still compare. */
const KEY_CODES: Record<string, number> = {
  Backspace: 8,
  Tab: 9,
  Enter: 13,
  Shift: 16,
  Control: 17,
  Alt: 18,
  Pause: 19,
  CapsLock: 20,
  Escape: 27,
  ' ': 32,
  PageUp: 33,
  PageDown: 34,
  End: 35,
  Home: 36,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
  Insert: 45,
  Delete: 46,
  Meta: 91,
  ContextMenu: 93,
};

export class KeyboardEvent extends UIEvent {
  static readonly DOM_KEY_LOCATION_STANDARD = 0;
  key: string;
  code: string;
  location: number;
  repeat: boolean;
  isComposing: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  keyCode: number;
  charCode: number;
  constructor(type: string, init: KeyboardEventInit = {}) {
    super(type, init);
    this.key = init.key ?? '';
    this.code = init.code ?? '';
    this.location = init.location ?? 0;
    this.repeat = !!init.repeat;
    this.isComposing = !!init.isComposing;
    this.ctrlKey = !!init.ctrlKey;
    this.shiftKey = !!init.shiftKey;
    this.altKey = !!init.altKey;
    this.metaKey = !!init.metaKey;
    const single = this.key.length === 1 ? this.key.toUpperCase().charCodeAt(0) : 0;
    this.keyCode =
      init.keyCode ??
      KEY_CODES[this.key] ??
      (this.key.startsWith('F') && this.key.length > 1 ? 111 + Number(this.key.slice(1)) : single);
    this.charCode = init.charCode ?? (type === 'keypress' && this.key.length === 1 ? this.key.charCodeAt(0) : 0);
    this.which = this.keyCode;
  }
  getModifierState(key: string): boolean {
    return (
      (key === 'Control' && this.ctrlKey) ||
      (key === 'Shift' && this.shiftKey) ||
      (key === 'Alt' && this.altKey) ||
      (key === 'Meta' && this.metaKey)
    );
  }
}

export class InputEvent extends UIEvent {
  data: string | null;
  inputType: string;
  isComposing: boolean;
  constructor(
    type: string,
    init: UIEventInit & { data?: string | null; inputType?: string; isComposing?: boolean } = {},
  ) {
    super(type, init);
    this.data = init.data ?? null;
    this.inputType = init.inputType ?? '';
    this.isComposing = !!init.isComposing;
  }
  getTargetRanges(): unknown[] {
    return [];
  }
}

export class CompositionEvent extends UIEvent {
  data: string;
  constructor(type: string, init: UIEventInit & { data?: string } = {}) {
    super(type, init);
    this.data = init.data ?? '';
  }
}

export class TouchEvent extends UIEvent {
  touches: unknown[];
  targetTouches: unknown[];
  changedTouches: unknown[];
  ctrlKey = false;
  shiftKey = false;
  altKey = false;
  metaKey = false;
  constructor(
    type: string,
    init: UIEventInit & { touches?: unknown[]; targetTouches?: unknown[]; changedTouches?: unknown[] } = {},
  ) {
    super(type, init);
    this.touches = init.touches ?? [];
    this.targetTouches = init.targetTouches ?? [];
    this.changedTouches = init.changedTouches ?? [];
  }
}

export class AnimationEvent extends Event {
  animationName: string;
  elapsedTime: number;
  pseudoElement = '';
  constructor(type: string, init: EventInit & { animationName?: string; elapsedTime?: number } = {}) {
    super(type, init);
    this.animationName = init.animationName ?? '';
    this.elapsedTime = init.elapsedTime ?? 0;
  }
}

export class TransitionEvent extends Event {
  propertyName: string;
  elapsedTime: number;
  pseudoElement = '';
  constructor(type: string, init: EventInit & { propertyName?: string; elapsedTime?: number } = {}) {
    super(type, init);
    this.propertyName = init.propertyName ?? '';
    this.elapsedTime = init.elapsedTime ?? 0;
  }
}

export class ClipboardEvent extends Event {
  clipboardData: unknown;
  constructor(type: string, init: EventInit & { clipboardData?: unknown } = {}) {
    super(type, init);
    this.clipboardData = init.clipboardData ?? null;
  }
}

export class DragEvent extends MouseEvent {
  dataTransfer: unknown = null;
}

export class SubmitEvent extends Event {
  submitter: unknown;
  constructor(type: string, init: EventInit & { submitter?: unknown } = {}) {
    super(type, init);
    this.submitter = init.submitter ?? null;
  }
}

export class ProgressEvent extends Event {
  lengthComputable = false;
  loaded = 0;
  total = 0;
}

export class ErrorEvent extends Event {
  message: string;
  error: unknown;
  constructor(type: string, init: EventInit & { message?: string; error?: unknown } = {}) {
    super(type, init);
    this.message = init.message ?? '';
    this.error = init.error;
  }
}

export class MediaQueryListEvent extends Event {
  matches: boolean;
  media: string;
  constructor(type: string, init: EventInit & { matches?: boolean; media?: string } = {}) {
    super(type, init);
    this.matches = !!init.matches;
    this.media = init.media ?? '';
  }
}

/** `document.createEvent('MouseEvents')`. */
export function createEvent(kind: string): Event {
  const k = kind.toLowerCase();
  if (k.startsWith('mouse')) return new MouseEvent('');
  if (k.startsWith('keyboard')) return new KeyboardEvent('');
  if (k.startsWith('focus')) return new FocusEvent('');
  if (k.startsWith('custom')) return new CustomEvent('');
  if (k.startsWith('ui')) return new UIEvent('');
  if (k.startsWith('touch')) return new TouchEvent('');
  return new Event('');
}
