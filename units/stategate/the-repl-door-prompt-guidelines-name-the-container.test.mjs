// The repl door's prompt guidelines name both direct declarations and the direct container route.
import test from "node:test";
import assert from "node:assert/strict";
import { makeDeps, default as activate } from "./index.ts";

test("the repl door's prompt guidelines name codemode and the direct container route", () => {
	const registered = [];
	const pi = {
		registerTool: (tool) => { registered.push(tool); },
		on: () => undefined,
		getSettings: () => ({ codemode: { mode: "repl" } }),
		getAllTools: () => registered,
		getActiveTools: () => ["codemode", "container"],
		setActiveTools: () => undefined,
	};
	activate(pi, makeDeps({ log: () => {} }));
	const door = registered.find((tool) => tool.name === "codemode");
	assert.ok(door, "no codemode door stands registered under repl");
	const guidelines = (door.promptGuidelines || []).join("\n");
	const expected = "This session declares two tools: `codemode` and `container`. `container` is called as a tool of the session itself; every other tool of the session is reached from inside a cell of the door";
	assert.ok(
		guidelines.includes(expected),
		"the guidelines do not name the two declarations and the direct container route; they still say: " + guidelines.slice(0, 300),
	);
	assert.ok(!guidelines.includes("await tools.container("), "the guidelines offer a nested call for container");
});
