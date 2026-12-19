# Tasks

## 1. The package carries the files the entry loads

- [x] 1.1 The tarball reading holds the claim, red first: a test reads the import closure of units/stategate/index.ts - every relative import resolved and followed, .js specifiers reading .ts siblings the way the type resolution does - and asserts npm pack's file list carries every file the closure reaches.
  Verify: bun test the-published-package-carries-the-files-the-entry-loads.test.mjs answers 1 fail against the checkout as it stands, the failure naming the files the entry loads and the tarball does not carry.
  Measured 2026-12-19: Red measured 2026-12-19: bun test the-published-package-carries-the-files-the-entry-loads.test.mjs answered 0 pass, 1 fail - AssertionError: the package.json files field does not ship the files the entry loads: cell-options.js, declaration-carrier.js, discovery.ts, teaching.js and nine files under repl/ (bash-runner.ts, images.ts, node-repl.ts, persistent-env.ts, python-runner.ts, repl-memory.ts, repl-tool-bridge.js, repl-types.ts, vendor/pi-codemode/names.js). npm pack --dry-run carried 3 files: README.md, package.json, units/stategate/index.ts.
- [x] 1.2 The files field ships the whole unit: package.json's files field names units/stategate, the same set the installer ships.
  Verify: the tarball test answers 0 fail, bun test (whole suite) answers 0 fail, and npm pack --dry-run carries the closure's files.
  Measured 2026-12-19: package.json's files field names units/stategate, the same set the installer ships. Measured 2026-12-19: the tarball test answers 1 pass, 0 fail; the whole suite answers 76 pass, 0 fail; bun run typecheck clean; npm pack --dry-run carries 40 files, 73.8 kB.