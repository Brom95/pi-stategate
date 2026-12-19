/**
 * Tool discovery for the workbench's finding answer: BM25 search over the tools the process reports, name
 * resolution in any spelling, signature rendering, and a catalog-group view.
 *
 * Based on pi's discovery logic - `@earendil-works/pi-codemode`, `packages/codemode/src/`, version 1.9.0,
 * github.com/earendil-works/pi (MIT). Where this module derives from pi's code (the BM25 ranker, the name
 * resolution, the signature rendering), the MIT licence and this source link apply.
 */

export type DiscoveryEntry = {
	name: string;
	args: string[];
	actionValues: string[] | null;
	description: string;
	parameters?: Record<string, unknown>;
};

/** Stop words the ranker skips, as pi's ranker does. */
const STOP_WORDS = new Set([
	"a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "in", "is", "it",
	"of", "on", "or", "that", "the", "this", "to", "with",
]);

const K1 = 1.2;
const B = 0.75;
/** A query term in the name counts this many times its IDF - pi's NAME_WEIGHT. */
const NAME_WEIGHT = 3;
/** A query term in a group's work text counts this many times its IDF - pi's NAMESPACE_WEIGHT. */
const GROUP_WEIGHT = 0.5;
/** Tools a bare suffix name may mean, listed up to this many - pi's MAX_NAME_MATCHES. */
const MAX_NAME_MATCHES = 5;

/** Lowercase with characters invalid in identifiers as `_`, so `dev-radius` matches `dev_radius` - pi's normalizeName. */
function normalizeName(name: string): string {
	return name.trim().toLowerCase().replace(/[^a-z0-9_$]/g, "_");
}

/** Naive singular form, so `issues` matches `issue` - pi's stem. */
function stem(term: string): string {
	if (term.length > 4 && term.endsWith("ies")) return `${term.slice(0, -3)}y`;
	if (term.length > 4 && /(ches|shes|sses|xes|zes)$/.test(term)) return term.slice(0, -2);
	if (term.length > 3 && term.endsWith("s") && !term.endsWith("ss")) return term.slice(0, -1);
	return term;
}

/** Lowercase, split on anything that is no letter or digit of any script, drop stop words, stem - pi's tokenize
 * with the cut made script-agnostic (row 1.2 of the-finding-door-reads-cyrillic-and-the-door-names-its-globals); no
 * segmenter: stemming stays English-only, and a Cyrillic question ranks what its own terms match. */
export function tokenize(text: string): string[] {
	const normalized = String(text || "")
		.normalize("NFC")
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, " ");
	return normalized
		.split(" ")
		.filter((word) => word.length > 0 && !STOP_WORDS.has(word))
		.map(stem);
}

function indexDocument(name: string, text: string, groupText?: string) {
	const textCounts = new Map<string, number>();
	for (const term of tokenize(text)) textCounts.set(term, (textCounts.get(term) ?? 0) + 1);
	const segments = name.split("__");
	return {
		name,
		nameTerms: new Set(tokenize(name)),
		localNameTerms: [...new Set(tokenize(segments[segments.length - 1]))],
		textCounts,
		textLength: [...textCounts.values()].reduce((sum, count) => sum + count, 0),
		groupTerms: new Set(tokenize(groupText ?? "")),
	};
}

/** Okapi BM25 over name, description and parameter names, with the group's work as a separate field - pi's rankDocuments. */
export function rankDocuments(
	query: string,
	documents: { name: string; text: string; groupText?: string }[],
	limit: number,
): string[] {
	const queryTerms = new Set(tokenize(query));
	if (queryTerms.size === 0 || documents.length === 0 || limit <= 0) return [];
	const indexed = documents.map((document) => indexDocument(document.name, document.text, document.groupText));
	const averageLength = indexed.reduce((sum, document) => sum + document.textLength, 0) / indexed.length || 1;
	const idf = new Map(
		[...queryTerms].map((term) => {
			const frequency = indexed.filter(
				(document) => document.nameTerms.has(term) || document.textCounts.has(term) || document.groupTerms.has(term),
			).length;
			return [term, Math.log(1 + (indexed.length - frequency + 0.5) / (frequency + 0.5))];
		}),
	);
	const fullNameBonus = [...idf.values()].reduce((sum, value) => sum + value, 0);
	const exactQuery = normalizeName(query);
	const matches: { name: string; score: number; covered: number; exact: boolean }[] = [];
	for (const document of indexed) {
		const norm = K1 * (1 - B + (B * document.textLength) / averageLength);
		let score = 0;
		let covered = 0;
		for (const term of queryTerms) {
			const count = document.textCounts.get(term) ?? 0;
			const weight =
				(document.nameTerms.has(term) ? NAME_WEIGHT : 0) +
				(document.groupTerms.has(term) ? GROUP_WEIGHT : 0) +
				(count * (K1 + 1)) / (count + norm);
			if (weight > 0) covered++;
			score += (idf.get(term) ?? 0) * weight;
		}
		if (score === 0) continue;
		const local = document.localNameTerms;
		if (local.length > 0 && local.every((term) => queryTerms.has(term))) score += fullNameBonus;
		matches.push({ name: document.name, score, covered, exact: isExactNameQuery(exactQuery, document.name) });
	}
	return matches
		.sort((left, right) => Number(right.exact) - Number(left.exact) || right.covered - left.covered || right.score - left.score)
		.slice(0, limit)
		.map((match) => match.name);
}

/** Whether the whole query is the tool's name: its full name or a suffix after a `__` separator - pi's isExactNameQuery. */
function isExactNameQuery(query: string, name: string): boolean {
	const normalized = normalizeName(name);
	return normalized === query || normalized.endsWith(`__${query}`);
}

/** The text a tool is searched over: its description and its parameter names - pi's toolSearchText, simplified. */
function searchText(entry: DiscoveryEntry): string {
	const parts = [entry.description];
	for (const arg of entry.args) parts.push(arg);
	return parts.filter((part) => part && part.trim() !== "").join(" ");
}

/** The best matches for a query, best first - pi's searchTools over our flat tools. */
export function searchTools(entries: DiscoveryEntry[], query: string, limit: number, groupTextOf?: (name: string) => string | undefined): DiscoveryEntry[] {
	const byName = new Map(entries.map((entry) => [entry.name, entry]));
	const documents = entries.map((entry) => ({
		name: entry.name,
		text: searchText(entry),
		...(groupTextOf ? { groupText: groupTextOf(entry.name) } : {}),
	}));
	return rankDocuments(query, documents, limit)
		.map((name) => byName.get(name))
		.filter((entry): entry is DiscoveryEntry => entry !== undefined);
}

/** A name as models write it: lowercase, `.` and `/` as `__`, no leading `mcp__` - pi's looseName. */
export function looseName(name: string): string {
	return normalizeName(String(name || "").trim().replace(/[./]/g, "__")).replace(/^mcp__/, "");
}

/**
 * The tools a bare name may mean: the tool it names by its full name in any spelling; else tools whose name ends in
 * `__<name>` - pi's findTools, minus the namespace-prefixed branch (our tools are flat, but the suffix branch stays).
 */
export function findTools(entries: DiscoveryEntry[], name: string): DiscoveryEntry[] {
	const wanted = looseName(name);
	const named = entries.filter((entry) => looseName(entry.name) === wanted);
	if (named.length > 0) return named;
	return entries
		.filter((entry) => looseName(entry.name).endsWith(`__${wanted}`))
		.slice(0, MAX_NAME_MATCHES);
}

/** Render a JSON schema's top-level shape as a one-line TypeScript type - pi's schemaToType, simplified. */
function renderType(schema: unknown, depth = 0): string {
	if (schema === true || schema === undefined || schema === null) return "unknown";
	if (schema === false) return "never";
	if (typeof schema !== "object") return "unknown";
	const object = schema as Record<string, unknown>;
	if (Array.isArray(object.enum)) return object.enum.map((value) => JSON.stringify(value) ?? "unknown").join(" | ");
	const type = object.type;
	if (Array.isArray(type)) return type.map((entry) => renderType({ ...object, type: entry }, depth)).join(" | ");
	switch (type) {
		case "string":
			return "string";
		case "number":
		case "integer":
			return "number";
		case "boolean":
			return "boolean";
		case "array":
			return `${renderType(object.items, depth + 1)}[]`;
		case "object":
		case undefined: {
			const properties = object.properties;
			if (properties && typeof properties === "object") {
				const required = new Set(Array.isArray(object.required) ? (object.required as unknown[]) : []);
				const members = Object.entries(properties as Record<string, unknown>).map(
					([name, property]) => `${name}${required.has(name) ? "" : "?"}: ${renderType(property, depth + 1)}`,
				);
				return members.length > 0 ? `{ ${members.join("; ")} }` : "object";
			}
			if ("items" in object) return `${renderType(object.items, depth + 1)}[]`;
			return "unknown";
		}
		default:
			return "unknown";
	}
}

/** A tool's signature: `name(args: T): Promise<unknown>;` - pi's renderToolSample, simplified to the workbench's tools. */
export function renderSignature(entry: DiscoveryEntry): string {
	const input = entry.parameters ? renderType(entry.parameters) : renderFallbackInput(entry);
	return `${entry.name}(args: ${input}): Promise<unknown>;`;
}

/** The shape a declaration's argument names and action words give when no schema travels with the entry. */
function renderFallbackInput(entry: DiscoveryEntry): string {
	const members: string[] = [];
	for (const arg of entry.args) {
		if (entry.actionValues && arg === "action") {
			members.push(`action?: ${entry.actionValues.map((v) => JSON.stringify(v) ?? "unknown").join(" | ")}`);
		} else {
			members.push(`${arg}?: unknown`);
		}
	}
	return members.length > 0 ? `{ ${members.join("; ")} }` : "unknown";
}

/** A catalog group as a view: its work as a header, then its tools' signatures - pi's namespaceView, adapted to groups. */
export function groupView(group: { work: string; tools: string[] }, entries: DiscoveryEntry[]): string {
	const tools = group.tools
		.map((name) => entries.find((entry) => entry.name === name))
		.filter((entry): entry is DiscoveryEntry => entry !== undefined);
	const header = `// ${group.work}`;
	const signatures = tools.map((tool) => renderSignature(tool));
	return [header, ...signatures].join("\n");
}
