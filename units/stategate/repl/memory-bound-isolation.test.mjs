// The memory bound is the PersistentEnv core's, and every runtime the door carries stands on its own child, so the
// bound that resets the child which crosses it leaves the others standing. A python child stood on a 1 MiB bound
// crosses it at once - python's own resident bytes are over it - and is reset; a bash child under the default bound
// keeps the state its cells left.
//
//   bun test --timeout 60000 units/workbench/repl/memory-bound-isolation.test.mjs
import test from "node:test";
import assert from "node:assert/strict";

const { PersistentEnv } = await import("./persistent-env.ts");
const { PythonRunner } = await import("./python-runner.ts");
const { BashRunner } = await import("./bash-runner.ts");

function textOf(result) {
	return result.text ?? "";
}

test("the memory bound resets the child that crosses it and leaves another runtime's child standing", async () => {
	const bashEnv = new PersistentEnv(new BashRunner({}), { defaultTimeout: 30 });
	const pyEnv = new PersistentEnv(new PythonRunner({}), { maxMemoryMiB: 1, defaultTimeout: 30 });
	try {
		// The bash child under the default bound keeps its state across calls.
		const bashSet = await bashEnv.execute("marker=bash-stands");
		assert.ok(!bashSet.isError, "the bash set cell errored: " + textOf(bashSet));

		// The python child crossed a 1 MiB bound at once and is reset; the cell that ran in it answers the reset.
		const over = await pyEnv.execute("import time" + String.fromCharCode(10) + "time.sleep(1.2)" + String.fromCharCode(10) + "print('py-cell')");
		assert.ok(over.isError, "the python child was not reset by its bound: " + JSON.stringify(over));
		assert.ok(/memory/i.test(textOf(over)), "the reset does not name the memory bound: " + JSON.stringify(textOf(over)));

		// The bash child was left standing - its state survived the python child's reset.
		const bashAfter = await bashEnv.execute("echo $marker");
		assert.ok(!bashAfter.isError, "the bash read cell errored: " + textOf(bashAfter));
		assert.ok(textOf(bashAfter).includes("bash-stands"), "the bash child was reset too: " + JSON.stringify(textOf(bashAfter)));
	} finally {
		pyEnv.close();
		bashEnv.close();
	}
});
