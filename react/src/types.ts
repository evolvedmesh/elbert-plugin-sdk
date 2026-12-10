import type { Key, ReactNode } from 'react';

type Node = { readonly t: string; readonly p: Record<string, unknown> };

/** A prop that takes an Elbert node (`trailing`, `floating`…) takes a React node instead. */
type Prop<V> = [Extract<V, Node>] extends [never] ? V : V | ReactNode;

/** An SDK component's props, as a React component takes them. */
export type ReactProps<P> = { [K in keyof Omit<P, 'children' | 'key'>]: Prop<P[K]> } & {
  children?: ReactNode;
  key?: Key | null;
};
