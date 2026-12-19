// The bash stateful tool stands on the persistent-environment core (the-codemode-door-carries-a-runtime):
// a persistent bash is a store of state, changed by cells in bash. This gate runs the real child - the
// marker framing, the state that stands across cells, and a failed command framed as an error.
//
// Gate: bun test --timeout 30000 units/workbench/repl/bash-stateful-tool.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { PersistentEnv } = await import("./persistent-env.ts");
const { BashRunner } = await import("./bash-runner.ts");

test("a bash variable stands across cells", async () => {
	const dir = mkdtempSync(join(tmpdir(), "pi-bash-state-"));
	const env = new PersistentEnv(new BashRunner({ cwd: dir }), { defaultTimeout: 30 });
	try {
		const first = await env.execute("answer=42");
		assert.equal(first.isError, undefined, "the first cell errored: " + (first.error ?? ""));
		const second = await env.execute("echo the answer is $answer");
		assert.equal(second.isError, undefined, "the second cell errored: " + (second.error ?? ""));
		assert.ok(second.text.includes("the answer is 42"), "the state did not stand: " + JSON.stringify(second.text));
	} finally {
		env.close();
		rmSync(dir, { recursive: true, force: true });
	}
});

test("a cell runs in the configured cwd", async () => {
	const dir = mkdtempSync(join(tmpdir(), "pi-bash-cwd-"));
	const env = new PersistentEnv(new BashRunner({ cwd: dir }), { defaultTimeout: 30 });
	try {
		const result = await env.execute("pwd");
		assert.equal(result.isError, undefined, "the cell errored: " + (result.error ?? ""));
		assert.ok(result.text.includes("pi-bash-cwd-"), "pwd was not the configured cwd: " + JSON.stringify(result.text));
	} finally {
		env.close();
		rmSync(dir, { recursive: true, force: true });
	}
});

test("a failed command frames its error with the stderr tail", async () => {
	const dir = mkdtempSync(join(tmpdir(), "pi-bash-err-"));
	const env = new PersistentEnv(new BashRunner({ cwd: dir }), { defaultTimeout: 30 });
	try {
		const result = await env.execute("echo oops >&2; false");
		assert.equal(result.isError, true, "a failed command did not answer isError");
		assert.ok(result.text.includes("oops"), "the stderr tail was not framed: " + JSON.stringify(result.text));
	} finally {
		env.close();
		rmSync(dir, { recursive: true, force: true });
	}
});

// The kill leak of 2026-12-19: a non-TTY bash -i ignores SIGTERM and SIGINT, so a graceful kill left
// the child alive with its pipes open and the process over the core hung until its bound - 3 runs of
// 3. The runner now ends the child with SIGKILL whatever the request asked, and this gate holds it:
// a script that closes its environment exits on its own, with no forced exit and no bound reached.
test("closing the environment ends the child and the process exits on its own", async () => {
	const dir = mkdtempSync(join(tmpdir(), "pi-bash-exit-"));
	const script = join(dir, "exit-probe.mjs");
	writeFileSync(script, [
		"const { PersistentEnv } = await import(" + JSON.stringify(new URL("./persistent-env.ts", import.meta.url).href) + ");",
		"const { BashRunner } = await import(" + JSON.stringify(new URL("./bash-runner.ts", import.meta.url).href) + ");",
		"const env = new PersistentEnv(new BashRunner({ cwd: " + JSON.stringify(dir) + " }), { defaultTimeout: 10 });",
		"const r = await env.execute(" + JSON.stringify("echo alive") + ");",
		"if (r.isError) { console.error(\"cell errored: \" + (r.error || \"?\")); process.exit(1); }",
		"env.close();",
		"console.log(" + JSON.stringify("closed without a forced exit") + ");",
	].join("\n"));
	const { spawn } = await import("node:child_process");
	const child = spawn(process.execPath, [script], { stdio: ["ignore", "pipe", "pipe"] });
	let out = "";
	let err = "";
	child.stdout.on("data", (d) => (out += String(d)));
	child.stderr.on("data", (d) => (err += String(d)));
	const code = await new Promise((done) => {
		const timer = setTimeout(() => { child.kill("SIGKILL"); done(-1); }, 20000);
		child.on("close", (c) => { clearTimeout(timer); done(c); });
	});
	assert.equal(code, 0, "the process over the core did not exit on its own (code " + code + "): " + err);
	assert.ok(out.includes("closed without a forced exit"), "the probe did not reach its end: " + out);
	rmSync(dir, { recursive: true, force: true });
});
