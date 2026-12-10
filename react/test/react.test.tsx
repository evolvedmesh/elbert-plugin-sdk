// biome-ignore-all lint/correctness/noComponentHookFactories: each test defines the page it opens.
import { describe, expect, test } from 'bun:test';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type Node = { t: string; k?: string; p: Record<string, unknown> & { children?: Node[] } };
type Ctl = {
  open(p: unknown): Promise<unknown>;
  render(p: unknown): unknown;
  close(p: unknown): Promise<void>;
};
const controllers = new Map<string, Ctl>();
let refreshes = 0;
(globalThis as Record<string, unknown>).elbert = {
  ui: { page: (name: string, ctl: Ctl) => controllers.set(name, ctl) },
  on: () => () => {},
  player: {
    state: async () => ({ current: null }),
    onChange: () => () => {},
    onTick: () => () => {},
  },
};

const { page, usePage } = await import('../src');
const { Button, Column } = await import('../src/components');

function fakePage(id: string) {
  return { id, name: id, layout: 'expanded', data: {}, state: {}, closed: false, refresh: () => refreshes++ };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

function find(n: Node | Node[], test: string | ((n: Node) => boolean)): Node | undefined {
  const ok = typeof test === 'string' ? (x: Node) => x.t === test : test;
  for (const x of Array.isArray(n) ? n : [n]) {
    if (ok(x)) return x;
    const inner = find(x.p.children ?? [], ok);
    if (inner) return inner;
  }
}

const textOf = (n: Node): string => (n.t === '#text' ? String(n.p.v) : (n.p.children ?? []).map(textOf).join(''));

/** Opens a page of `Component` and returns a way to draw it and to send it Elbert's input. */
async function open(name: string, Component: (props: { page: never }) => React.ReactNode) {
  page(name, Component as never);
  const ctl = controllers.get(name) as Ctl;
  const p = fakePage(name);
  await ctl.open(p);
  const draw = () => ctl.render(p) as Node;
  const send = (ev: Record<string, unknown>) => {
    const dom = draw().p.$dom as { dispatch: (e: unknown) => void };
    dom.dispatch(ev);
  };
  const click = (n: Node) => {
    const target = n.p.$id as number;
    send({ type: 'pointer', kind: 'down', target, x: 1, y: 1, button: 0, detail: 1 });
    send({ type: 'pointer', kind: 'up', target, x: 1, y: 1, button: 0, detail: 1 });
  };
  return { ctl, p, draw, send, click };
}

let clicks = 0;
let stopped: unknown;
function Counter() {
  const p = usePage();
  const [n, setN] = useState(0);
  return (
    <div className="counter" onClick={() => clicks++}>
      <span>{`${p.name}: ${n}`}</span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          stopped = e.isPropagationStopped();
          setN((x) => x + 1);
        }}
      >
        +
      </button>
      <Column gap={4}>
        <Button label="Elbert's button" onPress={() => setN(10)} />
      </Column>
    </div>
  );
}

describe('@evolvedmesh/elbert-react', () => {
  test('mounts on open, updates on state, unmounts on close', async () => {
    const { ctl, p, draw, click } = await open('counter', Counter);
    let tree = draw();
    expect(tree.t).toBe('Fragment');
    const div = find(tree, (n) => n.p.className === 'counter') as Node;
    expect(div.t).toBe('div');
    expect(textOf(find(tree, 'span') as Node)).toBe('counter: 0');

    // A press and release on the button: a click, which stops before the div's handler.
    click(find(tree, 'button') as Node);
    expect(stopped).toBe(true);
    await tick();
    tree = draw();
    expect(textOf(find(tree, 'span') as Node)).toBe('counter: 1');
    expect(refreshes).toBeGreaterThan(0);
    expect(clicks).toBe(0);
    // The button took focus, and Elbert is asked to move its own there.
    expect((tree.p.$dom as { focus: number }).focus).toBe((find(tree, 'button') as Node).p.$id as number);

    // An Elbert component keeps its own handler shape.
    const press = (find(tree, 'Button') as Node).p.onPress as () => void;
    press();
    await tick();
    tree = draw();
    expect(textOf(find(tree, 'span') as Node)).toBe('counter: 10');

    await ctl.close(p);
    expect(ctl.render(p)).toBeNull();
  });

  test('keyed lists reorder in place', async () => {
    let set: (v: string[]) => void = () => {};
    function List() {
      const [items, setItems] = useState(['a', 'b', 'c']);
      set = setItems;
      return (
        <ul>
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      );
    }
    const { draw } = await open('list', List);
    const ul = () => find(draw(), 'ul') as Node;
    const ids = ul().p.children?.map((c) => c.p.$id);
    set(['c', 'a']);
    await tick();
    expect(ul().p.children?.map(textOf)).toEqual(['c', 'a']);
    expect(ul().p.children?.map((c) => c.p.$id)).toEqual([ids?.[2], ids?.[0]]);
  });

  test('typing into a field reaches onChange', async () => {
    let seen = '';
    function Field() {
      const [v, setV] = useState('');
      return (
        <input
          value={v}
          onChange={(e) => {
            seen = e.target.value;
            setV(e.target.value.toUpperCase());
          }}
        />
      );
    }
    const { draw, send } = await open('field', Field);
    const input = find(draw(), 'input') as Node;
    send({ type: 'input', target: input.p.$id, value: 'ab' });
    await tick();
    expect(seen).toBe('ab');
    expect((find(draw(), 'input') as Node).p.value).toBe('AB');
  });

  test('a checkbox toggles on a click, a label clicks its control', async () => {
    let checked = false;
    function Box() {
      const [on, setOn] = useState(false);
      checked = on;
      return (
        <label>
          <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />
          <span>Loud</span>
        </label>
      );
    }
    const { draw, click } = await open('box', Box);
    click(find(draw(), 'span') as Node);
    await tick();
    expect(checked).toBe(true);
    expect((find(draw(), 'input') as Node).p.checked).toBe(true);
  });

  test('a portal into body belongs to the page that made it', async () => {
    function Dialog() {
      return (
        <div>
          <p>page</p>
          {createPortal(<div role="dialog">over the page</div>, document.body)}
        </div>
      );
    }
    const { draw } = await open('portal', Dialog);
    const tree = draw();
    const dialog = find(tree, (n) => n.p.role === 'dialog') as Node;
    expect(dialog.p.$portal).toBe(true);
    expect(textOf(dialog)).toBe('over the page');
    // Not on another page.
    const other = await open('other', () => <p>other</p>);
    expect(find(other.draw(), (n) => n.p.role === 'dialog')).toBeUndefined();
  });

  test('layout reports reach getBoundingClientRect and ResizeObserver', async () => {
    let el: HTMLDivElement | null = null;
    const sizes: number[] = [];
    function Measured() {
      const ref = useRef<HTMLDivElement>(null);
      const [, set] = useState(0);
      if (ref.current && !el) {
        el = ref.current;
        new ResizeObserver((entries) => sizes.push(entries[0].borderBoxSize[0].inlineSize)).observe(el as never);
      }
      return (
        <div ref={ref} className="m" onClick={() => set((x) => x + 1)}>
          box
        </div>
      );
    }
    const { draw, send, click } = await open('measured', Measured);
    const div = find(draw(), (n) => n.p.className === 'm') as Node;
    click(div);
    await tick();
    const id = div.p.$id as number;
    send({
      type: 'layout',
      vp: [800, 600, 0, 0, 800, 600],
      boxes: [[id, 10, 20, 300, 40, 300, 40, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
    });
    await tick();
    const r = (el as unknown as HTMLDivElement).getBoundingClientRect();
    expect([r.x, r.y, r.width, r.height]).toEqual([10, 20, 300, 40]);
    expect(sizes).toContain(300);
    expect(window.innerWidth).toBe(800);
    expect(window.matchMedia('(min-width: 600px)').matches).toBe(true);
  });

  test('CSS-in-JS rules (insertRule) are drawn as style chunks', async () => {
    function Styled() {
      const style = document.createElement('style');
      document.head.appendChild(style);
      style.sheet?.insertRule('.css-1 { color: red }', 0);
      return <p className="css-1">red</p>;
    }
    const { draw } = await open('styled', Styled);
    const sheets = (draw().p.$dom as { sheets: string[] }).sheets;
    expect(sheets.some((t) => t.includes('.css-1') && t.includes('color: red'))).toBe(true);
  });

  test('elements given as props become nodes', async () => {
    const { ListTile } = await import('../src/components');
    const { draw } = await open('props', () => <ListTile title="t" trailing={<span className="x">hi</span>} />);
    const tile = draw();
    expect(tile.t).toBe('ListTile');
    expect(tile.p.$dom).toBeDefined();
    const trailing = tile.p.trailing as Node;
    expect(trailing.t).toBe('span');
    expect(trailing.p.className).toBe('x');
    expect(textOf(trailing)).toBe('hi');
  });

  test('a draw Elbert asks for (page.set) renders the components again', async () => {
    const { ctl, p, draw } = await open('data', ({ page: pg }: { page: { data: { n?: number } } }) => (
      <p>{String(pg.data.n ?? 'none')}</p>
    ));
    const shown = () => textOf(find(draw(), 'p') as Node);
    expect(shown()).toBe('none');
    (p.data as { n?: number }).n = 5;
    ctl.render(p);
    await tick();
    expect(shown()).toBe('5');
  });

  test('player bindings, and data props kept as they are', async () => {
    const { Bound, bind } = await import('../src');
    const { TrackList } = await import('../src/components');
    const when = new Date(0);
    const tracks = [{ id: 't1', title: 'A', added: when }];
    const { draw } = await open('bound', () => (
      <div className="bound">
        <Bound value={bind('track.title') as never} />
        <TrackList items={tracks as never} />
      </div>
    ));
    const div = find(draw(), (n) => n.p.className === 'bound') as Node;
    const [text, list] = div.p.children as Node[];
    expect(text.t).toBe('#text');
    expect(text.p.v).toEqual({ $bind: 'track.title' });
    // No element inside: the same array, and the Date untouched.
    expect(list.p.items).toBe(tracks);
    expect((list.p.items as typeof tracks)[0].added).toBe(when);
  });
});
