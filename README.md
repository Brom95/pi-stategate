# pi-stategate

[![npm version](https://img.shields.io/npm/v/@brom95/pi-stategate.svg)](https://www.npmjs.com/package/@brom95/pi-stategate)
[![license: MIT](https://img.shields.io/badge/license-MIT-green.svg)](https://www.npmjs.com/package/@brom95/pi-stategate)

The machine's script door as its own pi extension. It provides the `codemode` tool for repl sessions, persistent
js, python and bash runtimes, and named per-project containers through the `container` tool. It also carries the
loadout declarations, the run-start mode notice, the script-call guidance and the teaching the session receives.

It stands with `pi-workbench` or alone. The workbench keeps the standing machine - rules, skills, the planning
pipeline and the journal - while this package keeps everything about running a script.

## Features

- **Persistent script execution.** A `codemode` cell keeps its variables, imports and processes between calls.
  The js runtime carries the tool bridge; python and bash cells carry no bridge. Calls in one runtime run in FIFO
  order, with a per-cell timeout and a memory-bound reset.
- **Named project containers.** The `container` tool opens, lists and closes persistent containers at a directory
  the run names. The `codemode` `runtime` field accepts a container name beside `js`, `python` and `bash`, so a
  project's commands can run in its own directory without a `cd`.
- **One clear call route.** Under repl, `codemode` and `container` are direct declarations. Every other session
  tool is reached from inside a cell. The door's description and prompt guidelines name both routes and teach
  shell work to the bash runtime or to the project's container.

Moved out of `@brom95/pi-workbench` by the OpenSpec change `stategate-carries-the-script-door`; the requirements
live in `openspec/specs/stategate-script-door/`.

## Installation

From npm:

```bash
pi install npm:@brom95/pi-stategate
```

Or from a clone with the full installer:

```bash
git clone git@github.com:Brom95/pi-stategate.git
cd pi-stategate
./install-extension.sh
```

The installer copies the package to `<agent home>/packages/pi-stategate`, declares it to the harness and keeps the
codemode settings in step. It writes no rule lines. Use `./install-extension.sh --check` to report installed,
differs, missing, declared or not declared without writing; `--force` replaces an edited installed copy.

## Settings

| Setting | Values | Default and behavior |
| --- | --- | --- |
| `codemode.mode` | `on`, `only`, `repl` | `repl` when the setting is missing or invalid. Stategate registers its door under `repl`. |
| `codemode.inlineBudget` | integer | `0`, which keeps the built-in door description to namespaces. |
| `extensions` | `-builtin:codemode` entry | Added while the mode is `repl` and removed when it leaves, disabling only the built-in door. |

The installer leaves `defaultTools` and every other setting to the workbench or the reader.

## Requirements

- A build of pi that loads package-declared extensions.
- Node.js for the js runtime and the installer's settings script.
- Python 3 and Bash for their respective runtimes.
- Bun for the test suite.

## Development

```bash
bun test --timeout 30000 --path-ignore-patterns 'scratch/**'
bun run typecheck
```

The versions and release notes stand in [CHANGELOG.md](CHANGELOG.md).
