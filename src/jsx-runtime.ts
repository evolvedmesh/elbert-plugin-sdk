/**
 * The JSX runtime plugins compile against (`"jsxImportSource": "@evolvedmesh/elbert-plugin-sdk"`).
 *
 * JSX here builds plain data, not a virtual DOM: `<Column gap={8}>…</Column>`
 * becomes `{ t: 'Column', p: { gap: 8, children: […] } }`. Elbert's prelude
 * serialises that tree after `render` returns (functions become handler
 * handles, text becomes text nodes) and the host draws it with its own
 * components. Your own function components are plain functions, called right
 * here: there are no hooks — keep per-page state on `page.state`.
 */
import type { Child, UiElement } from '../types/elbert';

/** Marks a host component: the name Elbert draws it by. */
export const HOST = Symbol.for('elbert.host');

export type HostComponent<P> = ((props: P) => UiElement) & { readonly [HOST]: string };

type Props = Record<string, unknown> & { children?: Child };

export function jsx(type: unknown, props: Props, key?: string | number): UiElement | Child {
  if (typeof type === 'function') {
    const host = (type as Partial<HostComponent<Props>>)[HOST];
    if (host) return key === undefined ? { t: host, p: props } : { t: host, p: props, k: key };
    return (type as (p: Props) => Child)(props);
  }
  if (typeof type === 'string') {
    throw new TypeError(`<${type}> is not an Elbert component: import components from @evolvedmesh/elbert-plugin-sdk.`);
  }
  throw new TypeError('JSX element type must be a component from @evolvedmesh/elbert-plugin-sdk or a function.');
}

export const jsxs = jsx;
export const jsxDEV = jsx;

/** `<>…</>`: its children, flattened in place. */
export function Fragment(props: { children?: Child }): Child {
  return props.children;
}

export declare namespace JSX {
  type Element = Child;
  interface ElementChildrenAttribute {
    children: unknown;
  }
  // No lowercase intrinsic elements: everything comes from the SDK.
  type IntrinsicElements = Record<never, never>;
}
