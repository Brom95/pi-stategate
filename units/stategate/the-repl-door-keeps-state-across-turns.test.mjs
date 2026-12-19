// Row 2.1 of the-repl-door-is-wired-and-the-run-reaches-it: the runtime spawns on the session's first call and
// keeps its state across the turns of a single session. The door holds the session's one runtime - spawned on the
// first call, reused by the turns after - so a value a turn defines is readable by a later turn.
//
// This measurement drives the door's lifecycle through the injectable runtime factory (deps.replRuntimeFactory) with
// a small vm-backed runtime that evaluates code for real and keeps its lexical state across calls. The vendored
// child-process runtime keeps state on its own - repl-core.test.mjs measures that live under node. What is measured
// here is the door's side of the line: that it spawns the session's runtime exactly once and holds it across turns.
//
// Red first: while the door spawned a fresh runtime for every call, the session kept no state - a value one call
// defined was not readable by the next, because the runtime that held it was gone.
import test from "node:test";
import assert from "node:assert/strict";
import { createContext, runInContext } from "node:vm";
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

// A small REPL runtime on a vm context: it evaluates code for real, keeps top-level lexical state across calls (the
// same context stands under every call), and records how often it was spawned so the measurement can tell a runtime
// spawned once from one spawned per call.
function makeVmRuntimeFactory(tally) {
	return () => {
		tally.spawns += 1;
		const output = [];
		const context = createContext({
			console: { log: (...args) => { output.push(args.map((a) => String(a)).join(" ")); } },
		});
		return {
			async execute(code) {
				tally.executes += 1;
				try {
					runInContext(code, context);
				} catch (err) {
					return { isError: true, content: [{ type: "text", text: String(err) }], details: { error: String(err) } };
				}
				const text = output.join("\n");
				output.length = 0;
				return { isError: false, content: [{ type: "text", text }] };
			},
			close() { tally.closes += 1; },
		};
	};
}

function textOf(result) {
	return ((result && result.content) || []).filter((b) => b && b.type === "text").map((b) => b.text).join("\n");
}

test("the door spawns the session's runtime on the first call and keeps its state across the session's turns", async () => {
	const tally = { spawns: 0, executes: 0, closes: 0 };
	const f = hostFixture("repl");
	activate(f.pi, makeDeps({ log: () => {}, replRuntimeFactory: makeVmRuntimeFactory(tally) }));
	const door = f.registered.find((tool) => tool.name === "codemode");
	assert.ok(door, "no codemode door stands registered under repl - there is no runtime for the door to hold");

	// The session's first turn defines a value; the turn after reads what that turn defined.
	const first = await door.execute("call-1", { code: "const secret = 6 * 7;" });
	const second = await door.execute("call-2", { code: "console.log(secret)" });

	assert.equal(tally.spawns, 1, "the door did not spawn the session's runtime exactly once - it spawned " + tally.spawns + " runtimes");
	assert.ok(!first.isError, "the session's first call errored: " + JSON.stringify(first.details ?? {}));
	assert.ok(!second.isError, "the session's later call errored - the runtime did not carry the session's state: " + JSON.stringify(second.details ?? {}));
	const answer = textOf(second);
	assert.ok(answer.includes("42"), "the later turn did not read the value the first turn defined - the runtime did not keep state across turns: " + JSON.stringify(answer));

	// Closing the door lets the session's runtime go.
	if (typeof door.close === "function") door.close();
	assert.equal(tally.closes, 1, "closing the door did not close the session's runtime");
});
