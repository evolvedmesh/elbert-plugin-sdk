// Compiles the TypeScript and TSX blocks in docs/cookbook.md and docs/layouts.md against the SDK,
// so the recipes can't drift from the API; runs the theme recipes and layout examples through the
// rules `elbert-plugin check` applies. Each code block is a module of its own (they reuse names like
// `load`), then handed to tsc.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validateLayout } from '../bin/layout';
import { validateTheme } from '../bin/theme';

const root = path.join(import.meta.dir, '..');
const docs = ['docs/cookbook.md', 'docs/layouts.md'];
const blocks: { lang: string; code: string }[] = [];
for (const doc of docs) {
  const text = fs.readFileSync(path.join(root, doc), 'utf8');
  for (const m of text.matchAll(/```(tsx?)\n([\s\S]*?)```/g)) blocks.push({ lang: m[1] as string, code: m[2] as string });
}

// The theme recipes must pass the same rules `elbert-plugin check` applies.
const themeDoc = fs.readFileSync(path.join(root, 'docs/themes.md'), 'utf8');
const recipes = themeDoc.slice(themeDoc.indexOf('## Recipes'), themeDoc.indexOf('## Packaging and updates'));
const themeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'elbert-theme-docs-'));
// The background example in the guide is itself checked, as the tree the recipes name.
const example = themeDoc.slice(themeDoc.indexOf('## Writing a background')).match(/```json\n([\s\S]*?)```/);
if (!example) throw new Error('docs/themes.md lost its background example.');
fs.writeFileSync(path.join(themeDir, 'background.json'), example[1] as string);
const manifest = { type: 'theme', theme: 'theme.json' };
let recipeCount = 0;
const recipeProblems: string[] = validateThemeWith({ background: { tree: 'background.json' } }).map((p) => `background example: ${p}`);
for (const m of recipes.matchAll(/```json\n([\s\S]*?)```/g)) {
  recipeCount++;
  recipeProblems.push(...validateThemeWith(JSON.parse(m[1] as string)).map((p) => `recipe ${recipeCount}: ${p}`));
}
function validateThemeWith(theme: unknown): string[] {
  fs.writeFileSync(path.join(themeDir, 'theme.json'), JSON.stringify(theme));
  return validateTheme(themeDir, manifest);
}
fs.rmSync(themeDir, { recursive: true, force: true });
if (recipeProblems.length) {
  console.error(recipeProblems.join('\n'));
  console.error('docs/themes.md has a recipe that fails the theme rules.');
  process.exit(1);
}

// Every layout in docs/layouts.md (whole files, or "home"/"sidebar"/"dock"
// fragments) must pass the rules Elbert applies.
const layoutDoc = fs.readFileSync(path.join(root, 'docs/layouts.md'), 'utf8');
const layoutProblems: string[] = [];
let layoutCount = 0;
for (const m of layoutDoc.matchAll(/```json\n([\s\S]*?)```/g)) {
  layoutCount++;
  const text = m[1].trim();
  const json = JSON.parse(text.startsWith('{') ? text : `{${text}}`);
  layoutProblems.push(...validateLayout(json).map((p) => `layout example ${layoutCount}: ${p.where} ${p.why}`));
}
if (layoutProblems.length) {
  console.error(layoutProblems.join('\n'));
  console.error('docs/layouts.md has a layout that fails the layout rules.');
  process.exit(1);
}

// Inside the repository, so the blocks resolve the SDK by its own name.
const tmp = fs.mkdtempSync(path.join(root, '.docs-check-'));
const files = blocks.map((b, i) => {
  const file = `block${i}.${b.lang}`;
  fs.writeFileSync(path.join(tmp, file), `${b.code}\nexport {};\n`);
  return file;
});
fs.writeFileSync(
  path.join(tmp, 'tsconfig.json'),
  JSON.stringify({
    compilerOptions: {
      target: 'ES2023',
      module: 'ESNext',
      moduleResolution: 'Bundler',
      strict: true,
      noEmit: true,
      lib: ['ES2023'],
      types: [],
      jsx: 'react-jsx',
      jsxImportSource: '@evolvedmesh/elbert-plugin-sdk',
      skipLibCheck: false,
    },
    files: [...files, path.join(root, 'types/elbert.d.ts')],
  }),
);
const proc = Bun.spawnSync(['bunx', 'tsc', '-p', tmp], { cwd: root, stdout: 'pipe', stderr: 'pipe' });
fs.rmSync(tmp, { recursive: true, force: true });
if (proc.exitCode !== 0) {
  console.error(proc.stdout.toString() || proc.stderr.toString());
  console.error('docs/cookbook.md or docs/layouts.md has code that does not compile against the SDK.');
  process.exit(1);
}
console.log(
  `✓ ${blocks.length} doc snippets compile, ${recipeCount} theme recipes pass the theme rules, ${layoutCount} layout examples pass the layout rules.`,
);
