// The python stateful tool stands on the persistent-environment core (the-codemode-door-carries-a-runtime):
// a persistent python is a store of state, changed by cells in python. This gate runs the real child -
// the harness framing, the state that stands across cells, multi-line cells, and a raising cell framed.
//
// Gate: bun test --timeout 30000 units/workbench/repl/python-stateful-tool.test.mjs

import test from "node:test";
import assert from "node:assert/strict";

const { PersistentEnv } = await import("./persistent-env.ts");
const { PythonRunner } = await import("./python-runner.ts");

test("a python variable stands across cells", async () => {
	const env = new PersistentEnv(new PythonRunner(), { defaultTimeout: 30 });
	try {
		const first = await env.execute("x = 42");
		assert.equal(first.isError, undefined, "the first cell errored: " + (first.error ?? ""));
		const second = await env.execute("print('the answer is', x)");
		assert.equal(second.isError, undefined, "the second cell errored: " + (second.error ?? ""));
		assert.ok(second.text.includes("the answer is 42"), "the state did not stand: " + JSON.stringify(second.text));
	} finally {
		env.close();
	}
});

test("a multi-line cell works", async () => {
	const env = new PersistentEnv(new PythonRunner(), { defaultTimeout: 30 });
	try {
		const result = await env.execute("def double(n):\n    return n * 2\nprint(double(21))");
		assert.equal(result.isError, undefined, "the cell errored: " + (result.error ?? ""));
		assert.ok(result.text.includes("42"), "the multi-line cell did not answer: " + JSON.stringify(result.text));
	} finally {
		env.close();
	}
});

test("a raising cell frames its error with the traceback", async () => {
	const env = new PersistentEnv(new PythonRunner(), { defaultTimeout: 30 });
	try {
		const result = await env.execute("raise ValueError('boom')");
		assert.equal(result.isError, true, "a raising cell did not answer isError");
		assert.ok(result.text.includes("ValueError") || result.text.includes("boom"), "the traceback was not framed: " + JSON.stringify(result.text));
	} finally {
		env.close();
	}
});
