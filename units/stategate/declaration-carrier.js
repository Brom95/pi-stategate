// units/workbench/declaration-carrier.js - the tool that carries the loadout decision.
// Row 3.7 of the-system-prompt-holds-rules-not-tool-or-skill-lists, on the reader's words of 2026-11-30: "instead of the
// declaration there must be our rules text" and his word for the mechanism - a carrier of the prepareLoadout hook.
//
// Why a tool is needed at all: agent-session.js fills _hiddenDeclarations only from prepareLoadout hooks
// (agent-session.js:1273-1290) and writes options.hiddenTools from that set (agent-session.js:1379, 1397), so a
// before_agent_start handler cannot take a declaration out by editing the options it is handed. The hook stands on
// a tool in the active set (agent-session.js:1253-1256), and a hook that hides a declaration leaves the tool
// active and callable - which is what this machine needs: the run reaches tools through a codemode script, and the
// standing text in front of it is ours.
//
// The carrier is registered with exposure "model-only" (docs/extensions.md, Tool Exposure): activating it on
// registration is what makes its hook run, and "never callable" is what keeps it out of the script's reach. Its own
// declaration is hidden by its own hook, so the request is left with the one declaration the machine's text cannot
// replace - the script door itself.

// The one declaration a script-only session cannot do without: without it the run has no way to call anything.
export const KEEP_DECLARED = "codemode";
// The second declaration the run calls directly: the container tool opens, lists and closes the named persistent
// containers (row 1.2 of the-door-holds-a-named-container-per-project). Every other declaration stays hidden behind
// the door, reachable only through its nested calls.
export const KEEP_DECLARED_CONTAINER = "container";

// The calls the standing rules name are read by the caller (units/workbench/index.ts reads them from the live
// machine rules text) and written here into the description of the one declaration that stays.
export function scriptDoorDescription(spans, sentences) {
	const named = (Array.isArray(spans) ? spans : []).filter((span) => typeof span === "string" && span.length > 0);
	const carried = (Array.isArray(sentences) ? sentences : []).filter((sentence) => typeof sentence === "string" && sentence.trim().length > 0).map((sentence) => sentence.trim());
	if (named.length === 0) return "";
	return "This tool runs the script a step is written in: every tool call this machine makes goes through it as "
		+ "`await tools.<name>({ ...args })`, where <name> names a tool this process reports and { ...args } is the "
		+ "shape that tool's own declaration asks for. The calls the machine's standing rules name: "
		+ named.map((span) => "`" + span + "`").join(", ") + "."
		+ (carried.length ? " " + carried.join(" ") : "");
}

export function declarationCarrierTool(deps, standingCalls, standingRules, standingText) {
	let reported = "";
	return {
		name: "prompt_surface",
		description: "Carries this machine's loadout decision: it states which tool declarations leave the request. The run is not meant to call it, and a call answers with the standing sentence about the script door.",
		promptSnippet: "carries the loadout decision; not for calling.",
		exposure: "model-only",
		parameters: { type: "object", properties: {}, required: [] },
		execute: async () => ({
			content: [{ type: "text", text: "This tool carries the loadout decision. Every tool call goes through a codemode script; a tool the session was not shown is asked for with await tools.find_tool({ query })." }],
		}),
		prepareLoadout: (loadout) => {
			const listed = (loadout && Array.isArray(loadout.declared)) ? loadout.declared : [];
			const declared = listed.map((tool) => String((tool && tool.name) || ""));
			const names = declared.filter((name) => name !== "" && name !== KEEP_DECLARED && name !== KEEP_DECLARED_CONTAINER);
			const line = names.join(", ");
			const spans = typeof standingCalls === "function" ? (standingCalls() || []) : [];
			const rules = typeof standingRules === "function" ? (standingRules() || []) : [];
			// The description that reaches the model is the composed text itself, which standingCallShapeTextOf already
			// makes mode-aware - the repl variant under a repl session, the built-in variant under on and only. It used
			// to be rebuilt here from the spans and the two rule sentences, and that rebuild threw the door's own
			// description away: measured 2026-12-18, a repl session's door carried 5650 characters of composed text and
			// the request was handed a 1009-character summary of it, which named neither the tool nor its `code`
			// parameter and said nothing about a call being written inside the cell. So the summary stands as the
			// fallback for a reading that composes no text, and never beside one.
			const composed = typeof standingText === "function" ? String(standingText() || "") : "";
			const description = composed || scriptDoorDescription(spans, rules);
			const now = line + " | calls: " + (Array.isArray(spans) ? spans.join(" ") : "") + " | rules: " + (Array.isArray(rules) ? rules.join(" ") : "");
			if (now !== reported) {
				reported = now;
				deps.log("prompt surface: " + names.length + " declaration(s) leave the request, " + KEEP_DECLARED + " stays declared (" + line + "), its description names " + (Array.isArray(spans) ? spans.length : 0) + " call(s) and " + (Array.isArray(rules) ? rules.length : 0) + " rule sentence(s) read from the standing rules: " + (Array.isArray(spans) ? spans.join(" | ") : "none") + " | sentences: " + (Array.isArray(rules) && rules.length ? String(rules.join(" | ")).slice(0, 240) : "none"));
			}
			const out = { hiddenDeclarations: names };
			if (description) out.descriptions = { [KEEP_DECLARED]: description };
			return out;
		},
	};
}
