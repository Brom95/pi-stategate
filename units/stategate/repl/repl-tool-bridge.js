/**
 * The bridge that carries a REPL cell's tool calls to the host.
 *
 * A cell's tools.<name> call reaches the host through the bridge's nested call - pi's ctx.executeTool,
 * the pipeline the built-in codemode's nested calls run through - so the call carries the session's
 * hooks and is recorded on the result. The discovery globals read the session's tool inventory the way
 * the finding door reads it.
 *
 * This is the shape the vendored runtime reads (ReplToolBridge, repl/repl-types.ts). The catalog is
 * built the way pi-repl-mode's bridge builds it: a script names a tool by its codemode identifier and
 * the runtime syncs the catalog to the cell, so tools.<name> stands there.
 */
import { searchTools, findTools, renderSignature } from "../discovery.js";
import { toCodemodeIdentifier, findToolNamed } from "./vendor/pi-codemode/names.js";

let nextCatalogId = 1;

function truncateText(text, maxChars) {
	if (text.length <= maxChars) return text;
	return `${text.slice(0, Math.max(0, maxChars - 3))}...`;
}

function previewJson(value, maxChars) {
	if (value === undefined) return "";
	try {
		return truncateText(JSON.stringify(value) ?? "", maxChars);
	} catch {
		return "";
	}
}

// The text a nested outcome carries: its content blocks joined, the way the built-in door reads them.
function textOfOutcome(outcome) {
	const content = outcome && outcome.result && Array.isArray(outcome.result.content) ? outcome.result.content : [];
	return content
		.filter((block) => block && block.type === "text")
		.map((block) => String(block.text))
		.join("\n");
}

/**
 * Builds the bridge for one door execution. options:
 *   toolCallId - the door execution's id; every nested call carries it as its parent.
 *   ctx        - pi's tool context; ctx.executeTool runs the nested call.
 *   deps       - the workbench deps; sessionToolInventory feeds the catalog and the discovery calls.
 *   signal     - the execution's abort signal, threaded into every nested call.
 *   calls      - the shared record array the result reads (a fresh one when not given).
 *   onUpdate   - pi's live-update sink, fed with the running call records.
 */
export function makeReplToolBridge(options) {
	const { toolCallId, ctx, deps, signal, onUpdate } = options;
	const calls = options.calls || [];
	const inventory = deps.sessionToolInventory ? deps.sessionToolInventory() : null;
	const registered = (inventory && Array.isArray(inventory.registered)) ? inventory.registered : [];
	// The door and the carrier are not tools a cell calls: the door would recurse into itself and the
	// carrier carries no work of its own.
	const callable = registered.filter(
		(tool) => tool && typeof tool.name === "string" && tool.name !== "codemode" && tool.name !== "prompt_surface",
	);

	const byRawName = new Map();
	const byIdentifier = new Map();
	const allTools = [];
	const toolIdentifiers = [];
	for (const tool of callable) {
		const identifier = toCodemodeIdentifier(tool.name);
		if (!byRawName.has(tool.name)) byRawName.set(tool.name, tool);
		if (!byIdentifier.has(identifier)) {
			byIdentifier.set(identifier, tool);
			toolIdentifiers.push(identifier);
			allTools.push(Object.freeze({ name: identifier, description: typeof tool.description === "string" ? tool.description : "" }));
		}
	}
	const catalogId = nextCatalogId++;
	const rawToolNames = Object.freeze([...byRawName.keys()]);

	const publish = () => {
		if (onUpdate) onUpdate({ content: [], details: { calls: calls.map((call) => ({ ...call })) } });
	};

	let nextCallSeq = 0;
	const startCall = (name, args) => {
		if (signal && signal.aborted) throw new Error("Node REPL cell was cancelled before tool call started.");
		const record = { id: `${toolCallId}:nested:${++nextCallSeq}`, name, args: previewJson(args, 200), status: "running" };
		calls.push(record);
		publish();
		return { record, startedAt: Date.now() };
	};

	const runCall = async (row, name, args) => {
		row.record.name = name;
		try {
			const outcome = await ctx.executeTool(name, args ?? {}, { signal, parentToolCallId: toolCallId });
			if (outcome && outcome.toolCall && outcome.toolCall.id) row.record.id = outcome.toolCall.id;
			row.record.durationMs = Date.now() - row.startedAt;
			const text = textOfOutcome(outcome);
			if (outcome && outcome.isError) {
				row.record.status = (signal && signal.aborted) ? "cancelled" : "error";
				row.record.error = truncateText(text || `Tool "${name}" failed`, 500);
				publish();
				throw new Error(text || `Tool "${name}" failed`);
			}
			row.record.status = "ok";
			publish();
			return text;
		} catch (error) {
			if (row.record.status === "running") {
				row.record.durationMs = Date.now() - row.startedAt;
				row.record.status = (signal && signal.aborted) ? "cancelled" : "error";
				row.record.error = truncateText(error instanceof Error ? error.message : String(error), 500);
				publish();
			}
			throw error;
		}
	};

	const discoveryEntries = () =>
		callable.map((tool) => ({
			name: tool.name,
			args: Array.isArray(tool.args) ? tool.args : [],
			actionValues: tool.actionValues || null,
			description: typeof tool.description === "string" ? tool.description : "",
		}));

	const cellController = new AbortController();

	return {
		catalogId,
		allTools: Object.freeze(allTools),
		toolIdentifiers: Object.freeze(toolIdentifiers),
		rawToolNames,
		pendingNamespaces: [],
		getToolCaller(property) {
			const tool = byRawName.get(property) ?? byIdentifier.get(property) ?? findToolNamed(callable, property);
			if (!tool) return undefined;
			return async (args = {}) => runCall(startCall(tool.name, args), tool.name, args);
		},
		async discover(global, args) {
			const entries = discoveryEntries();
			const list = Array.isArray(args) ? args : [];
			if (global === "searchTools") {
				const query = String(list[0] ?? "");
				const limit = Number(list[1]) > 0 ? Number(list[1]) : 10;
				return searchTools(entries, query, limit).map((entry) => ({ name: entry.name, description: entry.description }));
			}
			if (global === "describeTool" || global === "api") {
				const named = findTools(entries, String(list[0] ?? ""));
				if (named.length === 0) return { error: "No tool of that name is reported by this session." };
				return global === "api"
					? renderSignature(named[0])
					: { name: named[0].name, description: named[0].description, signature: renderSignature(named[0]) };
			}
			if (global === "describeNamespace") return { namespace: String(list[0] ?? ""), tools: [] };
			return { error: `Unknown discovery call: ${global}.` };
		},
		cancelPending() {
			if (!cellController.signal.aborted) cellController.abort();
			for (const call of calls) if (call.status === "running") call.status = "cancelled";
		},
		getCalls() {
			return calls.map((call) => ({ ...call }));
		},
	};
}
