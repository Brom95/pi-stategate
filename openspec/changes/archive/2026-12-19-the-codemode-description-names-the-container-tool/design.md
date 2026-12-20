# Design

## Context

The door registers `codemode` and `container` under `repl`, but its `promptGuidelines` still carries the pre-container sentence. The workbench separately composes a generic call-shape block for the same mode. This change corrects the door's own text; removal of the duplicate block belongs to a companion `pi-workbench` change.

## Goals / Non-Goals

**Goals:**

- Make the prompt guidelines match the declared tool surface.
- Leave one call-shape source for a `repl` session when the companion change lands.

**Non-Goals:**

- No runtime, registry, schema, or nested-tool-pipeline changes.
- No rewrite of the whole teaching text.

## Decisions

### Correct the door's own prompt guidelines

The stale sentence belongs to the `codemode` tool declaration, so the fix belongs there rather than in a second notice. Changing only the run-start notice would leave the declaration itself contradictory.

### Use a companion change for duplicate removal

The workbench owns the generic call-shape block, so editing it inside `pi-stategate` would cross repository boundaries. Removing the `stategate` teaching instead would discard required `repl`-specific behavior.

## Risks / Trade-offs

[Static wording can outlive a failed declaration] → Keep declaration failures in the existing journal path and avoid adding a second source of truth; test the intended two-declaration surface.
