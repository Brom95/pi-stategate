# Proposal

## Why

Under `repl`, `codemode` and `container` are both declared, but the door's `promptGuidelines` still says that `codemode` is the only declared tool. This sends the run down a wrong call route. The session also carries two overlapping call-shape texts, which makes the instructions longer and contradictory.

## What Changes

- Correct the `codemode` prompt guidelines so they name both direct declarations and state that `container` is called directly while other tools are nested in cells.
- Keep the existing direct-declaration and nested-call behavior unchanged.
- Coordinate with the workbench change that omits the generic call-shape block under `repl`, leaving one call-shape source for the session.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `stategate-script-door`: the repl door description and its prompt guidelines shall describe both direct declarations and the direct `container` route without claiming that `codemode` is the only declared tool.

## Impact

- `units/stategate/index.ts`
- description and prompt-guideline tests beside the unit
- no runtime or container-registry changes
- a companion change in `pi-workbench` removes the duplicate generic call-shape block under `repl`
