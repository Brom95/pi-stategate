// Row 1.2 of the-codemode-door-honours-the-options-line: the door's reading reaches the runtime, and the refusals
// never do. The marker's timeout arrives at the runtime's per-call timeout through the injectable factory - the
// shape the env-directory test carries - and each refusal shape answers without the factory ever spawning.
//
//   bun test --timeout 30000 units/workbench/the-repl-door-carries-the-options-line.test.mjs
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

// The stand records both what the door spawned the runtime with and what every execute call carries: the
// marker's timeout reaches the runtime through the execute options, not the spawn options.
function makeCapturingFactory(spawned, executed) {
	return (options) => {
		spawned.push(options);
		return {
			async execute(code, execOptions) {
				executed.push({ code, execOptions });
				return { isError: false, content: [{ type: "text", text: "ok" }], details: {} };
			},
			close() {},
		};
	};
}

function textOf(result) {
	return ((result && result.content) || []).filter((b) => b && b.type === "text").map((b) => b.text).join("\n");
}

test("the door carries the marker's timeout to the runtime", async () => {
	const spawned = [];
	const executed = [];
	const f = hostFixture("repl");
	activate(f.pi, makeDeps({ log: () => {}, replRuntimeFactory: makeCapturingFactory(spawned, executed) }));
	const door = f.registered.find((tool) => tool.name === "codemode");
	assert.ok(door, "no codemode door stands registered under repl");

	const result = await door.execute("call-1", { code: '// @options: {"timeout_ms": 86400000}\nconsole.log(1);' });
	assert.ok(!result.isError, "the marked call errored: " + JSON.stringify(result.details ?? {}));
	assert.equal(executed.length, 1, "the marked call did not reach the runtime's execute");
	assert.equal(executed[0].execOptions?.timeoutMs, 86400000, "the marker's timeout did not reach the execute call: " + JSON.stringify(executed[0].execOptions ?? {}));
	assert.ok(executed[0].code.startsWith("// @options:"), "the cell the child receives lost the marker line: " + JSON.stringify(executed[0].code.slice(0, 60)));
	const run = await door.execute("call-2", { code: "console.log(2);" });
	assert.ok(!run.isError, "the plain call errored: " + JSON.stringify(run.details ?? {}));
	assert.equal(executed[1].execOptions?.timeoutMs, undefined, "a plain call grew a timeout it never named: " + JSON.stringify(executed[1].execOptions ?? {}));
	assert.equal(spawned.length, 1, "the plain call did not reuse the session's runtime");
});

test("a marker the door cannot honour answers the refusal and spawns no runtime", async () => {
	const spawned = [];
	const f = hostFixture("repl");
	activate(f.pi, makeDeps({ log: () => {}, replRuntimeFactory: makeCapturingFactory(spawned) }));
	const door = f.registered.find((tool) => tool.name === "codemode");
	assert.ok(door, "no codemode door stands registered under repl");

	for (const [name, code, mark] of [
		["another door's field", '// @options: {"max_output_tokens": 1000}', "max_output_tokens"],
		["malformed JSON", "// @options: {timeout_ms:}", "valid JSON"],
	]) {
		const refusal = await door.execute("call-" + name, { code });
		assert.ok(refusal.isError, name + " did not answer as a refusal: " + JSON.stringify(refusal.details ?? {}));
		assert.ok(textOf(refusal).includes(mark), name + " refusal does not name it: " + textOf(refusal).slice(0, 200));
		assert.ok(textOf(refusal).includes("ran nothing"), name + " refusal does not say the cell ran nothing: " + textOf(refusal).slice(0, 200));
	}
	assert.equal(spawned.length, 0, "a refused marker spawned the runtime (spawns=" + spawned.length + ")");
	if (typeof door.close === "function") door.close();
});
