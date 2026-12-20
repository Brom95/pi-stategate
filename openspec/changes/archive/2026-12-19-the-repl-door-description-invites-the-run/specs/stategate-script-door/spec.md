## MODIFIED Requirements

### Requirement: The session's text carries the repl door's description

The text a repl session is greeted with SHALL name the door's call shape, its memory bound and its per-cell timeout,
and SHALL name no guarded write surface: the description promises what the runtime holds. The door's own description
stands filled from the same reading, so no second copy of the shape exists.

#### Scenario: A repl session reads its door's description

- **WHEN** the session's text is composed for a repl session
- **THEN** it names the call shape, the memory bound and the per-cell timeout, and carries no sentence promising a
  guarded surface

#### Scenario: The door's description is filled from the same reading

- **WHEN** the codemode door under repl composes its own description
- **THEN** it carries the same sentences the session's text carries for the door

#### Scenario: The door's description invites the run to stateful work

- **WHEN** the codemode door under repl composes its own description
- **THEN** it invites the run to stateful work through the door's runtimes and named containers, and still names the
  door, its call shape, its memory bound and its per-cell timeout, and carries no sentence promising a guarded
  surface
