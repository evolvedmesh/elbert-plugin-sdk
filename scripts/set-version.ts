#!/usr/bin/env bun
// Sets the version of the SDK (package.json) and of the React package (react/package.json), which are released
// together — what semantic-release calls on a release, in place of @semantic-release/npm (nothing goes to npm).
//
//   bun scripts/set-version.ts <semver>

const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
  console.error('usage: bun scripts/set-version.ts <semver>');
  process.exit(1);
}
for (const rel of ['../package.json', '../react/package.json']) {
  const file = Bun.file(new URL(rel, import.meta.url));
  const pkg = await file.json();
  pkg.version = version;
  await Bun.write(file, `${JSON.stringify(pkg, null, 2)}\n`);
  console.log(`${rel.slice(3)} → ${version}`);
}
