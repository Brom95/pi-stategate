// Row 4.1 of the-door-holds-a-named-container-per-project: close ends one container's child, drops its state and
// frees its name; the door's close closes every open container - the containers die with the door (design
// decision 5). The list stands tested by row 2.1's file; this row holds the close.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeDeps, makeContainerRegistry, default as activate } from "./index.ts";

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
	return {
		door: registered.find((tool) => tool.name === "codemode"),
		container: registered.find((tool) => tool.name === "container"),
	};
}

function textOf(result) {
	return (result?.content ?? []).map((part) => String(part?.text ?? "")).join("\n");
}

test("close ends the container's child, drops its state and frees its name", async () => {
	const scratch = mkdtempSync(join(tmpdir(), "container-close-"));
	const reg = makeContainerRegistry(makeDeps({ log: () => {} }));
	const opened = reg.openContainer("gone", "bash", scratch);
	assert.ok(opened.ok, "the open was refused: " + JSON.stringify(opened));
	const record = reg.containers.get("gone");
	await record.env.execute("pwd");
	assert.ok(record.env.childPid !== undefined, "the child never spawned for the close to end");
	const closed = reg.closeContainer("gone");
	assert.ok(closed.ok, "the close refused a container that stands open: " + JSON.stringify(closed));
	assert.ok(!reg.containers.has("gone"), "the closed container still stands in the registry");
	assert.equal(record.env.closed, true, "the container's env did not close");
	await assert.rejects(() => record.env.execute("pwd"), "the closed container's state still stands");
	const again = reg.openContainer("gone", "bash", scratch);
	assert.ok(again.ok, "the name did not stand free after the close: " + JSON.stringify(again));
	reg.closeContainer("gone");
});

test("closing a name no container holds is refused naming the name", () => {
	const reg = makeContainerRegistry(makeDeps({ log: () => {} }));
	const closed = reg.closeContainer("nobody");
	assert.ok(!closed.ok, "the close answered ok for a container that never opened");
	assert.ok(String(closed.error).includes("nobody"), "the refusal does not name the container: " + JSON.stringify(closed));
});

test("the container tool closes through the registry and the name stands free after", async () => {
	const scratch = mkdtempSync(join(tmpdir(), "container-tool-close-"));
	const { door, container } = replFixture();
	const opened = await container.execute("open-1", { action: "open", name: "toolclose", language: "bash", cwd: scratch });
	assert.ok(!opened.isError, "the open was refused: " + textOf(opened));
	const closed = await container.execute("close-1", { action: "close", name: "toolclose" });
	assert.ok(!closed.isError, "the tool's close refused a standing container: " + textOf(closed));
	const listed = await container.execute("list-1", { action: "list" });
	assert.ok(!textOf(listed).includes("toolclose"), "the closed container still stands in the list: " + textOf(listed));
	const reopened = await container.execute("open-2", { action: "open", name: "toolclose", language: "bash", cwd: scratch });
	assert.ok(!reopened.isError, "the name did not stand free after the tool's close: " + textOf(reopened));
	if (typeof door.close === "function") door.close();
});

test("the door's close closes every open container", async () => {
	const scratch = mkdtempSync(join(tmpdir(), "container-door-close-"));
	const { door, container } = replFixture();
	for (const name of ["first", "second"]) {
		const opened = await container.execute("open-" + name, { action: "open", name, language: "bash", cwd: scratch });
		assert.ok(!opened.isError, "the open of " + name + " was refused: " + textOf(opened));
	}
	assert.ok(typeof door.close === "function", "the door carries no close");
	door.close();
	const listed = await container.execute("list-after", { action: "list" });
	assert.ok(!textOf(listed).includes("first") && !textOf(listed).includes("second"), "the door's close left containers standing: " + textOf(listed));
	const cell = await door.execute("cell-after", { code: "pwd", runtime: "first" });
	assert.ok(cell.isError, "a cell still reached a container the door's close ended");
	assert.ok(textOf(cell).includes("unknown runtime"), "the answer after the door's close is not the unknown-runtime refusal: " + textOf(cell));
});
