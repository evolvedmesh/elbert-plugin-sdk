/**
 * CSS selectors for `querySelector`, `matches` and `closest`: compounds, combinators, attribute operators
 * and the pseudo-classes libraries ask (`:focus-visible`, `:not`, `:is`, `:has`, `:nth-child(… of S)`…).
 */

/** What a selector needs to know about an element (implemented by `Element`). */
export interface Selectable {
  readonly localName: string;
  readonly namespaceURI: string | null;
  parentElement: Selectable | null;
  readonly previousElementSibling: Selectable | null;
  readonly nextElementSibling: Selectable | null;
  readonly firstElementChild: Selectable | null;
  readonly children: Selectable[];
  getAttribute(name: string): string | null;
  /** States only the page knows (focus, hover, active). */
  _state(name: string): boolean;
}

type AttrOp = '' | '=' | '~=' | '|=' | '^=' | '$=' | '*=';

interface Attr {
  name: string;
  op: AttrOp;
  value: string;
  insensitive: boolean;
}

interface Pseudo {
  name: string;
  /** `:not(…)`, `:is(…)`, `:where(…)`, `:has(…)`. */
  list?: Complex[];
  /** `:nth-child(an+b)`. */
  nth?: [number, number];
  /** `:nth-child(an+b of S)`. */
  of?: Complex[];
  /** `:lang(x)`, `:dir(x)`. */
  arg?: string;
}

interface Compound {
  tag: string | null;
  id: string | null;
  classes: string[];
  attrs: Attr[];
  pseudos: Pseudo[];
  /** A pseudo-element (`::before`): matches nothing in the tree. */
  element: boolean;
}

/** Compounds right to left, each with the combinator to the one on its left. */
type Complex = { compound: Compound; combinator: string }[];

const cache = new Map<string, Complex[]>();

export function parse(selector: string): Complex[] {
  const hit = cache.get(selector);
  if (hit) return hit;
  const p = new Parser(selector);
  const list = p.list();
  p.space();
  if (!p.done()) throw new SyntaxError(`'${selector}' is not a valid selector`);
  if (cache.size > 2000) cache.clear();
  cache.set(selector, list);
  return list;
}

class Parser {
  i = 0;
  constructor(readonly s: string) {}

  done(): boolean {
    return this.i >= this.s.length;
  }

  space(): boolean {
    const start = this.i;
    while (this.i < this.s.length && /\s/.test(this.s[this.i])) this.i++;
    return this.i > start;
  }

  list(): Complex[] {
    const out: Complex[] = [];
    do {
      this.space();
      out.push(this.complex());
      this.space();
    } while (this.s[this.i] === ',' && ++this.i);
    return out;
  }

  complex(): Complex {
    const parts: { compound: Compound; combinator: string }[] = [];
    let combinator = '';
    // A relative selector (`:has(> a)`) starts with a combinator.
    this.space();
    if ('>+~'.includes(this.s[this.i] ?? '')) {
      parts.push({ compound: scope(), combinator: '' });
      combinator = this.s[this.i++];
      this.space();
    }
    for (;;) {
      const compound = this.compound();
      parts.push({ compound, combinator });
      const hadSpace = this.space();
      const c = this.s[this.i];
      if (c === '>' || c === '+' || c === '~') {
        this.i++;
        this.space();
        combinator = c;
      } else if (hadSpace && c !== undefined && c !== ',' && c !== ')') {
        combinator = ' ';
      } else break;
    }
    // Stored right to left: each compound keeps the combinator to its left neighbour.
    const out: Complex = [];
    for (let k = parts.length - 1; k >= 0; k--) {
      out.push({ compound: parts[k].compound, combinator: k > 0 ? parts[k].combinator : '' });
    }
    return out;
  }

  ident(): string {
    const m = /^(-?(?:[_a-zA-Z -￿]|\\.)(?:[-\w -￿]|\\.)*|--[-\w -￿]*)/.exec(this.s.slice(this.i));
    if (!m) throw new SyntaxError(`'${this.s}' is not a valid selector`);
    this.i += m[0].length;
    return m[0].replace(/\\(.)/g, '$1');
  }

  compound(): Compound {
    const c: Compound = { tag: null, id: null, classes: [], attrs: [], pseudos: [], element: false };
    const start = this.i;
    if (this.s[this.i] === '*') {
      this.i++;
    } else if (/^-?[_a-zA-Z -￿\\]/.test(this.s.slice(this.i, this.i + 2))) {
      c.tag = this.ident().toLowerCase();
    }
    for (;;) {
      const ch = this.s[this.i];
      if (ch === '#') {
        this.i++;
        c.id = this.ident();
      } else if (ch === '.') {
        this.i++;
        c.classes.push(this.ident());
      } else if (ch === '[') {
        this.i++;
        c.attrs.push(this.attr());
      } else if (ch === ':') {
        this.i++;
        if (this.s[this.i] === ':') {
          this.i++;
          this.ident();
          if (this.s[this.i] === '(') this.balanced();
          c.element = true;
        } else c.pseudos.push(this.pseudo());
      } else break;
    }
    if (this.i === start) throw new SyntaxError(`'${this.s}' is not a valid selector`);
    return c;
  }

  attr(): Attr {
    this.space();
    const name = this.ident().toLowerCase();
    this.space();
    let op: AttrOp = '';
    const m = /^([~|^$*]?=)/.exec(this.s.slice(this.i));
    let value = '';
    let insensitive = false;
    if (m) {
      op = m[1] as AttrOp;
      this.i += m[1].length;
      this.space();
      const q = this.s[this.i];
      if (q === '"' || q === "'") {
        const end = this.s.indexOf(q, this.i + 1);
        value = this.s.slice(this.i + 1, end).replace(/\\(.)/g, '$1');
        this.i = end + 1;
      } else value = this.ident();
      this.space();
      if (
        /[iIsS]/.test(this.s[this.i] ?? '') &&
        this.s[this.i + 1] !== undefined &&
        /[\s\]]/.test(this.s[this.i + 1])
      ) {
        insensitive = this.s[this.i].toLowerCase() === 'i';
        this.i++;
        this.space();
      }
    }
    if (this.s[this.i] !== ']') throw new SyntaxError(`'${this.s}' is not a valid selector`);
    this.i++;
    return { name, op, value, insensitive };
  }

  balanced(): string {
    // At '(': the text up to the matching ')'.
    let depth = 0;
    const start = this.i + 1;
    for (; this.i < this.s.length; this.i++) {
      if (this.s[this.i] === '(') depth++;
      else if (this.s[this.i] === ')' && --depth === 0) break;
    }
    const inner = this.s.slice(start, this.i);
    this.i++;
    return inner;
  }

  pseudo(): Pseudo {
    const name = this.ident().toLowerCase();
    if (this.s[this.i] !== '(') return { name };
    if (['not', 'is', 'where', 'matches', 'has', '-webkit-any', '-moz-any'].includes(name)) {
      this.i++;
      const list = this.list();
      if (this.s[this.i] !== ')') throw new SyntaxError(`'${this.s}' is not a valid selector`);
      this.i++;
      return { name: name === 'matches' || name.endsWith('-any') ? 'is' : name, list };
    }
    const inner = this.balanced().trim();
    if (name.startsWith('nth-')) {
      const ofAt = inner.search(/\s+of\s+/);
      const nth = parseNth(ofAt >= 0 ? inner.slice(0, ofAt) : inner);
      const of = ofAt >= 0 ? parse(inner.slice(ofAt).replace(/^\s+of\s+/, '')) : undefined;
      return { name, nth, of };
    }
    return { name, arg: inner };
  }
}

function scope(): Compound {
  return { tag: null, id: null, classes: [], attrs: [], pseudos: [{ name: 'scope' }], element: false };
}

function parseNth(s: string): [number, number] {
  const t = s.replace(/\s+/g, '').toLowerCase();
  if (t === 'odd') return [2, 1];
  if (t === 'even') return [2, 0];
  const m = /^([+-]?\d*)n([+-]\d+)?$/.exec(t);
  if (m) {
    const a = m[1] === '' || m[1] === '+' ? 1 : m[1] === '-' ? -1 : Number(m[1]);
    return [a, m[2] ? Number(m[2]) : 0];
  }
  return [0, Number(t) || 0];
}

function nthMatches([a, b]: [number, number], index: number): boolean {
  if (a === 0) return index === b;
  const n = (index - b) / a;
  return Number.isInteger(n) && n >= 0;
}

// ---- Matching --------------------------------------------------------------------------------------

export function matches(el: Selectable, list: Complex[], scopeEl: Selectable | null = null): boolean {
  for (const c of list) if (matchComplex(el, c, 0, scopeEl)) return true;
  return false;
}

function matchComplex(el: Selectable, c: Complex, at: number, scopeEl: Selectable | null): boolean {
  const { compound } = c[at];
  if (!matchCompound(el, compound, scopeEl)) return false;
  if (at === c.length - 1) return true;
  const combinator = c[at].combinator;
  switch (combinator) {
    case '>': {
      const p = el.parentElement;
      return !!p && matchComplex(p, c, at + 1, scopeEl);
    }
    case ' ': {
      for (let p = el.parentElement; p; p = p.parentElement) if (matchComplex(p, c, at + 1, scopeEl)) return true;
      return false;
    }
    case '+': {
      const s = el.previousElementSibling;
      return !!s && matchComplex(s, c, at + 1, scopeEl);
    }
    case '~': {
      for (let s = el.previousElementSibling; s; s = s.previousElementSibling)
        if (matchComplex(s, c, at + 1, scopeEl)) return true;
      return false;
    }
    default:
      return false;
  }
}

function matchCompound(el: Selectable, c: Compound, scopeEl: Selectable | null): boolean {
  if (c.element) return false;
  if (c.tag !== null && el.localName.toLowerCase() !== c.tag) return false;
  if (c.id !== null && el.getAttribute('id') !== c.id) return false;
  if (c.classes.length) {
    const cls = ` ${(el.getAttribute('class') ?? '').replace(/\s+/g, ' ')} `;
    for (const k of c.classes) if (!cls.includes(` ${k} `)) return false;
  }
  for (const a of c.attrs) if (!matchAttr(el, a)) return false;
  for (const p of c.pseudos) if (!matchPseudo(el, p, scopeEl)) return false;
  return true;
}

function matchAttr(el: Selectable, a: Attr): boolean {
  const raw = el.getAttribute(a.name);
  if (raw === null) return false;
  if (a.op === '') return true;
  const v = a.insensitive ? raw.toLowerCase() : raw;
  const w = a.insensitive ? a.value.toLowerCase() : a.value;
  switch (a.op) {
    case '=':
      return v === w;
    case '~=':
      return v.split(/\s+/).includes(w);
    case '|=':
      return v === w || v.startsWith(`${w}-`);
    case '^=':
      return w !== '' && v.startsWith(w);
    case '$=':
      return w !== '' && v.endsWith(w);
    case '*=':
      return w !== '' && v.includes(w);
  }
}

function siblings(el: Selectable): Selectable[] {
  return el.parentElement ? el.parentElement.children : [el];
}

const FORM_CONTROLS = new Set(['input', 'button', 'select', 'textarea', 'optgroup', 'option', 'fieldset']);

function isDisabled(el: Selectable): boolean {
  if (!FORM_CONTROLS.has(el.localName)) return false;
  if (el.getAttribute('disabled') !== null) return true;
  for (let p = el.parentElement; p; p = p.parentElement)
    if (p.localName === 'fieldset' && p.getAttribute('disabled') !== null) return true;
  return false;
}

function matchPseudo(el: Selectable, p: Pseudo, scopeEl: Selectable | null): boolean {
  switch (p.name) {
    case 'not':
      return !matches(el, p.list ?? [], scopeEl);
    case 'is':
    case 'where':
      return matches(el, p.list ?? [], scopeEl);
    case 'has': {
      const walk = (n: Selectable): boolean => {
        for (const k of n.children) if (matches(k, p.list ?? [], el) || walk(k)) return true;
        return false;
      };
      // `:has(+ x)` / `:has(~ x)`: the siblings after it.
      for (let s = el.nextElementSibling; s; s = s.nextElementSibling) if (matches(s, p.list ?? [], el)) return true;
      return walk(el);
    }
    case 'scope':
      return scopeEl ? el === scopeEl : el.parentElement === null || el.localName === 'html';
    case 'root':
      return el.localName === 'html' || el.parentElement === null;
    case 'first-child':
      return el.previousElementSibling === null;
    case 'last-child':
      return el.nextElementSibling === null;
    case 'only-child':
      return el.previousElementSibling === null && el.nextElementSibling === null;
    case 'first-of-type':
    case 'last-of-type':
    case 'only-of-type': {
      const same = siblings(el).filter((s) => s.localName === el.localName);
      if (p.name === 'first-of-type') return same[0] === el;
      if (p.name === 'last-of-type') return same[same.length - 1] === el;
      return same.length === 1;
    }
    case 'nth-child':
    case 'nth-last-child':
    case 'nth-of-type':
    case 'nth-last-of-type': {
      let list = siblings(el);
      if (p.name.endsWith('of-type')) list = list.filter((s) => s.localName === el.localName);
      if (p.of) list = list.filter((s) => matches(s, p.of ?? [], scopeEl));
      const i = list.indexOf(el);
      if (i < 0) return false;
      const index = p.name.includes('last') ? list.length - i : i + 1;
      return nthMatches(p.nth ?? [0, 0], index);
    }
    case 'empty':
      return el.firstElementChild === null && !(el as unknown as { textContent: string }).textContent;
    case 'checked':
      return el._state('checked');
    case 'indeterminate':
      return el._state('indeterminate');
    case 'disabled':
      return isDisabled(el);
    case 'enabled':
      return FORM_CONTROLS.has(el.localName) && !isDisabled(el);
    case 'required':
      return el.getAttribute('required') !== null;
    case 'optional':
      return FORM_CONTROLS.has(el.localName) && el.getAttribute('required') === null;
    case 'read-only':
      return !el._state('editable');
    case 'read-write':
      return el._state('editable');
    case 'placeholder-shown':
      return el.getAttribute('placeholder') !== null && el._state('empty-value');
    case 'focus':
    case 'focus-visible':
    case 'focus-within':
    case 'hover':
    case 'active':
    case 'target':
    case 'visited':
    case 'open':
    case 'popover-open':
    case 'modal':
    case 'fullscreen':
    case 'autofill':
    case '-webkit-autofill':
    case 'invalid':
    case 'valid':
    case 'user-invalid':
      return el._state(p.name);
    case 'link':
    case 'any-link':
      return (el.localName === 'a' || el.localName === 'area') && el.getAttribute('href') !== null;
    case 'defined':
      return true;
    case 'lang':
      for (let n: Selectable | null = el; n; n = n.parentElement) {
        const l = n.getAttribute('lang');
        if (l !== null) return l === p.arg || l.startsWith(`${p.arg}-`);
      }
      return false;
    case 'dir':
      return (p.arg ?? 'ltr') === 'ltr';
    default:
      return false;
  }
}

/** Elements under `root` (not itself) that match, in document order. */
export function selectAll(root: Selectable, selector: string, first: boolean): Selectable[] {
  const list = parse(selector);
  const out: Selectable[] = [];
  const scopeEl = (root as { nodeType?: number }).nodeType === 1 ? root : null;
  const walk = (n: Selectable): boolean => {
    for (const k of n.children) {
      if (matches(k, list, scopeEl)) {
        out.push(k);
        if (first) return true;
      }
      if (walk(k)) return true;
    }
    return false;
  };
  walk(root);
  return out;
}
