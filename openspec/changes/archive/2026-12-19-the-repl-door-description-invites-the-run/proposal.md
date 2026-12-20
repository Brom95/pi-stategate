## Why

The repl door's description is the teaching text stategate composes for the agent, and workbench does not overwrite
it. Today that text is a dry reference: it teaches the call shape, the memory bound, the per-cell timeout and the
runtimes, but it never invites the run to stateful work through the door. A run that needs variables, imports or a
held process between cells still reaches for many separate host calls.

## What

Add an inviting, agent-directed section to the door's description after the required shape text: stateful work
belongs in codemode, the run picks the runtime that fits the work (js with the tool bridge, python or bash, or the
name of a container the session holds open), and each runtime and container stands between the door's calls. The
description keeps naming the door, the code parameter, the raw JavaScript source, the memory bound and the
per-cell timeout, and it promises no guarded write surface.

## Impact

The door's description and the session greeting carry the same text, so no second copy of the shape exists. The
change touches units/stategate/teaching.js and the description test; the spec delta adds one scenario to the
requirement the session's text carries the repl door's description. No rules text gains a copy of the procedure.
