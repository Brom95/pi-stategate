// Row 1.2 of the-door-holds-a-named-container-per-project: the container tool stands in the set the harness
// declares to a repl session, the loadout carrier leaves it declared beside the door, and the mode notice states
// the tools the session really declares. Registering is not declaring: without this row the tool stands in the
// registry and no model ever sees it.
import test from "node:test";
import assert from "node:assert/strict";
import { makeDeps, declareReplDoor, replDoorNoticeText, KEEP_DECLARED } from "./index.ts";
import { declarationCarrierTool } from "./declaration-carrier.js";

// The declared call puts both names in and reads them back: the session begins with the door declared and gains
// the container tool beside it.
test("the declared call puts the container tool beside the door and reads it back", () => {
	const logs = [];
	let declared = [KEEP_DECLARED];
	const deps = makeDeps({
		log: (line) => logs.push(String(line)),
		sessionToolInventory: () => ({ registered: [], declared }),
		setDeclaredTools: (names) => { declared = [...names]; return true; },
	});
	assert.equal(declareReplDoor(deps), true, "the declared call answered false against a harness that took it");
	assert.ok(declared.includes(KEEP_DECLARED), "the declared set lost the door: " + JSON.stringify(declared));
	assert.ok(declared.includes("container"), "the declared set does not carry the container tool, so no model is shown it: " + JSON.stringify(declared));
	assert.ok(
		logs.some((line) => line.includes("container")),
		"the journal says nothing about the container tool's place in the declared set: " + logs.join(" | "),
	);
});

// The carrier hides every declaration but the door and the container tool: the model is shown both, and every
// other tool stays reachable only through the door's nested calls.
test("the carrier leaves the door and the container tool declared beside each other", () => {
	const deps = { log: () => {} };
	const carrier = declarationCarrierTool(deps);
	const loadout = {
		declared: [{ name: "codemode" }, { name: "container" }, { name: "read" }, { name: "prompt_surface" }],
	};
	const answer = carrier.prepareLoadout(loadout);
	assert.deepEqual(
		answer.hiddenDeclarations,
		["read", "prompt_surface"],
		"the carrier hides a declaration it must leave, or leaves one it must hide: " + JSON.stringify(answer.hiddenDeclarations),
	);
});

// The notice states the two tools the session declares and keeps the sentence that separates a cell's call from
// a session's: container is called as a tool of the session itself, every other tool from inside a cell.
test("the notice text states the two tools the session declares", () => {
	const text = replDoorNoticeText();
	assert.ok(text.includes("`container`"), "the notice does not name the container tool: " + text);
	assert.ok(!/declares one tool/.test(text), "the notice still states the session declares one tool: " + text);
	assert.ok(text.includes("reaches nothing"), "the notice dropped the sentence that separates a cell's call from a session's: " + text);
});
