# Proposal: the teaching routes shell work to the bash runtime

## Why

A shell-centric run of a repl session (this one: preparing pi-stategate for publication - git, npm pack, bun test)
never reached for the bash runtime. It wrapped every command in `await tools.bash(...)` inside the default js cell.
The cause is the door's teaching, not the run's reading: the text describes the runtimes ("js (the default) keeps
the tool bridge...; python and bash carry no bridge - the agent writes its own tools in that language") and never
says which container the run's work belongs to. The routing sentence - "a one-off bounded step to the shell tool,
work that keeps its directory, environment or state to the runtime's cell" - stands only in the test's comments and
in index.ts comments, never in the composed text. The routing test pins incidental substrings ("runtime",
"directory, environment" read off an unrelated paragraph) instead of the claim.

## What changes

- `units/stategate/teaching.js`: one routing sentence after the runtime paragraph - work that is shell itself
  (a project's commands, its test runs, the git and npm steps whose directory and environment stand between them)
  is written as a cell of the `bash` runtime and runs there directly; the js cell stays the home of work that
  reaches the host tools through the bridge or computes in JavaScript.
- `units/stategate/the-teaching-routes-stateful-work-to-the-runtime.test.mjs`: the routing assertion holds the
  claim - the block names the bash runtime as the home of shell work - instead of incidental substrings.

The sentence rides the door's description, the carrier's hand and the teaching block alike: all three compose from
callShapePartOf(), so one edit reaches all three. The workbench's standing text is untouched: its call-shape part
describes the built-in door, not the REPL door, and the split accepts the copies as separate texts.

## Out of scope

No change to the door's behaviour, its runtime dispatch or its bounds; the bash runtime already runs cells directly.
This is the wording that tells the run to use it.