// Row 5.1 of the-door-holds-a-named-container-per-project: a container's directory stands where it was opened -
// a change of the session's working directory resets no container and names none in a reset notice, while the
// built-in runtimes keep the reset they keep today. The cwd reset watch in the door keys on the language runtimes
// only; the registry never reads the session's cwd after the open.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeDeps, makeContainerRegistry, default as activate } from "./index.ts";

function textOf(result) {
	return (result?.content ?? []).map((part) => String(part?.text ?? "")).join("\n");
}

test("a change of the session's working directory resets no container and names none in a reset notice", async () => {
	const site = mkdtempSync(join(tmpdir(), "container-site-"));
	const moved = mkdtempSync(join(tmpdir(), "container-moved-"));
	let sessionCwd = site;
	const registered = [];
	const pi = {
		registerTool: (tool) => { registered.push(tool); },
		on: () => undefined,
		getSettings: () => ({ codemode: { mode: "repl" } }),
		getAllTools: () => registered,
		getActiveTools: () => ["codemode", "container"],
		setActiveTools: () => undefined,
	};
	activate(pi, makeDeps({ log: () => {}, cwd: () => sessionCwd }));
	const door = registered.find((tool) => tool.name === "codemode");
	const container = registered.find((tool) => tool.name === "container");
	const opened = await container.execute("open-1", { action: "open", name: "site", language: "bash", cwd: site });
	assert.ok(!opened.isError, "the open was refused: " + textOf(opened));

	const first = await door.execute("cell-1", { code: "export CVAR=one && pwd", runtime: "site" });
	assert.ok(!first.isError, "the first cell errored: " + textOf(first));
	assert.ok(textOf(first).includes(site), "the first cell did not run at the container's directory: " + JSON.stringify(textOf(first)));

	// The session's working directory moves; the container's directory does not follow it.
	sessionCwd = moved;
	mkdirSync(join(moved, "nested"), { recursive: true });
	const second = await door.execute("cell-2", { code: "pwd && echo $CVAR", runtime: "site" });
	assert.ok(!second.isError, "the second cell errored: " + textOf(second));
	const secondText = textOf(second);
	assert.ok(secondText.includes(site), "the container's directory moved with the session's: " + JSON.stringify(secondText));
	assert.ok(secondText.includes("one"), "the container's state did not stand across the session's cwd change: " + JSON.stringify(secondText));
	assert.ok(!secondText.includes("REPL state reset"), "the session's cwd change named the container in a reset notice: " + JSON.stringify(secondText));
	if (typeof door.close === "function") door.close();
});

test("the container's memory-bound reset preserves the directory it was opened at", async () => {
	const site = mkdtempSync(join(tmpdir(), "container-bound-"));
	// A bound above python's own resident bytes and below one 60 MiB allocation: the child stands until the cell
	// crosses, and the child the reset spawns stands again.
	const reg = makeContainerRegistry(makeDeps({ log: () => {} }), { maxMemoryMiB: 25 });
	const opened = reg.openContainer("lean", "python", site);
	assert.ok(opened.ok, "the open was refused: " + JSON.stringify(opened));
	const record = reg.containers.get("lean");
	assert.equal(record.env.maxMemoryMiB, 25, "the registry did not arm the container's bound with the option it was given");
	// The cell that crosses the bound is reset; the answer it gets names the memory bound.
	const over = await record.env.execute("x = bytearray(60 * 1024 * 1024)" + String.fromCharCode(10) + "import time" + String.fromCharCode(10) + "time.sleep(1.2)" + String.fromCharCode(10) + "print('lean-cell')");
	assert.ok(over.isError, "the python container was not reset by its bound: " + JSON.stringify(over));
	assert.ok(/memory/i.test(over.text ?? ""), "the reset does not name the memory bound: " + JSON.stringify(over.text));
	// The next cell runs at the directory the container was opened at - the reset preserves it. The core's reset
	// ends the child gracefully, so a cell that arrives inside the dying window answers the core's exit line and
	// the next cell spawns the child the reset left room for: the retry stands for the session's next call, which
	// is this cell answered after the window closes.
	const probe = "import os" + String.fromCharCode(10) + "print(os.getcwd())";
	let after;
	for (let attempt = 0; attempt < 15; attempt++) {
		after = await record.env.execute(probe);
		if (!after.isError) break;
		await new Promise((resolveSleep) => setTimeout(resolveSleep, 200));
	}
	assert.ok(!after.isError, "the cell after the reset never ran: " + JSON.stringify(after));
	assert.ok((after.text ?? "").includes(site), "the container did not stand at its opened directory after the reset: " + JSON.stringify(after.text));
	reg.closeContainer("lean");
});
