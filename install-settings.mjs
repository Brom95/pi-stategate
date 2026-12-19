#!/usr/bin/env node
// install-settings.mjs - the codemode settings the stategate installer keeps in step.
//
// Row 1.8 of stategate-carries-the-script-door (pi-workbench store): the stategate installer ships the door and
// keeps codemode.mode and the built-in door entry (-builtin:codemode) in step, and writes no rule lines. Pi
// resolves any codemode.mode it does not know to its default (dist/extensions/codemode/index.js:14), so while the
// mode is "repl" - the mode that puts stategate's door up - the built-in codemode stands disabled by the
// extensions entry "-builtin:codemode", and when the mode leaves repl that one entry leaves. The reader's own
// extensions entries stand byte for byte; an emptied array leaves no key behind.
//
// The codemode block stategate maintains: codemode.mode stands as one of "on", "only" and "repl" and is written
// over only when it stands none or a wrong one - "repl", the mode that puts the door up, is what a block standing
// none is given - and codemode.inlineBudget 0, which keeps the codemode description to namespaces. defaultTools
// and every other setting belong to the workbench or the reader, and this installer does not touch them.
//
// Run: node install-settings.mjs --agent-dir <agent home> [--check]

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const argv = process.argv.slice(2);
function flagValue(name) {
	const equal = argv.find((arg) => arg.startsWith(`${name}=`));
	if (equal) { return equal.slice(name.length + 1); }
	const at = argv.indexOf(name);
	return at !== -1 && argv[at + 1] !== undefined ? String(argv[at + 1]) : "";
}

const agentDir = flagValue("--agent-dir");
const check = argv.includes("--check");
if (agentDir === "") {
	process.stderr.write("install-settings: --agent-dir <agent home> is needed\n");
	process.exit(2);
}
const file = join(agentDir, "settings.json");

let settings = {};
if (existsSync(file)) {
	try {
		settings = JSON.parse(readFileSync(file, "utf8"));
	} catch {
		process.stdout.write(`settings: settings.json is not readable json  (${file})\n`);
		process.exit(1);
	}
}

const VALID_MODES = ["on", "only", "repl"];
const DEFAULT_MODE = "repl";

const wanted = [
	{ name: "codemode.mode", value: DEFAULT_MODE, read: (s) => s.codemode?.mode, holds: (v) => VALID_MODES.includes(v) },
	{ name: "codemode.inlineBudget", value: 0, read: (s) => s.codemode?.inlineBudget },
];

function writePath(target, path, value) {
	const parts = path.split(".");
	let cursor = target;
	for (let index = 0; index < parts.length - 1; index += 1) {
		if (typeof cursor[parts[index]] !== "object" || cursor[parts[index]] === null) { cursor[parts[index]] = {}; }
		cursor = cursor[parts[index]];
	}
	cursor[parts.at(-1)] = value;
}

let written = 0;
let stood = 0;
const wrong = [];
for (const item of wanted) {
	const current = item.read(settings);
	const ok = item.holds ? item.holds(current) : current === item.value;
	if (ok) { stood += 1; continue; }
	wrong.push(item.name + (current === undefined ? " missing" : ` stands as ${JSON.stringify(current)}`));
	if (check) { continue; }
	writePath(settings, item.name, item.value);
	written += 1;
}

// The built-in codemode stands disabled while the mode is repl, and the one disabling entry leaves when the mode
// does not. The effective mode is the one the install leaves standing: the current mode when it is valid, else the
// default this installer writes - so a --check over a block standing no mode reads the same pair the install would
// leave. The reader's own extensions entries stand byte for byte.
const BUILTIN_CODEMODE_OFF = "-builtin:codemode";
const currentMode = settings.codemode?.mode;
const effectiveMode = VALID_MODES.includes(currentMode) ? currentMode : DEFAULT_MODE;
const extensions = Array.isArray(settings.extensions) ? settings.extensions.slice() : [];
if (effectiveMode === "repl") {
	if (!extensions.includes(BUILTIN_CODEMODE_OFF)) {
		if (check) { wrong.push("extensions missing " + BUILTIN_CODEMODE_OFF + " while the mode is repl"); }
		else { extensions.push(BUILTIN_CODEMODE_OFF); settings.extensions = extensions; written += 1; }
	} else { stood += 1; }
} else if (extensions.includes(BUILTIN_CODEMODE_OFF)) {
	if (check) { wrong.push("extensions still holds " + BUILTIN_CODEMODE_OFF + " while the mode stands " + JSON.stringify(currentMode)); }
	else {
		const kept = extensions.filter((entry) => entry !== BUILTIN_CODEMODE_OFF);
		if (kept.length === 0) { delete settings.extensions; } else { settings.extensions = kept; }
		written += 1;
	}
}

if (!check && written > 0) { writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`); }
process.stdout.write(`settings: ${written} written, ${stood} already standing  (${file})\n`);
if (check && wrong.length > 0) { process.stdout.write(`settings wrong: ${wrong.join("; ")}\n`); }
process.exitCode = check && wrong.length > 0 ? 1 : 0;
