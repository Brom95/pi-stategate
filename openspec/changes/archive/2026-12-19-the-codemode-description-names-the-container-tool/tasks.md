# Tasks

## 1. Correct the repl door's prompt guidelines

- [x] 1.1 Add `units/stategate/the-repl-door-prompt-guidelines-name-the-container.test.mjs` with a red-first test that fails while the guidelines claim codemode is the only declared tool and verify the failure names that stale sentence
  Measured 2026-12-19: Red-first check: `cd /media/brom/storage/Projects/personal/pibot_project/pi-stategate && bun test --timeout 30000 units/stategate/the-repl-door-prompt-guidelines-name-the-container.test.mjs` failed as expected; the assertion named the stale sentence `This session declares no tool but codemode`.
- [x] 1.2 Replace the stale sentence with the two-declaration route and verify the new test passes: codemode and container are named, container is direct, other tools are nested, and no nested call is offered for container
  Measured 2026-12-19: Replaced the stale guideline with the existing `replDoorNoticeText()` route. Green check: `cd /media/brom/storage/Projects/personal/pibot_project/pi-stategate && bun test --timeout 30000 units/stategate/the-repl-door-prompt-guidelines-name-the-container.test.mjs 2>&1` answered 1 pass, 0 fail; codemode and container are named, container is direct, and no nested container call is offered.
- [x] 1.3 Run the full `bun test --timeout 30000 --path-ignore-patterns 'scratch/**'` suite and `npx tsc -p tsconfig.json` and verify no failures
  Measured 2026-12-19: Full gate: background command `cd /media/brom/storage/Projects/personal/pibot_project/pi-stategate && bun test --timeout 30000 --path-ignore-patterns 'scratch/**' && npx tsc -p tsconfig.json` finished; `bg_take` read 102 pass, 0 fail across 32 files, including the new prompt-guidelines test, and a separate `npx tsc -p tsconfig.json` answered exit 0.

## Workflow follow-up

- Apply this change after its plan is reviewed.
- Archive it after the companion pi-workbench change removes the generic call-shape block under repl and the instruction-size check is green.
