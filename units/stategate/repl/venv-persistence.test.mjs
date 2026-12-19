// The venv (the-codemode-door-carries-a-runtime): the python runtime runs under a venv created on first use at
// envDir/pyvenv and reused after - the symmetrical stand of the node REPL's REPL_ENV directory. A pip install
// stands across resets and sessions and imports bare in a later session.
//
// Gate: bun test --timeout 180000 units/workbench/repl/venv-persistence.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { PersistentEnv } = await import("./persistent-env.ts");
const { PythonRunner, ensurePythonVenv } = await import("./python-runner.ts");

function textOf(result) {
	return result.text ?? "";
}

test("the python runtime runs under a venv that is created on first use and reused across sessions", async () => {
	const envDir = mkdtempSync(join(tmpdir(), "pi-venv-reuse-"));
	try {
		// The venv is stood on the first use, at envDir/pyvenv.
		const firstInterpreter = ensurePythonVenv(envDir);
		assert.ok(firstInterpreter, "the venv interpreter was not answered");
		assert.ok(firstInterpreter.includes(join("pyvenv")), "the venv is not at envDir/pyvenv: " + firstInterpreter);

		const env1 = new PersistentEnv(new PythonRunner({ envDir }), { defaultTimeout: 60 });
		const prefix1 = await env1.execute("import sys, os" + String.fromCharCode(10) + "print(os.path.realpath(sys.prefix))");
		assert.ok(!prefix1.isError, "the first session errored: " + textOf(prefix1));
		const venvPath = os_realpath(prefix1);
		env1.close();

		// A later session over the same env dir reuses the same venv - it is not stood again elsewhere.
		const env2 = new PersistentEnv(new PythonRunner({ envDir }), { defaultTimeout: 60 });
		const prefix2 = await env2.execute("import sys, os" + String.fromCharCode(10) + "print(os.path.realpath(sys.prefix))");
		assert.ok(!prefix2.isError, "the later session errored: " + textOf(prefix2));
		assert.equal(os_realpath(prefix2), venvPath, "the venv was not reused across sessions");
		assert.ok(venvPath.includes("pyvenv"), "the runtime did not run under the venv: " + venvPath);
		env2.close();
	} finally {
		rmSync(envDir, { recursive: true, force: true });
	}
});

// The first text line of a cell's answer, the venv path the cell printed.
function os_realpath(result) {
	return textOf(result).split(String.fromCharCode(10)).map((l) => l.trim()).filter(Boolean)[0] ?? "";
}

test("a pip install stands and imports bare in a later session", async () => {
	const envDir = mkdtempSync(join(tmpdir(), "pi-venv-persist-"));
	const wheelPath = join(envDir, "mypkg_test-0.1-py3-none-any.whl");
	try {
		// The first session stands the venv, builds a minimal wheel, and pip installs it into the venv.
		const installCell = [
			"import zipfile, subprocess, sys",
			"nl = chr(10)",
			"whl = " + JSON.stringify(wheelPath),
			"with zipfile.ZipFile(whl, \"w\") as z:",
			"    z.writestr(\"mypkg_test/__init__.py\", \"VALUE = 'hello-from-wheel'\" + nl)",
			"    z.writestr(\"mypkg_test-0.1.dist-info/METADATA\", \"Metadata-Version: 2.1\" + nl + \"Name: mypkg-test\" + nl + \"Version: 0.1\" + nl)",
			"    z.writestr(\"mypkg_test-0.1.dist-info/WHEEL\", \"Wheel-Version: 1.0\" + nl + \"Generator: manual\" + nl + \"Root-Is-Purelib: true\" + nl + \"Tag: py3-none-any\" + nl)",
			"    z.writestr(\"mypkg_test-0.1.dist-info/RECORD\", \"\")",
			"r = subprocess.run([sys.executable, \"-m\", \"pip\", \"install\", \"--no-index\", whl], capture_output=True, text=True)",
			"print(\"install rc\", r.returncode)",
		].join(String.fromCharCode(10));
		const env1 = new PersistentEnv(new PythonRunner({ envDir }), { defaultTimeout: 150 });
		const install = await env1.execute(installCell);
		assert.ok(!install.isError, "the install cell errored: " + textOf(install));
		assert.ok(textOf(install).includes("install rc 0"), "the pip install did not succeed: " + JSON.stringify(textOf(install)));
		env1.close();

		// A later session - a fresh child over the same venv - imports the package bare.
		const env2 = new PersistentEnv(new PythonRunner({ envDir }), { defaultTimeout: 60 });
		const later = await env2.execute("import mypkg_test; print(mypkg_test.VALUE)");
		assert.ok(!later.isError, "the later session errored: " + textOf(later));
		assert.ok(textOf(later).includes("hello-from-wheel"), "the pip install did not stand across sessions: " + JSON.stringify(textOf(later)));
		env2.close();
	} finally {
		rmSync(envDir, { recursive: true, force: true });
	}
});
