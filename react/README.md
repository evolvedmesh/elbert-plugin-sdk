# @evolvedmesh/elbert-react

React for Elbert plugin pages. Your components render HTML elements styled with CSS, and Elbert's own
components, and they call the `elbert.*` API to drive the app.

```tsx
import { page, usePlayer } from '@evolvedmesh/elbert-react';
import './app.css';

function Controls() {
  const player = usePlayer();
  return (
    <button type="button" className="play" onClick={() => player.togglePlayPause()}>
      {player.playing ? 'Pause' : 'Play'}
    </button>
  );
}

page('controls', Controls);
```

Start a project with `--react` (see [Getting started](../plugin-sdk/docs/getting-started.md)):

```shell
curl -fsSL https://raw.githubusercontent.com/evolvedmesh/elbert-plugin-sdk/main/create.ts | bun run - my-plugin --react
```

The project gets this package and the SDK as tarballs in its `vendor/` folder.

The guide, with the elements, events, the CSS Elbert supports, UI libraries and what a page doesn't have, is
[`docs/react.md`](../docs/react.md). The samples are [`examples/react-demo`](../examples/react-demo) and
[`examples/mui-demo`](../examples/mui-demo) (Material UI).

- `src/dom/`: the document react-dom renders into (nodes, CSSOM, events, selectors, observers, the window), and
  `host.ts`, which turns it into the tree Elbert draws and Elbert's input into DOM events.
- `src/index.ts`: `page()`, which renders a component with React DOM into the page's container, and the hooks.
- `src/components.ts`: every `@evolvedmesh/elbert-plugin-sdk` component as a React element type. It is generated:
  run `bun run gen` after adding a component to the SDK (`bun run check` fails until you do).
- `test/`: the DOM, and Material UI, Radix and Headless UI driven as Elbert drives them (`bun run check`).
