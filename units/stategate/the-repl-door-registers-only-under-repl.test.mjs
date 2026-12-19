// Row 1.1 of the-repl-door-is-wired-and-the-run-reaches-it: the workbench registers the door it hands a repl
// session - one tool named codemode that runs the vendored REPL - and registers no door under on or only, where
// pi's built-in codemode keeps the session.
//
// Red first: the workbench registered no codemode tool, so under repl the built-in stands disabled (the installer's
// -builtin:codemode extensions entry) and no workbench door stood in its place - the session was handed no script
// door at all. This test fails while no registration exists.
import test from "node:test";
import assert from "node:assert/strict";
import { makeDeps, default as activate } from "./index.ts";

function hostFixture(mode) {
	const registered = [];
	const pi = {
		registerTool: (tool) => { registered.push(tool); },
		on: () => undefined,
		getSettings: () => (mode === null ? undefined : { codemode: { mode } }),
		getAllTools: () => registered,
		getActiveTools: () => ["codemode", "tool_search"],
		setActiveTools: () => undefined,
	};
	return { pi, registered };
}

function registeredNames(f) {
	return f.registered.map((tool) => tool.name);
}

test("the workbench registers the codemode door under repl and leaves it unregistered under on and only", () => {
	const repl = hostFixture("repl");
	activate(repl.pi, makeDeps({ log: () => {} }));
	const replNames = registeredNames(repl);
	assert(
		replNames.includes("codemode"),
		"no codemode door stands registered under repl - the session is handed no script door; registered: " + JSON.stringify(replNames),
	);

	for (const mode of ["on", "only"]) {
		const f = hostFixture(mode);
		activate(f.pi, makeDeps({ log: () => {} }));
		const names = registeredNames(f);
		assert(
			!names.includes("codemode"),
			"a codemode door was registered under mode " + mode + ", beside pi's built-in: " + JSON.stringify(names),
		);
	}
});
