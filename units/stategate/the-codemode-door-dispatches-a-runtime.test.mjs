// The codemode door carries a runtime (the-codemode-door-carries-a-runtime): an optional runtime field sends the
// cell to that language's persistent child. js is the default and keeps the door's existing path; python and bash
// stand on the shared core; an unknown runtime and an unavailable one answer named refusals and run no cell.
//
// Gate: bun test --timeout 60000 units/workbench/the-codemode-door-dispatches-a-runtime.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { createContext, runInContext } from "node:vm";
import { mkdtempSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

function openDoor(depsOverrides) {
	const f = hostFixture("repl");
	activate(f.pi, makeDeps({ log: () => {}, replEnvDir: () => undefined, ...(depsOverrides || {}) }));
	const door = f.registered.find((tool) => tool.name === "codemode");
	assert.ok(door, "no codemode door stands registered under repl");
	return door;
}

test("a cell with no runtime field runs in js - the default", async () => {
	const tally = { spawns: 0, executes: 0, closes: 0 };
	const door = openDoor({ replRuntimeFactory: makeVmRuntimeFactory(tally) });
	const first = await door.execute("call-1", { code: "const secret = 6 * 7;" });
	const second = await door.execute("call-2", { code: "console.log(secret)" });
	assert.equal(tally.spawns, 1, "the default runtime did not spawn the js runtime exactly once");
	assert.ok(!first.isError && !second.isError, "the js cells errored: " + JSON.stringify([first.details, second.details]));
	assert.ok(textOf(second).includes("42"), "the js default did not keep state across calls: " + JSON.stringify(textOf(second)));
	door.close();
});

test("a python cell runs in a persistent python child whose state stands across calls", async () => {
	const door = openDoor();
	const first = await door.execute("call-1", { code: "answer = 6 * 7", runtime: "python" });
	const second = await door.execute("call-2", { code: "print('the answer is', answer)", runtime: "python" });
	assert.ok(!first.isError, "the python first cell errored: " + JSON.stringify(first.details ?? {}));
	assert.ok(!second.isError, "the python later cell errored: " + JSON.stringify(second.details ?? {}));
	assert.ok(textOf(second).includes("the answer is 42"), "the python state did not stand across calls: " + JSON.stringify(textOf(second)));
	door.close();
});

test("a bash cell runs in a persistent bash child whose state stands across calls", async () => {
	const door = openDoor();
	const first = await door.execute("call-1", { code: "answer=42", runtime: "bash" });
	const second = await door.execute("call-2", { code: "echo the answer is $answer", runtime: "bash" });
	assert.ok(!first.isError, "the bash first cell errored: " + JSON.stringify(first.details ?? {}));
	assert.ok(!second.isError, "the bash later cell errored: " + JSON.stringify(second.details ?? {}));
	assert.ok(textOf(second).includes("the answer is 42"), "the bash state did not stand across calls: " + JSON.stringify(textOf(second)));
	door.close();
});

test("an unknown runtime answers a named refusal and runs no cell", async () => {
	const door = openDoor();
	const result = await door.execute("call-1", { code: "x = 1", runtime: "ruby" });
	assert.equal(result.isError, true, "an unknown runtime did not answer isError");
	const text = textOf(result);
	assert.ok(text.includes("ruby"), "the refusal does not name the unknown runtime: " + JSON.stringify(text));
	assert.ok(text.includes("js") && text.includes("python") && text.includes("bash"), "the refusal does not name the runtimes: " + JSON.stringify(text));
	door.close();
});

test("an unavailable runtime answers a named refusal and runs no cell", async () => {
	const door = openDoor({ runtimeAvailable: () => false });
	const result = await door.execute("call-1", { code: "print(1)", runtime: "python" });
	assert.equal(result.isError, true, "an unavailable runtime did not answer isError");
	const text = textOf(result);
	assert.ok(text.includes("python"), "the refusal does not name the runtime: " + JSON.stringify(text));
	assert.ok(text.includes("not available") || text.includes("not on PATH"), "the refusal does not say why: " + JSON.stringify(text));
	door.close();
});

test("the door spawns the python harness under the venv at the session's env dir and keeps the child", async () => {
	const envDir = mkdtempSync(join(tmpdir(), "pi-door-venv-"));
	try {
		const door = openDoor({ replEnvDir: () => envDir });
		const first = await door.execute("call-1", { code: "import sys, os; print(os.path.realpath(sys.prefix))", runtime: "python" });
		assert.ok(!first.isError, "the python cell errored: " + JSON.stringify(first.details ?? {}));
		const prefix = textOf(first).trim();
		const expectedVenv = join(realpathSync(envDir), "pyvenv");
		assert.ok(prefix === expectedVenv, "the door did not spawn python under the venv at the env dir: got " + prefix + ", expected " + expectedVenv);
		// The child is kept: a second cell reads what the first defined, in the same venv-backed child.
		const second = await door.execute("call-2", { code: "kept = 'the child stands'", runtime: "python" });
		const third = await door.execute("call-3", { code: "print(kept)", runtime: "python" });
		assert.ok(!second.isError && !third.isError, "the kept child errored: " + JSON.stringify([second.details, third.details]));
		assert.ok(textOf(third).includes("the child stands"), "the door did not keep the python child across calls: " + JSON.stringify(textOf(third)));
		door.close();
	} finally {
		rmSync(envDir, { recursive: true, force: true });
	}
});

test("the @options marker cuts a python cell at its named timeout", async () => {
	const door = openDoor();
	const start = Date.now();
	const result = await door.execute("call-1", {
		code: '// @options: {"timeout_ms": 1200}\nimport time\ntime.sleep(30)\nprint("never reached")',
		runtime: "python",
	});
	const elapsed = Date.now() - start;
	assert.ok(result.isError, "the marked python cell was not cut: " + JSON.stringify(result.details ?? {}));
	assert.ok(elapsed < 8000, "the python cell ran well past its named timeout: " + elapsed + "ms");
	assert.ok(/timeout|timed out|1200|cut|bound/i.test(textOf(result)), "the cut does not name the bound: " + textOf(result).slice(0, 200));
	door.close();
});
