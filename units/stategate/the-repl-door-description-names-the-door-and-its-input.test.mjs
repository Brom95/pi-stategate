// The repl door's description names the door and its input before it describes the cell's interior.
//
// Row 1.3 of stategate-carries-the-script-door: the door stategate hands a repl session carries the teaching text
// as its description. The built-in variant and the carrier's loadout reading are the workbench's and a later row's;
// this file holds what the door itself must say.
import test from "node:test";
import assert from "node:assert/strict";
import { makeDeps, default as activate } from "./index.ts";
import { callShapePartOf } from "./teaching.js";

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

function doorOf(mode) {
	const f = hostFixture(mode);
	activate(f.pi, makeDeps({ log: () => {} }));
	const door = f.registered.find((tool) => tool.name === "codemode");
	if (typeof door?.close === "function") door.close();
	return door;
}

const flat = (text) => String(text).replace(/\s+/g, " ");

test("the repl door's description names the tool and the parameter its source arrives in", () => {
	const door = doorOf("repl");
	assert.ok(door, "no codemode door stands registered under repl");
	const description = String(door.description || "");
	assert.ok(description.includes("codemode"), "the door's description does not name the tool it answers under");
	assert.ok(
		/code`/.test(description) && /parameter/.test(description),
		"the door's description does not name the parameter its source arrives in: " + description.slice(0, 200),
	);
	assert.ok(
		/raw JavaScript source/.test(description),
		"the door's description does not say what the source is: " + description.slice(0, 200),
	);
});

test("the door is named before the cell's interior is described", () => {
	const door = doorOf("repl");
	const description = String(door.description || "");
	const namedAt = description.search(/codemode/);
	const interiorAt = description.search(/persistent REPL/);
	assert.ok(namedAt >= 0, "the description names no tool");
	assert.ok(interiorAt >= 0, "the description describes no cell");
	assert.ok(
		namedAt < interiorAt,
		`the description describes the cell before it names the door: the tool is named at ${namedAt} and the cell at ${interiorAt}`,
	);
});

test("the description says a call written inside the cell is not a call of the session", () => {
	const description = flat(callShapePartOf());
	assert.ok(
		description.includes("not tool calls of the session"),
		"the call shape does not separate a call inside the cell from a call of the session: " + description.slice(0, 300),
	);
});

// Row 6.2 of the-door-holds-a-named-container-per-project: the door schema's runtime description names the
	// containers a cell can run in, and the schema does not confine the field to the three built-in names - a
	// container name has to be able to reach the door.
	test("the runtime parameter's description names the containers a cell can run in", () => {
		const door = doorOf("repl");
		assert.ok(door, "no codemode door stands registered under repl");
		const runtimeProp = door.parameters?.properties?.runtime;
		assert.ok(runtimeProp, "the door carries no runtime parameter");
		const description = String(runtimeProp.description || "");
		assert.ok(/container/i.test(description), "the runtime description does not name the containers a cell can run in: " + description);
		const closedToBuiltins = Array.isArray(runtimeProp.enum) && runtimeProp.enum.length === 3 && ["js", "python", "bash"].every((v) => runtimeProp.enum.includes(v));
		assert.ok(!closedToBuiltins, "the schema confines runtime to the three built-ins, so a container name can never reach the door");
	});

	test("the description does not borrow the built-in's function-body opening", () => {
	const description = callShapePartOf();
	assert.ok(
		!/the raw body/.test(description),
		"the door's text borrows the built-in's function-body phrase while a cell is not a function body",
	);
	assert.ok(
		/not wrapped in a function/.test(description),
		"the door's text does not say the cell is not wrapped in a function: " + description.slice(0, 300),
	);
	assert.ok(
		/`return` is a syntax error/.test(description),
		"the door's text does not name what a top-level return costs: " + description.slice(0, 300),
	);
});

// Row 1.1 of the-repl-door-description-invites-the-run: red first. The door's description must invite the run to
// stateful work through the door's runtimes and named containers, and it must keep naming the door, the code
// parameter, the raw JavaScript source, the memory bound and the per-cell timeout.
test("the door's description invites the run to stateful work and keeps the shape sentences", () => {
	const description = flat(callShapePartOf());
	assert.ok(description.includes("Why use this door"), "the description carries no inviting section: " + description.slice(0, 300));
	assert.ok(description.includes("stateful work"), "the description does not name stateful work: " + description.slice(0, 300));
	assert.ok(description.includes("raw JavaScript source"), "the description lost what the source is");
	assert.ok(description.includes("512 MiB"), "the description lost the memory bound");
	assert.ok(description.includes("300 s"), "the description lost the per-cell timeout");
});
