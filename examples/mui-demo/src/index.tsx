/**
 * Material UI on Elbert: a sidebar page built with MUI's components, styled by Emotion, controlling the player.
 * Nothing here knows it isn't in a browser: react-dom renders into the document `@evolvedmesh/elbert-react` keeps, and
 * Elbert draws that document.
 */
import { page } from '@evolvedmesh/elbert-react';
import { MuiPage } from './app';

elbert.onActivate(async () => {
  await elbert.ui.setNavigation({
    destinations: [{ label: 'MUI demo', icon: 'layout-dashboard', route: '/mui-demo' }],
  });
  await elbert.ui.setRoutes([{ path: '/mui-demo', page: 'home', transition: 'fade' }]);
});

page('home', MuiPage);
