# Tasks

## 1. A cell in the dying window gets a fresh child (python)

- [x] 1.1 Red first: a python env armed at a small bound is reset by a crossing cell, and a cell sent immediately
  after the reset answers the fresh child's output instead of "exited before the cell settled" - the test fails
  while the runner hands the dying child to the next cell. Verify: `bun test
  units/stategate/repl/the-reset-window-spawns-a-fresh-child.test.mjs` green; the fix stands in
  `units/stategate/repl/python-runner.ts` (kill/ensure and the child-scoped handlers).
  Measured 2026-12-19: red-first: the new test failed at the next-cell assertion ('exited before the cell settled' came back from the dying child); after it `bun test units/stategate/repl/the-reset-window-spawns-a-fresh-child.test.mjs` answers 1 pass (taken 2026-12-19): a python env at a 25 MiB bound is reset by one crossing cell, and the cell sent immediately after the reset runs in the fresh child and prints 'fresh-cell'. The fix in units/stategate/repl/python-runner.ts: kill() drops the child reference once the signal is in flight so the next ensure() spawns fresh, and the exit/error handlers are scoped to the child they belong to (the active cell now carries its child) so a dying old child cannot settle a newer cell's handler. Full gate: 96 pass 0 fail including the core's existing bound and isolation tests, npx tsc clean

## 2. The same window is closed for bash

- [x] 2.1 Red first: the same dying-window cell against a bash env answers the fresh child's output. Verify: the
  same test file holds the bash case green; the fix stands in `units/stategate/repl/bash-runner.ts`.
  Measured 2026-12-19: red-first: the bash case in the same test file failed with 'bash exited before the cell settled' on the cell sent immediately after the reset; after it `bun test units/stategate/repl/the-reset-window-spawns-a-fresh-child.test.mjs` answers 2 pass (taken 2026-12-19): a bash env at a 25 MiB bound is reset by a cell whose command substitution holds 60 MiB, and the next cell runs in the fresh bash child and echoes 'fresh-cell'. The fix in units/stategate/repl/bash-runner.ts mirrors the python one: kill() drops the child reference once SIGKILL is in flight so the next ensure() spawns fresh, and the exit/error handlers are scoped to the child they belong to. Full gate: 97 pass 0 fail, npx tsc clean

## 3. A dying old child cannot settle a newer cell's handler

- [x] 3.1 Red first: with the fresh child spawned while the old one is still dying, the old child's exit event does
  not clear or fail the new cell's handler - the new cell's output stands. Verify: the test green; the handlers in
  both runners are scoped to the child they belong to.
  Measured 2026-12-19: guard, honestly: the new checks went green on the first run because the child-scoped handlers landed with rows 1.1 and 2.1 - no red reproduction remains to write. `bun test units/stategate/repl/the-reset-window-spawns-a-fresh-child.test.mjs` answers 4 pass (taken 2026-12-19): with the fresh child spawned while the old one is still dying, the old child's exit event fires during the newer cell (started without awaiting) and does not clear or fail its handler - the newer cell's output 'newer-cell' stands, for both the python and the bash env. The handlers in both units/stategate/repl/python-runner.ts and units/stategate/repl/bash-runner.ts are scoped to the child they belong to (the active cell carries its child; exit/error return unless current.child === child). Full gate: 99 pass 0 fail, npx tsc clean

## 4. The js runtime's window is assessed and closed where it shares the pattern

- [x] 4.1 The js runtime's liveness check and exit handlers are read; where the same dying window exists, the same
  two decisions land there - red first on the js case if it can be armed in a test. Verify: the test green or the
  row names the reading that the js path already spawns fresh and stands held by its existing tests.
  Measured 2026-12-19: reading plus guard, honestly: no red can be armed on the js case because the js path already spawns fresh. units/stategate/repl/node-repl.ts: _ensureChild returns the child only while exitCode/signalCode are null and connected; _killChild drops the child reference synchronously before the signal (and disconnects IPC), so the next execute spawns a fresh child instead of handing the dying one; the error/exit termination handlers settle only the cell whose child they belong to (wasCurrent and activeCell.child identity checks), so an old child's exit cannot clear or fail a newer cell's handler - the same two decisions as the python and bash runners already stand here. The js case was armed as a guard in units/stategate/repl/the-reset-window-spawns-a-fresh-child.test.mjs and went green on the first run: `bun test units/stategate/repl/the-reset-window-spawns-a-fresh-child.test.mjs` answers 5 pass (taken 2026-12-19) - a js runtime at a 64 MiB bound is reset by a cell whose 150 MiB buffer crosses it, and the cell sent immediately after the reset runs in the fresh js child and logs 'fresh-cell'. Full gate: 100 pass 0 fail, npx tsc clean

## 5. The gates stand clean and the core's tests are untouched

- [x] 5.1 `bun test` and `tsc -p tsconfig.json` answer clean over the tree, and the existing bound and isolation
  tests (`memory-bound-isolation.test.mjs`, `repl-memory` tests) stand green unchanged. Verify: the gate pair's
  output over the tree.
  Measured 2026-12-19: gate pair over the tree (taken 2026-12-19): `bun test --timeout 30000 --path-ignore-patterns 'scratch/**'` answers 100 pass 0 fail across 31 files; `npx tsc -p tsconfig.json` answers clean (TSC_CLEAN). The existing bound and isolation tests stand green unchanged: `bun test units/stategate/repl/memory-bound-isolation.test.mjs` answers 1 pass 0 fail, and git status shows that file unmodified - the change touches only units/stategate/repl/python-runner.ts, units/stategate/repl/bash-runner.ts and the new units/stategate/repl/the-reset-window-spawns-a-fresh-child.test.mjs. The repl-memory attribution test in units/stategate/repl-core.test.mjs stands inside the 100 passing tests
