// The persistent-environment core stands under the js, python and bash stateful tools and the codemode
// runtimes (the-codemode-door-carries-a-runtime). A runtime is a store of state; this gate drives the
// core's machinery with a runner that lets the test complete each cell by hand - the FIFO queue, the
// per-cell timeout, the output framing, the truncation spill and close - without a child process.
//
// Gate: bun test --timeout 30000 units/workbench/repl/persistent-env-core.test.mjs
//
// Red first: units/workbench/repl/persistent-env.ts held no core, so nothing answered a call.

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { PersistentEnv } = await import("./persistent-env.ts");

const flush = () => new Promise((resolve) => setImmediate(resolve));

// A runner that records the source it was handed and lets the test drive completion - the state store's
// face, without a child.
class ManualRunner {
	pid = undefined;
	connected = true;
	runOrder = [];
	current = null;
	killCalls = 0;
	disposeCalls = 0;
	ensure() {
		return { exitCode: null, signalCode: null };
	}
	run(cellId, source, handlers) {
		this.runOrder.push(source);
		this.current = { cellId, handlers };
	}
	complete(output, ok = true) {
		this.current.handlers.onOutput(output);
		this.current.handlers.onDone({ ok });
	}
	done(ok, error) {
		this.current.handlers.onDone({ ok, error });
	}
	interrupt(cellId, reason) {
		if (this.current && this.current.cellId === cellId) this.current.handlers.onDone({ ok: false, error: reason });
	}
	kill() {
		this.connected = false;
		this.killCalls++;
	}
	dispose() {
		this.disposeCalls++;
	}
}

test("execute frames the output the state produced", async () => {
	const runner = new ManualRunner();
	const env = new PersistentEnv(runner, { defaultTimeout: null });
	try {
		const pending = env.execute("1 + 1");
		await flush();
		runner.complete("2");
		const result = await pending;
		assert.equal(result.text, "2");
		assert.equal(result.isError, undefined);
		assert.equal(result.timedOut, false);
	} finally {
		env.close();
	}
});

test("a second call joins the queue and starts after the first settles", async () => {
	const runner = new ManualRunner();
	const env = new PersistentEnv(runner, { defaultTimeout: null });
	try {
		const first = env.execute("cell-one");
		const second = env.execute("cell-two");
		await flush();
		assert.deepEqual(runner.runOrder, ["cell-one"], "the second call started before the first settled");
		runner.complete("out-one");
		const r1 = await first;
		await flush();
		assert.deepEqual(runner.runOrder, ["cell-one", "cell-two"], "the queued call did not start");
		runner.complete("out-two");
		const r2 = await second;
		assert.equal(r1.text, "out-one");
		assert.equal(r2.text, "out-two");
	} finally {
		env.close();
	}
});

test("the per-cell timeout cuts a cell that never settles", async () => {
	const runner = new ManualRunner();
	const env = new PersistentEnv(runner, { defaultTimeout: null });
	try {
		const pending = env.execute("sleep forever", { timeoutMs: 40 });
		await flush();
		const result = await pending;
		assert.equal(result.timedOut, true, "the cut did not mark the cell timed out");
		assert.equal(result.isError, true);
	} finally {
		env.close();
	}
});

test("long output is truncated and spilled to the output directory", async () => {
	const runner = new ManualRunner();
	const dir = mkdtempSync(join(tmpdir(), "pi-env-core-"));
	const env = new PersistentEnv(runner, { defaultTimeout: null, outputDir: dir, maxViewChars: 10 });
	try {
		const pending = env.execute("produce a lot");
		await flush();
		runner.complete("x".repeat(50));
		const result = await pending;
		assert.equal(result.truncated, true);
		assert.ok(result.fullOutputPath, "no spill path named");
		assert.ok(existsSync(result.fullOutputPath), "the spill file was not written");
		assert.equal(readFileSync(result.fullOutputPath, "utf8"), "x".repeat(50));
		assert.ok(result.text.includes("[Output truncated."), "the cut did not name the truncation");
	} finally {
		env.close();
		rmSync(dir, { recursive: true, force: true });
	}
});

test("a cell that produced nothing answers (no output)", async () => {
	const runner = new ManualRunner();
	const env = new PersistentEnv(runner, { defaultTimeout: null });
	try {
		const pending = env.execute("silent");
		await flush();
		runner.complete("");
		const result = await pending;
		assert.equal(result.text, "(no output)");
	} finally {
		env.close();
	}
});

test("a failed cell answers isError with its error", async () => {
	const runner = new ManualRunner();
	const env = new PersistentEnv(runner, { defaultTimeout: null });
	try {
		const pending = env.execute("boom");
		await flush();
		runner.done(false, "NameError: name 'x' is not defined");
		const result = await pending;
		assert.equal(result.isError, true);
		assert.ok(result.text.includes("NameError"), "the error text was not framed");
	} finally {
		env.close();
	}
});

test("close ends the store and refuses further cells", async () => {
	const runner = new ManualRunner();
	const env = new PersistentEnv(runner, { defaultTimeout: null });
	env.close();
	assert.equal(env.closed, true);
	assert.ok(runner.killCalls >= 1, "close did not terminate the child");
	assert.ok(runner.disposeCalls >= 1, "close did not dispose the runner");
	await assert.rejects(env.execute("too late"), /closed/);
});
