# Changelog

## [0.1.0] - 2026-12-19

The machine's script door stands as its own package, moved out of `@brom95/pi-workbench` by the OpenSpec change
`stategate-carries-the-script-door`.

- The `codemode` script door and its persistent repl runtimes (js, python, bash) moved from `@brom95/pi-workbench`
  to this package: the workbench keeps the standing machine - rules, skills, the planning pipeline, the journal -
  and this package keeps everything about running a script. It stands with the workbench and it stands without it.
- The codemode settings - `codemode.mode` and `codemode.inlineBudget` - are owned by this package: its installer
  ships the door's files and keeps the settings in step with the door, and the workbench's installer writes neither.
