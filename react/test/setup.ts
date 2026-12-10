// Preloaded before every test file (bunfig.toml): the document has to exist before React DOM is evaluated, as
// `elbert-plugin build` makes it in a plugin (Bun evaluates a test's CommonJS imports before its own code).
import '../src/dom/install';
