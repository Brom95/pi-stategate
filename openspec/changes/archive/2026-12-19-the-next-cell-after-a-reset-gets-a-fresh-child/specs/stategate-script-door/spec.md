## MODIFIED Requirements

### Requirement: The REPL keeps its state in an isolated child process

The REPL SHALL run in a child process isolated from the extension's process, with the Node.js runtime, top-level
await, and state preserved across calls of one session. The REPL SHALL be reset when the working directory changes,
when its environment configuration changes, and when its memory bound is exceeded, and a reset SHALL be answered
with a notice that names the reason. One call SHALL be bounded by a timeout the call or the settings name.

#### Scenario: State survives between turns

- **WHEN** one call defines a value and a later call in the same session reads it
- **THEN** the later call sees the value, and no re-declaration is needed

#### Scenario: The working directory changes under the session

- **WHEN** a call arrives whose working directory differs from the one the running REPL was spawned in
- **THEN** the REPL is reset, the notice names the change, and the new REPL runs in the new directory

#### Scenario: The memory bound is exceeded

- **WHEN** a call pushes the REPL over its memory bound
- **THEN** the REPL is reset, the answer carries the notice, and the next call runs in a fresh REPL

#### Scenario: A cell arrives while the reset's child is dying

- **WHEN** a reset has ended a child and a cell arrives before that child's exit event fires
- **THEN** the cell runs in a fresh child, and the dying child's exit or error line is not answered to it
