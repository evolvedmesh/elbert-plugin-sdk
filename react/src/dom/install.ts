/**
 * Makes the plugin engine a browser window with a document, for React DOM and the UI libraries built on it.
 * It has to run before any of them is evaluated: `elbert-plugin build` imports it first in every plugin that
 * uses `@evolvedmesh/elbert-react` (a plugin bundled another way imports `@evolvedmesh/elbert-react/dom` as its first import).
 */
import './host';
