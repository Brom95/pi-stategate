# stategate-script-door - delta

## MODIFIED Requirements

### Requirement: The door's teaching routes stateful work to its runtime

The text a repl session is greeted with SHALL state the route its work takes: work that is shell itself runs in a
cell of the `bash` runtime directly, without a js wrapper, and work that reaches the host tools or computes in
JavaScript runs in the js cell. A shell step that runs once and is bounded and recorded by the machine goes to the
machine's shell tool. The built-in door's variant carries no such routing: its door runs stateless per call.

#### Scenario: A repl session reads the routing

- **WHEN** the session's text is composed for a repl session
- **THEN** it names the bash runtime's cell as the home of work that is shell itself - a project's commands, its
  test runs, the git and npm steps whose directory and environment stand between them - and the js cell as the home
  of work that reaches the host tools or computes in JavaScript

#### Scenario: A built-in session carries no routing

- **WHEN** the session's text is composed for an on or only session
- **THEN** it carries no sentence routing work to a runtime cell
