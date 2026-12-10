// biome-ignore-all lint/correctness/noComponentHookFactories: each test defines the page it opens.
/**
 * UI libraries written for react-dom, run as they are on the document `@evolvedmesh/elbert-react` keeps: each is driven
 * with Elbert's input (pointer presses on an element's `$id`, keys, typed text, layout) and checked by what the
 * next draw holds.
 */
import { describe, expect, test } from 'bun:test';
import {
  Button,
  Dialog,
  DialogActions,
  FormControl,
  DialogTitle as MuiDialogTitle,
  Menu as MuiMenu,
  MenuItem as MuiMenuItem,
  Switch as MuiSwitch,
  Select,
  TextField,
} from '@mui/material';
import * as RDialog from '@radix-ui/react-dialog';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import * as Slider from '@radix-ui/react-slider';
import * as RSwitch from '@radix-ui/react-switch';
import { useState } from 'react';

type Node = { t: string; k?: string; p: Record<string, unknown> & { children?: Node[] } };
type Ctl = { open(p: unknown): Promise<unknown>; render(p: unknown): unknown };
const controllers = new Map<string, Ctl>();
(globalThis as Record<string, unknown>).elbert = {
  ui: { page: (name: string, ctl: Ctl) => controllers.set(name, ctl) },
  on: () => () => {},
};

const { page } = await import('../src');
// Headless UI decides at import whether it runs on a server (no `window` or `document`): import it once the
// document exists, as a plugin's bundle does.
const {
  Dialog: HDialog,
  DialogPanel,
  DialogTitle,
  Menu,
  MenuButton,
  MenuItem,
  MenuItems,
} = await import('@headlessui/react');

const all = (n: Node, out: Node[] = []): Node[] => {
  out.push(n);
  for (const c of n.p.children ?? []) all(c, out);
  return out;
};
const textOf = (n: Node): string => (n.t === '#text' ? String(n.p.v) : (n.p.children ?? []).map(textOf).join(''));
const settle = async () => {
  for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
};

async function open(name: string, Component: () => React.ReactNode) {
  page(name, Component as never);
  const ctl = controllers.get(name) as Ctl;
  const p = { id: name, name, layout: 'expanded', data: {}, state: {}, closed: false, refresh: () => {} };
  await ctl.open(p);
  const draw = () => ctl.render(p) as Node;
  const send = (ev: Record<string, unknown>) => (draw().p.$dom as { dispatch: (e: unknown) => void }).dispatch(ev);
  const find = (ok: (n: Node) => boolean) => all(draw()).find(ok);
  const byId = (id: string) => find((n) => n.p.id === id);
  const byText = (tag: string, text: string) => find((n) => n.t === tag && textOf(n).trim() === text);
  // Every element as Elbert lays it out: 100 x 20 at the origin (a menu closes when its button has no size).
  const layout = () => {
    const boxes = all(draw())
      .filter((n) => typeof n.p.$id === 'number')
      .map((n) => [n.p.$id, 0, 0, 100, 20, 100, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    send({ type: 'layout', vp: [800, 600, 0, 0, 800, 600, 1, 0], boxes, gone: [] });
  };
  const press = async (n: Node | undefined) => {
    expect(n).toBeDefined();
    layout();
    const target = (n as Node).p.$id;
    send({ type: 'pointer', kind: 'move', target, x: 2, y: 2 });
    send({ type: 'pointer', kind: 'down', target, x: 2, y: 2, button: 0, detail: 1 });
    await settle();
    send({ type: 'pointer', kind: 'up', target, x: 2, y: 2, button: 0, detail: 1 });
    await settle();
  };
  const key = async (k: string) => {
    send({ type: 'key', kind: 'down', key: k });
    send({ type: 'key', kind: 'up', key: k });
    await settle();
  };
  return { draw, send, find, byId, byText, press, key, layout };
}

describe('Material UI', () => {
  test('buttons, switches, fields, menus and dialogs', async () => {
    function Mui() {
      const [n, setN] = useState(0);
      const [on, setOn] = useState(false);
      const [name, setName] = useState('');
      const [anchor, setAnchor] = useState<HTMLElement | null>(null);
      const [picked, setPicked] = useState('none');
      const [dialog, setDialog] = useState(false);
      return (
        <div>
          <Button variant="contained" onClick={() => setN((x) => x + 1)}>{`Count ${n}`}</Button>
          <MuiSwitch slotProps={{ input: { id: 'switch' } }} checked={on} onChange={(e) => setOn(e.target.checked)} />
          <span id="state">{`${on ? 'on' : 'off'} ${name} ${picked}`}</span>
          <TextField id="name" label="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <Button id="more" onClick={(e) => setAnchor(e.currentTarget)}>
            More
          </Button>
          <MuiMenu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
            <MuiMenuItem
              onClick={() => {
                setPicked('queued');
                setAnchor(null);
              }}
            >
              Queue
            </MuiMenuItem>
          </MuiMenu>
          <Button id="ask" onClick={() => setDialog(true)}>
            Ask
          </Button>
          <Dialog open={dialog} onClose={() => setDialog(false)}>
            <MuiDialogTitle>Sure?</MuiDialogTitle>
            <DialogActions>
              <Button onClick={() => setDialog(false)}>Cancel</Button>
            </DialogActions>
          </Dialog>
        </div>
      );
    }
    const page = await open('mui', Mui);
    // Emotion's rules reach the sheets.
    expect((page.draw().p.$dom as { sheets: string[] }).sheets.join('\n')).toContain('MuiButton-root');
    await page.press(page.byText('button', 'Count 0'));
    expect(page.byText('button', 'Count 1')).toBeDefined();
    await page.press(page.byId('switch'));
    expect(textOf(page.byId('state') as Node)).toBe('on  none');
    page.send({ type: 'input', target: page.byId('name')?.p.$id, value: 'Mix' });
    await settle();
    expect(page.byId('name')?.p.value).toBe('Mix');
    expect(textOf(page.byId('state') as Node)).toBe('on Mix none');
    // A menu is a portal of its own, focused, closed by its item.
    await page.press(page.byId('more'));
    const menu = page.find((n) => n.p.role === 'menu');
    expect(menu).toBeDefined();
    expect(page.draw().p.children?.some((c) => c.p.$portal)).toBe(true);
    await page.press(page.byText('li', 'Queue'));
    expect(textOf(page.byId('state') as Node)).toBe('on Mix queued');
    // A dialog: opened, closed by Escape (its own key handler), opened and closed by its button.
    await page.press(page.byId('ask'));
    expect(page.find((n) => n.p.role === 'dialog')).toBeDefined();
    await page.key('Escape');
    // It fades out (225 ms) before it leaves the document.
    await new Promise((r) => setTimeout(r, 400));
    expect(page.find((n) => n.p.role === 'dialog')).toBeUndefined();
  });
});

describe('Material UI Select', () => {
  test('opens on a press and picks with the keys', async () => {
    function Genre() {
      const [v, setV] = useState('b');
      return (
        <FormControl>
          <Select value={v} onChange={(e) => setV(e.target.value as string)}>
            <MuiMenuItem value="a">Alpha</MuiMenuItem>
            <MuiMenuItem value="b">Beta</MuiMenuItem>
            <MuiMenuItem value="c">Gamma</MuiMenuItem>
          </Select>
          <span id="v">{v}</span>
        </FormControl>
      );
    }
    const page = await open('select', Genre);
    const combo = page.find((n) => n.p.role === 'combobox');
    page.layout();
    page.send({ type: 'pointer', kind: 'down', target: combo?.p.$id, x: 2, y: 2, button: 0, detail: 1 });
    await settle();
    page.layout();
    page.send({ type: 'pointer', kind: 'up', target: combo?.p.$id, x: 2, y: 2, button: 0, detail: 1 });
    await settle();
    // The chosen item has focus, so the keys move through the list.
    expect(page.find((n) => n.p.role === 'option' && n.p.$focused === true)).toBeDefined();
    await page.key('ArrowDown');
    await page.key('Enter');
    expect(textOf(page.byId('v') as Node)).toBe('c');
  });
});

describe('Radix', () => {
  test('switch, slider, dialog and dropdown menu', async () => {
    function Rx() {
      const [on, setOn] = useState(false);
      const [vol, setVol] = useState([40]);
      const [picked, setPicked] = useState('none');
      return (
        <main>
          <RSwitch.Root id="switch" checked={on} onCheckedChange={setOn} aria-label="Switch">
            <RSwitch.Thumb />
          </RSwitch.Root>
          <Slider.Root id="slider" value={vol} onValueChange={setVol} max={100}>
            <Slider.Track>
              <Slider.Range />
            </Slider.Track>
            <Slider.Thumb aria-label="Volume" />
          </Slider.Root>
          <span id="state">{`${on ? 'on' : 'off'} ${vol[0]} ${picked}`}</span>
          <RDialog.Root>
            <RDialog.Trigger id="open">Open</RDialog.Trigger>
            <RDialog.Portal>
              <RDialog.Content id="dialog">
                <RDialog.Title>Title</RDialog.Title>
                <RDialog.Description>Body</RDialog.Description>
                <RDialog.Close id="close">Close</RDialog.Close>
              </RDialog.Content>
            </RDialog.Portal>
          </RDialog.Root>
          <Dropdown.Root>
            <Dropdown.Trigger id="menu">Menu</Dropdown.Trigger>
            <Dropdown.Portal>
              <Dropdown.Content>
                <Dropdown.Item id="item" onSelect={() => setPicked('a')}>
                  A
                </Dropdown.Item>
              </Dropdown.Content>
            </Dropdown.Portal>
          </Dropdown.Root>
        </main>
      );
    }
    const page = await open('radix', Rx);
    await page.press(page.byId('switch'));
    expect(textOf(page.byId('state') as Node)).toBe('on 40 none');
    // The slider reads its box: Elbert reports it, then a press at three quarters of its width.
    const slider = page.byId('slider') as Node;
    const box = [slider.p.$id, 0, 0, 200, 20, 200, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 3, 0, 0, 0];
    page.send({ type: 'layout', vp: [800, 600, 0, 0, 800, 600], boxes: [box] });
    page.send({ type: 'pointer', kind: 'down', target: slider.p.$id, x: 150, y: 10, button: 0, detail: 1 });
    page.send({ type: 'pointer', kind: 'up', target: slider.p.$id, x: 150, y: 10, button: 0, detail: 1 });
    await settle();
    expect(textOf(page.byId('state') as Node)).toBe('on 75 none');
    await page.press(page.byId('open'));
    expect(page.byId('dialog')).toBeDefined();
    await page.press(page.byId('close'));
    expect(page.byId('dialog')).toBeUndefined();
    await page.press(page.byId('menu'));
    await page.press(page.byId('item'));
    expect(textOf(page.byId('state') as Node)).toBe('on 75 a');
    expect(page.byId('item')).toBeUndefined();
  });
});

describe('Headless UI', () => {
  test('menu and dialog', async () => {
    function Hl() {
      const [picked, setPicked] = useState('none');
      const [open, setOpen] = useState(false);
      return (
        <main>
          <span id="state">{picked}</span>
          <Menu>
            <MenuButton id="menu">Menu</MenuButton>
            <MenuItems anchor="bottom">
              <MenuItem>
                <button type="button" onClick={() => setPicked('h')}>
                  Item
                </button>
              </MenuItem>
            </MenuItems>
          </Menu>
          <button type="button" id="open" onClick={() => setOpen(true)}>
            Open
          </button>
          <HDialog open={open} onClose={() => setOpen(false)}>
            <DialogPanel id="dialog">
              <DialogTitle>Title</DialogTitle>
              <button type="button" id="done" onClick={() => setOpen(false)}>
                Done
              </button>
            </DialogPanel>
          </HDialog>
        </main>
      );
    }
    const page = await open('headless', Hl);
    await page.press(page.byId('menu'));
    expect(page.byId('menu')?.p['aria-expanded']).toBe('true');
    await page.press(page.byText('button', 'Item'));
    expect(textOf(page.byId('state') as Node)).toBe('h');
    await page.press(page.byId('open'));
    expect(page.byId('dialog')).toBeDefined();
    await page.press(page.byId('done'));
    await settle();
    expect(page.byId('dialog')).toBeUndefined();
  });
});
