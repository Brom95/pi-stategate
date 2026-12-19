# stategate-script-door - delta

## ADDED Requirements

### Requirement: The published package carries the files the entry loads

The package npm publishes SHALL carry every file the import closure of its entry reaches - the entry's siblings and
the whole runtime under units/stategate/repl/, the child process the runtime spawns sitting beside the module that
spawns it - so a package installed from the registry loads and registers the door without the checkout. The
installer's shipped set and the entry's import closure read as the same set.

#### Scenario: The tarball carries the entry's closure

- **WHEN** the package is read by npm pack's file list
- **THEN** every file the entry's import closure reaches stands in that list, and no file of the closure is named
  by the files field alone
