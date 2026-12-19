// Row 4.1 of the-repl-door-is-wired-and-the-run-reaches-it: the door's description is composed from the standing
// text's repl variant and names the call shape, the memory bound and the timeout. The guarded write mechanism came
// out with the-repl-guard-comes-out (the reader's ruling of 2026-12-19), and the description names no guarded
// surface.
//
// Red first: the door carried a static description that named a memory bound and a timeout but neither their
// values (512 MiB, 300 s), so reading the bound out of the description failed while the description was unwired.
// Green: the description is the standing text's repl variant, which names each of them.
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

test("the door's description is the standing text's repl variant and names the bound, the timeout and the call shape", () => {
	const f = hostFixture("repl");
	activate(f.pi, makeDeps({ log: () => {} }));
	const door = f.registered.find((tool) => tool.name === "codemode");
	assert.ok(door, "no codemode door stands registered under repl");
	const description = String(door.description || "");
	const head = JSON.stringify(description.slice(0, 160));
	assert.ok(description.includes("512 MiB"), "the door's description does not name the memory bound: " + head);
	assert.ok(description.includes("300 s"), "the door's description does not name the timeout: " + head);
	assert.ok(!/guard/i.test(description), "the door's description names a guarded surface that came out with the-repl-guard-comes-out: " + head);
	assert.ok(description.includes("persistent REPL"), "the door's description does not name the call shape: " + head);
	// Row 2.1 of the-repl-door-carries-a-persistent-env-directory: the repl variant names the persistent package
	// directory the child exports as $REPL_ENV.
	assert.ok(description.includes("$REPL_ENV"), "the door's description does not name the env directory: " + head);
	// Row 2.1 of the-repl-door-queues-a-second-call: the repl variant names the queueing - the calls of one turn
	// run one after the other in the same REPL.
	assert.ok(description.includes("run one after the other in the same REPL"), "the door's description does not name the queueing: " + head);
	// Row 2.1 of the-codemode-door-honours-the-options-line: the repl variant teaches the first-line marker - the
	// way to name the call's own timeout.
	assert.ok(description.includes("// @options:"), "the door's description does not teach the options marker: " + head);
	assert.ok(description.includes("timeout_ms"), "the door's description does not name the marker's field: " + head);
	if (typeof door.close === "function") door.close();
});
