/**
 * The document: nodes, elements (with the HTML and SVG interfaces libraries use), text, comments, fragments
 * and the `Document`. Layout, focus and what the page shows come from the host through `hooks`.
 */

import { CSSStyleDeclaration, CSSStyleSheet, type SheetOwner } from './css';
import { createEvent, Event, EventTarget, InputEvent, MouseEvent, SubmitEvent } from './events';
import { type Builder, escapeAttr, escapeText, HTML_NS, isRaw, isVoid, MATHML_NS, parseInto, SVG_NS } from './html';
import { selectAll, matches as selMatches, parse as selParse } from './select';

export { HTML_NS, MATHML_NS, SVG_NS };

/** A box in viewport coordinates (`getBoundingClientRect`). */
export class DOMRectReadOnly {
  constructor(
    readonly x = 0,
    readonly y = 0,
    readonly width = 0,
    readonly height = 0,
  ) {}
  get left(): number {
    return Math.min(this.x, this.x + this.width);
  }
  get top(): number {
    return Math.min(this.y, this.y + this.height);
  }
  get right(): number {
    return Math.max(this.x, this.x + this.width);
  }
  get bottom(): number {
    return Math.max(this.y, this.y + this.height);
  }
  toJSON(): Record<string, number> {
    const { x, y, width, height, top, left, right, bottom } = this;
    return { x, y, width, height, top, left, right, bottom };
  }
  static fromRect(r: { x?: number; y?: number; width?: number; height?: number } = {}): DOMRectReadOnly {
    return new DOMRectReadOnly(r.x, r.y, r.width, r.height);
  }
}

export class DOMRect extends DOMRectReadOnly {
  static fromRect(r: { x?: number; y?: number; width?: number; height?: number } = {}): DOMRect {
    return new DOMRect(r.x, r.y, r.width, r.height);
  }
}

/** What an element's box is, from the host's last layout. */
export interface Box {
  /** Border box in viewport coordinates. */
  x: number;
  y: number;
  width: number;
  height: number;
  scrollWidth: number;
  scrollHeight: number;
  scrollTop: number;
  scrollLeft: number;
  /** Border widths: top, right, bottom, left. */
  border: [number, number, number, number];
}

/** What the page (the host bridge) answers for the document. */
export interface Hooks {
  /** Something an element shows changed. */
  mutated(node: Node): void;
  box(el: Element): Box | null;
  /** The nearest ancestor that is positioned (`offsetParent`). */
  offsetParent(el: Element): Element | null;
  scrollTo(el: Element, left: number, top: number): void;
  focus(el: Element | null, options?: { preventScroll?: boolean; focusVisible?: boolean }): void;
  activeElement(): Element | null;
  state(el: Element, name: string): boolean;
  /** A link was followed (its default action). */
  navigate(href: string, target: string | null): void;
  capturePointer(el: Element, id: number): void;
  releasePointer(el: Element, id: number): void;
  hasPointerCapture(el: Element, id: number): boolean;
}

export const hooks: Hooks = {
  mutated: () => {},
  box: () => null,
  offsetParent: () => null,
  scrollTo: () => {},
  focus: () => {},
  activeElement: () => null,
  state: () => false,
  navigate: () => {},
  capturePointer: () => {},
  releasePointer: () => {},
  hasPointerCapture: () => false,
};

// ---- Mutation observers ------------------------------------------------------------------------------

export interface MutationRecord {
  type: 'childList' | 'attributes' | 'characterData';
  target: Node;
  addedNodes: Node[];
  removedNodes: Node[];
  previousSibling: Node | null;
  nextSibling: Node | null;
  attributeName: string | null;
  attributeNamespace: string | null;
  oldValue: string | null;
}

interface ObserverOptions {
  childList?: boolean;
  attributes?: boolean;
  characterData?: boolean;
  subtree?: boolean;
  attributeOldValue?: boolean;
  characterDataOldValue?: boolean;
  attributeFilter?: string[];
}

const observers = new Set<MutationObserver>();

export class MutationObserver {
  _targets: [Node, ObserverOptions][] = [];
  _records: MutationRecord[] = [];
  _queued = false;
  constructor(readonly _callback: (records: MutationRecord[], observer: MutationObserver) => void) {}
  observe(target: Node, options: ObserverOptions = {}): void {
    const o = { ...options };
    if (o.attributeOldValue || o.attributeFilter) o.attributes ??= true;
    if (o.characterDataOldValue) o.characterData ??= true;
    this._targets = this._targets.filter(([t]) => t !== target);
    this._targets.push([target, o]);
    observers.add(this);
  }
  disconnect(): void {
    this._targets = [];
    this._records = [];
    observers.delete(this);
  }
  takeRecords(): MutationRecord[] {
    const r = this._records;
    this._records = [];
    return r;
  }
  _offer(r: MutationRecord): void {
    for (const [t, o] of this._targets) {
      if (t !== r.target && !(o.subtree && t.contains(r.target))) continue;
      if (r.type === 'childList' && !o.childList) continue;
      if (
        r.type === 'attributes' &&
        (!o.attributes || (o.attributeFilter && !o.attributeFilter.includes(r.attributeName ?? '')))
      )
        continue;
      if (r.type === 'characterData' && !o.characterData) continue;
      const keepOld =
        r.type === 'attributes' ? o.attributeOldValue : r.type === 'characterData' ? o.characterDataOldValue : false;
      this._records.push(keepOld ? r : { ...r, oldValue: null });
      if (!this._queued) {
        this._queued = true;
        queueMicrotask(() => {
          this._queued = false;
          const records = this.takeRecords();
          if (records.length) {
            try {
              this._callback(records, this);
            } catch (e) {
              console.error(e);
            }
          }
        });
      }
      return;
    }
  }
}

function record(r: Partial<MutationRecord> & Pick<MutationRecord, 'type' | 'target'>): void {
  if (observers.size === 0) return;
  const full: MutationRecord = {
    addedNodes: [],
    removedNodes: [],
    previousSibling: null,
    nextSibling: null,
    attributeName: null,
    attributeNamespace: null,
    oldValue: null,
    ...r,
  };
  for (const o of observers) o._offer(full);
}

// ---- Nodes -------------------------------------------------------------------------------------------

/** `childNodes`: an array that is also a `NodeList`. */
export class NodeList<T = Node> extends Array<T> {
  item(i: number): T | null {
    return this[i] ?? null;
  }
}

let nextNodeId = 1;

export class Node extends EventTarget {
  static readonly ELEMENT_NODE = 1;
  static readonly ATTRIBUTE_NODE = 2;
  static readonly TEXT_NODE = 3;
  static readonly CDATA_SECTION_NODE = 4;
  static readonly PROCESSING_INSTRUCTION_NODE = 7;
  static readonly COMMENT_NODE = 8;
  static readonly DOCUMENT_NODE = 9;
  static readonly DOCUMENT_TYPE_NODE = 10;
  static readonly DOCUMENT_FRAGMENT_NODE = 11;
  static readonly DOCUMENT_POSITION_DISCONNECTED = 1;
  static readonly DOCUMENT_POSITION_PRECEDING = 2;
  static readonly DOCUMENT_POSITION_FOLLOWING = 4;
  static readonly DOCUMENT_POSITION_CONTAINS = 8;
  static readonly DOCUMENT_POSITION_CONTAINED_BY = 16;
  readonly ELEMENT_NODE = 1;
  readonly TEXT_NODE = 3;
  readonly COMMENT_NODE = 8;
  readonly DOCUMENT_NODE = 9;
  readonly DOCUMENT_FRAGMENT_NODE = 11;
  readonly DOCUMENT_POSITION_DISCONNECTED = 1;
  readonly DOCUMENT_POSITION_PRECEDING = 2;
  readonly DOCUMENT_POSITION_FOLLOWING = 4;
  readonly DOCUMENT_POSITION_CONTAINS = 8;
  readonly DOCUMENT_POSITION_CONTAINED_BY = 16;

  nodeType = 0;
  ownerDocument: Document | null;
  parentNode: Node | null = null;
  _kids: NodeList = new NodeList();
  _prev: Node | null = null;
  _next: Node | null = null;
  /** A stable number Elbert names the node by. */
  readonly _id = nextNodeId++;
  /** Changed since it was last serialised (it or something under it). */
  _dirty = true;
  /** Its last serialised form. */
  _ser: unknown = null;
  /** Something in it listens for pointer moves (kept with `_ser`). */
  _moves = false;

  constructor(doc: Document | null) {
    super();
    this.ownerDocument = doc;
  }

  get nodeName(): string {
    return '';
  }

  get nodeValue(): string | null {
    return null;
  }

  set nodeValue(_v: string | null) {}

  get childNodes(): NodeList {
    return this._kids;
  }

  get firstChild(): Node | null {
    return this._kids[0] ?? null;
  }

  get lastChild(): Node | null {
    return this._kids[this._kids.length - 1] ?? null;
  }

  get nextSibling(): Node | null {
    return this._next;
  }

  get previousSibling(): Node | null {
    return this._prev;
  }

  get parentElement(): Element | null {
    const p = this.parentNode;
    return p && p.nodeType === 1 ? (p as Element) : null;
  }

  get isConnected(): boolean {
    for (let n: Node | null = this; n; n = n.parentNode) if (n.nodeType === 9) return true;
    return false;
  }

  get baseURI(): string {
    return 'about:blank';
  }

  getRootNode(): Node {
    let n: Node = this;
    while (n.parentNode) n = n.parentNode;
    return n;
  }

  hasChildNodes(): boolean {
    return this._kids.length > 0;
  }

  contains(other: Node | null): boolean {
    for (let n = other; n; n = n.parentNode) if (n === this) return true;
    return false;
  }

  isSameNode(other: Node | null): boolean {
    return other === this;
  }

  compareDocumentPosition(other: Node): number {
    if (other === this) return 0;
    if (this.getRootNode() !== other.getRootNode()) return 1 | 32 | (this._id < other._id ? 4 : 2);
    if (this.contains(other)) return 16 | 4;
    if (other.contains(this)) return 8 | 2;
    const chain = (n: Node) => {
      const out: Node[] = [];
      for (let k: Node | null = n; k; k = k.parentNode) out.unshift(k);
      return out;
    };
    const a = chain(this);
    const b = chain(other);
    let i = 0;
    while (a[i] === b[i]) i++;
    const parent = a[i - 1];
    return parent._kids.indexOf(a[i]) < parent._kids.indexOf(b[i]) ? 4 : 2;
  }

  eventParent(_e: Event): EventTarget | null {
    if (this.parentNode) return this.parentNode;
    if (this.nodeType === 9) return windowTarget.current;
    return null;
  }

  get textContent(): string | null {
    let s = '';
    const walk = (n: Node) => {
      for (const k of n._kids) {
        if (k.nodeType === 3) s += (k as Text).data;
        else if (k.nodeType === 1 || k.nodeType === 11) walk(k);
      }
    };
    walk(this);
    return s;
  }

  set textContent(v: string | null) {
    this._removeAll();
    const s = v === null || v === undefined ? '' : String(v);
    if (s && this.ownerDocument) this.appendChild(this.ownerDocument.createTextNode(s));
  }

  appendChild<T extends Node>(child: T): T {
    return this.insertBefore(child, null);
  }

  insertBefore<T extends Node>(child: T, ref: Node | null): T {
    if (child.nodeType === 11) {
      for (const k of [...child._kids]) this.insertBefore(k, ref);
      return child;
    }
    if (ref && ref.parentNode !== this)
      throw new DOMException(
        'The node before which the new node is to be inserted is not a child of this node.',
        'NotFoundError',
      );
    for (let n: Node | null = this; n; n = n.parentNode) {
      if (n === child) throw new DOMException('The new child element contains the parent.', 'HierarchyRequestError');
    }
    if (child === ref) return child;
    if (child.parentNode) child.parentNode.removeChild(child);
    const at = ref ? this._kids.indexOf(ref) : this._kids.length;
    this._kids.splice(at, 0, child);
    child.parentNode = this;
    child._prev = this._kids[at - 1] ?? null;
    child._next = this._kids[at + 1] ?? null;
    if (child._prev) child._prev._next = child;
    if (child._next) child._next._prev = child;
    child._adopt(this.ownerDocument ?? (this as unknown as Document));
    hooks.mutated(this);
    record({
      type: 'childList',
      target: this,
      addedNodes: [child],
      previousSibling: child._prev,
      nextSibling: child._next,
    });
    child._inserted();
    return child;
  }

  removeChild<T extends Node>(child: T): T {
    if (child.parentNode !== this)
      throw new DOMException('The node to be removed is not a child of this node.', 'NotFoundError');
    const at = this._kids.indexOf(child);
    this._kids.splice(at, 1);
    const prev = child._prev;
    const next = child._next;
    if (prev) prev._next = next;
    if (next) next._prev = prev;
    child._prev = null;
    child._next = null;
    child.parentNode = null;
    hooks.mutated(this);
    record({ type: 'childList', target: this, removedNodes: [child], previousSibling: prev, nextSibling: next });
    child._removed();
    return child;
  }

  replaceChild<T extends Node>(child: Node, old: T): T {
    const next = old._next;
    this.removeChild(old);
    this.insertBefore(child, next);
    return old;
  }

  _removeAll(): void {
    while (this._kids.length) this.removeChild(this._kids[this._kids.length - 1]);
  }

  /** Moved into `doc` (its subtree too). */
  _adopt(doc: Document): void {
    if (this.ownerDocument === doc || this.nodeType === 9) return;
    this.ownerDocument = doc;
    for (const k of this._kids) k._adopt(doc);
  }

  /** Inserted into a parent: an element that was focused before it left, an image that loads… */
  _inserted(): void {}

  _removed(): void {
    hooks.mutated(this);
  }

  cloneNode(_deep = false): Node {
    throw new DOMException('Not supported', 'NotSupportedError');
  }

  isEqualNode(other: Node | null): boolean {
    if (!other || other.nodeType !== this.nodeType || other.nodeName !== this.nodeName) return false;
    if (this.nodeValue !== other.nodeValue) return false;
    if (this._kids.length !== other._kids.length) return false;
    return this._kids.every((k, i) => k.isEqualNode(other._kids[i]));
  }

  normalize(): void {
    for (let i = 0; i < this._kids.length; i++) {
      const k = this._kids[i];
      if (k.nodeType === 3) {
        while (k._next && k._next.nodeType === 3) {
          (k as unknown as Text).data += (k._next as Text).data;
          this.removeChild(k._next);
        }
        if ((k as unknown as Text).data === '') {
          this.removeChild(k);
          i--;
        }
      } else k.normalize();
    }
  }

  lookupNamespaceURI(prefix: string | null): string | null {
    return prefix === null ? HTML_NS : null;
  }

  // ParentNode
  get children(): Element[] {
    const out: Element[] = [];
    for (const k of this._kids) if (k.nodeType === 1) out.push(k as Element);
    return out;
  }

  get childElementCount(): number {
    let n = 0;
    for (const k of this._kids) if (k.nodeType === 1) n++;
    return n;
  }

  get firstElementChild(): Element | null {
    for (const k of this._kids) if (k.nodeType === 1) return k as Element;
    return null;
  }

  get lastElementChild(): Element | null {
    for (let i = this._kids.length - 1; i >= 0; i--) if (this._kids[i].nodeType === 1) return this._kids[i] as Element;
    return null;
  }

  append(...nodes: (Node | string)[]): void {
    for (const n of nodes) this.appendChild(this._node(n));
  }

  prepend(...nodes: (Node | string)[]): void {
    const first = this.firstChild;
    for (const n of nodes) this.insertBefore(this._node(n), first);
  }

  replaceChildren(...nodes: (Node | string)[]): void {
    this._removeAll();
    this.append(...nodes);
  }

  _node(n: Node | string): Node {
    if (typeof n !== 'string') return n;
    const doc = this.ownerDocument ?? (this as unknown as Document);
    return doc.createTextNode(n);
  }

  querySelector(selector: string): Element | null {
    return (selectAll(this as never, selector, true)[0] as unknown as Element) ?? null;
  }

  querySelectorAll(selector: string): NodeList<Element> {
    const out = new NodeList<Element>();
    for (const e of selectAll(this as never, selector, false)) out.push(e as unknown as Element);
    return out;
  }

  getElementsByTagName(name: string): Element[] {
    const n = name.toLowerCase();
    const out: Element[] = [];
    const walk = (p: Node) => {
      for (const k of p._kids) {
        if (k.nodeType === 1) {
          if (n === '*' || (k as Element).localName.toLowerCase() === n) out.push(k as Element);
          walk(k);
        }
      }
    };
    walk(this);
    return out;
  }

  getElementsByClassName(names: string): Element[] {
    const want = names.split(/\s+/).filter(Boolean);
    return this.getElementsByTagName('*').filter((e) => want.every((c) => e.classList.contains(c)));
  }
}

/** `on<event>` properties: libraries (React among them) test `'oninput' in document` to know an event exists. */
const HANDLER_PROPS = (
  'abort animationend animationiteration animationstart auxclick beforeinput blur cancel canplay canplaythrough change ' +
  'click close contextmenu copy cut dblclick drag dragend dragenter dragleave dragover dragstart drop durationchange ' +
  'emptied ended error focus focusin focusout gotpointercapture input invalid keydown keypress keyup load loadeddata ' +
  'loadedmetadata loadstart lostpointercapture mousedown mouseenter mouseleave mousemove mouseout mouseover mouseup ' +
  'paste pause play playing pointercancel pointerdown pointerenter pointerleave pointermove pointerout pointerover ' +
  'pointerup progress ratechange reset resize scroll scrollend seeked seeking select selectionchange selectstart ' +
  'stalled submit suspend timeupdate toggle touchcancel touchend touchmove touchstart transitioncancel transitionend ' +
  'transitionrun transitionstart volumechange waiting wheel'
).split(' ');
for (const name of HANDLER_PROPS) {
  Object.defineProperty(Node.prototype, `on${name}`, {
    value: null,
    writable: true,
    configurable: true,
    enumerable: false,
  });
}

/** The window as an event target, so a document's events bubble on to it. */
export const windowTarget: { current: EventTarget | null } = { current: null };

export class DOMException extends Error {
  code = 0;
  constructor(
    message = '',
    readonly name = 'Error',
  ) {
    super(message);
  }
}

// ---- Character data ------------------------------------------------------------------------------------

export class CharacterData extends Node {
  _data: string;
  constructor(doc: Document | null, data: string) {
    super(doc);
    this._data = data;
  }
  get data(): string {
    return this._data;
  }
  set data(v: string) {
    const s = v === null || v === undefined ? '' : String(v);
    if (s === this._data) return;
    const old = this._data;
    this._data = s;
    hooks.mutated(this);
    record({ type: 'characterData', target: this, oldValue: old });
  }
  get nodeValue(): string {
    return this._data;
  }
  set nodeValue(v: string) {
    this.data = v;
  }
  get textContent(): string {
    return this._data;
  }
  set textContent(v: string) {
    this.data = v;
  }
  get length(): number {
    return this._data.length;
  }
  get nextElementSibling(): Element | null {
    for (let n = this._next; n; n = n._next) if (n.nodeType === 1) return n as Element;
    return null;
  }
  get previousElementSibling(): Element | null {
    for (let n = this._prev; n; n = n._prev) if (n.nodeType === 1) return n as Element;
    return null;
  }
  appendData(s: string): void {
    this.data = this._data + s;
  }
  substringData(offset: number, count: number): string {
    return this._data.substr(offset, count);
  }
  remove(): void {
    this.parentNode?.removeChild(this);
  }
  before(...nodes: (Node | string)[]): void {
    for (const n of nodes) this.parentNode?.insertBefore(this._node(n), this);
  }
  after(...nodes: (Node | string)[]): void {
    const next = this._next;
    for (const n of nodes) this.parentNode?.insertBefore(this._node(n), next);
  }
  replaceWith(...nodes: (Node | string)[]): void {
    const p = this.parentNode;
    if (!p) return;
    const next = this._next;
    p.removeChild(this);
    for (const n of nodes) p.insertBefore(this._node(n), next);
  }
}

export class Text extends CharacterData {
  nodeType = 3;
  constructor(data = '', doc: Document | null = currentDocument.current) {
    super(doc, String(data));
  }
  get nodeName(): string {
    return '#text';
  }
  get wholeText(): string {
    return this._data;
  }
  splitText(offset: number): Text {
    const rest = new Text(this._data.slice(offset), this.ownerDocument);
    this.data = this._data.slice(0, offset);
    this.parentNode?.insertBefore(rest, this._next);
    return rest;
  }
  cloneNode(): Text {
    return new Text(this._data, this.ownerDocument);
  }
}

export class Comment extends CharacterData {
  nodeType = 8;
  constructor(data = '', doc: Document | null = currentDocument.current) {
    super(doc, String(data));
  }
  get nodeName(): string {
    return '#comment';
  }
  cloneNode(): Comment {
    return new Comment(this._data, this.ownerDocument);
  }
}

export class DocumentFragment extends Node {
  nodeType = 11;
  constructor(doc: Document | null = currentDocument.current) {
    super(doc);
  }
  get nodeName(): string {
    return '#document-fragment';
  }
  getElementById(id: string): Element | null {
    return this.querySelector(`[id="${id.replace(/"/g, '\\"')}"]`);
  }
  cloneNode(deep = false): DocumentFragment {
    const f = new DocumentFragment(this.ownerDocument);
    if (deep) for (const k of this._kids) f.appendChild(k.cloneNode(true));
    return f;
  }
}

/** The document new nodes belong to when made with `new Text()` and the like. */
export const currentDocument: { current: Document | null } = { current: null };

// ---- Elements --------------------------------------------------------------------------------------------

export class Attr {
  ownerElement: Element | null = null;
  specified = true;
  constructor(
    readonly name: string,
    public value: string,
    readonly namespaceURI: string | null = null,
  ) {}
  get localName(): string {
    const i = this.name.indexOf(':');
    return i >= 0 ? this.name.slice(i + 1) : this.name;
  }
  get prefix(): string | null {
    const i = this.name.indexOf(':');
    return i >= 0 ? this.name.slice(0, i) : null;
  }
  get nodeValue(): string {
    return this.value;
  }
}

/** `element.attributes`. */
class NamedNodeMap extends Array<Attr> {
  getNamedItem(name: string): Attr | null {
    return this.find((a) => a.name === name) ?? null;
  }
  item(i: number): Attr | null {
    return this[i] ?? null;
  }
}

export class DOMTokenList {
  constructor(
    readonly _el: Element,
    readonly _attr: string,
  ) {}
  _list(): string[] {
    return (this._el.getAttribute(this._attr) ?? '').split(/\s+/).filter(Boolean);
  }
  _set(list: string[]): void {
    this._el.setAttribute(this._attr, list.join(' '));
  }
  get length(): number {
    return this._list().length;
  }
  get value(): string {
    return this._el.getAttribute(this._attr) ?? '';
  }
  set value(v: string) {
    this._el.setAttribute(this._attr, v);
  }
  item(i: number): string | null {
    return this._list()[i] ?? null;
  }
  contains(t: string): boolean {
    return this._list().includes(t);
  }
  add(...tokens: string[]): void {
    const l = this._list();
    let changed = false;
    for (const t of tokens)
      if (!l.includes(t)) {
        l.push(t);
        changed = true;
      }
    if (changed) this._set(l);
  }
  remove(...tokens: string[]): void {
    const l = this._list();
    const next = l.filter((t) => !tokens.includes(t));
    if (next.length !== l.length) this._set(next);
  }
  toggle(t: string, force?: boolean): boolean {
    const has = this.contains(t);
    const want = force ?? !has;
    if (want && !has) this.add(t);
    if (!want && has) this.remove(t);
    return want;
  }
  replace(a: string, b: string): boolean {
    const l = this._list();
    const i = l.indexOf(a);
    if (i < 0) return false;
    l[i] = b;
    this._set(l);
    return true;
  }
  supports(): boolean {
    return true;
  }
  forEach(fn: (t: string, i: number) => void): void {
    this._list().forEach(fn);
  }
  [Symbol.iterator](): IterableIterator<string> {
    return this._list()[Symbol.iterator]();
  }
  toString(): string {
    return this.value;
  }
}

const NOT_RENDERED: Box = {
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  scrollWidth: 0,
  scrollHeight: 0,
  scrollTop: 0,
  scrollLeft: 0,
  border: [0, 0, 0, 0],
};

export class Element extends Node {
  nodeType = 1;
  readonly localName: string;
  readonly namespaceURI: string | null;
  readonly prefix: string | null = null;
  _attrs = new Map<string, Attr>();
  _style: CSSStyleDeclaration | null = null;
  _styleSync = false;
  _classList: DOMTokenList | null = null;
  shadowRoot = null;
  assignedSlot = null;

  constructor(doc: Document | null, localName: string, ns: string | null = HTML_NS) {
    super(doc);
    this.localName = localName;
    this.namespaceURI = ns;
  }

  get nodeName(): string {
    return this.tagName;
  }

  get tagName(): string {
    return this.namespaceURI === HTML_NS ? this.localName.toUpperCase() : this.localName;
  }

  get id(): string {
    return this.getAttribute('id') ?? '';
  }
  set id(v: string) {
    this.setAttribute('id', v);
  }

  get className(): string {
    return this.getAttribute('class') ?? '';
  }
  set className(v: string) {
    this.setAttribute('class', v);
  }

  get classList(): DOMTokenList {
    this._classList ??= new DOMTokenList(this, 'class');
    return this._classList;
  }

  get slot(): string {
    return this.getAttribute('slot') ?? '';
  }

  get attributes(): NamedNodeMap {
    const out = new NamedNodeMap();
    for (const a of this._attrs.values()) out.push(a);
    return out;
  }

  _name(name: string): string {
    return this.namespaceURI === HTML_NS ? name.toLowerCase() : name;
  }

  getAttribute(name: string): string | null {
    if (name === 'style' || name === 'STYLE') this._flushStyleAttr();
    return this._attrs.get(this._name(name))?.value ?? null;
  }

  getAttributeNS(_ns: string | null, name: string): string | null {
    for (const a of this._attrs.values()) if (a.localName === name) return a.value;
    return null;
  }

  hasAttribute(name: string): boolean {
    return this._attrs.has(this._name(name));
  }

  hasAttributeNS(ns: string | null, name: string): boolean {
    return this.getAttributeNS(ns, name) !== null;
  }

  hasAttributes(): boolean {
    return this._attrs.size > 0;
  }

  getAttributeNames(): string[] {
    return [...this._attrs.keys()];
  }

  getAttributeNode(name: string): Attr | null {
    return this._attrs.get(this._name(name)) ?? null;
  }

  setAttribute(name: string, value: unknown): void {
    const key = this._name(String(name));
    const v = String(value);
    const old = this._attrs.get(key);
    if (old && old.value === v) return;
    if (old) old.value = v;
    else {
      const a = new Attr(key, v);
      a.ownerElement = this;
      this._attrs.set(key, a);
    }
    if (key === 'style' && !this._styleSync && this._style) {
      this._styleSync = true;
      this._style.cssText = v;
      this._styleSync = false;
    }
    this._attrChanged(key, old ? old.value : null, v);
  }

  setAttributeNS(ns: string | null, qualified: string, value: unknown): void {
    const key = qualified;
    const v = String(value);
    const old = this._attrs.get(key);
    if (old) old.value = v;
    else this._attrs.set(key, new Attr(key, v, ns));
    this._attrChanged(key, old ? old.value : null, v);
  }

  removeAttribute(name: string): void {
    const key = this._name(name);
    const old = this._attrs.get(key);
    if (!old) return;
    this._attrs.delete(key);
    if (key === 'style' && this._style && !this._styleSync) {
      this._styleSync = true;
      this._style.cssText = '';
      this._styleSync = false;
    }
    this._attrChanged(key, old.value, null);
  }

  removeAttributeNS(_ns: string | null, name: string): void {
    for (const a of [...this._attrs.values()]) if (a.localName === name) this.removeAttribute(a.name);
  }

  toggleAttribute(name: string, force?: boolean): boolean {
    const has = this.hasAttribute(name);
    const want = force ?? !has;
    if (want && !has) this.setAttribute(name, '');
    if (!want && has) this.removeAttribute(name);
    return want;
  }

  _attrChanged(name: string, old: string | null, _value: string | null): void {
    hooks.mutated(this);
    record({ type: 'attributes', target: this, attributeName: name, oldValue: old });
  }

  get style(): CSSStyleDeclaration {
    if (!this._style) {
      this._style = new CSSStyleDeclaration({
        styleChanged: (text) => {
          if (this._styleSync) return;
          this._styleSync = true;
          if (text) this.setAttribute('style', text);
          else this.removeAttribute('style');
          this._styleSync = false;
        },
      });
      const attr = this._attrs.get('style')?.value;
      if (attr) {
        this._styleSync = true;
        this._style.cssText = attr;
        this._styleSync = false;
      }
    }
    return this._style;
  }

  set style(v: string) {
    this.style.cssText = String(v);
  }

  _flushStyleAttr(): void {}

  // Element tree navigation.
  get nextElementSibling(): Element | null {
    for (let n = this._next; n; n = n._next) if (n.nodeType === 1) return n as Element;
    return null;
  }

  get previousElementSibling(): Element | null {
    for (let n = this._prev; n; n = n._prev) if (n.nodeType === 1) return n as Element;
    return null;
  }

  remove(): void {
    this.parentNode?.removeChild(this);
  }

  before(...nodes: (Node | string)[]): void {
    for (const n of nodes) this.parentNode?.insertBefore(this._node(n), this);
  }

  after(...nodes: (Node | string)[]): void {
    const next = this._next;
    for (const n of nodes) this.parentNode?.insertBefore(this._node(n), next);
  }

  replaceWith(...nodes: (Node | string)[]): void {
    const p = this.parentNode;
    if (!p) return;
    const next = this._next;
    p.removeChild(this);
    for (const n of nodes) p.insertBefore(this._node(n), next);
  }

  insertAdjacentElement(where: string, el: Element): Element | null {
    switch (where.toLowerCase()) {
      case 'beforebegin':
        this.parentNode?.insertBefore(el, this);
        break;
      case 'afterbegin':
        this.insertBefore(el, this.firstChild);
        break;
      case 'beforeend':
        this.appendChild(el);
        break;
      case 'afterend':
        this.parentNode?.insertBefore(el, this._next);
        break;
      default:
        return null;
    }
    return el;
  }

  insertAdjacentHTML(where: string, html: string): void {
    const f = new DocumentFragment(this.ownerDocument);
    parseInto(html, f as unknown as Node, builderFor(this.ownerDocument));
    this.insertAdjacentElement(where, f as unknown as Element);
  }

  insertAdjacentText(where: string, text: string): void {
    this.insertAdjacentElement(where, this._node(text) as Element);
  }

  matches(selector: string): boolean {
    return selMatches(this as never, selParse(selector));
  }

  webkitMatchesSelector(selector: string): boolean {
    return this.matches(selector);
  }

  msMatchesSelector(selector: string): boolean {
    return this.matches(selector);
  }

  closest(selector: string): Element | null {
    const list = selParse(selector);
    for (let n: Element | null = this; n; n = n.parentElement) if (selMatches(n as never, list)) return n;
    return null;
  }

  /** States only the page knows. */
  _state(name: string): boolean {
    return hooks.state(this, name);
  }

  get innerHTML(): string {
    return serializeChildren(this);
  }

  set innerHTML(html: string) {
    this._removeAll();
    parseInto(String(html ?? ''), this as Node, builderFor(this.ownerDocument));
  }

  get outerHTML(): string {
    return serialize(this);
  }

  set outerHTML(html: string) {
    const p = this.parentNode;
    if (!p) return;
    const f = new DocumentFragment(this.ownerDocument);
    parseInto(String(html), f as unknown as Node, builderFor(this.ownerDocument));
    p.replaceChild(f, this);
  }

  cloneNode(deep = false): Element {
    const doc = this.ownerDocument ?? currentDocument.current;
    const el = doc
      ? doc.createElementNS(this.namespaceURI, this.localName)
      : new Element(null, this.localName, this.namespaceURI);
    for (const a of this._attrs.values()) el.setAttribute(a.name, a.value);
    this._cloneInto(el);
    if (deep) for (const k of this._kids) el.appendChild(k.cloneNode(true));
    return el;
  }

  _cloneInto(_el: Element): void {}

  isEqualNode(other: Node | null): boolean {
    if (!super.isEqualNode(other)) return false;
    const o = other as Element;
    if (o._attrs.size !== this._attrs.size) return false;
    for (const [k, a] of this._attrs) if (o._attrs.get(k)?.value !== a.value) return false;
    return true;
  }

  // ---- Layout (from the host) ----

  _box(): Box {
    return hooks.box(this) ?? NOT_RENDERED;
  }

  getBoundingClientRect(): DOMRect {
    const b = this._box();
    return new DOMRect(b.x, b.y, b.width, b.height);
  }

  getClientRects(): DOMRect[] {
    const b = hooks.box(this);
    return b ? [new DOMRect(b.x, b.y, b.width, b.height)] : [];
  }

  get clientWidth(): number {
    const b = this._box();
    return Math.max(0, Math.round(b.width - b.border[1] - b.border[3]));
  }

  get clientHeight(): number {
    const b = this._box();
    return Math.max(0, Math.round(b.height - b.border[0] - b.border[2]));
  }

  get clientTop(): number {
    return this._box().border[0];
  }

  get clientLeft(): number {
    return this._box().border[3];
  }

  get scrollWidth(): number {
    const b = this._box();
    return Math.round(Math.max(b.scrollWidth, this.clientWidth));
  }

  get scrollHeight(): number {
    const b = this._box();
    return Math.round(Math.max(b.scrollHeight, this.clientHeight));
  }

  get scrollTop(): number {
    return this._box().scrollTop;
  }

  set scrollTop(v: number) {
    hooks.scrollTo(this, this.scrollLeft, Number(v) || 0);
  }

  get scrollLeft(): number {
    return this._box().scrollLeft;
  }

  set scrollLeft(v: number) {
    hooks.scrollTo(this, Number(v) || 0, this.scrollTop);
  }

  scrollTo(x?: number | { left?: number; top?: number }, y?: number): void {
    if (typeof x === 'object' && x !== null) hooks.scrollTo(this, x.left ?? this.scrollLeft, x.top ?? this.scrollTop);
    else hooks.scrollTo(this, Number(x) || 0, Number(y) || 0);
  }

  scroll(x?: number | { left?: number; top?: number }, y?: number): void {
    this.scrollTo(x, y);
  }

  scrollBy(x?: number | { left?: number; top?: number }, y?: number): void {
    if (typeof x === 'object' && x !== null)
      this.scrollTo(this.scrollLeft + (x.left ?? 0), this.scrollTop + (x.top ?? 0));
    else this.scrollTo(this.scrollLeft + (Number(x) || 0), this.scrollTop + (Number(y) || 0));
  }

  /** Scrolls every scrolling ancestor so this element is in view. */
  scrollIntoView(arg?: boolean | { block?: string; inline?: string }): void {
    const me = this.getBoundingClientRect();
    const block = typeof arg === 'object' ? (arg.block ?? 'start') : arg === false ? 'end' : 'start';
    for (let p = this.parentElement; p; p = p.parentElement) {
      const b = hooks.box(p);
      if (!b || b.scrollHeight <= b.height + 1) continue;
      const view = p.getBoundingClientRect();
      let top = b.scrollTop;
      if (block === 'nearest') {
        if (me.top < view.top) top += me.top - view.top;
        else if (me.bottom > view.bottom) top += me.bottom - view.bottom;
      } else if (block === 'center') top += me.top - view.top - (view.height - me.height) / 2;
      else if (block === 'end') top += me.bottom - view.bottom;
      else top += me.top - view.top;
      hooks.scrollTo(p, b.scrollLeft, Math.max(0, top));
    }
  }

  scrollIntoViewIfNeeded(): void {
    this.scrollIntoView({ block: 'nearest' });
  }

  setPointerCapture(id: number): void {
    hooks.capturePointer(this, id);
  }

  releasePointerCapture(id: number): void {
    hooks.releasePointer(this, id);
  }

  hasPointerCapture(id: number): boolean {
    return hooks.hasPointerCapture(this, id);
  }

  requestPointerLock(): void {}

  attachShadow(): never {
    throw new DOMException('Shadow DOM is not supported in Elbert', 'NotSupportedError');
  }

  animate(): Animation {
    return new Animation();
  }

  getAnimations(): Animation[] {
    return [];
  }

  computedStyleMap(): Map<string, unknown> {
    return new Map();
  }
}

/** `element.animate()`: finishes at once (Elbert animates with CSS transitions and keyframes). */
export class Animation extends EventTarget {
  playState = 'finished';
  currentTime = 0;
  playbackRate = 1;
  effect = null;
  onfinish: ((e: Event) => void) | null = null;
  oncancel: ((e: Event) => void) | null = null;
  finished: Promise<Animation>;
  ready: Promise<Animation>;
  constructor() {
    super();
    this.finished = Promise.resolve(this);
    this.ready = Promise.resolve(this);
    queueMicrotask(() => this.dispatchEvent(new Event('finish')));
  }
  play(): void {}
  pause(): void {}
  finish(): void {}
  cancel(): void {}
  reverse(): void {}
  commitStyles(): void {}
  persist(): void {}
}

/** How focusable an element is: `null` not at all, else its tab index. */
export function tabIndexOf(el: Element): number | null {
  const attr = el.getAttribute('tabindex');
  const disabled = (el as HTMLElement).disabled === true;
  if (attr !== null && attr.trim() !== '' && !Number.isNaN(Number(attr))) return disabled ? null : Number(attr);
  if (disabled) return null;
  switch (el.localName) {
    case 'a':
    case 'area':
      return el.hasAttribute('href') ? 0 : null;
    case 'input':
      return el.getAttribute('type')?.toLowerCase() === 'hidden' ? null : 0;
    case 'button':
    case 'select':
    case 'textarea':
    case 'iframe':
    case 'summary':
      return 0;
    case 'audio':
    case 'video':
      return el.hasAttribute('controls') ? 0 : null;
  }
  const ce = el.getAttribute('contenteditable');
  if (ce !== null && ce !== 'false') return 0;
  return null;
}

export class HTMLElement extends Element {
  _dataset: Record<string, string | undefined> | null = null;

  get dataset(): Record<string, string | undefined> {
    this._dataset ??= new Proxy({} as Record<string, string | undefined>, {
      get: (_t, k) => (typeof k === 'string' ? (this.getAttribute(`data-${kebabData(k)}`) ?? undefined) : undefined),
      set: (_t, k, v) => {
        if (typeof k === 'string') this.setAttribute(`data-${kebabData(k)}`, v);
        return true;
      },
      deleteProperty: (_t, k) => {
        if (typeof k === 'string') this.removeAttribute(`data-${kebabData(k)}`);
        return true;
      },
      has: (_t, k) => typeof k === 'string' && this.hasAttribute(`data-${kebabData(k)}`),
      ownKeys: () =>
        this.getAttributeNames()
          .filter((n) => n.startsWith('data-'))
          .map((n) => n.slice(5).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())),
      getOwnPropertyDescriptor: (_t, k) =>
        typeof k === 'string' && this.hasAttribute(`data-${kebabData(k)}`)
          ? { enumerable: true, configurable: true, value: this.getAttribute(`data-${kebabData(k)}`) }
          : undefined,
    });
    return this._dataset;
  }

  get title(): string {
    return this.getAttribute('title') ?? '';
  }
  set title(v: string) {
    this.setAttribute('title', v);
  }
  get lang(): string {
    return this.getAttribute('lang') ?? '';
  }
  set lang(v: string) {
    this.setAttribute('lang', v);
  }
  get dir(): string {
    return this.getAttribute('dir') ?? '';
  }
  set dir(v: string) {
    this.setAttribute('dir', v);
  }
  get hidden(): boolean {
    return this.hasAttribute('hidden');
  }
  set hidden(v: boolean) {
    this.toggleAttribute('hidden', !!v);
  }
  get inert(): boolean {
    return this.hasAttribute('inert');
  }
  set inert(v: boolean) {
    this.toggleAttribute('inert', !!v);
  }
  get draggable(): boolean {
    return this.getAttribute('draggable') === 'true';
  }
  set draggable(v: boolean) {
    this.setAttribute('draggable', String(!!v));
  }
  get spellcheck(): boolean {
    return this.getAttribute('spellcheck') !== 'false';
  }
  set spellcheck(v: boolean) {
    this.setAttribute('spellcheck', String(!!v));
  }
  get autofocus(): boolean {
    return this.hasAttribute('autofocus');
  }
  set autofocus(v: boolean) {
    this.toggleAttribute('autofocus', !!v);
  }
  get accessKey(): string {
    return this.getAttribute('accesskey') ?? '';
  }
  set accessKey(v: string) {
    this.setAttribute('accesskey', v);
  }
  get inputMode(): string {
    return this.getAttribute('inputmode') ?? '';
  }
  set inputMode(v: string) {
    this.setAttribute('inputmode', v);
  }
  get enterKeyHint(): string {
    return this.getAttribute('enterkeyhint') ?? '';
  }
  set enterKeyHint(v: string) {
    this.setAttribute('enterkeyhint', v);
  }
  get contentEditable(): string {
    return this.getAttribute('contenteditable') ?? 'inherit';
  }
  set contentEditable(v: string) {
    this.setAttribute('contenteditable', v);
  }
  get isContentEditable(): boolean {
    for (let n: Element | null = this; n; n = n.parentElement) {
      const v = n.getAttribute('contenteditable');
      if (v !== null) return v !== 'false';
    }
    return false;
  }
  get tabIndex(): number {
    return tabIndexOf(this) ?? -1;
  }
  set tabIndex(v: number) {
    this.setAttribute('tabindex', String(v));
  }
  get disabled(): boolean {
    return false;
  }
  get innerText(): string {
    return this.textContent ?? '';
  }
  set innerText(v: string) {
    this.textContent = v;
  }
  get outerText(): string {
    return this.textContent ?? '';
  }

  get offsetParent(): Element | null {
    return hooks.offsetParent(this);
  }
  get offsetWidth(): number {
    return Math.round(this._box().width);
  }
  get offsetHeight(): number {
    return Math.round(this._box().height);
  }
  get offsetLeft(): number {
    const p = this.offsetParent;
    const b = this._box();
    const pb = p ? p._box() : null;
    return Math.round(b.x - (pb ? pb.x + pb.border[3] - pb.scrollLeft : 0));
  }
  get offsetTop(): number {
    const p = this.offsetParent;
    const b = this._box();
    const pb = p ? p._box() : null;
    return Math.round(b.y - (pb ? pb.y + pb.border[0] - pb.scrollTop : 0));
  }

  focus(options?: { preventScroll?: boolean; focusVisible?: boolean }): void {
    if (tabIndexOf(this) === null || !this.isConnected) return;
    hooks.focus(this, options);
  }

  blur(): void {
    if (hooks.activeElement() === this) hooks.focus(null);
  }

  click(): void {
    if (this.disabled) return;
    dispatchClick(this, new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, detail: 1 }));
  }

  showPopover(): void {
    this.setAttribute('data-popover-open', '');
  }
  hidePopover(): void {
    this.removeAttribute('data-popover-open');
  }
  togglePopover(): boolean {
    return this.toggleAttribute('data-popover-open');
  }
}

const kebabData = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** Defines string or boolean properties that read and write attributes. */
function reflect(
  cls: { prototype: object },
  props: Record<string, string>,
  bools: Record<string, string> = {},
  nums: Record<string, [string, number]> = {},
): void {
  for (const [prop, attr] of Object.entries(props)) {
    Object.defineProperty(cls.prototype, prop, {
      configurable: true,
      get(this: Element) {
        return this.getAttribute(attr) ?? '';
      },
      set(this: Element, v: unknown) {
        this.setAttribute(attr, String(v));
      },
    });
  }
  for (const [prop, attr] of Object.entries(bools)) {
    Object.defineProperty(cls.prototype, prop, {
      configurable: true,
      get(this: Element) {
        return this.hasAttribute(attr);
      },
      set(this: Element, v: unknown) {
        this.toggleAttribute(attr, !!v);
      },
    });
  }
  for (const [prop, [attr, fallback]] of Object.entries(nums)) {
    Object.defineProperty(cls.prototype, prop, {
      configurable: true,
      get(this: Element) {
        const v = Number(this.getAttribute(attr));
        return this.hasAttribute(attr) && !Number.isNaN(v) ? v : fallback;
      },
      set(this: Element, v: unknown) {
        this.setAttribute(attr, String(v));
      },
    });
  }
}

/** The form an element belongs to. */
function formOf(el: Element): HTMLFormElement | null {
  const id = el.getAttribute('form');
  if (id) return (el.ownerDocument?.getElementById(id) as HTMLFormElement | null) ?? null;
  for (let p = el.parentElement; p; p = p.parentElement) if (p.localName === 'form') return p as HTMLFormElement;
  return null;
}

function disabledByFieldset(el: Element): boolean {
  if (el.hasAttribute('disabled')) return true;
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.localName === 'fieldset' && p.hasAttribute('disabled')) {
      // The first legend's content stays enabled.
      const legend = p.children.find((c) => c.localName === 'legend');
      if (!legend?.contains(el)) return true;
    }
  }
  return false;
}

const validity = Object.freeze({
  badInput: false,
  customError: false,
  patternMismatch: false,
  rangeOverflow: false,
  rangeUnderflow: false,
  stepMismatch: false,
  tooLong: false,
  tooShort: false,
  typeMismatch: false,
  valid: true,
  valueMissing: false,
});

/** What text fields share: a value, a selection, validation. */
class TextControl extends HTMLElement {
  _value: string | null = null;
  _selStart = 0;
  _selEnd = 0;
  _selDir = 'none';

  get form(): HTMLFormElement | null {
    return formOf(this);
  }
  get disabled(): boolean {
    return disabledByFieldset(this);
  }
  set disabled(v: boolean) {
    this.toggleAttribute('disabled', !!v);
  }
  get labels(): Element[] {
    const id = this.id;
    const out: Element[] = [];
    for (const l of this.ownerDocument?.getElementsByTagName('label') ?? []) {
      if ((id && l.getAttribute('for') === id) || (!l.hasAttribute('for') && l.contains(this))) out.push(l);
    }
    return out;
  }
  get validity(): typeof validity {
    return validity;
  }
  get validationMessage(): string {
    return '';
  }
  get willValidate(): boolean {
    return true;
  }
  checkValidity(): boolean {
    return true;
  }
  reportValidity(): boolean {
    return true;
  }
  setCustomValidity(_m: string): void {}

  get selectionStart(): number | null {
    return this._selStart;
  }
  set selectionStart(v: number | null) {
    this.setSelectionRange(v ?? 0, Math.max(v ?? 0, this._selEnd));
  }
  get selectionEnd(): number | null {
    return this._selEnd;
  }
  set selectionEnd(v: number | null) {
    this.setSelectionRange(Math.min(this._selStart, v ?? 0), v ?? 0);
  }
  get selectionDirection(): string {
    return this._selDir;
  }
  setSelectionRange(start: number, end: number, dir = 'none'): void {
    const len = this._text().length;
    this._selStart = Math.max(0, Math.min(start, len));
    this._selEnd = Math.max(this._selStart, Math.min(end, len));
    this._selDir = dir;
    hooks.mutated(this);
  }
  select(): void {
    this.setSelectionRange(0, this._text().length);
    this.dispatchEvent(new Event('select', { bubbles: true }));
  }
  setRangeText(text: string, start = this._selStart, end = this._selEnd): void {
    const v = this._text();
    this._setText(v.slice(0, start) + text + v.slice(end));
    this.setSelectionRange(start + text.length, start + text.length);
  }
  _text(): string {
    return '';
  }
  _setText(_v: string): void {}
}

export class HTMLInputElement extends TextControl {
  _checked: boolean | null = null;
  _indeterminate = false;

  get type(): string {
    const t = (this.getAttribute('type') ?? 'text').toLowerCase();
    return INPUT_TYPES.has(t) ? t : 'text';
  }
  set type(v: string) {
    this.setAttribute('type', v);
  }

  get value(): string {
    const t = this.type;
    if (t === 'checkbox' || t === 'radio') return this.getAttribute('value') ?? 'on';
    if (t === 'file') return '';
    return this._value ?? this.getAttribute('value') ?? '';
  }
  set value(v: string) {
    const s = v === null || v === undefined ? '' : String(v);
    const t = this.type;
    if (t === 'checkbox' || t === 'radio') {
      this.setAttribute('value', s);
      return;
    }
    if (this._value === s) return;
    this._value = s;
    this._selStart = this._selEnd = s.length;
    hooks.mutated(this);
  }
  get defaultValue(): string {
    return this.getAttribute('value') ?? '';
  }
  set defaultValue(v: string) {
    this.setAttribute('value', v);
  }

  get checked(): boolean {
    return this._checked ?? this.hasAttribute('checked');
  }
  set checked(v: boolean) {
    const b = !!v;
    if (this._checked === b) return;
    this._checked = b;
    if (b && this.type === 'radio') uncheckGroup(this);
    hooks.mutated(this);
  }
  get defaultChecked(): boolean {
    return this.hasAttribute('checked');
  }
  set defaultChecked(v: boolean) {
    this.toggleAttribute('checked', !!v);
  }
  get indeterminate(): boolean {
    return this._indeterminate;
  }
  set indeterminate(v: boolean) {
    this._indeterminate = !!v;
    hooks.mutated(this);
  }

  get valueAsNumber(): number {
    const n = Number.parseFloat(this.value);
    return Number.isFinite(n) ? n : Number.NaN;
  }
  set valueAsNumber(v: number) {
    this.value = String(v);
  }
  get valueAsDate(): Date | null {
    const d = new Date(this.value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  get files(): null {
    return null;
  }
  get list(): Element | null {
    const id = this.getAttribute('list');
    return id ? (this.ownerDocument?.getElementById(id) ?? null) : null;
  }
  stepUp(n = 1): void {
    this.value = String((this.valueAsNumber || 0) + n * (Number(this.getAttribute('step')) || 1));
  }
  stepDown(n = 1): void {
    this.stepUp(-n);
  }
  showPicker(): void {}

  _text(): string {
    return this.value;
  }
  _setText(v: string): void {
    this.value = v;
  }
  _cloneInto(el: Element): void {
    const i = el as HTMLInputElement;
    i._value = this._value;
    i._checked = this._checked;
  }
}

const INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'date',
  'datetime-local',
  'email',
  'file',
  'hidden',
  'image',
  'month',
  'number',
  'password',
  'radio',
  'range',
  'reset',
  'search',
  'submit',
  'tel',
  'text',
  'time',
  'url',
  'week',
]);

reflect(
  HTMLInputElement,
  {
    name: 'name',
    placeholder: 'placeholder',
    min: 'min',
    max: 'max',
    step: 'step',
    pattern: 'pattern',
    accept: 'accept',
    autocomplete: 'autocomplete',
    src: 'src',
    alt: 'alt',
    dirName: 'dirname',
    formAction: 'formaction',
  },
  { readOnly: 'readonly', required: 'required', multiple: 'multiple', formNoValidate: 'formnovalidate' },
  {
    maxLength: ['maxlength', -1],
    minLength: ['minlength', -1],
    size: ['size', 20],
    width: ['width', 0],
    height: ['height', 0],
  },
);

function uncheckGroup(input: HTMLInputElement): void {
  const name = input.getAttribute('name');
  if (!name) return;
  const root = input.form ?? input.getRootNode();
  for (const other of (root as Node).querySelectorAll(`input[type="radio"]`)) {
    const o = other as HTMLInputElement;
    if (o !== input && o.getAttribute('name') === name && o._checked !== false) {
      o._checked = false;
      hooks.mutated(o);
    }
  }
}

export class HTMLTextAreaElement extends TextControl {
  get type(): string {
    return 'textarea';
  }
  get value(): string {
    return this._value ?? this.textContent ?? '';
  }
  set value(v: string) {
    const s = v === null || v === undefined ? '' : String(v);
    if (this._value === s) return;
    this._value = s;
    this._selStart = this._selEnd = s.length;
    hooks.mutated(this);
  }
  get defaultValue(): string {
    return this.textContent ?? '';
  }
  set defaultValue(v: string) {
    this.textContent = v;
  }
  get textLength(): number {
    return this.value.length;
  }
  _text(): string {
    return this.value;
  }
  _setText(v: string): void {
    this.value = v;
  }
  _cloneInto(el: Element): void {
    (el as HTMLTextAreaElement)._value = this._value;
  }
}

reflect(
  HTMLTextAreaElement,
  { name: 'name', placeholder: 'placeholder', wrap: 'wrap', autocomplete: 'autocomplete' },
  { readOnly: 'readonly', required: 'required' },
  { rows: ['rows', 2], cols: ['cols', 20], maxLength: ['maxlength', -1], minLength: ['minlength', -1] },
);

export class HTMLOptionElement extends HTMLElement {
  _selected: boolean | null = null;
  get value(): string {
    return this.getAttribute('value') ?? (this.textContent ?? '').trim().replace(/\s+/g, ' ');
  }
  set value(v: string) {
    this.setAttribute('value', v);
  }
  get text(): string {
    return (this.textContent ?? '').trim().replace(/\s+/g, ' ');
  }
  set text(v: string) {
    this.textContent = v;
  }
  get label(): string {
    return this.getAttribute('label') ?? this.text;
  }
  get selected(): boolean {
    return this._selected ?? this.hasAttribute('selected');
  }
  set selected(v: boolean) {
    this._selected = !!v;
    const select = this.closest('select') as HTMLSelectElement | null;
    if (v && select && !select.multiple) for (const o of select.options) if (o !== this) o._selected = false;
    hooks.mutated(select ?? this);
  }
  get defaultSelected(): boolean {
    return this.hasAttribute('selected');
  }
  set defaultSelected(v: boolean) {
    this.toggleAttribute('selected', !!v);
  }
  get disabled(): boolean {
    return this.hasAttribute('disabled');
  }
  set disabled(v: boolean) {
    this.toggleAttribute('disabled', !!v);
  }
  get index(): number {
    const select = this.closest('select') as HTMLSelectElement | null;
    return select ? select.options.indexOf(this) : 0;
  }
  get form(): HTMLFormElement | null {
    return formOf(this);
  }
}

export class HTMLSelectElement extends HTMLElement {
  declare multiple: boolean;
  declare name: string;
  declare required: boolean;
  get type(): string {
    return this.multiple ? 'select-multiple' : 'select-one';
  }
  get options(): HTMLOptionElement[] & { selectedIndex?: number } {
    return this.getElementsByTagName('option') as HTMLOptionElement[];
  }
  get length(): number {
    return this.options.length;
  }
  item(i: number): HTMLOptionElement | null {
    return this.options[i] ?? null;
  }
  namedItem(name: string): HTMLOptionElement | null {
    return this.options.find((o) => o.id === name || o.getAttribute('name') === name) ?? null;
  }
  get selectedOptions(): HTMLOptionElement[] {
    const opts = this.options;
    const picked = opts.filter((o) => o.selected);
    if (picked.length || this.multiple) return this.multiple ? picked : picked.slice(-1);
    const first = opts.find((o) => !o.disabled);
    return first ? [first] : [];
  }
  get selectedIndex(): number {
    const s = this.selectedOptions[0];
    return s ? this.options.indexOf(s) : -1;
  }
  set selectedIndex(i: number) {
    this.options.forEach((o, k) => {
      o._selected = k === i;
    });
    hooks.mutated(this);
  }
  get value(): string {
    return this.selectedOptions[0]?.value ?? '';
  }
  set value(v: string) {
    let found = false;
    for (const o of this.options) {
      o._selected = !found && o.value === String(v);
      if (o._selected) found = true;
    }
    hooks.mutated(this);
  }
  get form(): HTMLFormElement | null {
    return formOf(this);
  }
  get disabled(): boolean {
    return disabledByFieldset(this);
  }
  set disabled(v: boolean) {
    this.toggleAttribute('disabled', !!v);
  }
  get labels(): Element[] {
    return [];
  }
  add(option: HTMLOptionElement, before?: Node | null): void {
    this.insertBefore(option, before ?? null);
  }
  remove(index?: number): void {
    if (index === undefined) super.remove();
    else this.options[index]?.remove();
  }
  get validity(): typeof validity {
    return validity;
  }
  checkValidity(): boolean {
    return true;
  }
  reportValidity(): boolean {
    return true;
  }
  setCustomValidity(): void {}
  showPicker(): void {}
}

reflect(
  HTMLSelectElement,
  { name: 'name', autocomplete: 'autocomplete' },
  { multiple: 'multiple', required: 'required' },
  { size: ['size', 0] },
);

export class HTMLButtonElement extends HTMLElement {
  get type(): string {
    const t = (this.getAttribute('type') ?? 'submit').toLowerCase();
    return t === 'button' || t === 'reset' ? t : 'submit';
  }
  set type(v: string) {
    this.setAttribute('type', v);
  }
  get disabled(): boolean {
    return disabledByFieldset(this);
  }
  set disabled(v: boolean) {
    this.toggleAttribute('disabled', !!v);
  }
  get form(): HTMLFormElement | null {
    return formOf(this);
  }
  get labels(): Element[] {
    return [];
  }
  get validity(): typeof validity {
    return validity;
  }
  checkValidity(): boolean {
    return true;
  }
  setCustomValidity(): void {}
}

reflect(
  HTMLButtonElement,
  { name: 'name', value: 'value', formAction: 'formaction', popoverTargetAction: 'popovertargetaction' },
  { formNoValidate: 'formnovalidate' },
);

export class HTMLFormElement extends HTMLElement {
  get elements(): Element[] {
    return this.querySelectorAll('input, select, textarea, button, fieldset, output, object');
  }
  get length(): number {
    return this.elements.length;
  }
  submit(): void {
    // A script's submit() fires no event.
  }
  requestSubmit(submitter: Element | null = null): void {
    this.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter }));
  }
  reset(): void {
    if (!this.dispatchEvent(new Event('reset', { bubbles: true, cancelable: true }))) return;
    for (const e of this.elements) {
      if (e instanceof HTMLInputElement) {
        e._value = null;
        e._checked = null;
        hooks.mutated(e);
      } else if (e instanceof HTMLTextAreaElement) {
        e._value = null;
        hooks.mutated(e);
      } else if (e instanceof HTMLSelectElement) {
        for (const o of e.options) o._selected = null;
        hooks.mutated(e);
      }
    }
  }
  checkValidity(): boolean {
    return true;
  }
  reportValidity(): boolean {
    return true;
  }
}

reflect(
  HTMLFormElement,
  {
    action: 'action',
    method: 'method',
    name: 'name',
    target: 'target',
    enctype: 'enctype',
    autocomplete: 'autocomplete',
  },
  { noValidate: 'novalidate' },
);

export class HTMLLabelElement extends HTMLElement {
  get htmlFor(): string {
    return this.getAttribute('for') ?? '';
  }
  set htmlFor(v: string) {
    this.setAttribute('for', v);
  }
  get control(): Element | null {
    const f = this.getAttribute('for');
    if (f) return this.ownerDocument?.getElementById(f) ?? null;
    return this.querySelector('input, select, textarea, button');
  }
  get form(): HTMLFormElement | null {
    return formOf(this);
  }
}

export class HTMLAnchorElement extends HTMLElement {
  get href(): string {
    return this.getAttribute('href') ?? '';
  }
  set href(v: string) {
    this.setAttribute('href', v);
  }
  get pathname(): string {
    return (this.href.split(/[?#]/)[0] ?? '').replace(/^\w+:\/\/[^/]*/, '') || '/';
  }
  get hash(): string {
    const i = this.href.indexOf('#');
    return i >= 0 ? this.href.slice(i) : '';
  }
  get search(): string {
    const m = /\?[^#]*/.exec(this.href);
    return m ? m[0] : '';
  }
  get host(): string {
    return /^\w+:\/\/([^/?#]*)/.exec(this.href)?.[1] ?? '';
  }
  get hostname(): string {
    return this.host.split(':')[0];
  }
  get protocol(): string {
    return /^(\w+:)/.exec(this.href)?.[1] ?? 'elbert:';
  }
  get origin(): string {
    return this.host ? `${this.protocol}//${this.host}` : 'null';
  }
}

reflect(HTMLAnchorElement, {
  target: 'target',
  rel: 'rel',
  download: 'download',
  hreflang: 'hreflang',
  type: 'type',
  referrerPolicy: 'referrerpolicy',
  text: 'text',
});

export class HTMLImageElement extends HTMLElement {
  complete = false;
  naturalWidth = 0;
  naturalHeight = 0;
  get src(): string {
    return this.getAttribute('src') ?? '';
  }
  set src(v: string) {
    this.setAttribute('src', v);
  }
  get currentSrc(): string {
    return this.src;
  }
  get width(): number {
    return Number(this.getAttribute('width')) || Math.round(this._box().width);
  }
  set width(v: number) {
    this.setAttribute('width', String(v));
  }
  get height(): number {
    return Number(this.getAttribute('height')) || Math.round(this._box().height);
  }
  set height(v: number) {
    this.setAttribute('height', String(v));
  }
  decode(): Promise<void> {
    return Promise.resolve();
  }
  _attrChanged(name: string, old: string | null, value: string | null): void {
    super._attrChanged(name, old, value);
    if ((name === 'src' || name === 'srcset') && value) {
      // Elbert fetches and draws the picture itself; the page hears that it loaded.
      this.complete = false;
      setTimeout(() => {
        if (this.getAttribute('src') !== value && this.getAttribute('srcset') !== value) return;
        this.complete = true;
        this.naturalWidth ||= 1;
        this.naturalHeight ||= 1;
        this.dispatchEvent(new Event('load'));
      }, 0);
    }
  }
}

reflect(
  HTMLImageElement,
  {
    alt: 'alt',
    srcset: 'srcset',
    sizes: 'sizes',
    loading: 'loading',
    decoding: 'decoding',
    crossOrigin: 'crossorigin',
    referrerPolicy: 'referrerpolicy',
    useMap: 'usemap',
  },
  { isMap: 'ismap' },
);

export class HTMLStyleElement extends HTMLElement implements SheetOwner {
  _sheet: CSSStyleSheet | null = null;
  /** The CSSOM was changed (`insertRule`): its rules, not the text, are the sheet. */
  _cssom = false;
  _textVersion = 0;
  get sheet(): CSSStyleSheet | null {
    if (!this.isConnected) return null;
    if (!this._sheet) {
      this._sheet = new CSSStyleSheet(this);
      this._sheet.ownerNode = this;
      const text = this.textContent ?? '';
      if (text) {
        // Parsing quietly: the text is the sheet until something calls insertRule.
        const owner = this._sheet._owner;
        this._sheet._owner = null;
        this._sheet.replaceSync(text);
        this._sheet._owner = owner;
      }
    }
    return this._sheet;
  }
  sheetChanged(): void {
    this._cssom = true;
    hooks.mutated(this);
  }
  /** The sheet's text and a version that changes with it. */
  cssText(): [string, number] {
    if (this._cssom && this._sheet) return [this._sheet.text(), this._sheet._version * 1_000_003 + this._textVersion];
    return [this.textContent ?? '', this._textVersion];
  }
  _textChanged(): void {
    this._textVersion++;
    if (!this._cssom) this._sheet = null;
  }
  get media(): string {
    return this.getAttribute('media') ?? '';
  }
  set media(v: string) {
    this.setAttribute('media', v);
  }
  get type(): string {
    return this.getAttribute('type') ?? '';
  }
  set type(v: string) {
    this.setAttribute('type', v);
  }
}

export class HTMLLinkElement extends HTMLElement {
  sheet = null;
  get href(): string {
    return this.getAttribute('href') ?? '';
  }
  set href(v: string) {
    this.setAttribute('href', v);
  }
  get relList(): DOMTokenList {
    return new DOMTokenList(this, 'rel');
  }
  _inserted(): void {
    // Nothing is fetched (a plugin's sheets are bundled): what waits for the link to load goes on.
    setTimeout(() => this.dispatchEvent(new Event('load')), 0);
  }
}

reflect(HTMLLinkElement, {
  rel: 'rel',
  as: 'as',
  media: 'media',
  type: 'type',
  crossOrigin: 'crossorigin',
  integrity: 'integrity',
  hreflang: 'hreflang',
  fetchPriority: 'fetchpriority',
});

export class HTMLTemplateElement extends HTMLElement {
  readonly content: DocumentFragment;
  constructor(doc: Document | null, name: string, ns: string | null) {
    super(doc, name, ns);
    this.content = new DocumentFragment(doc);
  }
  get innerHTML(): string {
    return serializeChildren(this.content as unknown as Element);
  }
  set innerHTML(html: string) {
    this.content._removeAll();
    parseInto(String(html), this.content as Node, builderFor(this.ownerDocument));
  }
}

export class HTMLDialogElement extends HTMLElement {
  returnValue = '';
  get open(): boolean {
    return this.hasAttribute('open');
  }
  set open(v: boolean) {
    this.toggleAttribute('open', !!v);
  }
  show(): void {
    this.open = true;
  }
  showModal(): void {
    this.setAttribute('data-modal', '');
    this.open = true;
  }
  close(value?: string): void {
    if (!this.open) return;
    if (value !== undefined) this.returnValue = value;
    this.removeAttribute('data-modal');
    this.open = false;
    this.dispatchEvent(new Event('close'));
  }
  requestClose(value?: string): void {
    if (this.dispatchEvent(new Event('cancel', { cancelable: true }))) this.close(value);
  }
}

export class HTMLDetailsElement extends HTMLElement {
  get open(): boolean {
    return this.hasAttribute('open');
  }
  set open(v: boolean) {
    if (this.open === !!v) return;
    this.toggleAttribute('open', !!v);
    setTimeout(() => this.dispatchEvent(new Event('toggle')), 0);
  }
}

export class HTMLCanvasElement extends HTMLElement {
  getContext(): null {
    return null;
  }
  toDataURL(): string {
    return 'data:,';
  }
  toBlob(cb: (b: null) => void): void {
    cb(null);
  }
}

reflect(HTMLCanvasElement, {}, {}, { width: ['width', 300], height: ['height', 150] });

export class HTMLMediaElement extends HTMLElement {
  paused = true;
  currentTime = 0;
  duration = Number.NaN;
  volume = 1;
  muted = false;
  readyState = 0;
  play(): Promise<void> {
    return Promise.reject(new DOMException('Media playback is Elbert’s: use elbert.player', 'NotAllowedError'));
  }
  pause(): void {}
  load(): void {}
  canPlayType(): string {
    return '';
  }
}

export class HTMLIFrameElement extends HTMLElement {
  contentWindow = null;
  contentDocument = null;
}

export class HTMLSlotElement extends HTMLElement {
  assignedNodes(): Node[] {
    return [];
  }
  assignedElements(): Element[] {
    return [];
  }
}

export class HTMLFieldSetElement extends HTMLElement {
  get disabled(): boolean {
    return this.hasAttribute('disabled');
  }
  set disabled(v: boolean) {
    this.toggleAttribute('disabled', !!v);
  }
  get elements(): Element[] {
    return this.querySelectorAll('input, select, textarea, button, fieldset, output, object');
  }
  get form(): HTMLFormElement | null {
    return formOf(this);
  }
}

export class HTMLOutputElement extends HTMLElement {
  get value(): string {
    return this.textContent ?? '';
  }
  set value(v: string) {
    this.textContent = v;
  }
}

export class HTMLProgressElement extends HTMLElement {
  get position(): number {
    return this.hasAttribute('value')
      ? (Number(this.getAttribute('value')) || 0) / (Number(this.getAttribute('max')) || 1)
      : -1;
  }
}

reflect(HTMLProgressElement, {}, {}, { value: ['value', 0], max: ['max', 1] });

export class HTMLMeterElement extends HTMLElement {}
reflect(
  HTMLMeterElement,
  {},
  {},
  {
    value: ['value', 0],
    min: ['min', 0],
    max: ['max', 1],
    low: ['low', 0],
    high: ['high', 1],
    optimum: ['optimum', 0.5],
  },
);

export class HTMLTableElement extends HTMLElement {
  get rows(): Element[] {
    return this.querySelectorAll('tr');
  }
  get tBodies(): Element[] {
    return this.children.filter((c) => c.localName === 'tbody');
  }
  get tHead(): Element | null {
    return this.children.find((c) => c.localName === 'thead') ?? null;
  }
}

export class HTMLTableRowElement extends HTMLElement {
  get cells(): Element[] {
    return this.children.filter((c) => c.localName === 'td' || c.localName === 'th');
  }
  get rowIndex(): number {
    const table = this.closest('table');
    return table ? table.querySelectorAll('tr').indexOf(this) : -1;
  }
}

export class HTMLTableCellElement extends HTMLElement {
  get cellIndex(): number {
    return this.parentElement
      ? this.parentElement.children.filter((c) => c.localName === 'td' || c.localName === 'th').indexOf(this)
      : -1;
  }
}
reflect(
  HTMLTableCellElement,
  { scope: 'scope', headers: 'headers', abbr: 'abbr' },
  {},
  { colSpan: ['colspan', 1], rowSpan: ['rowspan', 1] },
);

export class HTMLDivElement extends HTMLElement {}
export class HTMLSpanElement extends HTMLElement {}
export class HTMLParagraphElement extends HTMLElement {}
export class HTMLHeadingElement extends HTMLElement {}
export class HTMLUListElement extends HTMLElement {}
export class HTMLOListElement extends HTMLElement {}
export class HTMLLIElement extends HTMLElement {}
export class HTMLBodyElement extends HTMLElement {}
export class HTMLHeadElement extends HTMLElement {}
export class HTMLHtmlElement extends HTMLElement {}
export class HTMLScriptElement extends HTMLElement {}
export class HTMLMetaElement extends HTMLElement {}
export class HTMLTitleElement extends HTMLElement {}
export class HTMLBRElement extends HTMLElement {}
export class HTMLHRElement extends HTMLElement {}
export class HTMLPreElement extends HTMLElement {}
export class HTMLQuoteElement extends HTMLElement {}
export class HTMLLegendElement extends HTMLElement {}
export class HTMLUnknownElement extends HTMLElement {}
export class HTMLVideoElement extends HTMLMediaElement {}
export class HTMLAudioElement extends HTMLMediaElement {}
export class HTMLPictureElement extends HTMLElement {}
export class HTMLSourceElement extends HTMLElement {}
export class HTMLOptGroupElement extends HTMLElement {}
export class HTMLDataListElement extends HTMLElement {}
export class HTMLMenuElement extends HTMLElement {}

// ---- SVG ----------------------------------------------------------------------------------------------

/** `svg.className` is an animated string in a browser. */
class SVGAnimatedString {
  constructor(readonly _el: Element) {}
  get baseVal(): string {
    return this._el.getAttribute('class') ?? '';
  }
  set baseVal(v: string) {
    this._el.setAttribute('class', v);
  }
  get animVal(): string {
    return this.baseVal;
  }
}

export class SVGElement extends Element {
  _dataset: Record<string, string | undefined> | null = null;
  get className(): string {
    return new SVGAnimatedString(this) as unknown as string;
  }
  set className(v: string) {
    this.setAttribute('class', v);
  }
  get dataset(): Record<string, string | undefined> {
    return Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'dataset')?.get?.call(this) as Record<
      string,
      string | undefined
    >;
  }
  get ownerSVGElement(): Element | null {
    for (let p = this.parentElement; p; p = p.parentElement) if (p.localName === 'svg') return p;
    return null;
  }
  get viewportElement(): Element | null {
    return this.ownerSVGElement;
  }
  get tabIndex(): number {
    return tabIndexOf(this) ?? -1;
  }
  set tabIndex(v: number) {
    this.setAttribute('tabindex', String(v));
  }
  focus(options?: { preventScroll?: boolean }): void {
    if (tabIndexOf(this) !== null) hooks.focus(this, options);
  }
  blur(): void {
    if (hooks.activeElement() === this) hooks.focus(null);
  }
  getBBox(): DOMRect {
    const b = this._box();
    return new DOMRect(0, 0, b.width, b.height);
  }
  getTotalLength(): number {
    return 0;
  }
  getPointAtLength(): { x: number; y: number } {
    return { x: 0, y: 0 };
  }
  getScreenCTM(): null {
    return null;
  }
  getCTM(): null {
    return null;
  }
  createSVGPoint(): { x: number; y: number; matrixTransform(): { x: number; y: number } } {
    const p = { x: 0, y: 0, matrixTransform: () => ({ x: p.x, y: p.y }) };
    return p;
  }
  get viewBox(): { baseVal: { x: number; y: number; width: number; height: number } | null } {
    const v = (this.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
    return { baseVal: v.length === 4 ? { x: v[0], y: v[1], width: v[2], height: v[3] } : null };
  }
  get style(): CSSStyleDeclaration {
    return Object.getOwnPropertyDescriptor(Element.prototype, 'style')?.get?.call(this) as CSSStyleDeclaration;
  }
}

export class SVGSVGElement extends SVGElement {}
export class SVGGraphicsElement extends SVGElement {}
export class SVGPathElement extends SVGElement {}
export class MathMLElement extends Element {}

// ---- Click and its default actions ---------------------------------------------------------------------

/** Sets `checked` as the user's press does: past any accessor a library put on the element (React watches
 * `checked` that way to tell its own changes from the user's). */
function setCheckedRaw(el: HTMLInputElement, v: boolean): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked')?.set?.call(el, v);
}

/** Whether a click on `target` lands on something interactive inside `label` (so the label doesn't act). */
function interactiveBetween(target: Element, label: Element): boolean {
  for (let n: Element | null = target; n && n !== label; n = n.parentElement) {
    if (['a', 'button', 'input', 'select', 'textarea', 'details', 'label'].includes(n.localName)) return true;
  }
  return false;
}

/**
 * Dispatches a click with what a browser does around it: a checkbox or radio button changes before the
 * click (and back if it is cancelled) and says so after; a label passes the click to its control; a submit
 * button submits its form; a link is followed; a summary opens its details.
 */
export function dispatchClick(target: Element, event: MouseEvent): boolean {
  // The element whose activation behaviour runs: the target or the nearest ancestor that has one.
  let activator: Element | null = null;
  for (let n: Element | null = target; n; n = n.parentElement) {
    const tag = n.localName;
    if (
      (tag === 'input' ||
        tag === 'button' ||
        tag === 'label' ||
        tag === 'summary' ||
        (tag === 'a' && n.hasAttribute('href'))) &&
      !(n as HTMLElement).disabled
    ) {
      activator = n;
      break;
    }
  }
  let restore: (() => void) | null = null;
  let changed = false;
  if (activator instanceof HTMLInputElement) {
    const type = activator.type;
    if (type === 'checkbox') {
      const was = activator.checked;
      const wasInd = activator.indeterminate;
      setCheckedRaw(activator, !was);
      activator._indeterminate = false;
      changed = true;
      const el = activator;
      restore = () => {
        setCheckedRaw(el, was);
        el._indeterminate = wasInd;
      };
    } else if (type === 'radio' && !activator.checked) {
      const el = activator;
      const name = el.getAttribute('name');
      const root = el.form ?? el.getRootNode();
      const before = name
        ? (root as Node)
            .querySelectorAll('input[type="radio"]')
            .find((o) => (o as HTMLInputElement).checked && o.getAttribute('name') === name)
        : null;
      setCheckedRaw(el, true);
      changed = true;
      restore = () => {
        setCheckedRaw(el, false);
        if (before) setCheckedRaw(before as HTMLInputElement, true);
      };
    }
  }
  const ok = target.dispatchEvent(event);
  if (!ok) {
    restore?.();
    return false;
  }
  if (!activator) return true;
  const tag = activator.localName;
  if (activator instanceof HTMLInputElement) {
    if (changed) {
      activator.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      activator.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const type = activator.type;
    if ((type === 'submit' || type === 'image') && activator.form) activator.form.requestSubmit(activator);
    if (type === 'reset' && activator.form) activator.form.reset();
  } else if (activator instanceof HTMLButtonElement) {
    const form = activator.form;
    if (form && activator.type === 'submit') form.requestSubmit(activator);
    else if (form && activator.type === 'reset') form.reset();
  } else if (tag === 'label') {
    const control = (activator as HTMLLabelElement).control;
    if (control && control !== target && !control.contains(target) && !interactiveBetween(target, activator)) {
      if (
        control instanceof HTMLInputElement &&
        !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'image'].includes(control.type)
      ) {
        (control as HTMLElement).focus();
      } else if (control instanceof HTMLTextAreaElement || control instanceof HTMLSelectElement) {
        (control as HTMLElement).focus();
      } else {
        (control as HTMLElement).focus?.();
        dispatchClick(
          control,
          new MouseEvent('click', {
            bubbles: true,
            cancelable: true,
            composed: true,
            detail: event.detail,
            clientX: event.clientX,
            clientY: event.clientY,
          }),
        );
      }
    }
  } else if (tag === 'summary') {
    const details = activator.parentElement;
    if (details instanceof HTMLDetailsElement) details.open = !details.open;
  } else if (tag === 'a') {
    hooks.navigate(activator.getAttribute('href') ?? '', activator.getAttribute('target'));
  }
  return true;
}

// ---- The document ---------------------------------------------------------------------------------------

const HTML_CLASSES: Record<string, new (doc: Document | null, name: string, ns: string | null) => Element> = {
  a: HTMLAnchorElement,
  audio: HTMLAudioElement,
  body: HTMLBodyElement,
  br: HTMLBRElement,
  button: HTMLButtonElement,
  canvas: HTMLCanvasElement,
  datalist: HTMLDataListElement,
  details: HTMLDetailsElement,
  dialog: HTMLDialogElement,
  div: HTMLDivElement,
  fieldset: HTMLFieldSetElement,
  form: HTMLFormElement,
  h1: HTMLHeadingElement,
  h2: HTMLHeadingElement,
  h3: HTMLHeadingElement,
  h4: HTMLHeadingElement,
  h5: HTMLHeadingElement,
  h6: HTMLHeadingElement,
  head: HTMLHeadElement,
  hr: HTMLHRElement,
  html: HTMLHtmlElement,
  iframe: HTMLIFrameElement,
  img: HTMLImageElement,
  input: HTMLInputElement,
  label: HTMLLabelElement,
  legend: HTMLLegendElement,
  li: HTMLLIElement,
  link: HTMLLinkElement,
  menu: HTMLMenuElement,
  meta: HTMLMetaElement,
  meter: HTMLMeterElement,
  ol: HTMLOListElement,
  optgroup: HTMLOptGroupElement,
  option: HTMLOptionElement,
  output: HTMLOutputElement,
  p: HTMLParagraphElement,
  picture: HTMLPictureElement,
  pre: HTMLPreElement,
  progress: HTMLProgressElement,
  blockquote: HTMLQuoteElement,
  q: HTMLQuoteElement,
  script: HTMLScriptElement,
  select: HTMLSelectElement,
  slot: HTMLSlotElement,
  source: HTMLSourceElement,
  span: HTMLSpanElement,
  style: HTMLStyleElement,
  table: HTMLTableElement,
  td: HTMLTableCellElement,
  th: HTMLTableCellElement,
  template: HTMLTemplateElement,
  textarea: HTMLTextAreaElement,
  title: HTMLTitleElement,
  tr: HTMLTableRowElement,
  ul: HTMLUListElement,
  video: HTMLVideoElement,
};

/** Custom elements defined with `customElements.define`. */
export const customRegistry = new Map<string, new () => HTMLElement>();

export class Document extends Node {
  nodeType = 9;
  readonly documentElement: Element;
  readonly head: Element;
  readonly body: Element;
  readonly implementation = {
    createHTMLDocument: (title = '') => {
      const d = new Document();
      d.title = title;
      return d;
    },
    createDocument: () => new Document(),
    hasFeature: () => true,
  };
  readonly fonts = {
    ready: Promise.resolve(),
    status: 'loaded',
    check: () => true,
    load: () => Promise.resolve([]),
    add: () => {},
    delete: () => false,
    forEach: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  readyState = 'complete';
  visibilityState = 'visible';
  hidden = false;
  compatMode = 'CSS1Compat';
  characterSet = 'UTF-8';
  contentType = 'text/html';
  cookie = '';
  referrer = '';
  designMode = 'off';
  /** Constructed sheets the page adopted. */
  adoptedStyleSheets: CSSStyleSheet[] = [];

  constructor() {
    super(null);
    this.ownerDocument = null;
    const prev = currentDocument.current;
    currentDocument.current ??= this;
    this.documentElement = this.createElement('html');
    this.head = this.createElement('head');
    this.body = this.createElement('body');
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
    this.appendChild(this.documentElement);
    currentDocument.current = prev ?? this;
  }

  get nodeName(): string {
    return '#document';
  }

  get defaultView(): unknown {
    return windowTarget.current ? globalThis : null;
  }

  get location(): unknown {
    return (globalThis as { location?: unknown }).location;
  }

  get URL(): string {
    return (globalThis as { location?: { href: string } }).location?.href ?? 'about:blank';
  }

  get documentURI(): string {
    return this.URL;
  }

  get title(): string {
    return this.head.querySelector('title')?.textContent ?? '';
  }

  set title(v: string) {
    let t = this.head.querySelector('title');
    if (!t) {
      t = this.createElement('title');
      this.head.appendChild(t);
    }
    t.textContent = v;
  }

  get scrollingElement(): Element {
    return this.documentElement;
  }

  get activeElement(): Element | null {
    return hooks.activeElement() ?? this.body;
  }

  get styleSheets(): CSSStyleSheet[] {
    const out: CSSStyleSheet[] = [];
    for (const s of this.getElementsByTagName('style')) {
      const sheet = (s as HTMLStyleElement).sheet;
      if (sheet) out.push(sheet);
    }
    return out;
  }

  get forms(): Element[] {
    return this.getElementsByTagName('form');
  }

  get images(): Element[] {
    return this.getElementsByTagName('img');
  }

  get links(): Element[] {
    return this.querySelectorAll('a[href], area[href]');
  }

  get children(): Element[] {
    return [this.documentElement];
  }

  hasFocus(): boolean {
    return true;
  }

  createElement(name: string, options?: { is?: string }): Element {
    const lower = String(name).toLowerCase();
    const Custom = customRegistry.get(options?.is ?? lower);
    if (Custom) {
      const el = new Custom();
      el.ownerDocument = this;
      return el;
    }
    const Cls = HTML_CLASSES[lower] ?? (lower.includes('-') ? HTMLElement : HTMLUnknownElement);
    return new Cls(this, lower, HTML_NS);
  }

  createElementNS(ns: string | null, qualified: string): Element {
    if (ns === HTML_NS || ns === null) return this.createElement(qualified);
    if (ns === SVG_NS) {
      const local = qualified.includes(':') ? qualified.split(':')[1] : qualified;
      const Cls = local === 'svg' ? SVGSVGElement : local === 'path' ? SVGPathElement : SVGElement;
      return new Cls(this, local, SVG_NS);
    }
    if (ns === MATHML_NS) return new MathMLElement(this, qualified, MATHML_NS);
    return new Element(this, qualified, ns);
  }

  createTextNode(data: string): Text {
    return new Text(String(data), this);
  }

  createComment(data: string): Comment {
    return new Comment(String(data), this);
  }

  createDocumentFragment(): DocumentFragment {
    return new DocumentFragment(this);
  }

  createAttribute(name: string): Attr {
    return new Attr(name.toLowerCase(), '');
  }

  createEvent(kind: string): Event {
    return createEvent(kind);
  }

  createRange(): Range {
    return new Range(this);
  }

  createTreeWalker(root: Node, whatToShow = 0xffffffff, filter: NodeFilterLike | null = null): TreeWalker {
    return new TreeWalker(root, whatToShow, filter);
  }

  createNodeIterator(root: Node, whatToShow = 0xffffffff, filter: NodeFilterLike | null = null): NodeIterator {
    return new NodeIterator(root, whatToShow, filter);
  }

  importNode<T extends Node>(node: T, deep = false): T {
    return node.cloneNode(deep) as T;
  }

  adoptNode<T extends Node>(node: T): T {
    node.parentNode?.removeChild(node);
    node._adopt(this);
    return node;
  }

  getElementById(id: string): Element | null {
    const walk = (n: Node): Element | null => {
      for (const k of n._kids) {
        if (k.nodeType !== 1) continue;
        if ((k as Element)._attrs.get('id')?.value === id) return k as Element;
        const f = walk(k);
        if (f) return f;
      }
      return null;
    };
    return walk(this);
  }

  getElementsByName(name: string): Element[] {
    return this.querySelectorAll(`[name="${name.replace(/"/g, '\\"')}"]`);
  }

  elementFromPoint(x: number, y: number): Element | null {
    return elementsAt(this.body, x, y)[0] ?? null;
  }

  elementsFromPoint(x: number, y: number): Element[] {
    return elementsAt(this.body, x, y);
  }

  getSelection(): Selection {
    return selection;
  }

  execCommand(): boolean {
    return false;
  }

  queryCommandSupported(): boolean {
    return false;
  }

  open(): Document {
    return this;
  }

  close(): void {}

  write(): void {}

  exitFullscreen(): Promise<void> {
    return Promise.resolve();
  }

  get fullscreenElement(): null {
    return null;
  }

  startViewTransition(update?: () => unknown): unknown {
    const done = Promise.resolve(update?.());
    return { finished: done, ready: done, updateCallbackDone: done, skipTransition: () => {} };
  }

  cloneNode(): Document {
    return new Document();
  }
}

/** Elements whose box holds the point, innermost first (approximate: the host knows paint order). */
function elementsAt(root: Element, x: number, y: number): Element[] {
  const out: Element[] = [];
  const walk = (e: Element) => {
    for (const k of e.children) {
      const b = hooks.box(k);
      if (b && x >= b.x && y >= b.y && x < b.x + b.width && y < b.y + b.height) out.push(k);
      walk(k);
    }
  };
  walk(root);
  return out.reverse();
}

function builderFor(doc: Document | null): Builder<Node> {
  const d = doc ?? currentDocument.current;
  if (!d) throw new Error('no document');
  return {
    element: (name, ns) => d.createElementNS(ns, name),
    text: (data) => d.createTextNode(data),
    comment: (data) => d.createComment(data),
    setAttribute: (el, name, value) => (el as Element).setAttribute(name, value),
    append: (parent, child) => {
      parent.appendChild(child);
      if (child.nodeType === 3 && parent instanceof HTMLStyleElement) parent._textChanged();
    },
    namespaceOf: (el) => (el.nodeType === 1 ? ((el as Element).namespaceURI ?? HTML_NS) : HTML_NS),
    localName: (el) => (el.nodeType === 1 ? (el as Element).localName : ''),
  };
}

export function serialize(n: Node): string {
  if (n.nodeType === 3) {
    const p = n.parentElement;
    return p && isRaw(p.localName) ? (n as Text).data : escapeText((n as Text).data);
  }
  if (n.nodeType === 8) return `<!--${(n as Comment).data}-->`;
  if (n.nodeType !== 1) return serializeChildren(n as Element);
  const el = n as Element;
  const name = el.namespaceURI === HTML_NS ? el.localName : el.localName;
  let s = `<${name}`;
  el._flushStyleAttr();
  for (const a of el._attrs.values()) s += ` ${a.name}="${escapeAttr(a.value)}"`;
  if (el.namespaceURI === HTML_NS && isVoid(el.localName)) return `${s}>`;
  if (el.namespaceURI !== HTML_NS && el._kids.length === 0) return `${s}/>`;
  return `${s}>${serializeChildren(el)}</${name}>`;
}

export function serializeChildren(el: Node): string {
  let s = '';
  for (const k of el._kids) s += serialize(k);
  return s;
}

// ---- Ranges, selections, walkers -----------------------------------------------------------------------

export class Range {
  startContainer: Node;
  startOffset = 0;
  endContainer: Node;
  endOffset = 0;
  collapsed = true;
  constructor(doc: Node) {
    this.startContainer = doc;
    this.endContainer = doc;
  }
  get commonAncestorContainer(): Node {
    return this.startContainer;
  }
  setStart(n: Node, o: number): void {
    this.startContainer = n;
    this.startOffset = o;
  }
  setEnd(n: Node, o: number): void {
    this.endContainer = n;
    this.endOffset = o;
    this.collapsed = this.startContainer === n && this.startOffset === o;
  }
  setStartBefore(n: Node): void {
    this.setStart(n.parentNode ?? n, 0);
  }
  setEndAfter(n: Node): void {
    this.setEnd(n.parentNode ?? n, 0);
  }
  selectNode(n: Node): void {
    this.startContainer = this.endContainer = n;
  }
  selectNodeContents(n: Node): void {
    this.startContainer = this.endContainer = n;
    this.startOffset = 0;
    this.endOffset = n._kids.length;
  }
  collapse(): void {
    this.collapsed = true;
  }
  cloneRange(): Range {
    const r = new Range(this.startContainer);
    Object.assign(r, this);
    return r;
  }
  getBoundingClientRect(): DOMRect {
    const el =
      this.startContainer.nodeType === 1 ? (this.startContainer as Element) : this.startContainer.parentElement;
    return el ? el.getBoundingClientRect() : new DOMRect();
  }
  getClientRects(): DOMRect[] {
    return [this.getBoundingClientRect()];
  }
  createContextualFragment(html: string): DocumentFragment {
    const f = new DocumentFragment(this.startContainer.ownerDocument);
    parseInto(html, f as unknown as Node, builderFor(this.startContainer.ownerDocument));
    return f;
  }
  deleteContents(): void {}
  insertNode(n: Node): void {
    this.startContainer.insertBefore(n, this.startContainer._kids[this.startOffset] ?? null);
  }
  detach(): void {}
  toString(): string {
    return '';
  }
}

export class Selection {
  rangeCount = 0;
  anchorNode: Node | null = null;
  focusNode: Node | null = null;
  anchorOffset = 0;
  focusOffset = 0;
  isCollapsed = true;
  type = 'None';
  getRangeAt(): Range {
    return new Range(currentDocument.current as Node);
  }
  addRange(): void {}
  removeAllRanges(): void {}
  removeRange(): void {}
  empty(): void {}
  collapse(): void {}
  collapseToEnd(): void {}
  selectAllChildren(): void {}
  setBaseAndExtent(): void {}
  extend(): void {}
  containsNode(): boolean {
    return false;
  }
  toString(): string {
    return '';
  }
}

const selection = new Selection();

type NodeFilterLike = ((n: Node) => number) | { acceptNode(n: Node): number };

export const NodeFilter = {
  FILTER_ACCEPT: 1,
  FILTER_REJECT: 2,
  FILTER_SKIP: 3,
  SHOW_ALL: 0xffffffff,
  SHOW_ELEMENT: 0x1,
  SHOW_ATTRIBUTE: 0x2,
  SHOW_TEXT: 0x4,
  SHOW_CDATA_SECTION: 0x8,
  SHOW_PROCESSING_INSTRUCTION: 0x40,
  SHOW_COMMENT: 0x80,
  SHOW_DOCUMENT: 0x100,
  SHOW_DOCUMENT_TYPE: 0x200,
  SHOW_DOCUMENT_FRAGMENT: 0x400,
};

function accept(n: Node, what: number, filter: NodeFilterLike | null): number {
  if (!((1 << (n.nodeType - 1)) & what)) return 3;
  if (!filter) return 1;
  return typeof filter === 'function' ? filter(n) : filter.acceptNode(n);
}

export class TreeWalker {
  currentNode: Node;
  constructor(
    readonly root: Node,
    readonly whatToShow: number,
    readonly filter: NodeFilterLike | null,
  ) {
    this.currentNode = root;
  }
  _accept(n: Node): number {
    return accept(n, this.whatToShow, this.filter);
  }
  parentNode(): Node | null {
    for (let n = this.currentNode; n !== this.root && n.parentNode; ) {
      n = n.parentNode;
      if (this._accept(n) === 1) {
        this.currentNode = n;
        return n;
      }
      if (n === this.root) break;
    }
    return null;
  }
  firstChild(): Node | null {
    return this._child(true);
  }
  lastChild(): Node | null {
    return this._child(false);
  }
  _child(first: boolean): Node | null {
    const kids = first ? this.currentNode._kids : [...this.currentNode._kids].reverse();
    for (const k of kids) {
      const a = this._accept(k);
      if (a === 1) {
        this.currentNode = k;
        return k;
      }
      if (a === 3) {
        const save = this.currentNode;
        this.currentNode = k;
        const inner = this._child(first);
        if (inner) return inner;
        this.currentNode = save;
      }
    }
    return null;
  }
  nextSibling(): Node | null {
    for (let n = this.currentNode._next; n; n = n._next) {
      if (this._accept(n) === 1) {
        this.currentNode = n;
        return n;
      }
    }
    return null;
  }
  previousSibling(): Node | null {
    for (let n = this.currentNode._prev; n; n = n._prev) {
      if (this._accept(n) === 1) {
        this.currentNode = n;
        return n;
      }
    }
    return null;
  }
  nextNode(): Node | null {
    let n: Node | null = this.currentNode;
    for (;;) {
      let next: Node | null = null;
      if (n && this._accept(n) !== 2 && n._kids.length) next = n._kids[0];
      else {
        while (n && n !== this.root && !n._next) n = n.parentNode;
        if (!n || n === this.root) return null;
        next = n._next;
      }
      if (!next) return null;
      n = next;
      const a = this._accept(n);
      if (a === 1) {
        this.currentNode = n;
        return n;
      }
      if (a === 2) {
        // Skip the subtree.
        while (n && n !== this.root && !n._next) n = n.parentNode;
        if (!n || n === this.root) return null;
        const sib: Node | null = n._next;
        if (!sib) return null;
        n = sib;
        if (this._accept(n) === 1) {
          this.currentNode = n;
          return n;
        }
      }
    }
  }
  previousNode(): Node | null {
    let n: Node | null = this.currentNode;
    while (n && n !== this.root) {
      let prev: Node | null = n._prev;
      if (prev) {
        while (prev._kids.length && this._accept(prev) !== 2) prev = prev._kids[prev._kids.length - 1];
        n = prev;
      } else n = n.parentNode;
      if (n && this._accept(n) === 1) {
        this.currentNode = n;
        return n;
      }
    }
    return null;
  }
}

export class NodeIterator {
  _walker: TreeWalker;
  _first = true;
  constructor(root: Node, what: number, filter: NodeFilterLike | null) {
    this._walker = new TreeWalker(root, what, filter);
  }
  get root(): Node {
    return this._walker.root;
  }
  nextNode(): Node | null {
    if (this._first) {
      this._first = false;
      if (accept(this.root, this._walker.whatToShow, this._walker.filter) === 1) return this.root;
    }
    return this._walker.nextNode();
  }
  previousNode(): Node | null {
    return this._walker.previousNode();
  }
  detach(): void {}
}
