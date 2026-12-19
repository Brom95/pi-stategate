// Row 1.2 of the-repl-door-carries-a-persistent-env-directory. The door's ensureRuntime already reads
// deps.replEnvDir on every call and hands it to the runtime - the reset test drove that reading through an
// override. This test drives the door with the production provider instead (no replEnvDir override): the
// runtime the door spawns receives the env directory under the agent home, and when the home moves between
// calls the next runtime receives the moved directory - the reading stands on every call, not on the first.
//
//   bun test --timeout 30000 units/workbench/the-repl-door-hands-the-runtime-the-env-directory.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { makeDeps, default as activate } from "./index.ts";

function hostFixture(mode) {
	const registered = [];
	const pi = {
		registerTool: (tool) => { registered.push(tool); },
		on: () => undefined,
		getSettings: () => (mode === null ? undefined : { codemode: { mode } }),
		getAllTools: () => registered,
		getActiveTools: () => ["codemode", "tool_search"],
		setActiveTools: () => undefined,
	};
	return { pi, registered };
}

// A runtime stand that records the options the door spawned it with and answers every cell cleanly.
function makeCapturingFactory(spawned) {
	return (options) => {
		spawned.push(options);
		return {
			async execute() { return { isError: false, content: [{ type: "text", text: "ok" }], details: {} }; },
			close() {},
		};
	};
}

test("the door hands the runtime the production env directory on every call", async () => {
	const firstHome = mkdtempSync(join(tmpdir(), "repl-env-first-"));
	const secondHome = mkdtempSync(join(tmpdir(), "repl-env-second-"));
	const saved = process.env.PI_CODING_AGENT_DIR;
	const spawned = [];
	const f = hostFixture("repl");
	try {
		process.env.PI_CODING_AGENT_DIR = firstHome;
		activate(f.pi, makeDeps({ log: () => {}, replRuntimeFactory: makeCapturingFactory(spawned) }));
		const door = f.registered.find((tool) => tool.name === "codemode");
		assert.ok(door, "no codemode door stands registered under repl");

		const first = await door.execute("call-1", { code: "1" });
		assert.ok(!first.isError, "the session's first call errored: " + JSON.stringify(first.details ?? {}));
		assert.equal(spawned.length, 1, "the first call did not spawn the runtime");
		assert.equal(
			spawned[0].envDir,
			join(firstHome, "repl-env"),
			"the first runtime was not spawned with the env directory under the agent home: " + JSON.stringify(spawned[0].envDir ?? null),
		);

		process.env.PI_CODING_AGENT_DIR = secondHome; // the agent home moves between the session's turns.
		const second = await door.execute("call-2", { code: "1" });
		assert.ok(!second.isError, "the session's second call errored: " + JSON.stringify(second.details ?? {}));
		assert.equal(spawned.length, 2, "the moved home did not reset the runtime (spawns=" + spawned.length + ")");
		assert.equal(
			spawned[1].envDir,
			join(secondHome, "repl-env"),
			"the second runtime did not receive the moved env directory: " + JSON.stringify(spawned[1].envDir ?? null),
		);
		if (typeof door.close === "function") door.close();
	} finally {
		if (saved === undefined) delete process.env.PI_CODING_AGENT_DIR;
		else process.env.PI_CODING_AGENT_DIR = saved;
		rmSync(firstHome, { recursive: true, force: true });
		rmSync(secondHome, { recursive: true, force: true });
	}
});
