// Row 1.9 of stategate-carries-the-script-door (pi-workbench store), reworked by the-teaching-routes-shell-work-to-the-bash-runtime:
// the door's teaching routes the session's work to the right container - work that is shell itself to the bash
// runtime's cell, and work that reaches the host tools or computes in JavaScript to the js cell. The block is the repl variant's: it
// stands under repl, where stategate's door is up, and is absent under on and only, where pi's built-in keeps the
// session.
//
//   bun test --timeout 30000 the-teaching-routes-stateful-work-to-the-runtime.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { makeDeps, default as activate } from "./index.ts";

const MARK_OPEN = "<stategate_teaching>";

function hostFixture(mode) {
	const registered = [];
	const handlers = {};
	const pi = {
		registerTool: (tool) => { registered.push(tool); },
		on: (event, handler) => { (handlers[event] = handlers[event] || []).push(handler); },
		getSettings: () => (mode === null ? undefined : { codemode: { mode } }),
		getAllTools: () => registered,
		getActiveTools: () => ["codemode", "tool_search"],
		setActiveTools: () => undefined,
	};
	return { pi, handlers };
}

async function runTeaching(mode) {
	const f = hostFixture(mode);
	activate(f.pi, makeDeps({ log: () => {} }));
	const bpr = f.handlers["before_provider_request"] || [];
	assert.ok(bpr.length >= 1, "no before_provider_request handler stands under mode " + mode);
	const payload = { messages: [{ role: "system", content: "base" }], model: "m" };
	const answer = await bpr[0]({ type: "before_provider_request", payload });
	return { text: String(payload.messages[0].content), answer, payload };
}

test("under repl the teaching block routes shell work to the bash runtime and the rest to its own container", async () => {
	const { text, answer, payload } = await runTeaching("repl");
	assert.ok(text.includes(MARK_OPEN), "the teaching block did not land under repl: " + text.slice(0, 200));
	// the routing claim: work that is shell itself runs in the bash runtime's cell directly
	assert.ok(text.includes("shell itself") && text.includes("`bash` runtime"), "the block does not route work that is shell itself to the bash runtime's cell: " + text.slice(0, 400));
	// the js cell stays the home of work that reaches the host tools or computes in JavaScript
	assert.ok(text.includes("computes in JavaScript"), "the block does not name the js cell as the home of host-tool work and JavaScript computation: " + text.slice(0, 400));
	assert.equal(answer, payload, "the handler did not hand back the payload");
});

test("under on and only the teaching block is absent, where pi's built-in keeps the session", async () => {
	for (const mode of ["on", "only"]) {
		const { text, answer, payload } = await runTeaching(mode);
		assert.ok(!text.includes(MARK_OPEN), "the teaching block landed under mode " + mode + ", where the built-in codemode keeps the session: " + text.slice(0, 200));
		assert.equal(answer, payload, "the handler did not hand the payload back as it is under mode " + mode);
	}
});
