# the-package-ships-the-files-the-entry-loads

The package.json files field names only units/stategate/index.ts, and npm pack carries 3 files - the entry alone. The entry imports ten siblings (cell-options, teaching, declaration-carrier, discovery, unit-support-core and the whole repl/ tree, the child process the runtime spawns sitting beside it), so the published package would fail to load at install. The files field ships the whole unit, and a test holds the tarball's contents against the files the entry loads.
