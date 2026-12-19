/**
 * The persistent-environment core - the base the js, python and bash stateful tools and the codemode
 * runtimes all stand on (the-codemode-door-carries-a-runtime).
 *
 * A runtime is a store of state: kept alive in a child process between the calls of a session, modified
 * by cells in its language, cleared when the memory bound is hit. The language is only the syntax the
 * state is changed in - the core does not know it. What the core owns is the machinery every state store
 * needs, built once: the child's lifecycle, a FIFO queue of cell starts, the per-cell timeout armed
 * inside the call's own start, the memory watch that resets on the bound and preserves the directory and
 * environment, and output framing that answers in the door's shape.
 *
 * The language that modifies the state is injected as a ChildRunner: the js runner speaks the child's IPC
 * channel, the python and bash runners speak a line protocol over stdio. The core keeps the store alive
 * and hands it source; the runner is how a cell's source reaches the state and its result comes back.
 */
import { type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { memoryLimitReason, resolveMaxMemoryMiB, watchReplMemory } from "./repl-memory.ts";

export const DEFAULT_CELL_TIMEOUT_SECONDS = 300;
export const DEFAULT_MAX_VIEW_CHARS = 50_000;
const MAX_TIMER_MS = 2_147_483_647;
const INTERRUPT_IPC_GRACE_MS = 150;
const INTERRUPT_SIGINT_GRACE_MS = 1000;

/** How a cell's source reaches the state store and its result comes back - the language's face. */
export interface CellHandlers {
	onOutput(text: string): void;
	onDone(result: { ok: boolean; error?: string; rssBytes?: number }): void;
}

/** The transport: a ChildRunner owns the child process that backs one state store. */
export interface ChildRunner {
	/** The child's pid once spawned, for the memory watch. */
	readonly pid: number | undefined;
	/** Whether the child's channel is still connected. */
	readonly connected: boolean;
	/** Spawn the child if it is not live, and return it. */
	ensure(): ChildProcess;
	/** Hand the cell's source to the state; output and completion arrive through the handlers. */
	run(cellId: number, source: string, handlers: CellHandlers): void;
	/** Best-effort request that the child interrupt the active cell. */
	interrupt(cellId: number, reason: string): void;
	/** Terminate the child. Graceful asks for a shutdown first; force kills the process group. */
	kill(graceful: boolean): void;
	/** Release any resources the runner holds. */
	dispose(): void;
}

export interface PersistentEnvOptions {
	cwd?: string;
	outputDir?: string;
	defaultTimeout?: number | null;
	maxMemoryMiB?: number;
	maxViewChars?: number;
	/** Called when the child exits unexpectedly while idle between cells. */
	onUnexpectedExit?: (reason: string) => void;
}

export interface EnvExecuteOptions {
	id?: string;
	signal?: AbortSignal;
	timeoutMs?: number | null;
	maxViewChars?: number;
}

/** The core's answer: framed text plus the state a cell ended in. The door shapes this into content. */
export interface EnvResult {
	id: string;
	text: string;
	truncated: boolean;
	fullOutputPath?: string;
	timedOut: boolean;
	aborted: boolean;
	resetReason?: string;
	isError?: boolean;
	error?: string;
}

interface ActiveCell {
	cellId: number;
	outputs: string[];
	settled: boolean;
	aborted: boolean;
	timedOut: boolean;
	interruptError?: string;
	finish(params: { ok: boolean; error?: string; killChild?: boolean; resetReason?: string }): void;
}

function resolveTimeoutMs(value: number | null | undefined, fallbackSeconds: number | null): number | null {
	if (value === undefined) return fallbackSeconds === null ? null : Math.min(fallbackSeconds * 1000, MAX_TIMER_MS);
	if (value === null) return null;
	return Math.max(0, Math.min(value, MAX_TIMER_MS));
}

function sliceHeadSafe(text: string, maxUnits: number): string {
	const end = Math.max(0, maxUnits);
	return /[\uD800-\uDBFF]/.test(text.slice(end, end + 1)) ? text.slice(0, end) : text.slice(0, end);
}

export class PersistentEnv {
	readonly cwd: string;
	readonly outputDir: string;
	readonly defaultTimeout: number | null;
	readonly maxViewChars: number;
	readonly maxMemoryMiB: number;
	closed = false;

	private readonly _ownsOutputDir: boolean;
	private readonly _runner: ChildRunner;
	private _onUnexpectedExit?: (reason: string) => void;
	private _stopMemoryWatch?: () => void;
	private _activeCell: ActiveCell | undefined;
	private _queueTail: Promise<unknown> = Promise.resolve();
	private _nextCellId = 1;
	private _hasExecuted = false;

	constructor(runner: ChildRunner, options: PersistentEnvOptions = {}) {
		this._runner = runner;
		this.maxMemoryMiB = resolveMaxMemoryMiB(options.maxMemoryMiB);
		this.cwd = resolve(options.cwd ?? process.cwd());
		this._ownsOutputDir = !options.outputDir;
		this.outputDir = options.outputDir ? resolve(options.outputDir) : join(tmpdir(), "pi-env-out-" + randomUUID());
		this.defaultTimeout = options.defaultTimeout === undefined ? DEFAULT_CELL_TIMEOUT_SECONDS : options.defaultTimeout;
		this.maxViewChars = options.maxViewChars ?? DEFAULT_MAX_VIEW_CHARS;
		this._onUnexpectedExit = options.onUnexpectedExit;
	}

	get isRunning(): boolean {
		return this._activeCell !== undefined;
	}
	get hasExecuted(): boolean {
		return this._hasExecuted;
	}
	get childPid(): number | undefined {
		return this._runner.pid;
	}

	/** Change the state with one cell. A call that arrives while another runs joins the FIFO queue and
	 * starts when the active cell settles, seeing the state it left; each call's timeout is armed inside
	 * its own start, so a queued call is cut for its execution and never for the wait. */
	execute(source: string, options: EnvExecuteOptions = {}): Promise<EnvResult> {
		if (this.closed) return Promise.reject(new Error("Persistent environment is closed"));
		if (typeof source !== "string") return Promise.reject(new TypeError("Environment source must be a string"));
		const cellId = this._nextCellId++;
		const id = options.id ?? "cell-" + cellId;
		const start = this._queueTail.then(
			() => this._startCell(source, options, cellId, id),
			() => this._startCell(source, options, cellId, id),
		);
		this._queueTail = start.then(() => undefined, () => undefined);
		return start;
	}

	private _startCell(source: string, options: EnvExecuteOptions, cellId: number, id: string): Promise<EnvResult> {
		const timeoutMs = resolveTimeoutMs(options.timeoutMs, this.defaultTimeout);
		const maxViewChars = options.maxViewChars ?? this.maxViewChars;
		const { signal } = options;

		let child: ChildProcess;
		try {
			child = this._runner.ensure();
			this._watchMemory();
		} catch (spawnError) {
			const errText = spawnError instanceof Error ? spawnError.message : String(spawnError);
			return Promise.resolve({ id, text: errText, truncated: false, timedOut: false, aborted: false, isError: true, error: errText });
		}

		return new Promise<EnvResult>((resolveResult) => {
			let timeoutTimer: ReturnType<typeof setTimeout> | undefined;
			let sigintTimer: ReturnType<typeof setTimeout> | undefined;
			let killTimer: ReturnType<typeof setTimeout> | undefined;
			let interrupting = false;

			const clearTimers = () => {
				if (timeoutTimer) clearTimeout(timeoutTimer);
				if (sigintTimer) clearTimeout(sigintTimer);
				if (killTimer) clearTimeout(killTimer);
			};

			const active: ActiveCell = {
				cellId,
				outputs: [],
				settled: false,
				aborted: false,
				timedOut: false,
				finish: ({ ok, error, killChild, resetReason }) => {
					if (active.settled) return;
					active.settled = true;
					clearTimers();
					signal?.removeEventListener("abort", handleAbort);
					if (killChild) this._runner.kill(false);
					if (!resetReason) this._hasExecuted = true;
					let text = active.outputs.join("");
					const resultError = ok ? undefined : (error ?? "Unknown error");
					if (resultError !== undefined) {
						text = text ? text + "\n\n" + resultError : resultError;
					}
					const result: EnvResult = {
						id,
						text,
						truncated: false,
						timedOut: active.timedOut,
						aborted: active.aborted,
						...(resetReason ? { resetReason } : {}),
						...(ok ? {} : { isError: true, error: resultError }),
					};
					if (result.text.length > maxViewChars) {
						result.truncated = true;
						try {
							mkdirSync(this.outputDir, { recursive: true });
							const spillPath = join(this.outputDir, "pi-env-" + randomUUID() + ".txt");
							writeFileSync(spillPath, result.text, { mode: 0o600, flag: "wx" });
							result.fullOutputPath = spillPath;
							result.text = sliceHeadSafe(result.text, maxViewChars) + "\n[Output truncated. Full output saved to: " + spillPath + "]";
						} catch (saveErr) {
							const detail = saveErr instanceof Error ? saveErr.message : String(saveErr);
							result.text = sliceHeadSafe(result.text, maxViewChars) + "\n[Output truncated. Could not save full output: " + detail + "]";
						}
					}
					if (resetReason) {
						result.text = result.text + "\n\n[Environment state reset: " + resetReason + ". In-memory state was cleared; a fresh child starts on the next call.]";
					}
					if (!result.text) result.text = "(no output)";
					if (this._activeCell === active) this._activeCell = undefined;
					resolveResult(result);
				},
			};

			const startInterrupt = (preservedError: string, fallbackError: string, fallbackResetReason: string) => {
				if (active.settled || interrupting) return;
				interrupting = true;
				active.interruptError = preservedError;
				if (timeoutTimer) {
					clearTimeout(timeoutTimer);
					timeoutTimer = undefined;
				}
				const escalateToKill = () => {
					if (active.settled) return;
					active.finish({ ok: false, error: fallbackError, killChild: true, resetReason: fallbackResetReason });
				};
				const sendSigintOrKill = () => {
					if (active.settled) return;
					if (process.platform !== "win32" && this._runner.pid && child.exitCode === null && child.signalCode === null) {
						try {
							process.kill(this._runner.pid, "SIGINT");
						} catch {
							escalateToKill();
							return;
						}
						killTimer = setTimeout(escalateToKill, INTERRUPT_SIGINT_GRACE_MS);
						killTimer.unref?.();
					} else {
						escalateToKill();
					}
				};
				if (this._runner.connected) {
					try {
						this._runner.interrupt(cellId, preservedError);
					} catch {
						sendSigintOrKill();
						return;
					}
					sigintTimer = setTimeout(sendSigintOrKill, INTERRUPT_IPC_GRACE_MS);
					sigintTimer.unref?.();
				} else {
					sendSigintOrKill();
				}
			};

			const handleAbort = () => {
				active.aborted = true;
				const reason = signal?.reason;
				const message =
					reason instanceof Error ? reason.message : typeof reason === "string" && reason ? reason : "Environment execution aborted";
				startInterrupt(message + "; partial effects may remain, and existing state was preserved.", message, "execution aborted");
			};

			const handlers: CellHandlers = {
				onOutput: (text: string) => {
					if (!active.settled) active.outputs.push(text);
				},
				onDone: ({ ok, error, rssBytes }) => {
					if (active.settled) return;
					const overMemory = rssBytes !== undefined ? memoryLimitReason(rssBytes, this.maxMemoryMiB) : undefined;
					if (overMemory) this._resetForMemory(overMemory);
					else if (active.interruptError !== undefined) active.finish({ ok: false, error: active.interruptError, killChild: false });
					else active.finish({ ok, error });
				},
			};

			this._activeCell = active;
			if (signal?.aborted) {
				handleAbort();
				return;
			}
			signal?.addEventListener("abort", handleAbort, { once: true });

			if (timeoutMs !== null) {
				timeoutTimer = setTimeout(() => {
					active.timedOut = true;
					const baseErr = "Environment execution timed out after " + timeoutMs + " ms";
					startInterrupt(baseErr + "; partial effects may remain, and existing state was preserved.", baseErr, "timed out after " + timeoutMs + " ms (child did not respond to interrupt)");
				}, timeoutMs);
				timeoutTimer.unref?.();
			}

			try {
				this._runner.run(cellId, source, handlers);
			} catch (sendError) {
				const detail = sendError instanceof Error ? sendError.message : String(sendError);
				active.finish({ ok: false, error: "Failed to send source to the state store: " + detail, killChild: true, resetReason: "child send failed" });
			}
		});
	}

	private _watchMemory(): void {
		const pid = this._runner.pid;
		if (!pid) return;
		this._stopMemoryWatch?.();
		this._stopMemoryWatch = watchReplMemory(pid, this.maxMemoryMiB, (reason) => this._resetForMemory(reason));
	}

	private _resetForMemory(reason: string): void {
		if (this.closed) return;
		const active = this._activeCell;
		if (active && !active.settled) {
			active.finish({ ok: false, error: reason, killChild: true, resetReason: reason });
		} else {
			this._runner.kill(false);
			this._onUnexpectedExit?.(reason);
		}
	}

	/** Close the state store, terminate its child, and clean up an owned temp directory. */
	close(): void {
		if (this.closed) return;
		this.closed = true;
		this._stopMemoryWatch?.();
		this._stopMemoryWatch = undefined;
		if (this._activeCell && !this._activeCell.settled) {
			this._activeCell.aborted = true;
			this._activeCell.finish({ ok: false, error: "Persistent environment closed", killChild: true, resetReason: "environment closed" });
		}
		this._runner.kill(true);
		this._runner.dispose();
		if (this._ownsOutputDir) {
			try {
				rmSync(this.outputDir, { recursive: true, force: true });
			} catch {
				/* best-effort */
			}
		}
	}
}
