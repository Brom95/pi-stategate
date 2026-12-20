# Proposal

## Why

The core's reset path ends a child with an asynchronous kill: until the child's exit event fires, the runner's
`ensure()` still returns that dying child, and a cell that arrives in the window writes to its stdin and answers
the old child's exit line (`python exited before the cell settled`) instead of running in a fresh child. The main
spec's memory-bound scenario already promises that the next call runs in a fresh REPL; the code breaks that promise
in the window. Found while working row 5.2 of the-door-holds-a-named-container-per-project, where a container's
post-reset cell hit exactly this line.

## What Changes

- The stateful runners (python, bash) stop handing a dying child to the next cell: once a kill has been requested,
  the next `ensure()` spawns a fresh child, and a dying child's exit or error events can no longer settle a cell
  that belongs to a newer child - the handlers become child-scoped.
- The js runtime's corresponding window is assessed in the design and fixed the same way where it shares the
  pattern.
- Nothing outside the reset window changes: cells inside a live child keep their queueing, timeouts and reset
  notices, and a reset still answers with the notice that names its reason.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `stategate-script-door`: the requirement `The REPL keeps its state in an isolated child process` gains the
  dying-window scenario - a cell that arrives while the reset's child is dying runs in a fresh child and is not
  answered the dying child's exit line.

## Impact

- `units/stategate/repl/python-runner.ts` and `units/stategate/repl/bash-runner.ts`: kill, ensure and the
  child-scoped exit/error handlers.
- `units/stategate/repl/node-repl.ts`: the same assessment for the js runtime.
- Tests beside the sources: red first, a cell arriving in the dying window gets the fresh child's answer; the
  existing bound and isolation tests stand unchanged.
