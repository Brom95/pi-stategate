# Changelog

## [Unreleased]

- The door's teaching routes shell work to the bash runtime: work that is shell itself - a project's commands, its
  test runs, the git and npm steps whose directory and environment stand between them - is written as a cell of the
  `bash` runtime and runs there directly, without a js wrapper; the js cell stays the home of work that reaches the
  host tools or computes in JavaScript. The routing sentence rides the door's description, the carrier's hand and the
  teaching block alike (OpenSpec change `the-teaching-routes-shell-work-to-the-bash-runtime`).
- The published package carries the files the entry loads: the `files` field named the entry alone and the tarball
  held 3 files while the entry imports ten siblings and the whole repl/ runtime - a package installed from the
  registry would fail to load. The field ships the whole unit, the set the installer ships, and a test holds the
  tarball's contents against the entry's import closure (OpenSpec change
  `the-package-ships-the-files-the-entry-loads`).

## [0.1.0] - 2026-12-19

The machine's script door stands as its own package, moved out of `@brom95/pi-workbench` by the OpenSpec change
`stategate-carries-the-script-door`.

- The `codemode` script door and its persistent repl runtimes (js, python, bash) moved from `@brom95/pi-workbench`
  to this package: the workbench keeps the standing machine - rules, skills, the planning pipeline, the journal -
  and this package keeps everything about running a script. It stands with the workbench and it stands without it.
- The codemode settings - `codemode.mode` and `codemode.inlineBudget` - are owned by this package: its installer
  ships the door's files and keeps the settings in step with the door, and the workbench's installer writes neither.
