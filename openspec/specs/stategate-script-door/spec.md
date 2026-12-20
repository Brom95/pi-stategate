# stategate-script-door Specification

## Purpose

The script door as its own extension, pi-stategate. It carries the codemode tool a repl session is handed, the persistent REPL
runtime it runs on, the loadout carrier that leaves the door the session's only declaration, the run-start mode
handling, the script-call advices, and the teaching the session's text carries for the door. Each requirement here
stands with the workbench installed and each stands without it.

## Requirements

### Requirement: The codemode settings block names a repl mode

The settings value `codemode.mode` SHALL accept `repl` beside `on` and `only`. A session whose settings name
`repl` SHALL be handed one door named `codemode` that runs the script in a persistent REPL, and pi's built-in
codemode SHALL stand disabled for that session. A session named `on` or `only` SHALL receive the built-in door
untouched.

#### Scenario: The settings name repl

- **WHEN** settings.json holds `codemode.mode: "repl"`
- **THEN** the session is handed the persistent REPL door under the tool name `codemode`, and the built-in codemode
  stands disabled for the session

#### Scenario: The settings name on or only

- **WHEN** settings.json holds `codemode.mode: "on"` or `"only"`, or the value is absent
- **THEN** the session receives the built-in codemode door as it stands today, and no REPL process is started

#### Scenario: The installer keeps the two settings in step

- **WHEN** the pi-stategate installer runs while the mode is `repl`
- **THEN** the agent home's extensions carry `-builtin:codemode`, and when the mode leaves `repl` that entry is
  removed again and no other setting in the file is touched

### Requirement: pi-stategate registers the door it hands the session

Under mode repl the extension SHALL register one tool named codemode - the door - that runs the script in the
persistent REPL, and the session SHALL be shown that door as its script door. The mode is a setting and is not
answerable while an extension loads, so the extension SHALL read it where it is answered and put the door up there;
a reading that answers nothing waits for the next. Under on or only it SHALL register no REPL door, and pi's built-in
SHALL keep the session.

#### Scenario: A repl session is shown the door

- **WHEN** the session's settings name repl and the session's first run begins
- **THEN** one tool named codemode stands registered as the session's script door

#### Scenario: A mode that is not yet answered puts no door up

- **WHEN** the extension loads and the harness has not answered this session's mode
- **THEN** no door is put up on that reading, and the next reading decides

#### Scenario: An on or only session keeps the built-in door

- **WHEN** the session's settings name on or only
- **THEN** the extension registers no REPL door and pi's built-in codemode keeps the session

#### Scenario: The registration is read back from the host's registry

- **WHEN** the door is put up
- **THEN** the journal names how many names the host's registry holds and says whether it carries codemode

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

### Requirement: The cell's tool calls reach the host through the session's tool pipeline

A tool call a REPL cell makes SHALL run through the session's tool pipeline with the hooks the session's tools
carry, and SHALL be recorded on the call's result, so the journal and the event hooks name it as they name the
built-in door's nested calls.

#### Scenario: A cell reads a file through the host

- **WHEN** a cell calls the host's read tool
- **THEN** the call runs through the session's tool pipeline and the cell receives the file's text

#### Scenario: The cell's nested call is recorded

- **WHEN** a cell makes a tool call under the door
- **THEN** the call is recorded on the result and the session's event hooks name it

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

### Requirement: The door stands in the set the harness declares

Registering a tool is not declaring it. Under mode repl the extension SHALL put its own door into the set of tools
the harness declares to the model, because the built-in that takes this step under `only` stands disabled for a
repl session. It SHALL read that set back after the call and SHALL say in the journal whether the door stands in it,
for the harness reports success for a declared name it drops.

#### Scenario: A repl session's declared set carries the door

- **WHEN** a repl session begins with a declared set that names no script door
- **THEN** the extension's door stands in that set, read back after the call

#### Scenario: A harness that cannot change the declared set is answered in the journal

- **WHEN** the harness offers no call to change the declared set
- **THEN** the journal says the extension could not put its door in and that the session is left without a callable door

### Requirement: The model-side finding call stays withdrawn in the script-only mode

A session in the script-only mode MUST have the model-side tool-finding call taken out of the tools it is declared,
because every tool that call would load is already callable from a script. The withdrawal stands on the mode rule
alone; no reading is run to price the two routes, and the text a run is handed names the mode without a count.

#### Scenario: A script-only session is handed the withdrawal

- **WHEN** a session in the script-only mode is handed the text that names the tools it was not shown
- **THEN** the text says the finding call is withdrawn by the mode rule and names no reading and no count

#### Scenario: A run asks for the call to stay declared

- **WHEN** a run asks for the finding call to stay declared
- **THEN** the call stays in the declared set, and the machine's own journal names the switch that asked for it

### Requirement: The withdrawn-call sentence states the state without the session's tool counts

The run-start text MUST state which state it measured - the call declared and taken out, the call declared while the
harness answers no call to change the set, the call not declared at all, or the call kept by the measurement switch -
and MUST say, from the declared set of that session, whether it names the call. It SHALL NOT carry counts of the
tools the process reports and SHALL NOT start a reading of the session's own surface to answer.

#### Scenario: The sentence is composed after a change to the declared set

- **WHEN** the run-start text is composed after a change to the declared set
- **THEN** the sentence names which state was measured and whether the declared tools name the call, and carries no
  tool counts beside it

### Requirement: The script door carries the calls the machine's rules name

The one tool declaration a script-only session is given SHALL describe the tool it is, the call form a script writes
for it, and the calls the machine's standing rules name - filled from the live rules text where one stands, and from
the door's own composed description under repl, where no second copy of the shape exists. Where no standing text is
composed, the declaration carries the shape's summary and names no catalog.

#### Scenario: The door's description is filled from the standing rules

- **WHEN** the script door's description is composed for a session whose machine rules text names calls
- **THEN** the declaration names those calls and no tool the rules text does not name

#### Scenario: The extension stands without a rules text

- **WHEN** the door's description is composed on a machine that holds no standing rules text
- **THEN** the declaration carries the shape's summary, and no catalog and no invented call stands in it

### Requirement: A run that writes its call as text is answered inside the run

A session that writes its calls from a script - under `only` and under `repl` alike - SHALL be answered inside
the run when it writes harness call markup as text instead of making the call, whether the markup fills the answer or
sits inside an answer. The answer SHALL name the call and the form the script reaches it in, and SHALL name no form
for a name the session's script does not declare.

#### Scenario: A repl run writes a call as text

- **WHEN** a repl session's run writes a whole tool call as text and makes no call
- **THEN** the run is answered inside the run, naming the call and the form its script reaches it in

#### Scenario: Harness markup inside an answer is corrected

- **WHEN** a repl session's answer carries harness call markup inside prose and makes no call for it
- **THEN** the run is answered inside the run before the bridge can strip the markup

#### Scenario: An error result does not hide written markup

- **WHEN** a repl session's answer carries harness call markup and its tool result is an error
- **THEN** the run is answered inside the run

#### Scenario: The session's one standing declaration is not a hidden call

- **WHEN** a repl session writes a call of the one tool its script declares
- **THEN** no correction is made for it, the tool standing in the declared set

#### Scenario: A written name is read through either separator

- **WHEN** a written call names a tool through the dotted shape the doors teach or the underscored shape the bridge's
  protocol writes
- **THEN** both read as the same tool, and the answer names its form

### Requirement: A script call that never started is answered with the shape that broke

The extension SHALL answer a script call that never parsed with one line beside the parser's own text, naming the
shape that broke and the cheaper way to hand the same text over. The line is added at the result boundary and speaks
only where no work ran: a script that ran and faulted, a call that answered, and a parser message quoted inside a
living answer are left exactly as they arrived.

#### Scenario: A script that never parsed is answered with the shape and the cheaper form

- **WHEN** a script call comes back carrying the wrapper's own failure prefix and a parser's complaint
- **THEN** the answer carries the parser's text and one line added by the extension naming the shape that broke the
  script and the way to hand the text over that cannot break it
- **AND** the journal names the call it advised

#### Scenario: A script that ran, faulted, or answered is left alone

- **WHEN** a script call comes back having run - a runtime fault, a refused argument, or an answer - or a parser
  message travels inside an answer that ran
- **THEN** the answer is passed as it arrived, with no line added

### Requirement: A call refused for its argument shape is answered with the accepted shape

The extension SHALL answer a script call whose answer carries a tool call the machine refused for its arguments with
one line naming that tool's accepted argument names and its declared action words, read from the process's own
declaration. The line SHALL speak only where no tool work ran, and SHALL NOT restate what the answer already says.

#### Scenario: A call names an action the tool does not accept

- **WHEN** a script's answer carries a refusal naming the action words the tool accepts for the call the script wrote
- **THEN** the answer carries one added line naming that tool's accepted argument names and action words, and the run
  needs no second call to learn them

#### Scenario: A refusal quoted inside an answer that did work

- **WHEN** the answer belongs to a script that ran and faulted, or quotes a refusal inside a living answer
- **THEN** no line is added and the answer stands as it arrived

### Requirement: A tool name the process does not report is answered with the finding result

The extension SHALL answer a script call whose answer carries a tool name the process does not report with the
finding answer's own result for that name - up to three fitting tools with their arguments and descriptions, or the
plain statement that no tool fits and the work goes to `bash`. It SHALL NOT name a tool the finding answer did not
name; where the process reports no finding tool, no result is composed and the answer stands as it arrived.

#### Scenario: A script reaches for a name that is not there

- **WHEN** a script's answer carries the text of a tool name the process does not report
- **THEN** the answer carries beside it the finding result for that name, naming up to three tools with their
  arguments and their descriptions or naming `bash`

#### Scenario: Nothing fits the name the run wrote

- **WHEN** the name the run wrote matches no tool the process reports
- **THEN** the added text says no tool fits and names `bash`, and guesses no near name

#### Scenario: The process reports no finding tool

- **WHEN** a script's answer carries a tool name the process does not report and the process reports no finding tool
- **THEN** no finding result is composed, and the answer stands as it arrived

### Requirement: The REPL carries a persistent package directory

A repl session's door SHALL run its REPL with one persistent env directory under the agent home, and a package
installed into that directory SHALL stand across the REPL's resets and across sessions, importing bare from the cell.

#### Scenario: The default deps name the directory

- **WHEN** the default deps are read for a repl session
- **THEN** the env directory provider answers one directory under the agent home

#### Scenario: A package installed under the directory outlives the REPL

- **WHEN** a cell installs a package under the env directory, the REPL resets, and a fresh REPL imports the package
- **THEN** the import resolves from the env directory and the cell receives the package's own export

### Requirement: The door answers a second call by waiting for the first

A call that arrives at a repl session's door while the session's REPL runs another cell SHALL join the session's
queue and SHALL run in the same REPL when the active cell settles, seeing the state that cell left. The door SHALL
NOT answer a waiting call with a refusal, and each call's timeout SHALL bound its own execution and not the wait
before it.

#### Scenario: Two calls of one turn

- **WHEN** a session sends a second codemode call while the first still runs
- **THEN** the second waits, runs in the same REPL after the first, sees the state the first left, and neither
  answer carries a busy refusal

#### Scenario: The runtime closes while a call waits

- **WHEN** the runtime is closed while a call stands queued
- **THEN** the waiting call answers the closed-runtime error

### Requirement: The door honours the cell's options line

The door reads a repl cell's first line: a `// @options:` marker's `timeout_ms` SHALL reach the runtime as that
call's timeout. The door carries the one field it honours and SHALL refuse a marker it cannot honour - naming
another door's field, carrying malformed JSON, or carrying a timeout outside a positive integer up to the runtime's
bound - with a refusal naming the marker's shape, and no cell runs.

#### Scenario: A cell names its wait

- **WHEN** a repl cell's first line carries `// @options: {"timeout_ms": 86400000}`
- **THEN** the runtime arms that call's timeout at 86400000 ms and the cell runs under it

#### Scenario: A marker names a field of another door

- **WHEN** a cell's marker carries `max_output_tokens`
- **THEN** the call answers the refusal naming the one field the door carries, and no cell runs

#### Scenario: A malformed marker

- **WHEN** a cell's first line carries a `// @options:` line whose JSON is malformed
- **THEN** the call answers the refusal naming the marker's shape, and no cell runs

### Requirement: The stateful tools are the foundation the runtimes stand on

The extension SHALL carry stateful tools - bash, python, js - each a persistent, configurable execution environment
created with configuration (cwd, parameters) and usable across calls. They SHALL share one persistent-environment
core: spawn and keep a child, a FIFO queue, the per-cell timeout, a memory watch that resets on the bound, and
output framing. The codemode runtimes SHALL be initialised lazily from the same code and the same procedures.

#### Scenario: A stateful tool stands across calls

- **WHEN** a stateful tool is configured with a cwd and used across calls
- **THEN** each call runs in the same persistent environment and sees the state the previous call left

#### Scenario: A runtime is initialised lazily from the stateful tool's code

- **WHEN** the first cell of a runtime arrives
- **THEN** the door lazily initialises that runtime's stateful tool and runs the cell in it, using the same code and
  procedures

### Requirement: The door carries an optional runtime argument

The codemode door's execute takes an optional `runtime` field naming the language the cell speaks: `js` by
default, `python`, `bash`. The door SHALL dispatch the cell to a persistent child of that runtime. An unknown
runtime SHALL answer a refusal naming the allowed values.

#### Scenario: A python cell runs in a python child

- **WHEN** a cell is sent with `runtime: "python"`
- **THEN** the door lazily initialises the python stateful environment and the cell's source is execed in its
  persistent namespace, and the answer comes back in the door's shape

#### Scenario: A bash cell runs in a bash child

- **WHEN** a cell is sent with `runtime: "bash"`
- **THEN** the door lazily initialises the bash stateful environment and the cell's source runs as a command in the
  persistent shell, and the answer comes back in the door's shape

#### Scenario: An unknown runtime is refused

- **WHEN** a cell is sent with a runtime the door does not carry
- **THEN** the door answers a refusal naming `js`, `python`, `bash` and runs no cell

#### Scenario: An unavailable runtime is refused by name

- **WHEN** a cell names a runtime whose interpreter or shell is not on the machine's PATH
- **THEN** the door answers a refusal naming the missing runtime and runs no cell

### Requirement: Each runtime is a persistent child with its own state

The door SHALL hold at most one persistent child per runtime per session. A cell's state SHALL stand in that
runtime's child across calls. Calls to the same runtime SHALL chain FIFO; calls to different runtimes SHALL run in
parallel.

#### Scenario: A python variable stands across cells

- **WHEN** a python cell declares a variable and a later python cell reads it
- **THEN** the later cell reads the variable the earlier cell left

### Requirement: Non-JS runtimes carry no tool bridge

A python or bash cell SHALL NOT carry the tool bridge, the discovery globals, or the images. The js runtime SHALL
stand as it stands: bridge, discovery, images, the `@options` marker.

#### Scenario: A python cell reaching for tools finds nothing

- **WHEN** a python cell references the tool bridge
- **THEN** the cell errors naturally - the global is not there

#### Scenario: The js runtime keeps its bridge

- **WHEN** a JS cell calls a host tool through the bridge
- **THEN** the call answers as it answers today

### Requirement: The python runtime carries a persistent venv

The python environment SHALL run under a virtual environment created on first use, under the env directory, the
symmetrical stand of the node `$REPL_ENV` directory. A package installed with pip under it SHALL stand across
resets and sessions and import bare.

#### Scenario: A python package stands across sessions

- **WHEN** a python cell installs a package with pip and a later session's python cell imports it
- **THEN** the import answers bare, from the persistent venv

### Requirement: The limits and the marker are shared

The memory bound, the per-cell timeout, the `@options` marker and its refusal shapes SHALL stand across every
runtime.

#### Scenario: The marker's timeout cuts a python cell

- **WHEN** a python cell carries a `@options` marker with a `timeout_ms` and the cell overruns it
- **THEN** the cell is cut at the named bound and the cut names the bound and the preserved state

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

### Requirement: The session's text teaches the cell to hold its own processes

The text a repl session is greeted with SHALL teach that a process the cell spawns - a shell, an interpreter, a
worker - stands in a variable the REPL keeps between calls, SHALL say a reset clears the held processes with its
notice, and SHALL name the wiring a held process needs as one pattern. The built-in door's variant carries no such
teaching: a built-in codemode script runs stateless per call in the sandbox.

#### Scenario: A repl session reads the teaching

- **WHEN** the session's text is composed for a repl session
- **THEN** it names the held-process capacity, the reset's clearing of it, and the wiring pattern

#### Scenario: A built-in session is taught nothing of it

- **WHEN** the session's text is composed for an on or only session
- **THEN** it carries no sentence teaching the held-process capacity

### Requirement: The session's text names the persistent package directory

The text a repl session is greeted with SHALL name the env directory in one sentence, and that a package installed
under it stands across resets and sessions. The built-in door's variant SHALL carry no such sentence.

#### Scenario: A repl session reads the teaching

- **WHEN** the session's text is composed for a repl session
- **THEN** it names the env directory and that packages installed under it stand across resets and sessions

#### Scenario: A built-in session is taught nothing of it

- **WHEN** the session's text is composed for an on or only session
- **THEN** it carries no sentence naming the env directory

### Requirement: The session's text names the queueing of calls

The text a repl session is greeted with SHALL name that the calls of one turn run one after the other in the same
REPL. The built-in door's variant SHALL carry no such sentence.

#### Scenario: A repl session reads the teaching

- **WHEN** the session's text is composed for a repl session
- **THEN** it names that the calls of one turn run one after the other in the same REPL

#### Scenario: A built-in session is taught nothing of it

- **WHEN** the session's text is composed for an on or only session
- **THEN** it carries no sentence naming the queueing

### Requirement: The session's text teaches the cell's options line

The text a repl session is greeted with SHALL teach the `// @options:` marker beside the bound it names. The
built-in variant stays as it stands.

#### Scenario: A repl session reads the marker teaching

- **WHEN** the session's text is composed for a repl session
- **THEN** it teaches the marker beside the bound it names, and the built-in variant stays as it stands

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

### Requirement: The script door stands without the workbench

A session running with pi-stategate installed and the workbench not installed SHALL be handed the door under repl,
its teaching in the session's text, and its advices on the script calls; nothing the door does SHALL wait on a tool
or a reading of the workbench.

#### Scenario: A repl session runs with the extension alone

- **WHEN** a session under mode repl runs on a machine where the workbench is not installed
- **THEN** the door is registered, a cell runs through it, and the session's text carries the door's teaching

### Requirement: The workbench stands without the script door

With the workbench installed and pi-stategate not, the workbench SHALL register no door, hide no declaration of the
session, and send no mode notice; the session's tool surface stands as the harness itself declares it, and the
workbench's own tools, rules and planning pipeline keep working.

#### Scenario: The workbench alone registers no door

- **WHEN** the workbench loads on a machine where pi-stategate is not installed
- **THEN** no tool named codemode is registered by the workbench and no declaration leaves the request because of it

#### Scenario: The workbench's own surface keeps working

- **WHEN** a session runs with the workbench alone and asks one of its own tools
- **THEN** the call runs and answers as it answers today

### Requirement: The published package carries the files the entry loads

The package npm publishes SHALL carry every file the import closure of its entry reaches - the entry's siblings and
the whole runtime under units/stategate/repl/, the child process the runtime spawns sitting beside the module that
spawns it - so a package installed from the registry loads and registers the door without the checkout. The
installer's shipped set and the entry's import closure read as the same set.

#### Scenario: The tarball carries the entry's closure

- **WHEN** the package is read by npm pack's file list
- **THEN** every file the entry's import closure reaches stands in that list, and no file of the closure is named
  by the files field alone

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

### Requirement: The repl door's prompt guidelines name the direct declarations
Under mode repl the codemode door's prompt guidelines SHALL name codemode and container beside it, SHALL state that container is called directly, and SHALL state that the session's other tools are reached from inside a cell. They SHALL NOT state that codemode is the only declared tool.

#### Scenario: The session declares the door and the container
- **WHEN** the session's settings name repl and the loadout keeps codemode and container declared
- **THEN** the codemode door's prompt guidelines name both declarations and the direct container route

#### Scenario: The container route is not taught as a nested call
- **WHEN** the codemode door's prompt guidelines are composed under repl
- **THEN** they do not present a nested call for container and instead name the direct container tool
