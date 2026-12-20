// Row 3.1 of the-door-holds-a-named-container-per-project: the door's runtime field names an open container -
// a cell written with the container's name runs in that container, its state stands across cells, and a name that
// is neither a built-in runtime nor an open container keeps answering the unknown-runtime refusal it answers today.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeDeps, default as activate } from "./index.ts";

function replFixture() {
	const registered = [];
	const pi = {
		registerTool: (tool) => { registered.push(tool); },
		on: () => undefined,
		getSettings: () => ({ codemode: { mode: "repl" } }),
		getAllTools: () => registered,
		getActiveTools: () => ["codemode", "container"],
		setActiveTools: () => undefined,
	};
	activate(pi, makeDeps({ log: () => {} }));
	const door = registered.find((tool) => tool.name === "codemode");
	const container = registered.find((tool) => tool.name === "container");
	assert.ok(door, "no codemode door stands registered under repl");
	assert.ok(container, "no container tool stands registered under repl");
	return { door, container };
}

function textOf(result) {
	return (result?.content ?? []).map((part) => String(part?.text ?? "")).join("\n");
}

test("a cell with runtime naming an open container runs in that container and its state stands across cells", async () => {
	const scratch = mkdtempSync(join(tmpdir(), "container-dispatch-"));
	const { door, container } = replFixture();
	const opened = await container.execute("open-1", { action: "open", name: "pyscratch", language: "python", cwd: scratch });
	assert.ok(!opened.isError, "the open was refused: " + textOf(opened));
	const first = await door.execute("cell-1", { code: "answer = 6 * 7", runtime: "pyscratch" });
	assert.ok(!first.isError, "the first cell errored: " + textOf(first));
	const second = await door.execute("cell-2", { code: "print('the answer is', answer)", runtime: "pyscratch" });
	assert.ok(!second.isError, "the second cell errored: " + textOf(second));
	assert.ok(textOf(second).includes("the answer is 42"), "the second cell did not read the state the first left: " + JSON.stringify(textOf(second)));
});

test("the door's cell runs in the bash container at its own directory while the session's cwd stands elsewhere", async () => {
	const scratch = mkdtempSync(join(tmpdir(), "container-dispatch-bash-"));
	const { door, container } = replFixture();
	const opened = await container.execute("open-1", { action: "open", name: "bashsite", language: "bash", cwd: scratch });
	assert.ok(!opened.isError, "the open was refused: " + textOf(opened));
	const cell = await door.execute("cell-1", { code: "pwd", runtime: "bashsite" });
	assert.ok(!cell.isError, "the cell errored: " + textOf(cell));
	assert.ok(textOf(cell).includes(scratch), "the cell ran somewhere else than the container's directory: " + JSON.stringify(textOf(cell)));
});

test("a runtime name no container holds keeps answering the unknown-runtime refusal", async () => {
	const { door } = replFixture();
	const cell = await door.execute("cell-1", { code: "echo hi", runtime: "no-such-container" });
	assert.ok(cell.isError, "the unknown name ran instead of refusing: " + JSON.stringify(cell.content));
	assert.ok(textOf(cell).includes("unknown runtime"), "the refusal is not the one the unknown runtime answers today: " + JSON.stringify(textOf(cell)));
	assert.ok(textOf(cell).includes("The cell ran nothing"), "the refusal dropped the sentence that nothing ran: " + JSON.stringify(textOf(cell)));
});
