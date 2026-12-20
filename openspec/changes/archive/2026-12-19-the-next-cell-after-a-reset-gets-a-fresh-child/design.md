# Design

## Context

`PersistentEnv._resetForMemory` finishes the active cell with `killChild: true`, and `finish` calls
`this._runner.kill(false)`. The runners' `kill(false)` sends SIGKILL with `process.kill(pid, "SIGKILL")` - the
signal is asynchronous: the child's `exitCode`/`signalCode` stay null until its 'exit' event fires. In that window
`PythonRunner.ensure()` / `BashRunner.ensure()` answer the dying child because their liveness check is exactly
`exitCode === null && signalCode === null`. The cell is written to the dying child's stdin, and the child's 'exit'
handler settles it with "exited before the cell settled". The exit handler also reads the shared `this._current`,
so once a fresh child could be spawned early, an old child's exit could settle the NEW cell's handler - the handlers
must be scoped to the child they belong to. The js runtime (`node-repl.ts`) carries the same liveness check at its
line 358 and the same shared-handler shape; the design assesses it below.

## Decisions

### 1. After a kill, ensure() spawns fresh instead of returning the dying child

Each stateful runner records that a kill was requested (`kill()` sets the flag and drops the child reference it can
no longer hand out). `ensure()` then spawns a new child on the next cell. Waiting for the old child's exit inside
`ensure()` is rejected: `ensure()` is synchronous and the runners' `run()` is synchronous too - a wait would
block the child that is supposed to die. Spawning fresh immediately is safe because the kill signal is already in
flight; the old child dies on its own.

### 2. Exit and error handlers are scoped to the child they belong to

The runners store the child on the active cell (`_current = { cellId, handlers, child }`), and the 'exit'/'error'
handlers settle only the cell whose child is the one that exited. A dying old child can then no longer clear or
fail a newer cell's handler. This is the second half of the race: without it, an early fresh spawn would trade one
wrong answer for another.

### 3. The js runtime gets the same treatment where it shares the pattern

`NodeReplRuntime` keeps its own child and its own reset path; its liveness check at line 358 has the same shape.
The change assesses it and, where the same window exists, applies the same two decisions there - spawning fresh
after a kill and scoping the exit handlers. If the js path turns out to spawn a fresh child already, the row names
that reading instead of writing a second fix.

### 4. Notices, queueing and timeouts do not move

The reset notice ("Environment state reset: … a fresh child starts on the next call") already promises the fresh
child; this change makes the promise true in the window. The FIFO queue, per-cell timeout and the reset notices stand
as they are, and no reset is added where none happened before.

## Risks

- A fresh child spawned while the old one is still dying briefly doubles child processes; the window is one event
  loop turn, and the old child is already signalled. No cap is needed.
- The memory watch re-arms on the fresh child's pid; with the child reference dropped at kill, the watch simply
  waits for the next spawn - the core's existing bound tests stand unchanged.
