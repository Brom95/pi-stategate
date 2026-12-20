// Row 1.1 of the-next-cell-after-a-reset-gets-a-fresh-child: the core's reset path ends a child with an
// asynchronous kill, and until the child's exit event fires the runner's ensure() still returns that dying child -
// a cell sent immediately after the reset must run in the fresh child, not answer the dying child's exit line.
import test from "node:test";
import assert from "node:assert/strict";

const { PersistentEnv } = await import("./persistent-env.ts");
const { PythonRunner } = await import("./python-runner.ts");
const { BashRunner } = await import("./bash-runner.ts");
const { NodeReplRuntime } = await import("./node-repl.ts");
const { mkdtempSync, rmSync } = await import("node:fs");
const { tmpdir } = await import("node:os");
const { join } = await import("node:path");

function textOf(result) {
	return result.text ?? "";
}

test("a cell sent immediately after a memory reset runs in the fresh child", async () => {
	// A bound above python's own resident bytes and below one 60 MiB allocation: the child stands until the cell
	// crosses, and the child the reset spawns stands again.
	const pyEnv = new PersistentEnv(new PythonRunner({}), { maxMemoryMiB: 25, defaultTimeout: 30 });
	try {
		const over = await pyEnv.execute(
			"x = bytearray(60 * 1024 * 1024)" + String.fromCharCode(10) +
			"import time" + String.fromCharCode(10) +
			"time.sleep(1.2)" + String.fromCharCode(10) +
			"print('over')",
		);
		assert.ok(over.isError, "the crossing cell was not reset by its bound: " + JSON.stringify(over));
		assert.ok(/memory/i.test(textOf(over)), "the reset does not name the memory bound: " + JSON.stringify(textOf(over)));
		// Immediately after the reset - inside the dying window: the next cell runs in the fresh child.
		const next = await pyEnv.execute("print('fresh-cell')");
		assert.ok(!next.isError, "the cell after the reset answered the dying child's line instead of running in the fresh child: " + JSON.stringify(next));
		assert.ok(textOf(next).includes("fresh-cell"), "the fresh child did not answer: " + JSON.stringify(textOf(next)));
	} finally {
		pyEnv.close();
	}
});

// Row 2.1 of the-next-cell-after-a-reset-gets-a-fresh-child: the same dying window against a bash env. A bash cell
// that grows its own resident bytes past the bound is reset, and the cell sent immediately after the reset runs in
// the fresh child instead of answering the dying child's exit line.
test("a cell sent immediately after a memory reset runs in the fresh bash child", async () => {
	const bashEnv = new PersistentEnv(new BashRunner({}), { maxMemoryMiB: 25, defaultTimeout: 30 });
	try {
		// The command substitution holds 60 MiB in a bash variable, so the child's resident bytes cross the bound
		// while the cell sleeps; the watcher resets it.
		const over = await bashEnv.execute("big=$(head -c 60000000 /dev/zero | tr '\\0' 'x'); sleep 1.2; echo over");
		assert.ok(over.isError, "the crossing bash cell was not reset by its bound: " + JSON.stringify(over));
		assert.ok(/memory/i.test(textOf(over)), "the reset does not name the memory bound: " + JSON.stringify(textOf(over)));
		const next = await bashEnv.execute("echo fresh-cell");
		assert.ok(!next.isError, "the cell after the reset answered the dying bash child's line instead of running in the fresh child: " + JSON.stringify(next));
		assert.ok(textOf(next).includes("fresh-cell"), "the fresh bash child did not answer: " + JSON.stringify(textOf(next)));
	} finally {
		bashEnv.close();
	}
});

// Row 4.1 of the-next-cell-after-a-reset-gets-a-fresh-child: the js runtime's liveness check and exit handlers
// are read - _ensureChild returns the child only while it is alive, _killChild drops the child reference
// synchronously before the signal, and the termination handlers settle only the cell whose child they belong to.
// The same dying window is armed here: a js cell whose buffer crosses the bound is reset, and the cell sent
// immediately after the reset runs in the fresh js child.
test("a cell sent immediately after a memory reset runs in the fresh js child", async () => {
	const dir = mkdtempSync(join(tmpdir(), "reset-window-js-"));
	const runtime = new NodeReplRuntime({ cwd: dir, outputDir: dir, defaultTimeout: 30, maxMemoryMiB: 64 });
	try {
		// The buffer holds 150 MiB and the cell busy-waits, so the parent's 500 ms memory sample catches the
		// crossing while the cell is still active and resets it.
		const over = await runtime.execute(
			"const big = Buffer.alloc(150 * 1024 * 1024);" + String.fromCharCode(10) +
			"const t = Date.now(); while (Date.now() - t < 1500) {}" + String.fromCharCode(10) +
			"console.log('over')",
		);
		assert.ok(over.isError, "the crossing js cell was not reset by its bound: " + JSON.stringify(over.details));
		const next = await runtime.execute("console.log('fresh-cell')");
		assert.ok(!next.isError, "the cell after the reset answered the dying js child's line instead of running in the fresh child: " + JSON.stringify(next.details));
		const answer = next.content.filter((b) => b.type === "text").map((b) => b.text).join(String.fromCharCode(10));
		assert.ok(answer.includes("fresh-cell"), "the fresh js child did not answer: " + JSON.stringify(answer));
	} finally {
		runtime.close();
		rmSync(dir, { recursive: true, force: true });
	}
});

// Row 3.1 of the-next-cell-after-a-reset-gets-a-fresh-child: with the fresh child spawned while the old one is
// still dying, the old child's exit event must not clear or fail the newer cell's handler - the newer cell's
// output stands. The newer cell is started without awaiting, so its handler is active while the old child's exit
// event fires during it.
test("a dying old child cannot settle the newer cell's handler (python)", async () => {
	const pyEnv = new PersistentEnv(new PythonRunner({}), { maxMemoryMiB: 25, defaultTimeout: 30 });
	try {
		const over = await pyEnv.execute(
			"x = bytearray(60 * 1024 * 1024)" + String.fromCharCode(10) +
			"import time" + String.fromCharCode(10) +
			"time.sleep(1.2)" + String.fromCharCode(10) +
			"print('over')",
		);
		assert.ok(over.isError, "the crossing cell was not reset: " + JSON.stringify(over));
		const pending = pyEnv.execute("import time" + String.fromCharCode(10) + "time.sleep(0.6)" + String.fromCharCode(10) + "print('newer-cell')");
		// Let the old child's exit event fire while the newer cell's handler is still active.
		await new Promise((resolveWait) => setTimeout(resolveWait, 300));
		const next = await pending;
		assert.ok(!next.isError, "the old child's exit cleared or failed the newer cell's handler: " + JSON.stringify(next));
		assert.ok(textOf(next).includes("newer-cell"), "the newer cell's output did not stand: " + JSON.stringify(textOf(next)));
	} finally {
		pyEnv.close();
	}
});

test("a dying old child cannot settle the newer cell's handler (bash)", async () => {
	const bashEnv = new PersistentEnv(new BashRunner({}), { maxMemoryMiB: 25, defaultTimeout: 30 });
	try {
		const over = await bashEnv.execute("big=$(head -c 60000000 /dev/zero | tr '\\0' 'x'); sleep 1.2; echo over");
		assert.ok(over.isError, "the crossing bash cell was not reset: " + JSON.stringify(over));
		const pending = bashEnv.execute("sleep 0.6; echo newer-cell");
		await new Promise((resolveWait) => setTimeout(resolveWait, 300));
		const next = await pending;
		assert.ok(!next.isError, "the old child's exit cleared or failed the newer cell's handler: " + JSON.stringify(next));
		assert.ok(textOf(next).includes("newer-cell"), "the newer cell's output did not stand: " + JSON.stringify(textOf(next)));
	} finally {
		bashEnv.close();
	}
});
