# Proposal

## Why

The door's persistent runtimes are keyed by language, not by worksite: one bash child per session, pinned to the
working directory at spawn, and that directory is the session's single root - a run that works across several
checkouts starts every command with `cd`, and the container's state belongs to no project in particular. The
reader named the want: a named persistent container per project, opened once at the project's directory, so no
command for that project begins with `cd` - and the agent's own text routes project work through its container.

## What Changes

- A `container` tool opens named persistent containers where the run points them: open a container by a name at
  a language and a directory, list the open ones, close one when the work is done. The child spawns on the
  container's first cell, as the language runtimes do.
- The door's `runtime` field takes a registered container name beside `js`, `python` and `bash`: a cell
  written with `runtime: "<name>"` runs in that container. Unknown names keep answering the refusal they answer
  today.
- A container keeps the state rules its language's runtime keeps: persistent child, one FIFO queue of cell starts,
  the per-cell timeout, the memory-bound reset that preserves the directory and environment. Its directory is the
  directory it was opened at and does not follow the session's working directory.
- The teaching the session's text carries and the door's own description route the work: shell work for a project
  - its commands, its test runs, its git and npm steps - runs in a cell of the container opened at that project's
  directory; the built-in `bash` runtime stays the home of the session's own working directory.
- Nothing breaks: the three built-in runtimes stand as they are, and a session that never opens a container sees
  no change.

## Capabilities

### New Capabilities

None - the door's surface grows inside the capability the door already carries.

### Modified Capabilities

- `stategate-script-door`: the door holds named containers beside the three language runtimes, the `runtime`
  field selects a container by name, and the teaching routes a project's shell work to the container opened at
  that project's directory.

## Impact

- `units/stategate/index.ts`: the container registry beside `ensureStatefulEnv`, the `container` tool
  registration, the `runtime` field's resolution and its description.
- `units/stategate/teaching.js`: the routing text the session's request carries.
- Tests beside the sources: opening a container pins its directory, a cell runs in the container it names, list
  and close answer what stands open, the built-in runtimes are untouched, an unknown name still refuses.
- The workbench's standing prompt ships its own copy of the teaching text; syncing it with this change is work in
  pi-workbench, named here so the two texts do not drift - it is not part of this change's rows.
