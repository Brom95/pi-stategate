// Row 1.6 of stategate-carries-the-script-door: the advice that corrects a tool call the model wrote as prose. Under
// repl harness call markup in an answer is a call that ran nothing, and the correction is handed to the model in
// the same run. The trigger follows the bridge: markup inside prose is corrected too, up to two asks per run.
import test from "node:test";
import assert from "node:assert/strict";
import { makeDeps, writtenCallCorrection, nestedInnerToolName } from "./index.ts";

function depsFor(mode, overrides) {
	return makeDeps(Object.assign({ log: () => {}, sessionMode: () => mode }, overrides || {}));
}

// A whole harness call written as text - the markup a bridge reads, nothing else. No newlines: the markup is read
// whole regardless of the spacing inside it.
function wholeCall(name) {
	return `<tool_call><function=${name}>{}</tool_call>`;
}

function turnOf(text, turnIndex, toolResults) {
	return { message: { role: "assistant", content: [{ type: "text", text: text }] }, toolResults: toolResults || [], turnIndex: turnIndex || 0, outcome: "completed", entries: [] };
}

// A whole written call to a name the script reaches is corrected with the form that reaches it.
test("a whole written call to a reachable name is corrected with its form", async () => {
	const deps = depsFor("repl");
	const correction = writtenCallCorrection(deps, () => ["codemode"]);
	const out = await correction.onTurnEnd(turnOf(wholeCall("bash")));
	assert.ok(out, "the written call was not corrected");
	assert.equal(out.continue, true, "the correction did not ask for a further provider request");
	const entry = out.entries[out.entries.length - 1];
	assert.equal(entry.customType, "written-call-correction", "the correction is not a written-call-correction entry");
	assert.ok(entry.content.includes("tools.bash({ ... })"), `the correction does not name the form that reaches the call: ${entry.content.slice(0, 200)}`);
	assert.ok(entry.content.includes("written as text"), `the correction does not name what happened: ${entry.content.slice(0, 200)}`);
});

// A name the script does not reach gets no invented form - it is left to the finding answer.
test("a whole written call to an unreachable name is corrected without a form", async () => {
	const deps = depsFor("repl");
	const correction = writtenCallCorrection(deps, () => ["codemode"]);
	const out = await correction.onTurnEnd(turnOf(wholeCall("nonexistent_tool")));
	assert.ok(out, "the written call was not corrected");
	const entry = out.entries[out.entries.length - 1];
	assert.ok(!entry.content.includes("tools.nonexistent_tool"), `the correction invented a form for a name the script does not reach: ${entry.content.slice(0, 200)}`);
	assert.ok(entry.content.includes("find_tool"), `the correction does not point at the finding answer: ${entry.content.slice(0, 200)}`);
});

// The bound: two asks for one run.
test("the correction is bounded to two asks per run", async () => {
	const deps = depsFor("repl");
	const correction = writtenCallCorrection(deps, () => ["codemode"]);
	const first = await correction.onTurnEnd(turnOf(wholeCall("bash"), 0));
	assert.ok(first, "the first written call was not corrected");
	const second = await correction.onTurnEnd(turnOf(wholeCall("read"), 1));
	assert.ok(second, "the second written call was not corrected");
	const third = await correction.onTurnEnd(turnOf(wholeCall("edit"), 2));
	assert.ok(!third, "the bound was spent past two asks");
});

test("a name already corrected is refused before the bound is spent", async () => {
	const deps = depsFor("repl");
	const correction = writtenCallCorrection(deps, () => ["codemode"]);
	await correction.onTurnEnd(turnOf(wholeCall("bash"), 0));
	const again = await correction.onTurnEnd(turnOf(wholeCall("bash"), 1));
	assert.ok(!again, "the same name was corrected twice");
	const other = await correction.onTurnEnd(turnOf(wholeCall("read"), 2));
	assert.ok(other, "a different name was refused after the first was corrected");
});

// Ordinary prose stays uncorrected; markup inside an answer is corrected before the bridge strips it.
test("ordinary prose is left alone", async () => {
	const deps = depsFor("repl");
	const correction = writtenCallCorrection(deps, () => ["codemode"]);
	const out = await correction.onTurnEnd(turnOf("I ran the command. Here is the result: 42"));
	assert.ok(!out, "ordinary prose was corrected");
});

test("markup inside an answer is corrected", async () => {
	const deps = depsFor("repl");
	const correction = writtenCallCorrection(deps, () => ["codemode"]);
	const text = "The shape `<tool_call>` with `<function=`, then prose.";
	const out = await correction.onTurnEnd(turnOf(text));
	assert.ok(out, "markup inside an answer was not corrected");
	const entry = out.entries[out.entries.length - 1];
	assert.equal(entry.customType, "written-call-correction");
	assert.ok(entry.content.includes("written as text"));
	assert.ok(entry.content.includes("find_tool"));
});

// A turn that ran a call has nothing to correct.
test("a turn that ran a tool call is left alone", async () => {
	const deps = depsFor("repl");
	const correction = writtenCallCorrection(deps, () => ["codemode"]);
	const out = await correction.onTurnEnd(turnOf(wholeCall("bash"), 0, [{ name: "codemode" }]));
	assert.ok(!out, "a turn that ran a call was corrected");
});

test("an error result does not hide a whole written call", async () => {
	const deps = depsFor("repl");
	const correction = writtenCallCorrection(deps, () => ["codemode"]);
	const out = await correction.onTurnEnd(turnOf(wholeCall("bash"), 0, [{ name: "codemode", isError: true }]));
	assert.ok(out, "an error result hid the written call");
	assert.equal(out.continue, true);
});

// Under on and only stategate corrects nothing: the workbench's built-in keeps those sessions.
test("under on and only stategate corrects no written call", async () => {
	for (const mode of ["on", "only"]) {
		const deps = depsFor(mode);
		const correction = writtenCallCorrection(deps, () => ["codemode"]);
		const out = await correction.onTurnEnd(turnOf(wholeCall("bash")));
		assert.ok(!out, `stategate corrected a written call under ${mode}, beside the workbench's`);
	}
});

// The reset gives a run its own two asks rather than spending a session-long counter.
test("the reset returns the bound to a run", async () => {
	const deps = depsFor("repl");
	const correction = writtenCallCorrection(deps, () => ["codemode"]);
	await correction.onTurnEnd(turnOf(wholeCall("bash"), 0));
	await correction.onTurnEnd(turnOf(wholeCall("read"), 1));
	assert.ok(!(await correction.onTurnEnd(turnOf(wholeCall("edit"), 2))), "the bound was not spent");
	correction.reset();
	const afterReset = await correction.onTurnEnd(turnOf(wholeCall("bash"), 3));
	assert.ok(afterReset, "the reset did not return the bound");
});

// The tools_ prefix shape: the underscores belong to the shape, not the name.
test("nestedInnerToolName strips the tools prefix and its separators", () => {
	assert.equal(nestedInnerToolName("tools.bash"), "bash");
	assert.equal(nestedInnerToolName("tools_bash"), "bash");
	assert.equal(nestedInnerToolName("tools"), "");
	assert.equal(nestedInnerToolName("bash"), "");
});

// The settle boundary carries the finalized message a run ended on, when turn_end never saw it.
test("the settle boundary corrects the carried message", async () => {
	const deps = depsFor("repl");
	const correction = writtenCallCorrection(deps, () => ["codemode"]);
	await correction.onMessageEnd({ message: { role: "assistant", content: [{ type: "text", text: wholeCall("bash") }] }, turnIndex: 0 });
	const out = await correction.onBeforeSettle({ entries: [], outcome: "completed" });
	assert.ok(out, "the settle boundary did not correct the carried written call");
	const entry = out.entries[out.entries.length - 1];
	assert.equal(entry.customType, "written-call-correction", "the settle correction is not a written-call-correction entry");
});
