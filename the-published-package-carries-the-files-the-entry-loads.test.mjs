// The package ships the files the entry loads (change the-package-ships-the-files-the-entry-loads): the tarball
// npm pack carries must hold every file the import closure of units/stategate/index.ts reaches - the entry's
// siblings, the whole repl/ runtime and the child process beside it - because a package installed from the
// registry loads the entry, and the entry's first import resolves to a file the tarball must carry.
//
//   bun test --timeout 30000 the-published-package-carries-the-files-the-entry-loads.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = dirname(fileURLToPath(import.meta.url));

// Every relative import of a file, resolved the way the type resolution reads them: a ./x.js specifier reads the
// x.js sibling where one stands, and the x.ts sibling where the .js name is the type-resolution shape of a .ts
// file. Dynamic import() specifiers are followed the same way.
function closureOf(entryRel) {
	const seen = new Set();
	const queue = [entryRel];
	while (queue.length > 0) {
		const rel = queue.pop();
		if (seen.has(rel)) continue;
		seen.add(rel);
		const abs = join(ROOT, rel);
		const src = readFileSync(abs, "utf8");
		const specs = [];
		for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\b[^'"]*?from\s*["'](\.[^"']+)["']/g)) specs.push(m[1]);
		for (const m of src.matchAll(/\bimport\(\s*["'](\.[^"']+)["']\s*\)/g)) specs.push(m[1]);
		for (const spec of specs) {
			const base = resolve(dirname(abs), spec);
			const cands = [base, base + ".ts", base.replace(/\.js$/, ".ts"), base.replace(/\.js$/, ".mjs")];
			for (const cand of cands) {
				if (existsSync(cand) && cand.startsWith(ROOT)) {
					queue.push(cand.slice(ROOT.length + 1));
					break;
				}
			}
		}
	}
	return seen;
}

test("the published package carries every file the entry's import closure reaches", () => {
	const pack = JSON.parse(execFileSync("npm", ["pack", "--dry-run", "--json"], { cwd: ROOT, encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }));
	const tarballFiles = new Set(pack[0].files.map((f) => f.path));
	const closure = closureOf("units/stategate/index.ts");
	// the closure is not empty and carries the pieces the door is made of - a closure that read nothing would
	// pass the tarball assertion by carrying nothing
	assert.ok(closure.has("units/stategate/teaching.js"), "the closure walk read no teaching.js - the walk is broken");
	assert.ok(closure.has("units/stategate/repl/node-repl.ts"), "the closure walk read no node-repl.ts - the walk is broken");
	const missing = [...closure].filter((rel) => !tarballFiles.has(rel)).sort();
	assert.deepEqual(missing, [], "the package.json files field does not ship the files the entry loads: " + missing.join(", "));
});
