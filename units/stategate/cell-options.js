// Row 1.1 of the-codemode-door-honours-the-options-line: the cell's own first-line options marker, read as pi's
// codemode source format carries it (the pi-codemode source module stands the prefix and the refusal shapes this
// follows). The door carries the one field it honours - timeout_ms - and refuses the rest by name: a bound the
// call cannot read is worse than no bound, because the cell would run believing it carried one.

export const OPTIONS_PREFIX = "// @options:";
/** The runtime's own timer bound (node-repl.ts MAX_TIMER_MS), which the marker's timeout carries to. */
export const MAX_TIMEOUT_MS = 2_147_483_647;
const SUPPORTED_FIELDS_TEXT = "`timeout_ms`";

/**
 * Reads a cell's first-line options marker. Answers { ok: true, options: { timeoutMs? } } for a cell that carries
 * no marker or a well-formed one, and { ok: false, error } - a refusal naming the marker's shape - for a marker
 * the door cannot honour: another door's field, malformed JSON, a non-object, or a timeout outside a positive
 * integer up to the runtime's bound.
 */
export function cellOptionsOf(code) {
	const firstLine = String(code).split("\n", 1)[0] ?? "";
	const trimmed = firstLine.trim();
	if (!trimmed.startsWith(OPTIONS_PREFIX)) return { ok: true, options: {} };

	const directive = trimmed.slice(OPTIONS_PREFIX.length).trim();
	let value;
	try {
		value = JSON.parse(directive);
	} catch (error) {
		return { ok: false, error: `@options must be valid JSON with supported fields ${SUPPORTED_FIELDS_TEXT}: ${error instanceof Error ? error.message : String(error)}` };
	}
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return { ok: false, error: `@options must be a JSON object with supported fields ${SUPPORTED_FIELDS_TEXT}` };
	}
	for (const key of Object.keys(value)) {
		if (key !== "timeout_ms") {
			return { ok: false, error: `@options only supports ${SUPPORTED_FIELDS_TEXT}; got \`${key}\`` };
		}
	}
	const { timeout_ms: timeoutMs } = value;
	if (timeoutMs !== undefined) {
		if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > MAX_TIMEOUT_MS) {
			return { ok: false, error: `@options field ` + "`timeout_ms`" + ` must be a positive integer up to ${MAX_TIMEOUT_MS}` };
		}
		return { ok: true, options: { timeoutMs } };
	}
	return { ok: true, options: {} };
}

/**
 * The cell's code with its first-line options marker removed. The marker is the door's directive, and `//` is no
 * comment in python or bash, so a marked python or bash cell runs on the code below the marker; the js runtime keeps
 * the marker, a comment in its own language, so its cell keeps its line numbers.
 */
export function stripOptionsMarker(code) {
	const text = String(code);
	const lines = text.split("\n");
	const first = (lines[0] ?? "").trim();
	return first.startsWith(OPTIONS_PREFIX) ? lines.slice(1).join("\n") : text;
}
