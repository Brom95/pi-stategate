// Row 1.4 of stategate-carries-the-script-door: the carrier hides every declaration but the door under repl, and
// the door's own declaration carries the description composed from this machine's text. The carrier module is a
// copy in this package; these tests hold what it does for a repl session stategate hands.
import test from "node:test";
import assert from "node:assert/strict";
import { makeDeps, default as activate, KEEP_DECLARED } from "./index.ts";
import { declarationCarrierTool } from "./declaration-carrier.js";

// The carrier's own hook, driven directly: it hides every declared name but the door, logs the decision once, and
// answers a call to it with the standing sentence about the script door.
test("the carrier's hook takes every other declaration out of the request and rewrites nothing", () => {
	const logs = [];
	const deps = { log: (line) => logs.push(String(line)) };
	const carrier = declarationCarrierTool(deps);
	assert.equal(carrier.exposure, "model-only", "the carrier is not registered as a tool the model may not call: " + carrier.exposure);
	const loadout = {
		declared: [{ name: "codemode" }, { name: "read" }, { name: "bash" }, { name: "edit" }, { name: "write" }, { name: "prompt_surface" }, { name: "tool_search" }],
		callable: [{ name: "read" }, { name: "bash" }],
		registered: [{ name: "codemode" }, { name: "read" }],
	};
	const answer = carrier.prepareLoadout(loadout);
	assert.deepEqual(Object.keys(answer), ["hiddenDeclarations"], "the carrier answers with something besides the declarations it hides: " + Object.keys(answer).join(", "));
	assert.deepEqual(answer.hiddenDeclarations, ["read", "bash", "edit", "write", "prompt_surface", "tool_search"], "the carrier leaves a declaration standing where our text should stand: " + answer.hiddenDeclarations.join(", "));
	assert(!answer.hiddenDeclarations.includes(KEEP_DECLARED), "the carrier hid " + KEEP_DECLARED + ", and a run without the script door can call nothing");
	carrier.prepareLoadout(loadout);
	assert.equal(logs.length, 1, "the same decision was logged " + logs.length + " times: " + logs.join(" | "));
	assert(logs[0].includes("declaration(s) leave the request"), "the carrier hid declarations and said nothing: " + logs.join(" | "));
});

// The door stategate registers carries the teaching text, and the carrier hands that same text to the request as
// the door's description - the model is shown the door's own declaration, not a summary of it.
test("the request is handed the door's composed teaching text, not a summary of it", () => {
	const registered = [];
	const pi = {
		registerTool: (tool) => { registered.push(tool); },
		on: () => undefined,
		getSettings: () => ({ codemode: { mode: "repl" } }),
		getAllTools: () => registered,
		getActiveTools: () => registered.map((tool) => tool.name),
		setActiveTools: () => undefined,
	};
	activate(pi, makeDeps({ log: () => {} }));
	const carrier = registered.find((tool) => tool.name === "prompt_surface");
	assert.ok(carrier, "stategate registered no carrier of the loadout decision under repl");
	const door = registered.find((tool) => tool.name === "codemode");
	assert.ok(door, "no codemode door stands registered under repl");
	const decision = carrier.prepareLoadout({ declared: registered.map((tool) => ({ name: tool.name })) });
	const handed = String((decision.descriptions && decision.descriptions[KEEP_DECLARED]) || "");
	const flat = (text) => String(text).replace(/\s+/g, " ");
	assert.equal(flat(handed), flat(String(door.description || "")), "the request is handed a different text than the door carries");
	assert.ok(handed.includes("512 MiB") && handed.includes("300 s"), "the handed text dropped the bounds the door names");
	assert.ok(flat(handed).includes("not tool calls of the session"), "the handed text does not separate a cell's call from a session's");
	assert.deepEqual(decision.hiddenDeclarations.filter((n) => n === "codemode"), [], "the carrier hid the door");
	if (typeof door.close === "function") door.close();
});

// Under on or only stategate puts up no door and no carrier: the workbench's built-in keeps those sessions.
test("under on and only stategate registers no door and no carrier", () => {
	for (const mode of ["on", "only"]) {
		const registered = [];
		const pi = {
			registerTool: (tool) => { registered.push(tool); },
			on: () => undefined,
			getSettings: () => ({ codemode: { mode } }),
			getAllTools: () => registered,
			getActiveTools: () => ["codemode"],
			setActiveTools: () => undefined,
		};
		activate(pi, makeDeps({ log: () => {} }));
		const names = registered.map((tool) => tool.name);
		assert(!names.includes("codemode"), "stategate registered a door under " + mode + ", beside the workbench's: " + JSON.stringify(names));
		assert(!names.includes("prompt_surface"), "stategate registered a carrier under " + mode + ", beside the workbench's: " + JSON.stringify(names));
	}
});
