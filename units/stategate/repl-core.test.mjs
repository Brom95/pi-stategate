// Row 1.1 of a-repl-door-the-codemode-block-names: the vendored core stands under units/workbench/repl/ - every
// file names its source and licence - and a REPL is built from it: two calls, the second reads the value the
// first defined.
//
// Gates:
//   bun test --timeout 30000 units/workbench/repl-core.test.mjs   - the attribution reading, and the live build
//     where the host can carry it
//   node --test units/workbench/repl-core.test.mjs                - the live build, always
//
// The live build runs under both hosts. The runtime's child is the machine's node either way, and the
// parent's IPC channel carries the child's protocol under bun and node alike. (A bun parent drops messages
// serialized with node's "advanced" serialization - measured 2026-12-18 - so node-repl.ts sets that option
// only when the host is node; re-measured after that fix, a bun parent's execute draws the done reply.) The
// live build runs wherever the suite runs, not only under node.
//
// Red first: units/workbench/repl/ held no node-repl.ts, so the build answered nothing to call.

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPL_DIR = join(HERE, "repl");
const VENDORED = [
	"node-repl.ts",
	"node-repl-child.mjs",
	"tools-proxy.mjs",
	"repl-memory.ts",
	"images.ts",
	join("vendor", "pi-codemode", "names.js"),
];

test("every vendored file names its source and licence", () => {
	for (const rel of VENDORED) {
		const head = readFileSync(join(REPL_DIR, rel), "utf8").slice(0, 1500);
		assert.ok(head.includes("pi-repl-mode"), rel + ": no attribution to pi-repl-mode in its head");
		assert.ok(head.includes("0.2.0"), rel + ": no source version in its head");
		assert.ok(head.includes("MIT"), rel + ": no licence named in its head");
	}
});

test("a second call reads the value the first defined", async () => {
	const { NodeReplRuntime } = await import("./repl/node-repl.ts");
	const dir = mkdtempSync(join(tmpdir(), "repl-core-test-"));
	const runtime = new NodeReplRuntime({ cwd: dir, defaultTimeout: 60 });
	try {
		const first = await runtime.execute("const x = 6 * 7;");
		assert.ok(!first.isError, "the first call errored: " + (first.details.error ?? ""));
		const second = await runtime.execute("console.log(x)");
		assert.ok(!second.isError, "the second call errored: " + (second.details.error ?? ""));
		const answer = second.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
		assert.ok(answer.includes("42"), "the second call did not answer 42: " + JSON.stringify(answer));
	} finally {
		runtime.close();
		rmSync(dir, { recursive: true, force: true });
	}
});

test("a captured image is answered under either host", async () => {
	const { NodeReplRuntime } = await import("./repl/node-repl.ts");
	const dir = mkdtempSync(join(tmpdir(), "repl-image-test-"));
	const runtime = new NodeReplRuntime({ cwd: dir, outputDir: dir, defaultTimeout: 30 });
	try {
		// A 1x1 GIF as a data URI. image() takes base64 data URIs, and the bytes must survive the IPC
		// channel to the parent. Under a bun host the channel runs on the default serialization, which
		// delivers a Buffer as { type: "Buffer", data: number[] }; node-repl.ts revives it, so the image
		// block carries the bytes of the GIF and not the stringification of a degraded object.
		const gif = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
		const result = await runtime.execute(`image(${JSON.stringify(gif)})`);
		assert.ok(!result.isError, `the image cell errored: ${result.details.error ?? ""}`);
		const images = result.content.filter((block) => block.type === "image");
		assert.equal(images.length, 1, "the cell did not answer an image block");
		assert.equal(images[0].mimeType, "image/gif", "image/gif");
		assert.ok(!images[0].data.includes("[object Object]"), `the image bytes did not survive the channel: ${images[0].data.slice(0, 40)}`);
		assert.ok(images[0].data.startsWith("R0lGODlhAQABAIA"), `the image data is not the base64 of the GIF: ${images[0].data.slice(0, 40)}`);
	} finally {
		runtime.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
