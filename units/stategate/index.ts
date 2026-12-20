// pi-stategate - the script door for repl sessions, cut out of pi-workbench.
//
// Change stategate-carries-the-script-door (pi-workbench store), rows 1.3-1.7. This entry carries the door a repl
// session is handed - one tool named codemode running the persistent REPL - the declaration carrier that hides every
// other name under repl, the mode notice, the advice that corrects a call written as prose, and the teaching block.
// Stategate stands alone: nothing here imports the workbench, and every shared piece (the runtime, the cell-options
// reader, the teaching text) is a copy in this package.
import { cellOptionsOf, stripOptionsMarker } from "./cell-options.js";
import { callShapePartOf } from "./teaching.js";
import { declarationCarrierTool, KEEP_DECLARED_CONTAINER } from "./declaration-carrier.js";
import { NodeReplRuntime, type NodeReplExecuteResult, type NodeReplRuntimeOptions } from "./repl/node-repl.js";
import { makeReplToolBridge } from "./repl/repl-tool-bridge.js";
import { PersistentEnv, type EnvResult } from "./repl/persistent-env.js";
import { PythonRunner } from "./repl/python-runner.js";
import { BashRunner } from "./repl/bash-runner.js";
import { existsSync, statSync, appendFileSync } from "node:fs";
import { join, resolve, isAbsolute } from "node:path";
import { homedir } from "node:os";

// The one name the carrier keeps standing under repl - the door itself. pi's own codemode tool answers under it.
export const KEEP_DECLARED = "codemode";
// The model-side finding call a script session does not need: every tool it loads is callable from a cell.
export const MODEL_SIDE_FINDING_CALL = "tool_search";
// The mode that puts this door up. Under on or only pi's built-in keeps the session and no door stands here.
export const SCRIPT_ONLY_MODE = "repl";

function programOnPath(program: string): boolean {
	const path = String(process.env.PATH || "");
	const sep = process.platform === "win32" ? ";" : ":";
	for (const dir of path.split(sep)) {
		if (!dir) continue;
		try {
			if (existsSync(join(dir, program))) return true;
		} catch {
			/* a dir that cannot be stat'ed is no dir that carries the program */
		}
	}
	return false;
}

// The deps the door and its notice read. Stategate's door is smaller than the workbench's: it carries no state
// store, no journal, no rules catalogue - the script door reaches the host tools and the machine's shells.
export interface Deps {
	cwd: () => string;
	agentHome: () => string;
	log: (line: string) => void;
	sessionMode: () => string;
	/** The persistent package directory ($REPL_ENV) the session's REPL runs with. */
	replEnvDir: () => string;
	/** A factory the tests swap for a recording double; the door falls back to the real runtime. */
	replRuntimeFactory?: (options: NodeReplRuntimeOptions) => NodeReplRuntime;
	/** Whether a stateful runtime's program is on PATH; the door falls back to a PATH scan. */
	runtimeAvailable?: (runtime: string) => boolean;
	sessionToolInventory: () => { registered?: { name: string; exposure?: string }[]; declared?: string[] } | null;
	setDeclaredTools: (names: string[]) => boolean;
	/** The probe switch: keep the model-side finding call declared to compare the two routes. */
	keepModelSideFindingCall: boolean;
}

export function makeDeps(overrides: Partial<Deps> = {}): Deps {
	const base: Deps = {
		cwd: () => process.cwd(),
		agentHome: () => String(process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent")),
		log: (line: string) => {
			try {
				appendFileSync(join(base.agentHome(), "stategate.log"), new Date().toISOString() + " " + line + "\n");
			} catch {
				/* the journal is best-effort */
			}
		},
		sessionMode: () => "",
		replEnvDir: () => join(base.agentHome(), "repl-env"),
		sessionToolInventory: () => null,
		setDeclaredTools: () => false,
		keepModelSideFindingCall: /^(1|true|yes)$/i.test(String(process.env.WORKBENCH_KEEP_FINDING_CALL || "")),
	};
	return Object.assign(base, overrides);
}

// The door a repl session is handed. One tool named codemode running the persistent REPL; the runtime is one
// instance per session, spawned on the first call, its state standing between the calls of the session. The python
// and bash runtimes stand on the shared core: a PersistentEnv over that language's runner.
function replDoorTool(deps: Deps, containerRegistry?: { containers: Map<string, ContainerRecord> }) {
	let runtime: NodeReplRuntime | null = null;
	let runtimeCwd: string | undefined;
	let runtimeEnvDir: string | undefined;
	const ensureRuntime = (): { runtime: NodeReplRuntime; resetReason: string | undefined } => {
		const targetCwd = deps.cwd();
		const targetEnvDir = deps.replEnvDir ? deps.replEnvDir() : undefined;
		if (runtime && !runtime.closed && runtimeCwd === targetCwd && runtimeEnvDir === targetEnvDir) {
			return { runtime, resetReason: undefined };
		}
		const resetReason = runtime
			? runtimeCwd !== targetCwd
				? "working directory changed"
				: "REPL environment configuration changed"
			: undefined;
		if (runtime && !runtime.closed) runtime.close();
		runtime = deps.replRuntimeFactory ? deps.replRuntimeFactory({ cwd: targetCwd, envDir: targetEnvDir }) : new NodeReplRuntime({ cwd: targetCwd, envDir: targetEnvDir });
		runtimeCwd = targetCwd;
		runtimeEnvDir = targetEnvDir;
		return { runtime, resetReason };
	};
	let pythonEnv: PersistentEnv | null = null;
	let bashEnv: PersistentEnv | null = null;
	let pythonCwd: string | undefined;
	let bashCwd: string | undefined;
	const ensureStatefulEnv = (which: "python" | "bash"): { env: PersistentEnv; resetReason: string | undefined } => {
		const targetCwd = deps.cwd();
		const current = which === "python" ? pythonEnv : bashEnv;
		const currentCwd = which === "python" ? pythonCwd : bashCwd;
		if (current && currentCwd === targetCwd) return { env: current, resetReason: undefined };
		const resetReason = current ? "working directory changed" : undefined;
		if (current) current.close();
		const runner =
			which === "python"
				? new PythonRunner({ cwd: targetCwd, envDir: deps.replEnvDir ? deps.replEnvDir() : undefined })
				: new BashRunner({ cwd: targetCwd });
		const env = new PersistentEnv(runner, { cwd: targetCwd });
		if (which === "python") {
			pythonEnv = env;
			pythonCwd = targetCwd;
		} else {
			bashEnv = env;
			bashCwd = targetCwd;
		}
		return { env, resetReason };
	};
	const shapeEnvResult = (r: EnvResult): NodeReplExecuteResult => ({
		content: [{ type: "text" as const, text: r.text }],
		details: {
			id: r.id,
			calls: [],
			aborted: r.aborted,
			timedOut: r.timedOut,
			truncated: r.truncated,
			...(r.fullOutputPath ? { fullOutputPath: r.fullOutputPath } : {}),
			...(r.error ? { error: r.error } : {}),
		},
		...(r.isError ? { isError: true } : {}),
	});
	return {
		name: "codemode",
		label: "codemode",
		// The door's description is the teaching stategate carries - the repl variant of the call-shape text, so the
		// session is taught the call shape, the memory bound and the per-cell timeout in the door's own declaration.
		description: callShapePartOf(),
		exposure: "model-only",
		promptSnippet: "Run JavaScript in the session's persistent REPL; the host tools are called from inside the cell",
		promptGuidelines: [
			replDoorNoticeText(),
			"Use codemode to batch independent tool calls (Promise.allSettled), chain them, or filter large output, instead of many separate calls.",
		],
		parameters: {
			type: "object",
			properties: {
				code: { type: "string", description: "Raw source for the chosen runtime." },
				runtime: {
					type: "string",
					// No enum: a container the session holds open is named here too, and its name is the run's own -
					// a closed enum of the three built-ins would keep a container name from ever reaching the door.
					description: "The language's persistent environment the cell runs in: js (the default), python, bash - or the name of a container the session holds open, which runs the cell in that container at the directory it was opened at (opened with the container tool). js keeps the tool bridge and the discovery globals; python and bash carry no bridge - the agent writes its own tools in the language. Each runtime and container is its own persistent child, spawned on its first cell.",
				},
			},
			required: ["code"],
		},
		execute: async (
			toolCallId: string,
			params: unknown,
			signal?: AbortSignal,
			onUpdate?: (update: any) => void,
			ctx?: { executeTool: (name: string, args: unknown, opts?: unknown) => Promise<any> },
		) => {
			const code = String((params as { code?: unknown } | null | undefined)?.code ?? "");
			const cellOptions = cellOptionsOf(code);
			if (!cellOptions.ok) {
				return {
					content: [{ type: "text" as const, text: "stategate: " + cellOptions.error + ". The cell ran nothing." }],
					details: { error: cellOptions.error },
					isError: true,
				};
			}
			const runtimeName = String((params as { runtime?: unknown } | null | undefined)?.runtime ?? "js");
			if (runtimeName === "python" || runtimeName === "bash") {
				const program = runtimeName === "python" ? "python3" : "bash";
				const available = deps.runtimeAvailable ? deps.runtimeAvailable(runtimeName) : programOnPath(program);
				if (!available) {
					return {
						content: [{ type: "text" as const, text: "stategate: the " + runtimeName + " runtime is not available on this machine - " + program + " is not on PATH. The cell ran nothing." }],
						details: { error: "runtime unavailable: " + runtimeName },
						isError: true,
					};
				}
				const ensuredStateful = ensureStatefulEnv(runtimeName);
				const envResult = await ensuredStateful.env.execute(stripOptionsMarker(code), {
					signal,
					...(cellOptions.options?.timeoutMs !== undefined ? { timeoutMs: cellOptions.options.timeoutMs } : {}),
				});
				const shaped = shapeEnvResult(envResult);
				const statefulReset = ensuredStateful.resetReason ?? envResult.resetReason;
				if (!statefulReset) return shaped;
				return {
					...shaped,
					content: [{ type: "text" as const, text: "[REPL state reset: " + statefulReset + ". Previous in-memory variables, functions, and imports were cleared; this call ran in a fresh REPL.]" }, ...(shaped.content || [])],
					details: { ...(shaped.details || {}), replReset: true, replResetReason: statefulReset },
				};
			}
			if (runtimeName !== "js") {
				// The built-in runtimes stood first above; the registry stands next: a name an open container holds
				// runs its cell in that container (rows 2-4). The unknown refusal keeps the answer it answers today.
				const record = containerRegistry ? containerRegistry.containers.get(runtimeName) : undefined;
				if (!record) {
					return {
						content: [{ type: "text" as const, text: "stategate: unknown runtime " + runtimeName + ". The runtimes are js, python and bash. The cell ran nothing." }],
						details: { error: "unknown runtime: " + runtimeName },
						isError: true,
					};
				}
				if (record.env instanceof PersistentEnv) {
					const containerResult = await record.env.execute(stripOptionsMarker(code), {
						signal,
						...(cellOptions.options?.timeoutMs !== undefined ? { timeoutMs: cellOptions.options.timeoutMs } : {}),
					});
					const shapedContainer = shapeEnvResult(containerResult);
					if (!containerResult.resetReason) return shapedContainer;
					return {
						...shapedContainer,
						content: [{ type: "text" as const, text: "[REPL state reset: " + containerResult.resetReason + ". Previous in-memory variables, functions, and imports were cleared; this call ran in a fresh REPL.]" }, ...(shapedContainer.content || [])],
						details: { ...(shapedContainer.details || {}), replReset: true, replResetReason: containerResult.resetReason },
					};
				}
				// The js container runs without the tool bridge: the bridge belongs to the session's own REPL, and
				// a container is a worksite, not a second session (design decision 1).
				return (record.env as NodeReplRuntime).execute(code, { signal });
			}
			// SAFETY: the bridge comes from the untyped .js module; the vendored runtime reads it as ReplToolBridge.
			const toolBridge: any = ctx ? makeReplToolBridge({ toolCallId, ctx, deps, signal, onUpdate }) : undefined;
			const ensured = ensureRuntime();
			const result = await ensured.runtime.execute(code, {
				signal,
				toolBridge,
				...(cellOptions.options?.timeoutMs !== undefined ? { timeoutMs: cellOptions.options.timeoutMs } : {}),
			});
			if (!ensured.resetReason) return result;
			return {
				...result,
				content: [{ type: "text" as const, text: "[REPL state reset: " + ensured.resetReason + ". Previous in-memory variables, functions, and imports were cleared; this call ran in a fresh REPL.]" }, ...(result.content || [])],
				details: { ...(result.details || {}), replReset: true, replResetReason: ensured.resetReason },
			};
		},
		close: () => {
			if (runtime) {
				runtime.close();
				runtime = null;
			}
			runtimeCwd = undefined;
			runtimeEnvDir = undefined;
			if (pythonEnv) {
				pythonEnv.close();
				pythonEnv = null;
			}
			pythonCwd = undefined;
			if (bashEnv) {
				bashEnv.close();
				bashEnv = null;
			}
			bashCwd = undefined;
			// The containers die with the door (design decision 5 of the-door-holds-a-named-container-per-project):
			// every open container's child ends and the registry stands empty.
			if (containerRegistry) {
				for (const record of containerRegistry.containers.values()) {
					try {
						record.env.close();
					} catch {
						// A child already gone is closed.
					}
				}
				containerRegistry.containers.clear();
			}
		},
	};
}

// A named persistent container the run opens at a directory: a worksite beside the language runtimes (rows 2-4 of
// the-door-holds-a-named-container-per-project). The registry builds the container's env over the language's own
// runner - the same PersistentEnv core the stateful runtimes ride - and holds it by name. The js container runs on
// the NodeReplRuntime without the tool bridge: the bridge belongs to the session's own REPL, and a container is a
// worksite, not a second session (design decision 1).
export interface ContainerRecord {
	name: string;
	language: "js" | "python" | "bash";
	cwd: string;
	env: PersistentEnv | NodeReplRuntime;
}

const CONTAINER_LANGUAGES: readonly string[] = ["js", "python", "bash"];

export function makeContainerRegistry(deps: Deps, options: { maxMemoryMiB?: number } = {}) {
	const containers = new Map<string, ContainerRecord>();
	const openContainer = (name: unknown, language: unknown, cwd: unknown): { ok: boolean; error?: string; message?: string } => {
		const trimmedName = String(name ?? "").trim();
		const trimmedLanguage = String(language ?? "").trim();
		const rawCwd = String(cwd ?? "").trim();
		if (trimmedName === "") return { ok: false, error: "the container needs a name" };
		if (containers.has(trimmedName)) {
			const standing = containers.get(trimmedName)!;
			return { ok: false, error: "the container " + JSON.stringify(trimmedName) + " already stands open (" + standing.language + " at " + standing.cwd + "); close it before opening another under the same name" };
		}
		if (CONTAINER_LANGUAGES.includes(trimmedName)) {
			return { ok: false, error: "the name " + JSON.stringify(trimmedName) + " is reserved for the built-in runtimes" };
		}
		if (!CONTAINER_LANGUAGES.includes(trimmedLanguage)) {
			return { ok: false, error: "the container's language must be js, python or bash, not " + JSON.stringify(trimmedLanguage) };
		}
		if (rawCwd === "") return { ok: false, error: "the container needs the directory it is opened at" };
		const targetCwd = resolve(isAbsolute(rawCwd) ? rawCwd : resolve(deps.cwd(), rawCwd));
		let isDirectory = false;
		try {
			isDirectory = statSync(targetCwd).isDirectory();
		} catch {
			isDirectory = false;
		}
		if (!isDirectory) return { ok: false, error: "the directory " + JSON.stringify(targetCwd) + " does not exist" };
		const envDir = deps.replEnvDir ? deps.replEnvDir() : undefined;
		const env = trimmedLanguage === "js"
			? new NodeReplRuntime({ cwd: targetCwd, envDir })
			: new PersistentEnv(
					trimmedLanguage === "python" ? new PythonRunner({ cwd: targetCwd, envDir }) : new BashRunner({ cwd: targetCwd }),
					{ cwd: targetCwd, maxMemoryMiB: options.maxMemoryMiB },
				);
		containers.set(trimmedName, { name: trimmedName, language: trimmedLanguage as ContainerRecord["language"], cwd: targetCwd, env });
		return { ok: true, message: "stategate: container " + JSON.stringify(trimmedName) + " opened for " + trimmedLanguage + " at " + targetCwd + " - its child spawns on its first cell" };
	};
	const closeContainer = (name: unknown): { ok: boolean; error?: string; message?: string } => {
		const trimmed = String(name ?? "").trim();
		const record = containers.get(trimmed);
		if (!record) return { ok: false, error: "no container named " + JSON.stringify(trimmed) + " is open" };
		try {
			record.env.close();
		} catch {
			// A child already gone is closed: the record leaves the registry either way.
		}
		containers.delete(trimmed);
		return { ok: true, message: "stategate: container " + JSON.stringify(trimmed) + " closed - its child ended, its state is dropped and its name stands free" };
	};
	return {
		containers,
		openContainer,
		closeContainer,
		list: () => [...containers.values()].map((record) => ({ name: record.name, language: record.language, cwd: record.cwd })),
	};
}

// The container tool the run opens named persistent containers through: a container is a worksite - a persistent
// child of one language at a directory the run names, opened once so the project's commands run there without a
// cd. Row 1.1 of the-door-holds-a-named-container-per-project registers the tool beside the door; row 2.1 wires
// open over the registry above and the list reads it, so both state what stands true. Close stands wired in row 4.1.
function containerTool(registry: ReturnType<typeof makeContainerRegistry>) {
	return {
		name: "container",
		label: "container",
		description:
			"Opens, lists and closes named persistent containers: a container is a worksite - a persistent child of one language (js, python or bash) at a directory the run names, opened once so the project's commands run there without a cd. A cell of the codemode door selects a container through its runtime field.",
		exposure: "model-only",
		promptSnippet: "Open, list and close named persistent containers - a worksite per project beside the language runtimes",
		parameters: {
			type: "object",
			properties: {
				action: {
					type: "string",
					enum: ["open", "list", "close"],
					description: "open registers a named container at a language and a directory; list answers the containers that stand open; close ends one named container.",
				},
				name: { type: "string", description: "The container's name, for open and close." },
				language: { type: "string", enum: ["js", "python", "bash"], description: "The container's language, for open." },
				cwd: { type: "string", description: "The directory the container is opened at, for open." },
			},
			required: ["action"],
		},
		execute: async (_toolCallId: string, params: unknown) => {
			const p = (params ?? {}) as { action?: unknown; name?: unknown; language?: unknown; cwd?: unknown };
			const action = String(p.action ?? "");
			if (action === "list") {
				const open = registry.list();
				return {
					content: [{
						type: "text" as const,
						text: open.length === 0
							? "stategate: no containers are open."
							: "stategate: " + open.length + " container(s) open: " + open.map((c) => c.name + " (" + c.language + " at " + c.cwd + ")").join("; "),
					}],
				};
			}
			if (action === "close") {
				const closed = registry.closeContainer(p.name);
				if (!closed.ok) {
					return {
						content: [{ type: "text" as const, text: "stategate: " + String(closed.error) + "." }],
						details: { error: String(closed.error) },
						isError: true,
					};
				}
				return { content: [{ type: "text" as const, text: String(closed.message) }] };
			}
			if (action === "open") {
				const opened = registry.openContainer(p.name, p.language, p.cwd);
				if (!opened.ok) {
					return {
						content: [{ type: "text" as const, text: "stategate: " + String(opened.error) + ". Nothing was opened." }],
						details: { error: String(opened.error) },
						isError: true,
					};
				}
				return { content: [{ type: "text" as const, text: String(opened.message) }] };
			}
			return {
				content: [{ type: "text" as const, text: "stategate: unknown container action " + JSON.stringify(action) + ". The actions are open, list and close. Nothing ran." }],
				details: { error: "unknown container action" },
				isError: true,
			};
		},
		close: () => {},
	};
}

export function replDoorNoticeText(): string {
	return "This session declares two tools: `codemode` and `container`. `container` is called as a tool of the session itself; every other tool of the session is reached from inside a cell of the door, written `await tools.<name>({ ...args })` - and a call of that shape sent as a tool of the session reaches nothing, because no other tool of that name is declared here.";
}

// The door is put into the set the harness declares. Registering a tool is not the same as declaring it: measured
// 2026-12-18, four repl sessions carried one system record whose toolsAdded named 23 tools and codemode stood in
// none of them - the set the model is actually handed - so the session answered in prose and no REPL child started.
export function declareReplDoor(deps: Deps): boolean {
	const inv = deps.sessionToolInventory();
	if (!inv || !Array.isArray(inv.declared)) {
		deps.log("repl-door-declared: the harness answers no tool inventory, so the door could not be read and the declared set stands as it is");
		return false;
	}
	const missing = [KEEP_DECLARED, KEEP_DECLARED_CONTAINER].filter((name) => !(inv.declared as string[]).includes(name));
	if (missing.length === 0) return true;
	if (!deps.setDeclaredTools((inv.declared as string[]).concat(missing))) {
		deps.log("repl-door-declared: this harness answers no setActiveTools, so stategate cannot put " + missing.join(" and ") + " into the declared set and the session is left without " + (missing.includes(KEEP_DECLARED) ? "a callable script door" : "the container tool"));
		return false;
	}
	const after = deps.sessionToolInventory();
	const list = after && Array.isArray(after.declared) ? (after.declared as string[]) : [];
	const kept = missing.filter((name) => list.includes(name));
	const dropped = missing.filter((name) => !list.includes(name));
	deps.log(
		"repl-door-declared: " + kept.join(", ") + (kept.length === 1 ? " stands" : " stand") + " in the declared tools of this repl session, read back after the call from a set of " + inv.declared.length
			+ (dropped.length
				? "; the harness took the call and dropped " + dropped.join(", ") + " - the declared set holds " + list.length + " name(s) and " + (dropped.includes(KEEP_DECLARED) ? "no door, so this session has no script door to call" : "no container tool, so no container can be opened through it")
				: ""),
	);
	return true;
}

export default function activate(pi: any, injected?: Partial<Deps>) {
	const deps = makeDeps(injected);
	// SAFETY: pi's host interface does not declare getSettings/setActiveTools yet; the call sites check that each is
	// a function before calling it, so the casts only describe what those checks enforce.
	deps.sessionMode = () => {
		try {
			const host = pi as unknown as { getSettings?: () => { codemode?: { mode?: string } } | undefined };
			return typeof host.getSettings === "function" ? String(host.getSettings()?.codemode?.mode ?? "") : "";
		} catch {
			return "";
		}
	};
	deps.setDeclaredTools = (names: string[]) => {
		// SAFETY: pi's host interface does not declare setActiveTools yet (docs/extensions.md names it as an
		// extension call); the check below runs before the call, so the cast only describes what that check enforces.
		const host = pi as unknown as { setActiveTools?: (names: string[]) => void };
		if (typeof host.setActiveTools !== "function") return false;
		host.setActiveTools(names);
		return true;
	};
	// SAFETY: pi's host interface does not declare getAllTools/getActiveTools yet; the call site checks at runtime
	// that each one is a function before calling it, so the cast only describes what that check enforces.
	deps.sessionToolInventory = () => {
		try {
			const tools = pi as unknown as { getAllTools?: () => unknown[]; getActiveTools?: () => unknown[] };
			const all = typeof tools.getAllTools === "function" ? tools.getAllTools() : null;
			const active = typeof tools.getActiveTools === "function" ? tools.getActiveTools() : null;
			if (!all || !active) return null;
			return {
				registered: (all as any[]).map((t: any) => ({ name: String(t.name), exposure: String(t.exposure ?? "") })),
				declared: (active as any[]).map(String),
			};
		} catch {
			return null;
		}
	};
	// The door is put up on the first run, not here: the mode is a setting and a setting is not readable while an
	// extension is still loading, so the decision waits for a reading that answers.
	let doorStood = false;
	// The containers the session holds open, built when the door is put up and shared with the door's runtime
	// resolution in row 3.1.
	let containerRegistry: ReturnType<typeof makeContainerRegistry> | null = null;
	const putUpTheDoor = (when: string) => {
		if (doorStood) return;
		const mode = deps.sessionMode();
		if (mode === "") {
			deps.log("repl-door-register: the harness has not answered this session's mode at " + when + ", so the decision waits for the next reading");
			return;
		}
		doorStood = true;
		if (mode !== "repl") {
			deps.log("repl-door-register: this session's mode is " + JSON.stringify(mode) + ", so no door stands here; the mode that puts one up is repl");
			return;
		}
		containerRegistry = makeContainerRegistry(deps);
		pi.registerTool(replDoorTool(deps, containerRegistry));
		// The container tool stands beside the door: the run opens a named persistent container per project it works
		// and the door's runtime field selects one over this same registry (row 3.1).
		pi.registerTool(containerTool(containerRegistry));
		// The carrier hides every declaration but the door and hands the door this machine's teaching text. It stands
		// on a tool in the active set because the harness fills its hidden-declaration set only from prepareLoadout
		// hooks (pi's agent-session.js), and a hidden declaration leaves the tool active and callable.
		pi.registerTool(declarationCarrierTool(deps, () => [], () => [], () => callShapePartOf()));
		const seen = deps.sessionToolInventory();
		const names = seen && Array.isArray(seen.registered) ? (seen.registered as any[]).map((t) => String(t.name)) : [];
		deps.log("repl-door-register: the door was put up at " + when + " under mode repl; the host's registry holds " + names.length + " name(s) and carries codemode: " + names.includes("codemode"));
	};
	putUpTheDoor("load");
	if (typeof pi.on === "function") pi.on("before_agent_start", () => { putUpTheDoor("the first run"); });
	// The mode notice stands on its own subscription: one run-start handler injects one message and pi keeps the
	// message of each. Under repl it tells the session the call shape and the state of the finding call.
	const modeNotice = codemodeModeNotice(deps);
	if (typeof pi.on === "function") pi.on("before_agent_start", async () => modeNotice());
	// The teaching block lands at before_provider_request - the route that survives a forced prompt. It stands on its
	// own subscription and answers with the payload it was handed, so a second patch (the workbench's rules block)
	// sees this block's result and each mark-based patch touches only its own block.
	if (typeof pi.on === "function") pi.on("before_provider_request", teachingBlockHandler(deps));
	// The written-call correction stands on the boundaries pi still decides whether a run continues. Each handler asks
	// the harness its mode when the event arrives, and the bound is reset on every run start so a run owes its own two
	// asks rather than spending a session-long counter.
	const declaredNames = (): string[] => {
		// SAFETY: pi documents getActiveTools() as the tools a session is declared; the code re-reads the entry shape
		// before trusting it, and a host that answers nothing yields an empty list.
		const host = pi as unknown as { getActiveTools?: () => unknown[] };
		if (typeof host.getActiveTools !== "function") return [];
		return host.getActiveTools()
			.map((entry: any) => (typeof entry === "string" ? entry : entry && typeof entry.name === "string" ? entry.name : ""))
			.filter((name: string) => name !== "");
	};
	const correction = writtenCallCorrection(deps, declaredNames);
	if (typeof pi.on === "function") {
		pi.on("message_end", correction.onMessageEnd);
		pi.on("turn_end", correction.onTurnEnd);
		pi.on("agent_before_settle", correction.onBeforeSettle);
		pi.on("before_agent_start", () => { correction.reset(); });
	}
	return { deps };
}

// Row 1.5 of stategate-carries-the-script-door: the mode notice. Under repl the session is told the call shape and
// the state of the model-side finding call - every tool the finding call would load is callable from a cell, so the
// call is taken out of the declared set on every run. The notice stands on its own subscription because one
// run-start handler injects one message and pi keeps the message of each.

export type FindingCallState = "withdrawn" | "refused" | "not-declared" | "kept-for-measurement";

function findingCallSentence(state: FindingCallState, outcome: string): string {
	switch (state) {
		case "withdrawn":
			return "The model-side finding call " + MODEL_SIDE_FINDING_CALL + " was withdrawn from this session's declared tools, because every tool it would load is already callable from a script. " + outcome;
		case "refused":
			return "The model-side finding call " + MODEL_SIDE_FINDING_CALL + " is still declared: this harness answers no call to change the declared set. " + outcome;
		case "not-declared":
			return "The model-side finding call " + MODEL_SIDE_FINDING_CALL + " is not declared to this session: nothing had to be taken out. " + outcome;
		case "kept-for-measurement":
			return "The model-side finding call " + MODEL_SIDE_FINDING_CALL + " is declared because WORKBENCH_KEEP_FINDING_CALL asked for it - the switch this machine carries for comparing the two routes. " + outcome;
		default:
			return "The model-side finding call " + MODEL_SIDE_FINDING_CALL + " stands as this harness reported it. " + outcome;
	}
}

// The withdrawal runs on every run of a repl session: a resumed session restores the declared set its own
// transcript carries, so the finding call comes back and is taken out again rather than remembered as gone.
export function withdrawModelSideFindingCall(deps: Deps): FindingCallState {
	const inv = deps.sessionToolInventory();
	if (!inv || !inv.declared || !inv.declared.includes(MODEL_SIDE_FINDING_CALL)) return "not-declared";
	if (deps.keepModelSideFindingCall) {
		deps.log("codemode-mode-notice: " + MODEL_SIDE_FINDING_CALL + " is kept declared because WORKBENCH_KEEP_FINDING_CALL asks for it - the switch exists to compare the two routes to a tool a session is not shown; an ordinary run leaves it unset");
		return "kept-for-measurement";
	}
	const kept = inv.declared.filter((n: string) => n !== MODEL_SIDE_FINDING_CALL);
	if (!deps.setDeclaredTools(kept)) {
		deps.log("codemode-mode-notice: the harness declares " + MODEL_SIDE_FINDING_CALL + " to a repl session and answers no setActiveTools, so the declared set stands as it is");
		return "refused";
	}
	deps.log("codemode-mode-notice: " + MODEL_SIDE_FINDING_CALL + " was withdrawn from the declared tools of a repl session; every tool it loads is callable from a script");
	return "withdrawn";
}

export function modeNoticeText(findingCall: FindingCallState, declaredNames: string[] = []): string {
	const names = Array.isArray(declaredNames) ? declaredNames.map((n) => String(n)) : [];
	const holds = names.includes(MODEL_SIDE_FINDING_CALL);
	const outcome = holds
		? "This session's declared tools still name " + MODEL_SIDE_FINDING_CALL + "."
		: "This session's declared tools do not name " + MODEL_SIDE_FINDING_CALL + ".";
	return findingCallSentence(findingCall, outcome);
}

// The notice a repl session is handed at the start of its run: the call shape first - under repl the door is the
// whole surface and the sentence that names it has nowhere else to stand - then the state of the finding call.
export function codemodeModeNotice(deps: Deps) {
	let noticed = false;
	return async function onRunStart(): Promise<Record<string, unknown> | undefined> {
		const mode = deps.sessionMode();
		if (mode !== "repl") return undefined;
		const findingCall = withdrawModelSideFindingCall(deps);
		declareReplDoor(deps);
		const declaredAfter = (deps.sessionToolInventory() || { declared: [] }).declared || [];
		if (noticed) return undefined;
		noticed = true;
		return {
			message: {
				customType: "codemode-mode-notice",
				content: replDoorNoticeText() + "\n" + modeNoticeText(findingCall, declaredAfter),
				display: false,
				details: { mode: "repl", finding_call_state: findingCall, finding_call_withdrawn: findingCall === "withdrawn" },
			},
		};
	};
}

// Row 1.7 of stategate-carries-the-script-door (design D4): the door's teaching rides a marked block stategate
// patches into the request at before_provider_request - the route that survives a forced prompt. The block is the
// rules-block pattern minus the watch and the compaction carry: it lives in the payload, it is mark-based, and it
// touches only its own block, so the workbench's rules patch and this block never clobber one another.

// The block's mark - distinct from the workbench's <machine_rules>, so the two payload patches, each mark-based,
// each touch only their own block.
const TEACHING_MARK_OPEN = "<stategate_teaching>";
const TEACHING_MARK_CLOSE = "</stategate_teaching>";

// The system text of a provider payload, wherever that payload keeps it: an OpenAI-shaped payload carries a system
// message whose content is a string or an array of text blocks; an Anthropic-shaped payload carries `system`. The
// answer names the object the text stands in and the field of it - that is where the block is put, and it is why the
// payload handed back is the payload handed in.
function systemTextOfPayload(payload: any): { found: boolean; text: string; holder: any; field: string } {
	if (!payload) return { found: false, text: "", holder: null, field: "" };
	if (typeof payload.system === "string") return { found: true, text: payload.system, holder: payload, field: "system" };
	const messages = Array.isArray(payload.messages) ? payload.messages : [];
	for (const message of messages) {
		if (!message || message.role !== "system") continue;
		if (typeof message.content === "string") return { found: true, text: message.content, holder: message, field: "content" };
		if (Array.isArray(message.content)) {
			const block = message.content.find((part: any) => part && typeof part.text === "string" && part.text.includes(TEACHING_MARK_OPEN))
				|| message.content.find((part: any) => part && typeof part.text === "string");
			if (block) return { found: true, text: String(block.text), holder: block, field: "text" };
		}
	}
	return { found: false, text: "", holder: null, field: "" };
}

// The marked teaching block: the teaching text stategate composes, wrapped in the block's mark.
function markedTeachingBlock(): string {
	return TEACHING_MARK_OPEN + "\n" + callShapePartOf() + "\n" + TEACHING_MARK_CLOSE;
}

// Put the teaching block into the payload the run was handed: replaced where the block already stands, added where
// none stands. The payload handed back is the payload handed in - pi assigns the value a before_provider_request
// handler returns AS the payload, so an answer shaped { payload: ... } would replace the request with a one-field
// object carrying neither messages nor model.
export function payloadWithTeaching(payload: any): { patched: boolean; payload: any; action: string } {
	const found = systemTextOfPayload(payload);
	if (!found.found) return { patched: false, payload, action: "no-system-text" };
	const body = String(found.text);
	const block = markedTeachingBlock();
	const start = body.indexOf(TEACHING_MARK_OPEN);
	const end = body.indexOf(TEACHING_MARK_CLOSE);
	let next: string;
	let action: string;
	if (start >= 0 && end > start) {
		next = body.slice(0, start) + block + body.slice(end + TEACHING_MARK_CLOSE.length);
		action = "replaced";
	} else {
		next = body.replace(/\s+$/, "") + "\n\n" + block;
		action = "added";
	}
	found.holder[found.field] = next;
	return { patched: true, payload, action };
}

// The before_provider_request handler that lands the teaching block. It stands on its own subscription; the answer
// is the payload handed back, and a run whose block never lands is named in the journal.
export function teachingBlockHandler(deps: Deps) {
	let landed = false;
	return async (event: any): Promise<any> => {
		const payload = event && event.payload;
		// The teaching block is the repl variant's content: it teaches the door stategate puts up under repl, and it
		// routes the session's work - a one-off bounded step to the shell tool, work that keeps its working directory,
		// its environment or its state between calls to the runtime's cell. Under on and only pi's built-in codemode
		// keeps the session and this block is not stategate's to land, so the payload is handed back as it is.
		if (deps.sessionMode() !== SCRIPT_ONLY_MODE) return payload;
		const result = payloadWithTeaching(payload);
		if (result.patched) {
			if (!landed) {
				landed = true;
				deps.log("stategate-teaching-block: the teaching block was " + result.action + " into the request's system text");
			}
		} else if (!landed) {
			deps.log("stategate-teaching-block: the request carried no system text, so the teaching block could not land");
		}
		return result.payload;
	};
}

// Row 1.6 of stategate-carries-the-script-door: the advice that corrects a tool call the model wrote as prose. Under
// repl the session writes its calls from a script; harness call markup in an answer is a call that ran nothing,
// and the correction is handed to the model in the same run. The trigger follows the bridge: markup inside prose is
// corrected too, only up to two asks per run, and a name already corrected is refused before the bound is spent,
// because the first message already named the exact form.

function writesCallsFromScript(deps: Deps): boolean {
	return deps.sessionMode() === "repl";
}

function nameHiddenFromModel(deps: Deps, name: string): boolean {
	if (!writesCallsFromScript(deps)) return false;
	// Under repl the hiding is stategate's own: the carrier keeps the door and the container tool standing and every
	// other declaration leaves the request (declaration-carrier.js, KEEP_DECLARED and KEEP_DECLARED_CONTAINER), so the
	// answer is those two standing names and no other.
	const standing = String(name || "").trim();
	return standing !== KEEP_DECLARED && standing !== KEEP_DECLARED_CONTAINER;
}

const HARNESS_CALL_OPEN = "<tool_call>";
// The same shape the bridge reads the name from (internal/contract/run_ending.go harnessCallFuncName).
const HARNESS_CALL_FUNC_NAME = /<function\s*(?:[=:]\s*([^> \t\n]+)|name\s*=\s*"([^"]+)")/i;
// What a codemode script reaches without this package registering anything: the four names the bridge's own
// codemodeCarriesToolName answers true for.
const PI_SCRIPT_TOOLS = ["read", "write", "edit", "bash"];

function assistantTextOf(message: any): string {
	if (!message) return "";
	if (typeof message === "string") return message;
	const blocks = Array.isArray(message.content) ? message.content : [];
	return blocks.filter((b: any) => b && b.type === "text" && typeof b.text === "string").map((b: any) => b.text).join("\n");
}


function hasWrittenCallMarkup(text: string): boolean {
	return text.includes(HARNESS_CALL_OPEN) && HARNESS_CALL_FUNC_NAME.test(text);
}

function writtenCallName(text: string): string {
	const found = HARNESS_CALL_FUNC_NAME.exec(text);
	if (!found) return "";
	for (const group of found.slice(1)) {
		const trimmed = String(group || "").trim();
		if (trimmed !== "") return trimmed;
	}
	return "";
}

// The underscores after the tools prefix belong to the shape, not to the name, and a prefix that was never followed
// by one gets no claim about a form at all. Both separators a call of this shape is written with are stripped.
export function nestedInnerToolName(name: string): string {
	const trimmed = String(name || "").trim();
	if (!trimmed.startsWith("tools")) return "";
	const rest = trimmed.slice("tools".length);
	const inner = rest.replace(/^[_.]+/, "");
	if (inner === rest || inner === "" || /[\s"']/.test(inner)) return "";
	return inner;
}

// The names the script of this session can reach, read from the host's own tool lists: the registered names and the
// declared names. Stategate carries no surface reading of its own - the host reports the surface.
function scriptNameLists(deps: Deps): { ours: string[]; shown: string[] } | null {
	const inv = deps.sessionToolInventory();
	if (!inv) return null;
	const nameOf = (entry: any) => (entry && typeof entry.name === "string" ? entry.name : String(entry));
	return {
		ours: (inv.registered || []).map(nameOf),
		shown: (inv.declared || []).map((n) => String(n)),
	};
}

// The name a script of this session can reach, and the form that reaches it: pi's own four, or one of the tools this
// package registered. Nothing else gets a form offered to it.
function scriptFormFor(names: { ours: string[] } | null, name: string): string {
	const inner = nestedInnerToolName(name);
	const bare = inner === "" ? String(name || "").trim() : "";
	const candidates = [inner, bare].filter((n) => n !== "");
	for (const candidate of candidates) {
		if (PI_SCRIPT_TOOLS.includes(candidate)) return "tools." + candidate + "({ ... })";
		if (names && names.ours.includes(candidate)) return "tools." + candidate + "({ ... })";
	}
	return "";
}

export function writtenCallCorrection(deps: Deps, activeNames: () => string[] = () => []) {
	const bound = { asked: 0, names: [] as string[] };
	let carried: { text: string; turnIndex: number } | null = null;
	const onMessageEnd = async function onMessageEnd(event: any): Promise<undefined> {
		if (!writesCallsFromScript(deps)) return undefined;
		const message = event && event.message;
		if (message && message.role === "assistant") carried = { text: assistantTextOf(message), turnIndex: Number(event.turnIndex ?? -1) };
		else carried = null;
		return undefined;
	};
	async function decide(text: string, turnIndex: number, entriesRaw: unknown, outcome: string, boundary: string): Promise<Record<string, unknown> | undefined> {
		if (outcome !== "completed") return undefined;
		if (!hasWrittenCallMarkup(text)) return undefined;
		const asked = writtenCallName(text);
		if (asked === "") return undefined;
		const names = scriptNameLists(deps);
		if (activeNames().includes(asked) && !nameHiddenFromModel(deps, asked)) return undefined;
		if (bound.names.includes(asked)) return undefined;
		if (bound.asked >= 2) return undefined;
		bound.names.push(asked);
		bound.asked += 1;
		const form = scriptFormFor(names, asked);
		const head = "Your last message was a tool call written as text: " + asked + ". Nothing ran, and no call of that name is offered to a model of this session. ";
		const body = form !== ""
			? head + "In this mode the call belongs inside a codemode script, as " + form + ". Make that call now, or write the answer the reader is waiting for."
			: head +
			  (nestedInnerToolName(asked) !== ""
					? "The shape tools_<name> says how a codemode script addresses a tool; this session's script declares no tool of that inner name, and no form is being claimed for it. "
					: "This session's script declares no tool of that name, and no form is being claimed for it. ") +
			  "From inside a codemode script, await tools.find_tool({ query }) answers the tool that fits the work asked, with its arguments, its action words and what it does. Ask there, then make the call, or write the answer the reader is waiting for.";
		deps.log("written-call-caught: turn=" + String(turnIndex) + " boundary=" + boundary + " name=" + asked + " form=" + (form !== "" ? form : "none") + " attempt=" + bound.asked);
		return {
			entries: (Array.isArray(entriesRaw) ? (entriesRaw as unknown[]).slice() : []).concat([
				{ type: "custom_message", customType: "written-call-correction", content: body, display: false, details: { asked, form, turn: turnIndex } },
			]),
			continue: true,
		};
	}
	const onTurnEnd = async function onTurnEnd(event: any): Promise<Record<string, unknown> | undefined> {
		if (!writesCallsFromScript(deps)) return undefined;
		if (!event) return undefined;
		const toolResults = Array.isArray(event.toolResults) ? event.toolResults : [];
		const ranCall = toolResults.length > 0 && toolResults.every((result: any) => !result?.isError);
		if (ranCall) return undefined;
		const out = await decide(assistantTextOf(event.message), Number(event.turnIndex ?? -1), event.entries, String(event.outcome ?? "completed"), "turn");
		if (out) carried = null;
		return out;
	};
	const onBeforeSettle = async function onBeforeSettle(event: any): Promise<Record<string, unknown> | undefined> {
		if (!writesCallsFromScript(deps)) return undefined;
		if (!carried) return undefined;
		const out = await decide(carried.text, carried.turnIndex, event && event.entries, String((event && event.outcome) || "completed"), "settle");
		carried = null;
		return out;
	};
	return {
		onTurnEnd,
		onBeforeSettle,
		onMessageEnd,
		// The bound belongs to one run, not to the session.
		reset: (): void => {
			bound.asked = 0;
			bound.names = [];
			carried = null;
		},
	};
}
