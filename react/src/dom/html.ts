/**
 * `innerHTML`: a small HTML parser (tags, attributes, entities, comments, void and raw-text elements, SVG
 * inside HTML) and the serialiser for `innerHTML` / `outerHTML`.
 */

export const SVG_NS = 'http://www.w3.org/2000/svg';
export const HTML_NS = 'http://www.w3.org/1999/xhtml';
export const MATHML_NS = 'http://www.w3.org/1998/Math/MathML';

const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);
const RAW = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes']);

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  copy: '©',
  reg: '®',
  trade: '™',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
  middot: '·',
  times: '×',
  divide: '÷',
  laquo: '«',
  raquo: '»',
  deg: '°',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  sect: '§',
  para: '¶',
  larr: '←',
  rarr: '→',
  uarr: '↑',
  darr: '↓',
  hearts: '♥',
  check: '✓',
  zwj: '‍',
  zwnj: '‌',
  shy: '­',
};

export function decodeEntities(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);?/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? Number.parseInt(e.slice(2), 16) : Number.parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

export function escapeText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/ /g, '&nbsp;');
}

export function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/ /g, '&nbsp;');
}

/** What the parser builds with (the document). */
export interface Builder<N> {
  element(name: string, ns: string): N;
  text(data: string): N;
  comment(data: string): N;
  setAttribute(el: N, name: string, value: string): void;
  append(parent: N, child: N): void;
  namespaceOf(el: N): string;
  localName(el: N): string;
}

/** Parses `html` into children of `parent` (whose namespace the content starts in). */
export function parseInto<N>(html: string, parent: N, b: Builder<N>): void {
  const stack: N[] = [parent];
  const top = () => stack[stack.length - 1];
  let i = 0;
  const n = html.length;
  while (i < n) {
    const lt = html.indexOf('<', i);
    if (lt < 0 || lt > i) {
      const end = lt < 0 ? n : lt;
      const text = html.slice(i, end);
      if (text) b.append(top(), b.text(decodeEntities(text)));
      i = end;
      if (lt < 0) break;
    }
    if (html.startsWith('<!--', i)) {
      const end = html.indexOf('-->', i + 4);
      b.append(top(), b.comment(html.slice(i + 4, end < 0 ? n : end)));
      i = end < 0 ? n : end + 3;
      continue;
    }
    if (html.startsWith('<!', i) || html.startsWith('<?', i)) {
      const end = html.indexOf('>', i);
      i = end < 0 ? n : end + 1;
      continue;
    }
    if (html[i + 1] === '/') {
      const end = html.indexOf('>', i);
      const name = html
        .slice(i + 2, end < 0 ? n : end)
        .trim()
        .toLowerCase();
      for (let k = stack.length - 1; k > 0; k--) {
        if (b.localName(stack[k]).toLowerCase() === name) {
          stack.length = k;
          break;
        }
      }
      i = end < 0 ? n : end + 1;
      continue;
    }
    // A start tag.
    const m = /^<([a-zA-Z][^\s/>]*)/.exec(html.slice(i));
    if (!m) {
      b.append(top(), b.text('<'));
      i++;
      continue;
    }
    let j = i + m[0].length;
    const rawName = m[1];
    const parentNs = b.namespaceOf(top());
    const lower = rawName.toLowerCase();
    const ns =
      lower === 'svg'
        ? SVG_NS
        : lower === 'math'
          ? MATHML_NS
          : parentNs === SVG_NS && b.localName(top()) !== 'foreignObject'
            ? SVG_NS
            : parentNs === MATHML_NS
              ? MATHML_NS
              : HTML_NS;
    const el = b.element(ns === HTML_NS ? lower : rawName, ns);
    let selfClosing = false;
    for (;;) {
      while (j < n && /\s/.test(html[j])) j++;
      if (html[j] === '>') {
        j++;
        break;
      }
      if (html[j] === '/' && html[j + 1] === '>') {
        selfClosing = true;
        j += 2;
        break;
      }
      if (j >= n) break;
      const am = /^([^\s=/>]+)/.exec(html.slice(j));
      if (!am) {
        j++;
        continue;
      }
      let name = am[1];
      j += name.length;
      while (j < n && /\s/.test(html[j])) j++;
      let value = '';
      if (html[j] === '=') {
        j++;
        while (j < n && /\s/.test(html[j])) j++;
        const q = html[j];
        if (q === '"' || q === "'") {
          const end = html.indexOf(q, j + 1);
          value = html.slice(j + 1, end < 0 ? n : end);
          j = end < 0 ? n : end + 1;
        } else {
          const vm = /^[^\s>]*/.exec(html.slice(j));
          value = vm ? vm[0] : '';
          j += value.length;
        }
      }
      if (ns === HTML_NS) name = name.toLowerCase();
      b.setAttribute(el, name, decodeEntities(value));
    }
    b.append(top(), el);
    i = j;
    if (ns === HTML_NS && RAW.has(lower)) {
      const close = html.toLowerCase().indexOf(`</${lower}`, i);
      const text = html.slice(i, close < 0 ? n : close);
      if (text) b.append(el, b.text(lower === 'textarea' || lower === 'title' ? decodeEntities(text) : text));
      const end = close < 0 ? n : html.indexOf('>', close);
      i = end < 0 ? n : end + 1;
      continue;
    }
    if (!(selfClosing && ns !== HTML_NS) && !(ns === HTML_NS && VOID.has(lower))) stack.push(el);
  }
}

export function isVoid(name: string): boolean {
  return VOID.has(name);
}

export function isRaw(name: string): boolean {
  return RAW.has(name);
}
