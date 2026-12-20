// Row 2.1 of the-door-holds-a-named-container-per-project: open builds the container's env over the language's
// runner at the named directory and the child spawns on the container's first cell - a container opened at a
// scratch directory runs its cell there while the session's cwd stands elsewhere. The refusal stands for a
// directory that does not exist and for a name that is one of the built-in runtimes.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { makeDeps, makeContainerRegistry } from "./index.ts";

test("a container opened at a scratch directory runs its cell there and spawns on its first cell", async () => {
	const scratch = mkdtempSync(join(tmpdir(), "container-pin-"));
	const reg = makeContainerRegistry(makeDeps({ log: () => {} }));
	const opened = reg.openContainer("pintest", "bash", scratch);
	assert.ok(opened.ok, "open refused a container at an existing directory: " + JSON.stringify(opened));
	const record = reg.containers.get("pintest");
	assert.ok(record, "no container record stands after the open");
	assert.equal(record.cwd, resolve(scratch), "the record does not carry the directory it was opened at");
	assert.equal(record.env.childPid, undefined, "the child spawned before its first cell");
	const result = await record.env.execute("pwd");
	assert.ok(!result.isError, "the first cell errored: " + (result.error ?? result.text));
	assert.ok(result.text.includes(resolve(scratch)), "the cell ran somewhere else than the directory the container was opened at: " + JSON.stringify(result.text));
	assert.ok(record.env.childPid !== undefined, "the child did not spawn on the first cell");
	const second = await record.env.execute("pwd");
	assert.ok(second.text.includes(resolve(scratch)), "the container's directory moved after the first cell: " + JSON.stringify(second.text));
	record.env.close();
});

test("a second open under a standing name is refused naming the standing container", () => {
	const reg = makeContainerRegistry(makeDeps({ log: () => {} }));
	const first = reg.openContainer("dup", "bash", tmpdir());
	assert.ok(first.ok, "the first open was refused: " + JSON.stringify(first));
	const standing = reg.containers.get("dup");
	const second = reg.openContainer("dup", "python", tmpdir());
	assert.ok(!second.ok, "the second open under a standing name replaced the standing container");
	assert.ok(String(second.error).includes("dup"), "the refusal does not name the container that stands: " + JSON.stringify(second));
	assert.equal(reg.containers.get("dup"), standing, "the standing container did not survive the refused second open");
	assert.equal(standing.language, "bash", "the standing container's language changed under the refused open");
	reg.close?.();
	if (standing.env && typeof standing.env.close === "function") standing.env.close();
});

test("open refuses a directory that does not exist and the names the built-in runtimes hold", () => {
	const reg = makeContainerRegistry(makeDeps({ log: () => {} }));
	const missing = reg.openContainer("nowhere", "bash", join(tmpdir(), "container-pin-missing-" + Date.now()));
	assert.ok(!missing.ok, "a container was opened at a directory that does not exist");
	assert.ok(/not exist|does not exist|no such/i.test(String(missing.error)), "the refusal does not name the missing directory: " + JSON.stringify(missing));
	for (const reserved of ["js", "python", "bash"]) {
		const r = reg.openContainer(reserved, "bash", tmpdir());
		assert.ok(!r.ok, "the reserved runtime name " + reserved + " opened as a container");
		assert.ok(/reserved|built-in/i.test(String(r.error)), "the refusal for " + reserved + " does not name the reason: " + JSON.stringify(r));
	}
});

test("the registered container tool opens through its own registry", async () => {
	const scratch = mkdtempSync(join(tmpdir(), "container-tool-open-"));
	const registered = [];
	const pi = {
		registerTool: (tool) => { registered.push(tool); },
		on: () => undefined,
		getSettings: () => ({ codemode: { mode: "repl" } }),
		getAllTools: () => registered,
		getActiveTools: () => ["codemode", "container"],
		setActiveTools: () => undefined,
	};
	const { default: activate } = await import("./index.ts");
	activate(pi, makeDeps({ log: () => {} }));
	const tool = registered.find((t) => t.name === "container");
	assert.ok(tool, "no container tool stands registered under repl");
	const answer = await tool.execute("call-open", { action: "open", name: "toolopen", language: "bash", cwd: scratch });
	assert.ok(!answer.isError, "the tool refused the open: " + JSON.stringify(answer.content));
	const listed = await tool.execute("call-list", { action: "list" });
	const listText = String(listed.content?.[0]?.text ?? "");
	assert.ok(listText.includes("toolopen"), "the list does not name the container just opened: " + JSON.stringify(listed.content));
	assert.ok(listText.includes("bash") && listText.includes(scratch), "the list does not name the container's language and directory: " + JSON.stringify(listed.content));
});
