// Row 1.1 of the-codemode-door-honours-the-options-line: the cell's first-line marker, read whole. The reading
// carries the one field the door honours and refuses the rest by name - the shapes pi's codemode source format
// refuses, narrowed to what this door carries.
//
//   bun test --timeout 30000 units/workbench/cell-options.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { cellOptionsOf, MAX_TIMEOUT_MS } from "./cell-options.js";

test("a cell without a marker runs with no options", () => {
	const plain = cellOptionsOf("const a = 1;");
	assert.deepEqual(plain, { ok: true, options: {} }, "a plain cell was not read as carrying no options: " + JSON.stringify(plain));
	const markerNotFirst = cellOptionsOf("// a comment\n// @options: {\"timeout_ms\": 5000}");
	assert.deepEqual(markerNotFirst, { ok: true, options: {} }, "a marker below the first line was read as the cell's marker: " + JSON.stringify(markerNotFirst));
});

test("a well-formed marker carries its timeout to the call", () => {
	const day = cellOptionsOf('// @options: {"timeout_ms": 86400000}\nconsole.log(1);');
	assert.deepEqual(day, { ok: true, options: { timeoutMs: 86400000 } }, "the marker's timeout was not carried: " + JSON.stringify(day));
	const bounded = cellOptionsOf('// @options: {"timeout_ms": ' + MAX_TIMEOUT_MS + "}");
	assert.equal(bounded.ok, true, "the runtime's own bound was refused: " + JSON.stringify(bounded));
});

test("a marker the door cannot honour is refused by name", () => {
	const otherDoor = cellOptionsOf('// @options: {"max_output_tokens": 1000}');
	assert.equal(otherDoor.ok, false, "another door's field was honoured: " + JSON.stringify(otherDoor));
	assert.match(otherDoor.error, /only supports.*timeout_ms.*max_output_tokens/, "the refusal does not name the field and the one the door carries: " + otherDoor.error);

	const malformed = cellOptionsOf("// @options: {timeout_ms:}");
	assert.equal(malformed.ok, false, "malformed JSON was honoured: " + JSON.stringify(malformed));
	assert.match(malformed.error, /must be valid JSON/, "the malformed refusal does not name the shape: " + malformed.error);

	const notObject = cellOptionsOf("// @options: [1,2]");
	assert.equal(notObject.ok, false, "a non-object marker was honoured: " + JSON.stringify(notObject));

	const zero = cellOptionsOf('// @options: {"timeout_ms": 0}');
	assert.equal(zero.ok, false, "a zero timeout was honoured: " + JSON.stringify(zero));
	assert.match(zero.error, /positive integer/, "the timeout refusal does not name the bound: " + zero.error);

	const oversized = cellOptionsOf('// @options: {"timeout_ms": ' + (MAX_TIMEOUT_MS + 1) + "}");
	assert.equal(oversized.ok, false, "an oversized timeout was honoured: " + JSON.stringify(oversized));
});
