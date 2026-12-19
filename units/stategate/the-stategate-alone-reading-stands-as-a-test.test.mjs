// 3.2 of stategate-carries-the-script-door: the stategate-alone reading stands as a test. Stood up with no
// pi-workbench present - this package imports nothing of it - the door registers under repl, a cell runs through
// it and the teaching block rides the payload. The row's fourth reading - the missing-tool advice degrades where
// no finding tool is reported - is the vendored tools proxy's missingToolError: where the reported surface carries
// no tools it composes no api(...) finding line and answers that no external tools stand in the session.
//
// Run: bun test --timeout 60000 units/stategate/the-stategate-alone-reading-stands-as-a-test.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createContext, runInContext } from "node:vm";
import { makeDeps, default as activate, payloadWithTeaching } from "./index.ts";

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

// A runtime factory that runs the cell the door hands it in a VM context, so the test reads the cell that ran.
function vmRuntimeFactory(seen) {
	return () => {
		const output = [];
		const context = createContext({ console: { log: (...args) => { output.push(args.map((a) => String(a)).join(" ")); } } });
		return {
			async execute(code) {
				seen.push(code);
				try { runInContext(code, context); } catch (err) { return { isError: true, content: [{ type: "text", text: String(err) }], details: { error: String(err) } }; }
				const text = output.join("\n");
				output.length = 0;
				return { isError: false, content: [{ type: "text", text }] };
			},
			close() {},
		};
	};
}

function textOf(result) {
	return ((result && result.content) || []).filter((b) => b && b.type === "text").map((b) => b.text).join("\n");
}

function openDoorStandalone(depsOverrides) {
	const f = hostFixture("repl");
	activate(f.pi, makeDeps({ log: () => {}, replEnvDir: () => undefined, ...(depsOverrides || {}) }));
	const door = f.registered.find((tool) => tool.name === "codemode");
	assert.ok(door, "no codemode door stands registered under repl with no workbench present");
	return door;
}

test("the stategate alone registers the door under repl and stands it down under on and only", () => {
	const door = openDoorStandalone();
	assert.equal(door.name, "codemode", "the door stategate alone registers is not named codemode");
	for (const mode of ["on", "only"]) {
		const f = hostFixture(mode);
		activate(f.pi, makeDeps({ log: () => {} }));
		assert.ok(!f.registered.some((tool) => tool.name === "codemode"), "the door stands registered under " + mode + " beside pi's built-in");
	}
});

test("a cell runs through the door stategate alone registers", async () => {
	const seen = [];
	const door = openDoorStandalone({ replRuntimeFactory: vmRuntimeFactory(seen) });
	const result = await door.execute("call-1", { code: "console.log('the cell ran', 6 * 7)" });
	assert.ok(!result.isError, "the cell errored: " + JSON.stringify(result.details ?? {}));
	assert.ok(seen.includes("console.log('the cell ran', 6 * 7)"), "the door did not hand the cell to the runtime: " + JSON.stringify(seen));
	assert.ok(textOf(result).includes("the cell ran 42"), "the cell did not run: " + JSON.stringify(textOf(result)));
	door.close();
});

test("the teaching block rides the payload stategate alone composes", () => {
	const payload = { messages: [{ role: "system", content: "base prompt" }, { role: "user", content: "hi" }], model: "m" };
	const result = payloadWithTeaching(payload);
	assert.ok(result.patched, "the block was not patched into the payload");
	const text = payload.messages[0].content;
	assert.ok(text.includes("<stategate_teaching>") && text.includes("</stategate_teaching>"), "the system text carries no marked teaching block: " + text.slice(0, 200));
	assert.ok(text.includes("base prompt"), "the base prompt was not kept: " + text.slice(0, 200));
});
