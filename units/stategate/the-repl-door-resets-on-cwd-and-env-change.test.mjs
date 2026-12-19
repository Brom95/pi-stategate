// Row 2.2 of the-repl-door-is-wired-and-the-run-reaches-it: the session's runtime resets with a notice naming
// the reason when the working directory changes or the environment configuration changes, and the reset clears
// the REPL's state. The memory bound and the per-call timeout are the runtime's own - its watch answers a reset
// reason when the bound is passed, and every call is bounded by the per-cell timeout.
//
// This measurement drives the door through the injectable runtime factory (deps.replRuntimeFactory) with a small
// vm-backed runtime, and moves the session's cwd (deps.cwd) or its active env dir (deps.replEnvDir) between calls
// to read the door's reset.
//
// Red first: while the door held one runtime for the whole session and read neither the call's cwd nor the
// environment, a move reset nothing - a value defined before the move stayed readable after it, and no notice
// named a reason.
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

// A small REPL runtime on a vm context: it evaluates code for real and keeps its lexical state across the calls
// of one runtime. Every spawn stands a fresh context, so a reset shows as cleared state.
function makeVmRuntimeFactory(tally) {
	return () => {
		tally.spawns += 1;
		const output = [];
		const context = createContext({
			console: { log: (...args) => { output.push(args.map((a) => String(a)).join(" ")); } },
		});
		return {
			async execute(code) {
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

test("a change of the working directory resets the REPL and the notice names the reason", async () => {
	const tally = { spawns: 0, closes: 0 };
	let cwd = "/session/first";
	const f = hostFixture("repl");
	activate(f.pi, makeDeps({ log: () => {}, cwd: () => cwd, replRuntimeFactory: makeVmRuntimeFactory(tally) }));
	const door = f.registered.find((tool) => tool.name === "codemode");
	assert.ok(door, "no codemode door stands registered under repl");

	const first = await door.execute("call-1", { code: "const secret = 6 * 7;" });
	assert.ok(!first.isError, "the session's first call errored: " + JSON.stringify(first.details ?? {}));
	assert.equal(tally.spawns, 1, "the session's first call did not spawn the runtime");

	cwd = "/session/moved"; // the session moves to a new working directory between its turns.
	const second = await door.execute("call-2", { code: "console.log(typeof secret === 'undefined' ? 'GONE' : secret)" });

	assert.equal(tally.spawns, 2, "the cwd change did not reset the REPL - the running runtime stood (spawns=" + tally.spawns + ")");
	const answer = textOf(second);
	assert.ok(answer.includes("working directory changed"), "the reset notice does not name the reason: " + JSON.stringify(answer));
	assert.ok(answer.includes("GONE"), "the reset left the REPL's state standing - the old value was still readable: " + JSON.stringify(answer));
	if (typeof door.close === "function") door.close();
});

test("a change of the environment configuration resets the REPL and the notice names the reason", async () => {
	const tally = { spawns: 0, closes: 0 };
	let envDir;
	const f = hostFixture("repl");
	activate(f.pi, makeDeps({ log: () => {}, replRuntimeFactory: makeVmRuntimeFactory(tally), replEnvDir: () => envDir }));
	const door = f.registered.find((tool) => tool.name === "codemode");
	assert.ok(door, "no codemode door stands registered under repl");

	const first = await door.execute("call-1", { code: "const secret = 42;" });
	assert.ok(!first.isError, "the session's first call errored: " + JSON.stringify(first.details ?? {}));

	envDir = "/session/other-env"; // the session switches its active environment directory between its turns.
	const second = await door.execute("call-2", { code: "console.log(typeof secret === 'undefined' ? 'GONE' : secret)" });

	assert.equal(tally.spawns, 2, "the environment change did not reset the REPL (spawns=" + tally.spawns + ")");
	const answer = textOf(second);
	assert.ok(answer.includes("environment configuration changed"), "the reset notice does not name the reason: " + JSON.stringify(answer));
	assert.ok(answer.includes("GONE"), "the reset left the REPL's state standing: " + JSON.stringify(answer));
	if (typeof door.close === "function") door.close();
});
