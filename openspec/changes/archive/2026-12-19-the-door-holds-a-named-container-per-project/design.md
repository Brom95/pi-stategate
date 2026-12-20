# Design

## Context

The door (`units/stategate/index.ts`) holds exactly one state store per language: `ensureRuntime()` builds one
`NodeReplRuntime` for js and `ensureStatefulEnv(which)` builds one `PersistentEnv` per `python`/`bash`, each
keyed by language alone and pinned to `deps.cwd()` at construction. `BashRunner` and `PythonRunner` take their
`cwd` in their constructor options; `PersistentEnv` owns the child lifecycle, the FIFO queue, the per-cell
timeout and the memory-bound reset that preserves directory and environment. The `runtime` parameter is a closed
check: `python` and `bash` branch to the stateful envs, anything not `js` refuses as unknown.

## Decisions

### 1. Containers live in the door beside the language runtimes, not inside them

A new registry in `index.ts`: `Map<string, { language, cwd, env }>` where `env` is a `PersistentEnv` over the
language's runner, built exactly the way `ensureStatefulEnv` builds one - same core, same reset rules. The js
container question: `NodeReplRuntime` carries the tool bridge and the discovery globals through the door's
execute path; a js container reuses that path by running its cell through the same wrapper the built-in js runtime
runs. Decision: containers cover all three languages, but a js container runs without the bridge - the bridge
belongs to the session's own REPL, and a container is a worksite, not a second session. (If the reader wants the
bridge inside js containers, this is the one decision to revisit; recorded here so apply does not silently choose.)

### 2. The `container` tool is its own tool, not a mode of `codemode`

The door's schema carries one parameter family (`code`, `runtime`); folding container management into it would
overload `runtime` with verbs. A second registered tool `container` with a `action` parameter
(`open`/`list`/`close`) keeps the door's contract whole and answers the reader's "инструменты и runtime":
the tool opens and enumerates, the runtime field selects. Registration stands beside the door's, under the same
mode rules - the tool is registered only where the door is registered.

### 3. Names are the run's, checked against the built-ins

A name SHALL NOT be `js`, `python`, `bash` or shaped like a reserved word; otherwise any kebab-case name stands.
The check is one line at `open`; the `runtime` resolution order is: built-in language first, then the registry,
then the unknown refusal - the existing answers do not move.

### 4. cwd is given at open and never moves

`open { name, language, cwd }` resolves `cwd` against the session's working directory and refuses a path that
does not exist. The container's env is built with that cwd in the runner options - the existing construction path
already pins it. The session-cwd reset watch in `ensureStatefulEnv` keys on the language runtimes only;
containers are not in that watch, which is what the spec's "the session's working directory moves" scenario holds.

### 5. Lifecycle: session-bound, closed at the door's close

Containers die with the door: the door's `close` closes every open container alongside the js runtime. `close`
on one container ends its child (graceful, as the core's kill does) and drops the registry entry.

### 6. Teaching and description carry the route

`teaching.js` gains the routing lines beside the existing "The container the work runs in follows the shape of
the work" paragraph: a project's shell work is written in a cell of the container opened at that project's
directory; opening one is `container` open, selecting one is the `runtime` field. The door schema's `runtime`
description names containers in one clause. The workbench's standing prompt copy is out of scope - the proposal
names the drift risk for a follow-up there.

## Risks

- Two state stores per language could double long-lived children: bounded by the run's own opens; `list` shows
  what stands, `close` reclaims. No cap is added - recorded as a possible follow-up, not a decision of this change.
- The workbench ships its own teaching copy; until that copy syncs, sessions on the workbench route while
  stategate sessions do not. Named in the proposal's Impact as follow-up work.
