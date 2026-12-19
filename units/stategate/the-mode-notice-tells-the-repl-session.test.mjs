// Row 1.5 of stategate-carries-the-script-door: the mode notice. Under repl the session is handed the call shape
// and the state of the model-side finding call, the finding call is taken out of the declared set on every run, the
// notice stands once per process, and under on and only no notice stands.
import test from "node:test";
import assert from "node:assert/strict";
import { makeDeps, default as activate, MODEL_SIDE_FINDING_CALL } from "./index.ts";

// A host that records the declared set, the registered tools and the events, and fires before_agent_start on demand.
function hostFixture(mode, opts = {}) {
	const registered = [];
	const handlers = {};
	const seen = { setActiveTools: 0, declared: ["codemode", MODEL_SIDE_FINDING_CALL, "read"] };
	const messages = [];
	const pi = {
		registerTool: (tool) => { registered.push(tool); },
		on: (event, handler) => { (handlers[event] = handlers[event] || []).push(handler); },
		getSettings: () => (mode === null ? undefined : { codemode: { mode } }),
		getAllTools: () => registered,
		getActiveTools: () => seen.declared,
		setActiveTools: (names) => { seen.setActiveTools += 1; seen.declared = names; },
		getSessionToolInventory: () => ({ registered: registered.map((t) => ({ name: t.name, exposure: t.exposure })), declared: seen.declared }),
	};
	const fire = async (event) => {
		for (const handler of handlers[event] || []) {
			const answer = await handler({ type: event }, { cwd: process.cwd() });
			if (answer && answer.message) messages.push(answer.message);
		}
	};
	return { pi, registered, seen, messages, fire };
}

test("a repl run is handed the call shape and the finding-call withdrawal", async () => {
	const f = hostFixture("repl");
	activate(f.pi, makeDeps({ log: () => {} }));
	await f.fire("before_agent_start");
	assert.ok(f.messages.length >= 1, "the repl run was handed no mode notice");
	const body = String(f.messages[0].content || "");
	assert.ok(body.includes("codemode"), "the notice does not name the door: " + body.slice(0, 200));
	assert.ok(body.includes("not a call of the session") || body.includes("reaches nothing"), "the notice does not separate a cell's call from a session's: " + body.slice(0, 200));
	assert.ok(body.includes("withdrawn from this session's declared tools"), "the notice does not state the finding-call withdrawal: " + body.slice(0, 300));
	assert.ok(!f.seen.declared.includes(MODEL_SIDE_FINDING_CALL), "the finding call was left declared: " + JSON.stringify(f.seen.declared));
});

test("the finding call is withdrawn on every run, and the notice stands once per process", async () => {
	const f = hostFixture("repl");
	activate(f.pi, makeDeps({ log: () => {} }));
	await f.fire("before_agent_start");
	const afterFirst = f.messages.length;
	// A second run restores the declared set the transcript carries, so the call is taken out again.
	f.seen.declared = ["codemode", MODEL_SIDE_FINDING_CALL, "read"];
	await f.fire("before_agent_start");
	assert.ok(!f.seen.declared.includes(MODEL_SIDE_FINDING_CALL), "the second run did not withdraw the finding call again: " + JSON.stringify(f.seen.declared));
	assert.equal(f.messages.length, afterFirst, "the notice was handed more than once per process");
});

test("under on and only stategate hands no notice", async () => {
	for (const mode of ["on", "only"]) {
		const f = hostFixture(mode);
		activate(f.pi, makeDeps({ log: () => {} }));
		await f.fire("before_agent_start");
		assert.equal(f.messages.length, 0, "stategate handed a mode notice under " + mode + ", beside the workbench's");
	}
});

test("the measurement switch keeps the finding call declared and names the switch", async () => {
	const f = hostFixture("repl");
	const logs = [];
	activate(f.pi, makeDeps({ log: (line) => logs.push(String(line)), keepModelSideFindingCall: true }));
	await f.fire("before_agent_start");
	assert.ok(f.seen.declared.includes(MODEL_SIDE_FINDING_CALL), "the measurement switch did not keep the finding call declared: " + JSON.stringify(f.seen.declared));
	const body = String(f.messages[0].content || "");
	assert.ok(body.includes("WORKBENCH_KEEP_FINDING_CALL"), "the notice does not name the switch that kept the call declared: " + body.slice(0, 300));
});
