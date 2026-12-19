// units/stategate/index.ts - the entry of the pi-stategate extension: the machine's script door.
//
// The door, its persistent REPL runtimes, the declaration carrier, the run-start mode notice and the
// script-call advices move here from the workbench (change stategate-carries-the-script-door, rows 1.2-1.7).
// Until they land this entry registers nothing: a session on this machine keeps whatever door the harness
// itself provides, and the workbench's standing machine is untouched by this package's presence.
export default function activate(_pi: unknown): void {
	// Row 1.3 of stategate-carries-the-script-door puts the codemode door up here.
}
