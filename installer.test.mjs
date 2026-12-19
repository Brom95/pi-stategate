// Row 1.8 of stategate-carries-the-script-door (pi-workbench store): the stategate installer stands as its own
// package of the agent home. It ships the package's files, keeps codemode.mode and the built-in door entry in
// step, writes no rule lines, and the installed copy it writes loads and registers the codemode door under repl.
//
//   bun test --timeout 60000 installer.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HERE = import.meta.dirname;
const EXT_INSTALL = join(HERE, "install-extension.sh");
const CHECKOUT = HERE;

function agentScratch() {
	const dir = mkdtempSync(join(tmpdir(), "stategate-agent-"));
	const log = join(dir, "pi-calls.log");
	const stub = join(dir, "pi");
	const listFile = join(dir, "pi-list.txt");
	const stubLines = [
		"#!/bin/sh",
		'echo "$@" >> ' + JSON.stringify(log),
		'if [ "$1" = "list" ]; then cat ' + JSON.stringify(listFile) + ' 2>/dev/null; exit 0; fi',
		'if [ "$1" = "remove" ] && [ ! -e ' + JSON.stringify(join(dir, "pi-immutable")) + ' ]; then',
		'  grep -v "$2" ' + JSON.stringify(listFile) + ' > ' + JSON.stringify(listFile) + '.tmp && mv ' + JSON.stringify(listFile) + '.tmp ' + JSON.stringify(listFile),
		'fi',
		"exit 0",
	];
	writeFileSync(stub, stubLines.join("\n") + "\n");
	chmodSync(stub, 0o755);
	return {
		dir: dir,
		pkg: join(dir, "packages", "pi-stategate"),
		record: join(dir, "packages", "pi-stategate", ".installed-record"),
		log: log,
		stub: stub,
		listFile: listFile,
	};
}

function runExt(a, s) {
	return spawnSync("bash", [EXT_INSTALL, "--agent-dir", s.dir, "--repo-dir", CHECKOUT, "--pi", s.stub].concat(a || []), { encoding: "utf8" });
}

function runSettings(agentDir, args) {
	return spawnSync("node", [join(HERE, "install-settings.mjs"), "--agent-dir", agentDir].concat(args || []), { encoding: "utf8" });
}

test("the installer writes the extension into the agent home as a package and records what it wrote", () => {
	const s = agentScratch();
	const ran = runExt([], s);
	assert.equal(ran.status, 0, ran.stdout + ran.stderr);
	const manifest = JSON.parse(readFileSync(join(s.pkg, "package.json"), "utf8"));
	assert((manifest.pi.extensions || []).some((p) => String(p).includes("units/stategate/index.ts")), "the installed manifest names no entry point: " + JSON.stringify(manifest.pi));
	for (const rel of ["units/stategate/index.ts", "units/stategate/discovery.ts", "units/stategate/unit-support-core.js", "units/stategate/cell-options.js", "units/stategate/declaration-carrier.js", "units/stategate/teaching.js", "units/stategate/repl/node-repl.ts", "units/stategate/repl/persistent-env.ts"]) {
		assert(existsSync(join(s.pkg, rel)), "the installed package holds no " + rel + ": " + ran.stdout);
	}
	assert(!existsSync(join(s.pkg, "rules")), "the installed package ships a rules directory, where the stategate installer writes no rule lines: " + join(s.pkg, "rules"));
	const lines = readFileSync(s.record, "utf8").trim().split("\n");
	assert(lines.length >= 7, "the record names too few of the files this installer wrote: " + lines.length);
	assert(lines.every((l) => String(l.split("\t")[2] || "").startsWith(CHECKOUT)), "a record line names no source in this checkout: " + lines.join(" | "));
	assert(readFileSync(s.log, "utf8").includes("install " + s.pkg), "the installer never asked the harness to declare the package it wrote: " + readFileSync(s.log, "utf8"));
	rmSync(s.dir, { recursive: true, force: true });
});

// The claim the row names: the installed copy - the bytes this installer wrote into the agent home - loads and
// registers the codemode door under repl, and registers no door under on or only, where pi's built-in keeps the
// session. The door is read from the installed copy, not the checkout.
test("the installed copy loads and registers the codemode door under repl and no door under on and only", async () => {
	const s = agentScratch();
	assert.equal(runExt([], s).status, 0);
	const mod = await import(join(s.pkg, "units", "stategate", "index.ts"));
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
	const repl = hostFixture("repl");
	mod.default(repl.pi, mod.makeDeps({ log: () => {} }));
	const replNames = repl.registered.map((t) => t.name);
	assert(replNames.includes("codemode"), "the installed copy registers no codemode door under repl; registered: " + JSON.stringify(replNames));
	for (const mode of ["on", "only"]) {
		const f = hostFixture(mode);
		mod.default(f.pi, mod.makeDeps({ log: () => {} }));
		const names = f.registered.map((t) => t.name);
		assert(!names.includes("codemode"), "the installed copy registers a door under mode " + mode + ", beside pi's built-in: " + JSON.stringify(names));
	}
	rmSync(s.dir, { recursive: true, force: true });
});

// Row 1.8: the installer keeps codemode.mode and the built-in door entry in step. While the mode is repl the
// built-in codemode stands disabled by the extensions entry -builtin:codemode, and when the mode leaves repl that
// one entry leaves. The reader's own extensions entries stand byte for byte.
test("the installer keeps codemode.mode and the built-in door entry in step", () => {
	const dir = mkdtempSync(join(tmpdir(), "stategate-settings-"));
	try {
		const settingsFile = join(dir, "settings.json");
		// mode repl → -builtin:codemode stands beside the reader's own entries
		writeFileSync(settingsFile, JSON.stringify({ extensions: ["my-own-extension"], codemode: { mode: "repl", inlineBudget: 0 } }, null, 2));
		assert.equal(runSettings(dir).status, 0);
		let after = JSON.parse(readFileSync(settingsFile, "utf8"));
		assert.deepEqual(after.extensions, ["my-own-extension", "-builtin:codemode"], "the reader's extensions entries did not stand byte for byte: " + JSON.stringify(after.extensions));
		assert.equal(after.codemode.mode, "repl", "the installer overwrote the repl mode: " + JSON.stringify(after.codemode));
		// mode leaves repl → the one disabling entry leaves, the reader's entries stand
		writeFileSync(settingsFile, JSON.stringify({ extensions: ["-builtin:codemode", "my-own-extension"], codemode: { mode: "only", inlineBudget: 0 } }));
		assert.equal(runSettings(dir).status, 0);
		after = JSON.parse(readFileSync(settingsFile, "utf8"));
		assert.deepEqual(after.extensions, ["my-own-extension"], "the disabling entry did not leave while the reader's entries stood: " + JSON.stringify(after.extensions));
		// a block standing no mode is given the mode that puts the door up, and the entry stands beside it
		writeFileSync(settingsFile, JSON.stringify({ extensions: ["my-own"] }));
		assert.equal(runSettings(dir).status, 0);
		after = JSON.parse(readFileSync(settingsFile, "utf8"));
		assert.equal(after.codemode.mode, "repl", "a block standing no mode was not given the repl mode: " + JSON.stringify(after.codemode));
		assert(after.extensions.includes("-builtin:codemode"), "the built-in was not disabled beside the repl mode: " + JSON.stringify(after.extensions));
		// a foreign setting stands untouched
		writeFileSync(settingsFile, JSON.stringify({ foreignSetting: { keptWhole: "as the reader wrote it" } }));
		assert.equal(runSettings(dir).status, 0);
		after = JSON.parse(readFileSync(settingsFile, "utf8"));
		assert.deepEqual(after.foreignSetting, { keptWhole: "as the reader wrote it" }, "the install rewrote a setting that is not its own: " + JSON.stringify(after));
		// --check passes over what the install left standing
		assert.equal(runSettings(dir, ["--check"]).status, 0, "--check refused what the install left standing");
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

// Row 1.8: the stategate installer writes no rule lines. It neither creates the machine rules text nor writes
// into the reader's own rules text - the machine's rules are the workbench's and the reader's to write.
test("the installer writes no rule lines", () => {
	const s = agentScratch();
	const rulesFile = join(s.dir, "MACHINE_RULES.md");
	const readerFile = join(s.dir, "RULES.md");
	const readerBefore = "# Reader\n- a rule the reader wrote himself\n";
	writeFileSync(readerFile, readerBefore);
	const ran = runExt([], s);
	assert.equal(ran.status, 0, ran.stdout + ran.stderr);
	assert(!existsSync(rulesFile), "the stategate installer wrote a machine rules text, where it writes no rule lines: " + rulesFile);
	assert(readFileSync(readerFile, "utf8") === readerBefore, "the stategate installer wrote into the reader's own rules text");
	assert(!/rules:/.test(ran.stdout), "the install answer names rule lines it does not write: " + ran.stdout);
	rmSync(s.dir, { recursive: true, force: true });
});

// The check answers what differs, and a copy somebody else edited is kept until --force.
test("the check names a differing copy, and an install over an edited copy is refused without --force", () => {
	const s = agentScratch();
	assert.equal(runExt([], s).status, 0);
	const edited = join(s.pkg, "units", "stategate", "declaration-carrier.js");
	writeFileSync(edited, "fixed in the installed copy by a run\n");
	const check = runExt(["--check"], s);
	assert.notEqual(check.status, 0, "a copy that is not what this checkout ships did not fail the check: " + check.stdout);
	assert(check.stdout.includes("differs") && check.stdout.includes("declaration-carrier.js"), "the differing file is not named: " + check.stdout);
	assert(readFileSync(edited, "utf8").includes("fixed in the installed copy"), "the check wrote over a copy it only reported on");
	const plain = runExt([], s);
	assert.notEqual(plain.status, 0, "an install over an edited copy ran without being told to: " + plain.stdout);
	const forced = runExt(["--force"], s);
	assert.equal(forced.status, 0, forced.stdout + forced.stderr);
	assert(!readFileSync(edited, "utf8").includes("fixed in the installed copy"), "--force installs the shipped bytes");
	rmSync(s.dir, { recursive: true, force: true });
});
