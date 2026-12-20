// Row 6.1 of the-door-holds-a-named-container-per-project: the door's teaching routes a project's shell work to
// the container opened at that project's directory - the run opens one with the container tool and selects it with
// the door's runtime field - and keeps the built-in bash runtime as the home of the session's own working
// directory. This is the reader's word the feature stands for: the agent uses these tools and the runtime.
import test from "node:test";
import assert from "node:assert/strict";
import { makeDeps, default as activate } from "./index.ts";

const MARK_OPEN = "<stategate_teaching>";

async function runTeachingRepl() {
	const registered = [];
	const handlers = {};
	const pi = {
		registerTool: (tool) => { registered.push(tool); },
		on: (event, handler) => { (handlers[event] = handlers[event] || []).push(handler); },
		getSettings: () => ({ codemode: { mode: "repl" } }),
		getAllTools: () => registered,
		getActiveTools: () => ["codemode", "container"],
		setActiveTools: () => undefined,
	};
	activate(pi, makeDeps({ log: () => {} }));
	const bpr = handlers["before_provider_request"] || [];
	assert.ok(bpr.length >= 1, "no before_provider_request handler stands under repl");
	const payload = { messages: [{ role: "system", content: "base" }], model: "m" };
	await bpr[0]({ type: "before_provider_request", payload });
	return String(payload.messages[0].content);
}

test("under repl the teaching routes a project's shell work to its container", async () => {
	const text = await runTeachingRepl();
	assert.ok(text.includes(MARK_OPEN), "the teaching block did not land under repl: " + text.slice(0, 200));
	assert.ok(text.includes('`container { action: "open", name, language, cwd }`'), "the block does not name the open call: " + text.slice(0, 600));
	assert.ok(text.includes("container opened at that project's directory"), "the block does not route the project's work to the container opened at its directory: " + text.slice(0, 600));
	assert.ok(text.includes('`runtime: "<name>"`'), "the block does not name the runtime field that selects the container: " + text.slice(0, 600));
	assert.ok(text.includes("no command begins with a") && text.includes("`cd`"), "the block does not state the no-cd the container gives: " + text.slice(0, 600));
	assert.ok(text.includes('`container { action: "list" }`') && text.includes('`container { action: "close", name }`'), "the block does not name the list and close calls: " + text.slice(0, 600));
	assert.ok(text.includes("built-in `bash` runtime stays") && text.includes("home of the session's own working directory"), "the block does not keep the built-in bash as the home of the session's own directory: " + text.slice(0, 600));
});
