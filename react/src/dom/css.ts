/**
 * `element.style` (a `CSSStyleDeclaration` reached by camelCase or kebab-case names) and the CSSOM of a
 * `<style>` (`sheet.insertRule`, as CSS-in-JS libraries write their rules in production).
 */

export const kebab = (name: string): string => {
  if (name.startsWith('--')) return name;
  if (name === 'cssFloat') return 'float';
  const k = name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  // `WebkitTransform` → `-webkit-transform`; `msTransform` → `-ms-transform`.
  return k.startsWith('ms-') ? `-${k}` : k;
};

export const camel = (name: string): string =>
  name.startsWith('--') ? name : name.replace(/^-ms-/, 'ms-').replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

/** Splits `a: b; c: d` into declarations, leaving `;` inside quotes and parentheses alone. */
export function parseDeclarations(text: string): [string, string, boolean][] {
  const out: [string, string, boolean][] = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  const push = (part: string) => {
    const colon = part.indexOf(':');
    if (colon < 0) return;
    const name = part.slice(0, colon).trim();
    let value = part.slice(colon + 1).trim();
    let important = false;
    const m = /!\s*important\s*$/i.exec(value);
    if (m) {
      important = true;
      value = value.slice(0, m.index).trim();
    }
    if (name) out.push([name.startsWith('--') ? name : name.toLowerCase(), value, important]);
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote && text[i - 1] !== '\\') quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ';' && depth === 0) {
      push(text.slice(start, i));
      start = i + 1;
    }
  }
  push(text.slice(start));
  return out;
}

interface Owner {
  /** Called after any change, with the declaration text. */
  styleChanged(text: string): void;
}

export class CSSStyleDeclaration {
  /** Declarations in order: kebab name → [value, priority]. */
  _decls = new Map<string, [string, string]>();
  _owner: Owner | null;
  _readOnly: boolean;
  parentRule = null;

  constructor(owner: Owner | null = null, readOnly = false) {
    this._owner = owner;
    this._readOnly = readOnly;
    // biome-ignore lint/correctness/noConstructorReturn: camelCase properties need a proxy.
    return new Proxy(this, STYLE_TRAPS);
  }

  get length(): number {
    return this._decls.size;
  }

  item(i: number): string {
    return [...this._decls.keys()][i] ?? '';
  }

  get cssText(): string {
    let s = '';
    for (const [k, [v, p]] of this._decls) s += `${s ? ' ' : ''}${k}: ${v}${p ? ' !important' : ''};`;
    return s;
  }

  set cssText(text: string) {
    this._decls.clear();
    for (const [k, v, imp] of parseDeclarations(String(text ?? ''))) this._decls.set(k, [v, imp ? 'important' : '']);
    this._changed();
  }

  getPropertyValue(name: string): string {
    return this._decls.get(name.startsWith('--') ? name : name.toLowerCase())?.[0] ?? '';
  }

  getPropertyPriority(name: string): string {
    return this._decls.get(name.toLowerCase())?.[1] ?? '';
  }

  setProperty(name: string, value: unknown, priority = ''): void {
    if (this._readOnly) return;
    const key = name.startsWith('--') ? name : name.toLowerCase();
    const v = value === null || value === undefined ? '' : String(value).trim();
    if (v === '') {
      if (this._decls.delete(key)) this._changed();
      return;
    }
    const old = this._decls.get(key);
    if (old && old[0] === v && old[1] === priority) return;
    this._decls.set(key, [v, priority === 'important' ? 'important' : '']);
    this._changed();
  }

  removeProperty(name: string): string {
    const key = name.startsWith('--') ? name : name.toLowerCase();
    const old = this.getPropertyValue(key);
    if (this._decls.delete(key)) this._changed();
    return old;
  }

  /** The declarations as an object of kebab-case names (what Elbert reads). */
  toObject(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, [v, p]] of this._decls) out[k] = p ? `${v} !important` : v;
    return out;
  }

  _changed(): void {
    this._owner?.styleChanged(this.cssText);
  }
}

const OWN = new Set(Object.getOwnPropertyNames(CSSStyleDeclaration.prototype));

const STYLE_TRAPS: ProxyHandler<CSSStyleDeclaration> = {
  get(t, k, r) {
    if (typeof k !== 'string' || OWN.has(k) || k in t) return Reflect.get(t, k, r);
    if (/^\d+$/.test(k)) return t.item(Number(k));
    return t.getPropertyValue(kebab(k));
  },
  set(t, k, v, r) {
    if (typeof k !== 'string' || OWN.has(k) || k.startsWith('_') || k === 'parentRule') return Reflect.set(t, k, v, r);
    t.setProperty(kebab(k), v);
    return true;
  },
  has(t, k) {
    if (typeof k !== 'string') return k in t;
    return k in t || OWN.has(k) || /^[a-zA-Z]/.test(k);
  },
};

// ---- Style sheets ---------------------------------------------------------------------------------

export class CSSRule {
  static readonly STYLE_RULE = 1;
  static readonly MEDIA_RULE = 4;
  static readonly FONT_FACE_RULE = 5;
  static readonly KEYFRAMES_RULE = 7;
  cssText: string;
  parentStyleSheet: CSSStyleSheet | null;
  type: number;
  constructor(text: string, sheet: CSSStyleSheet | null) {
    this.cssText = text;
    this.parentStyleSheet = sheet;
    const t = text.trimStart();
    this.type = t.startsWith('@media')
      ? 4
      : t.startsWith('@font-face')
        ? 5
        : /^@(-\w+-)?keyframes/.test(t)
          ? 7
          : t.startsWith('@')
            ? 0
            : 1;
  }
  get selectorText(): string {
    return this.type === 1 ? this.cssText.slice(0, this.cssText.indexOf('{')).trim() : '';
  }
  get style(): CSSStyleDeclaration {
    const open = this.cssText.indexOf('{');
    const close = this.cssText.lastIndexOf('}');
    const s = new CSSStyleDeclaration(null, true);
    if (open >= 0) s.cssText = this.cssText.slice(open + 1, close < 0 ? undefined : close);
    return s;
  }
}

export interface SheetOwner {
  sheetChanged(): void;
}

let nextSheet = 1;

/** A `<style>`'s rules, or a constructed sheet (`new CSSStyleSheet()`). */
export class CSSStyleSheet {
  readonly _id = nextSheet++;
  /** Bumped on every change, so Elbert reads the text again only when it changed. */
  _version = 0;
  _rules: CSSRule[] = [];
  _owner: SheetOwner | null;
  disabled = false;
  type = 'text/css';
  href = null;
  media = { mediaText: '', length: 0 };
  ownerNode: unknown = null;

  constructor(owner: SheetOwner | null = null) {
    this._owner = owner;
  }

  get cssRules(): CSSRule[] {
    return this._rules;
  }

  get rules(): CSSRule[] {
    return this._rules;
  }

  insertRule(rule: string, index = 0): number {
    const at = Math.max(0, Math.min(index, this._rules.length));
    this._rules.splice(at, 0, new CSSRule(String(rule), this));
    this._touch();
    return at;
  }

  deleteRule(index: number): void {
    this._rules.splice(index, 1);
    this._touch();
  }

  addRule(selector: string, style: string, index?: number): number {
    return this.insertRule(`${selector} { ${style} }`, index ?? this._rules.length);
  }

  removeRule(index: number): void {
    this.deleteRule(index);
  }

  replaceSync(text: string): void {
    this._rules = splitRules(String(text)).map((r) => new CSSRule(r, this));
    this._touch();
  }

  async replace(text: string): Promise<CSSStyleSheet> {
    this.replaceSync(text);
    return this;
  }

  /** Every rule's text, one after another. */
  text(): string {
    let s = '';
    for (const r of this._rules) s += `${r.cssText}\n`;
    return s;
  }

  _touch(): void {
    this._version++;
    this._owner?.sheetChanged();
  }
}

/** Splits a sheet into its top-level rules. */
export function splitRules(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  let quote = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote && text[i - 1] !== '\\') quote = '';
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 1;
    } else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) {
        out.push(text.slice(start, i + 1).trim());
        start = i + 1;
      }
    } else if (c === ';' && depth === 0) {
      // `@import …;`, `@charset …;`
      const part = text.slice(start, i + 1).trim();
      if (part) out.push(part);
      start = i + 1;
    }
  }
  return out.filter((r) => r.length > 0);
}
