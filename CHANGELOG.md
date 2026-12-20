# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.1] - 2026-12-20

### Added

- **Named persistent containers stand beside the language runtimes.** The `container` tool opens, lists and closes
  containers at a directory the run names. The `codemode` `runtime` field accepts a container name, and a
  container keeps its state, FIFO queue, timeout and memory-bound reset while its directory stays pinned to the
  directory it was opened at.

### Changed

- **The door teaches the right runtime and names both direct declarations.** Shell work routes to the bash runtime;
  a project's shell work routes to its container. The description invites stateful work, and the repl prompt
  guidelines name `codemode` and `container` without claiming that the door is the only declared tool.

### Fixed

- **The published package carries its full import closure.** The `files` field ships `units/stategate`, so an npm
  install contains the entry's siblings and the whole repl runtime instead of failing to load.
- **A cell in the reset window gets a fresh child.** Once a kill is requested, the next cell spawns a fresh python,
  bash or js child; exit and error events from the dying child can no longer settle a cell that belongs to a newer
  child.

## [0.1.0] - 2026-12-19

The machine's script door stands as its own package, moved out of `@brom95/pi-workbench` by the OpenSpec change
`stategate-carries-the-script-door`.

- The `codemode` script door and its persistent repl runtimes (js, python, bash) moved from `@brom95/pi-workbench`
  to this package: the workbench keeps the standing machine - rules, skills, the planning pipeline, the journal -
  and this package keeps everything about running a script. It stands with the workbench and it stands without it.
- The codemode settings - `codemode.mode` and `codemode.inlineBudget` - are owned by this package: its installer
  ships the door's files and keeps the settings in step with the door, and the workbench's installer writes neither.

[0.2.1]: https://www.npmjs.com/package/@brom95/pi-stategate/v/0.2.1
[unreleased]: https://github.com/Brom95/pi-stategate/compare/v0.2.1...HEAD
