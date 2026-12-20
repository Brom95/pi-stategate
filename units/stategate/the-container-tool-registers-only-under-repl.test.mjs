// Row 1.1 of the-door-holds-a-named-container-per-project: stategate registers the container tool beside the
// door under repl mode - the run opens named persistent containers through it - and registers it under no other
// mode, where the session carries no door and no containers stand.
//
// Red first: no container tool stands registered anywhere, so under repl the session is handed no way to open a
// container at a project's directory. This test fails while no registration exists.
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

function registeredTools(f) {
	return new Map(f.registered.map((tool) => [tool.name, tool]));
}

test("the container tool stands registered under repl and nowhere else", () => {
	const repl = hostFixture("repl");
	activate(repl.pi, makeDeps({ log: () => {} }));
	const replTools = registeredTools(repl);
	const container = replTools.get("container");
	assert(
		container,
		"no container tool stands registered under repl - the session has no way to open a container at a project's directory; registered: " + JSON.stringify([...replTools.keys()]),
	);
	const actions = container.parameters?.properties?.action?.enum;
	assert.deepEqual(
		actions,
		["open", "list", "close"],
		"the container tool does not declare the open, list and close actions it stands for: " + JSON.stringify(actions),
	);

	for (const mode of ["on", "only"]) {
		const f = hostFixture(mode);
		activate(f.pi, makeDeps({ log: () => {} }));
		const names = [...registeredTools(f).keys()];
		assert(
			!names.includes("container"),
			"a container tool was registered under mode " + mode + ", where no door stands: " + JSON.stringify(names),
		);
	}
});
