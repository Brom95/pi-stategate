// Local stand-ins for the types the vendored core imports from pi's packages (@earendil-works/pi-ai,
// @earendil-works/pi-coding-agent) and from the tool bridge this checkout has not vendored yet: the shapes the
// runtime reads and answers, minimal and local, so the core type-checks without pi's packages on hand. The
// fields mirror what the vendored files actually read - nothing wider.

export interface TextContent {
	type: "text";
	text: string;
}

export interface ImageContent {
	type: "image";
	data: string;
	mimeType: string;
}

export interface ResizedImage {
	data: string;
	mimeType: string;
}

/** The discovery globals a cell can ask for; the core carries the name only, the bridge answers. */
export type DiscoveryGlobal = string;

export interface ReplNestedCallRecord {
	id: string;
	name: string;
	args: string;
	status: "running" | "ok" | "error" | "cancelled";
	durationMs?: number;
	error?: string;
}

export interface ReplToolEntry {
	readonly name: string;
	readonly description: string;
}

export interface ReplToolBridge {
	readonly catalogId: number;
	readonly allTools: readonly ReplToolEntry[];
	readonly toolIdentifiers: readonly string[];
	readonly rawToolNames: readonly string[];
	readonly pendingNamespaces?: readonly string[];
	getToolCaller(property: string): ((args?: unknown) => Promise<unknown>) | undefined;
	discover(global: DiscoveryGlobal, args: readonly unknown[]): Promise<unknown>;
	cancelPending(): void;
	getCalls(): ReplNestedCallRecord[];
}
