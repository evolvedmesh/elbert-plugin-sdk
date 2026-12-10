/**
 * The React sample: every page is a React component. Two are in the sidebar (one in HTML and CSS, one in
 * Elbert's own components), one is the plugin's section in Settings and one opens in a sheet.
 */
import { page } from '@evolvedmesh/elbert-react';
import { HtmlPage } from './html';
import { KitPage } from './kit';
import { SettingsPage } from './settings';
import { NoteSheet } from './sheet';

elbert.onActivate(async () => {
  await elbert.ui.setNavigation({
    destinations: [
      { label: 'React demo', icon: 'atom', route: '/react-demo' },
      { label: 'React + Elbert', icon: 'blocks', route: '/react-demo/kit' },
    ],
  });
  await elbert.ui.setRoutes([
    { path: '/react-demo', page: 'home', transition: 'fade' },
    { path: '/react-demo/kit', page: 'kit', transition: 'fade' },
  ]);
  await elbert.ui.setSettings({
    title: 'React demo',
    subtitle: 'A settings section written in React',
    icon: 'atom',
    page: 'settings',
  });
});

page('home', HtmlPage);
page('kit', KitPage);
page('settings', SettingsPage);
page('note', NoteSheet);
