// Row 1.7 of stategate-carries-the-script-door (design D4): the door's teaching rides a marked block stategate
// patches into the request at before_provider_request - the route that survives a forced prompt. The block is
// mark-based and touches only its own block, so it never clobbers the workbench's rules patch.
import test from "node:test";
import assert from "node:assert/strict";
import { makeDeps, default as activate, payloadWithTeaching } from "./index.ts";

const MARK_OPEN = "<stategate_teaching>";
const MARK_CLOSE = "</stategate_teaching>";

// The block lands in an OpenAI-shaped payload: a system message whose content is a string.
test("the block is added to a request that carries no block, in the system message", () => {
	const payload = { messages: [{ role: "system", content: "base prompt" }, { role: "user", content: "hi" }], model: "m" };
	const result = payloadWithTeaching(payload);
	assert.ok(result.patched, "the block was not patched into the payload");
	assert.equal(result.action, "added", "the block was not added: " + result.action);
	const text = payload.messages[0].content;
	assert.ok(text.includes(MARK_OPEN) && text.includes(MARK_CLOSE), "the system text carries no marked block: " + text.slice(0, 200));
	assert.ok(text.includes("base prompt"), "the base prompt was not kept: " + text.slice(0, 200));
	assert.ok(text.includes("512 MiB") && text.includes("300 s"), "the block does not carry the bounds: " + text.slice(0, 300));
	assert.ok(text.includes("codemode"), "the block does not name the door: " + text.slice(0, 200));
	// The payload handed back is the payload handed in - not a { payload: ... } wrapper.
	assert.equal(result.payload, payload, "the handler did not hand back the payload it was handed");
	assert.ok(Array.isArray(payload.messages) && payload.model === "m", "the payload lost its shape");
});

// The block is replaced where it already stands, so a request already met with the teaching pays it once.
test("the block is replaced where it stands and the text is not doubled", () => {
	const payload = { messages: [{ role: "system", content: "base\n\n" + MARK_OPEN + "\nold teaching\n" + MARK_CLOSE }], model: "m" };
	const result = payloadWithTeaching(payload);
	assert.equal(result.action, "replaced", "the standing block was not replaced: " + result.action);
	const text = payload.messages[0].content;
	const opens = (text.match(/<stategate_teaching>/g) || []).length;
	assert.equal(opens, 1, "the block was not replaced cleanly - " + opens + " opens stand");
	assert.ok(!text.includes("old teaching"), "the stale block was kept beside the fresh one");
	assert.ok(text.includes("base"), "the base prompt was not kept: " + text.slice(0, 200));
});

// The block lands in an Anthropic-shaped payload: a `system` field carrying a string.
test("the block lands in the system field of an Anthropic-shaped payload", () => {
	const payload = { system: "base prompt", messages: [{ role: "user", content: "hi" }] };
	const result = payloadWithTeaching(payload);
	assert.ok(result.patched, "the block was not patched into the Anthropic-shaped payload");
	assert.ok(String(payload.system).includes(MARK_OPEN), "the system field carries no marked block: " + String(payload.system).slice(0, 200));
	assert.ok(String(payload.system).includes("base prompt"), "the base system text was not kept");
});

// A request that carries no system text is left as it is, and the journal names that the block could not land.
test("a request with no system text is left as it is", () => {
	const payload = { messages: [{ role: "user", content: "hi" }] };
	const result = payloadWithTeaching(payload);
	assert.ok(!result.patched, "the block was patched into a request with no system text");
	assert.equal(result.payload, payload, "the payload was not handed back as it is");
});

// The block's mark is distinct from the workbench's rules mark, so the two payload patches never clobber one another.
test("the block's mark is distinct from the workbench rules mark", () => {
	const payload = { messages: [{ role: "system", content: "base <machine_rules>\nrules\n</machine_rules>" }], model: "m" };
	payloadWithTeaching(payload);
	const text = payload.messages[0].content;
	assert.ok(text.includes("<machine_rules>") && text.includes("</machine_rules>"), "the workbench rules block was clobbered by the teaching block");
	assert.ok(text.includes(MARK_OPEN), "the teaching block did not land beside the rules block");
});

// The handler is wired at before_provider_request and answers with the payload, not a wrapper.
test("the handler is wired and answers with the payload", async () => {
	const registered = [];
	const handlers = {};
	const pi = {
		registerTool: (tool) => { registered.push(tool); },
		on: (event, handler) => { (handlers[event] = handlers[event] || []).push(handler); },
		getSettings: () => ({ codemode: { mode: "repl" } }),
		getAllTools: () => registered,
		getActiveTools: () => ["codemode"],
		setActiveTools: () => undefined,
	};
	activate(pi, makeDeps({ log: () => {} }));
	assert.ok((handlers["before_provider_request"] || []).length >= 1, "the teaching block handler is not wired at before_provider_request");
	const payload = { messages: [{ role: "system", content: "base" }], model: "m" };
	const answer = await handlers["before_provider_request"][0]({ type: "before_provider_request", payload });
	assert.equal(answer, payload, "the handler did not answer with the payload it was handed");
	assert.ok(String(payload.messages[0].content).includes(MARK_OPEN), "the wired handler did not land the block");
});
