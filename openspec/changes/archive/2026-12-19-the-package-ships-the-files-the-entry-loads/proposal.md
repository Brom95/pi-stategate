# Proposal: the package ships the files the entry loads

## Why

`npm pack --dry-run` over the checkout answers 3 files: README.md, package.json and units/stategate/index.ts -
the `files` field names the entry alone. The entry imports ten siblings (cell-options.js, teaching.js,
declaration-carrier.js, discovery.ts, unit-support-core.js and the whole repl/ tree, including node-repl-child.mjs,
the child process the runtime spawns sitting beside the module that spawns it). A package installed from the
registry would fail to load: the entry's first import resolves to a file the tarball does not carry.

The installer (install-extension.sh) ships the right set - the manifest, the named unit files and the whole repl/
runtime - so the checkout's installed copy works while the published one would not. The two readings have drifted.

## What changes

- `package.json`: the `files` field ships the whole unit directory (`units/stategate`) - the same set the
  installer ships, tests included, as the installer's shipped set and the entry's import closure both read.
- A test, red first: it reads the import closure of units/stategate/index.ts - every relative import, resolved and
  followed - and asserts npm pack's file list carries every file the closure reaches. Against the checkout as it
  stands the test fails, naming the files the entry loads and the tarball does not carry.