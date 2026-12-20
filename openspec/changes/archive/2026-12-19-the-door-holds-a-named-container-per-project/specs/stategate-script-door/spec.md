## ADDED Requirements

### Requirement: The run opens a named container at a directory it names

The session SHALL carry a `container` tool that opens a named persistent container for one language
(`js`, `python` or `bash`) at a directory the call names. The container's child spawns on its first cell and
stands alive between the session's calls, as a language runtime's child does. Opening a second container under a
name that stands open SHALL be refused, naming the container that already holds the name.

#### Scenario: A container is opened at a project's directory

- **WHEN** a run opens the container `pibot` for `bash` at `/media/projects/pibot` and runs a cell in it
- **THEN** the child spawns at that directory and the cell's working directory is the directory it was opened at

#### Scenario: A name stands open and is asked again

- **WHEN** a run opens a container whose name a standing container already holds
- **THEN** the call is refused, the standing container stands untouched, and the refusal names the container

### Requirement: The door's runtime field names a container

The door's `runtime` field SHALL accept the name of a container the session holds open beside `js`, `python`
and `bash`: a cell written with that name runs in that container, in that container's language. A name that is
neither a built-in runtime nor an open container SHALL keep answering the refusal the unknown runtime answers
today.

#### Scenario: A cell runs in the container it names

- **WHEN** a run runs a cell with `runtime: "pibot"` while the container `pibot` stands open
- **THEN** the cell executes in that container and a later cell of the same name reads the state the first left

#### Scenario: The name is neither a runtime nor an open container

- **WHEN** a run writes a cell with a runtime name no container holds
- **THEN** the call refuses with the unknown-runtime answer and nothing spawns

### Requirement: A container's directory stands where it was opened

A container's working directory SHALL be the directory it was opened at and SHALL NOT follow the session's working
directory: a change of the session's cwd resets no container, while the container's own memory bound resets its
state the way a runtime's bound does, preserving the directory it was opened at and the environment.

#### Scenario: The session's working directory moves

- **WHEN** the session's working directory changes while a container stands open
- **THEN** the container keeps its own directory and its state, and no reset notice names it

#### Scenario: The container's memory bound is crossed

- **WHEN** a cell pushes its container over the memory bound
- **THEN** the container resets with the notice naming the bound, and the next cell of that container runs at the
  directory it was opened at

### Requirement: The open containers stand enumerable and closable

The `container` tool SHALL answer the list of the containers the session holds open - each by its name, language
and directory - and SHALL close one named container, ending its child and dropping its state.

#### Scenario: The run asks what stands open

- **WHEN** a run lists the containers
- **THEN** the answer names each open container with its language and the directory it was opened at

#### Scenario: A finished container is closed

- **WHEN** a run closes the container `pibot`
- **THEN** its child ends, its state is dropped, and its name stands free to be opened again

### Requirement: The container tool stands in the set the harness declares

Registering a tool is not declaring it. Under mode repl the extension SHALL put the container tool into the set of
tools the harness declares to the model beside the door, and SHALL read that set back after the call, for the
harness reports success for a declared name it drops.

#### Scenario: A repl session's declared set carries the container tool

- **WHEN** a repl session begins with a declared set that names no container tool
- **THEN** the container tool stands in that set beside the door, read back after the call

#### Scenario: A harness that cannot change the declared set is answered in the journal

- **WHEN** the harness offers no call to change the declared set
- **THEN** the journal says the extension could not put the container tool in, as it says for the door

### Requirement: The teaching routes a project's shell work to its container

The teaching the session's text carries SHALL state that the shell work of a project - its commands, its test runs,
its git and npm steps - is written as cells of the container opened at that project's directory, and that the
built-in `bash` runtime is the home of the session's own working directory.

#### Scenario: The session reads the routing

- **WHEN** a session reads the teaching its request carries
- **THEN** the text names the per-project container route for a project's shell work and the built-in `bash`
  runtime for the session's own directory

## MODIFIED Requirements

### Requirement: Under repl the model is shown the door alone

Under mode repl the session SHALL show the model the codemode door and the container tool as its direct tool
declarations: the declarations of the session's other direct tools SHALL leave the model's request, and those tools
SHALL stay reachable through the door's nested calls. The container tool stands declared beside the door because
the run opens and enumerates its containers through it directly, while the door's nested calls remain the only
route to every other tool of the session.

#### Scenario: A repl session's request carries the door alone

- **WHEN** the session's settings name repl and the loadout is prepared
- **THEN** the codemode door's declaration stands in the request and the direct tools' declarations are hidden

#### Scenario: A hidden tool stays reachable through the door

- **WHEN** a repl cell calls a tool whose declaration the loadout hid
- **THEN** the call runs through the door and the cell receives the result

#### Scenario: The container tool stands declared beside the door

- **WHEN** the session's settings name repl and the loadout is prepared
- **THEN** the container tool's declaration stands in the request beside the door's
