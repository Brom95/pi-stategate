// pi-stategate - the script door for repl sessions, cut out of pi-workbench.
//
// Change stategate-carries-the-script-door (pi-workbench store), rows 1.3-1.7. This entry carries the door a repl
// session is handed - one tool named codemode running the persistent REPL - the declaration carrier that hides every
// other name under repl, the mode notice, the advice that corrects a call written as prose, and the teaching block.
// Stategate stands alone: nothing here imports the workbench, and every shared piece (the runtime, the cell-options
// reader, the teaching text) is a copy in this package.
import { cellOptionsOf, stripOptionsMarker } from "./cell-options.js";
import { callShapePartOf } from "./teaching.js";
import { declarationCarrierTool } from "./declaration-carrier.js";
import { NodeReplRuntime, type NodeReplExecuteResult, type NodeReplRuntimeOptions } from "./repl/node-repl.js";
import { makeReplToolBridge } from "./repl/repl-tool-bridge.js";
import { PersistentEnv, type EnvResult } from "./repl/persistent-env.js";
import { PythonRunner } from "./repl/python-runner.js";
import { BashRunner } from "./repl/bash-runner.js";
import { existsSync, appendFileSync } from "node:fs";
import { join } from "node:path";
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
	};
	return Object.assign(base, overrides);
}

// The door a repl session is handed. One tool named codemode running the persistent REPL; the runtime is one
// instance per session, spawned on the first call, its state standing between the calls of the session. The python
// and bash runtimes stand on the shared core: a PersistentEnv over that language's runner.
function replDoorTool(deps: Deps) {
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
			"This session declares no tool but codemode: a host tool is reached only from inside a cell, as `await tools.<name>({ ...args })`, and a call of that shape written as a tool of the session reaches nothing.",
			"Use codemode to batch independent tool calls (Promise.allSettled), chain them, or filter large output, instead of many separate calls.",
		],
		parameters: {
			type: "object",
			properties: {
				code: { type: "string", description: "Raw source for the chosen runtime." },
				runtime: {
					type: "string",
					enum: ["js", "python", "bash"],
					description: "The language's persistent environment the cell runs in. js (the default) keeps the tool bridge and the discovery globals; python and bash carry no bridge - the agent writes its own tools in the language. Each runtime is its own persistent child, spawned on its first cell.",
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
				return {
					content: [{ type: "text" as const, text: "stategate: unknown runtime " + runtimeName + ". The runtimes are js, python and bash. The cell ran nothing." }],
					details: { error: "unknown runtime: " + runtimeName },
					isError: true,
				};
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
		},
	};
}

export function replDoorNoticeText(): string {
	return "This session declares one tool: `codemode`. Every tool of the session is reached from inside a cell of it, written `await tools.<name>({ ...args })` - and a call of that shape sent as a tool of the session reaches nothing, because no tool of that name is declared here.";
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
	if (inv.declared.includes(KEEP_DECLARED)) return true;
	if (!deps.setDeclaredTools((inv.declared as string[]).concat([KEEP_DECLARED]))) {
		deps.log("repl-door-declared: this harness answers no setActiveTools, so stategate cannot put its own door into the declared set and the session is left without a callable script door");
		return false;
	}
	const after = deps.sessionToolInventory();
	const list = after && Array.isArray(after.declared) ? (after.declared as string[]) : [];
	deps.log(
		list.includes(KEEP_DECLARED)
			? "repl-door-declared: " + KEEP_DECLARED + " stands in the declared tools of this repl session, read back after the call from a set of " + inv.declared.length
			: "repl-door-declared: the harness took the call and dropped " + KEEP_DECLARED + " - the declared set holds " + list.length + " name(s) and no door, so this session has no script door to call",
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
	// The door is put up on the first run, not here: the mode is a setting and a setting is not readable while an
	// extension is still loading, so the decision waits for a reading that answers.
	let doorStood = false;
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
		pi.registerTool(replDoorTool(deps));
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
	return { deps };
}
