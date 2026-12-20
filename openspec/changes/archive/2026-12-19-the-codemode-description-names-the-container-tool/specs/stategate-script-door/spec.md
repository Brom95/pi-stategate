# Spec Delta

## ADDED Requirements

### Requirement: The repl door's prompt guidelines name the direct declarations
Under mode repl the codemode door's prompt guidelines SHALL name codemode and container beside it, SHALL state that container is called directly, and SHALL state that the session's other tools are reached from inside a cell. They SHALL NOT state that codemode is the only declared tool.

#### Scenario: The session declares the door and the container
- **WHEN** the session's settings name repl and the loadout keeps codemode and container declared
- **THEN** the codemode door's prompt guidelines name both declarations and the direct container route

#### Scenario: The container route is not taught as a nested call
- **WHEN** the codemode door's prompt guidelines are composed under repl
- **THEN** they do not present a nested call for container and instead name the direct container tool
