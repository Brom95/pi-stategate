/**
 * The bash stateful tool's transport: a persistent bash kept alive between calls, the language's face on
 * the persistent-environment core (the-codemode-door-carries-a-runtime). A runtime is a store of state;
 * this runner is how a cell's bash source reaches that state and its result comes back, over stdio.
 *
 * The framing is the held-process marker pattern the standing text teaches, automated: after each cell's
 * source an echo of a unique marker carrying the exit code is written, the buffer is read until the marker
 * appears, and everything before it is the cell's output. A non-zero exit is framed as an error with the
 * stderr tail, never a silent cut. No tool bridge: a bash cell reaches the machine through bash itself.
 */
import { spawn, type ChildProcess } from "node:child_process";
import type { CellHandlers, ChildRunner } from "./persistent-env.ts";

const MARKER_PREFIX = "__PI_BASH_DONE_";
const MARKER_SUFFIX = "__:";
const STDERR_TAIL_BYTES = 4096;

export interface BashRunnerOptions {
	cwd?: string;
}

export class BashRunner implements ChildRunner {
	private _child: ChildProcess | undefined;
	private _buffer = "";
	private _stderrTail = "";
	private _current: { cellId: number; handlers: CellHandlers; child: ChildProcess } | undefined;
	private readonly _cwd: string | undefined;

	constructor(options: BashRunnerOptions = {}) {
		this._cwd = options.cwd;
	}

	get pid(): number | undefined {
		return this._child?.pid;
	}

	get connected(): boolean {
		const child = this._child;
		return !!child && child.exitCode === null && child.signalCode === null && !!child.stdin && !child.stdin.writableEnded;
	}

	ensure(): ChildProcess {
		const existing = this._child;
		if (existing && existing.exitCode === null && existing.signalCode === null) return existing;
		const child = spawn("bash", ["--norc", "--noprofile", "-i"], {
			cwd: this._cwd,
			env: { ...process.env, PS1: "", PS2: "" },
			stdio: ["pipe", "pipe", "pipe"],
			windowsHide: true,
		});
		this._child = child;
		this._buffer = "";
		this._stderrTail = "";
		child.stdout?.on("data", (chunk: Buffer | string) => this._onStdout(chunk));
		child.stderr?.on("data", (chunk: Buffer | string) => {
			this._stderrTail += typeof chunk === "string" ? chunk : chunk.toString("utf8");
			if (this._stderrTail.length > STDERR_TAIL_BYTES) this._stderrTail = this._stderrTail.slice(-STDERR_TAIL_BYTES);
		});
		child.on("exit", () => {
			const current = this._current;
			// A dying child settles only the cell that belongs to it: once a kill was requested the next cell runs in
			// a fresh child, and an old child's exit must not clear or fail that newer cell's handler.
			if (!current || current.child !== child) return;
			this._current = undefined;
			current.handlers.onDone({ ok: false, error: "bash exited before the cell settled" });
		});
		child.on("error", () => {
			const current = this._current;
			if (!current || current.child !== child) return;
			this._current = undefined;
			current.handlers.onDone({ ok: false, error: "bash process error" });
		});
		return child;
	}

	run(cellId: number, source: string, handlers: CellHandlers): void {
		const child = this.ensure();
		this._buffer = "";
		this._stderrTail = "";
		this._current = { cellId, handlers, child };
		const marker = MARKER_PREFIX + cellId + MARKER_SUFFIX;
		const payload = source + "\n" + "echo \"" + marker + "$?\"\n";
		child.stdin?.write(payload);
	}

	private _onStdout(chunk: Buffer | string): void {
		const current = this._current;
		if (!current) return;
		this._buffer += typeof chunk === "string" ? chunk : chunk.toString("utf8");
		const marker = MARKER_PREFIX + current.cellId + MARKER_SUFFIX;
		const markerAt = this._buffer.indexOf(marker);
		if (markerAt === -1) return;
		this._current = undefined;
		let cursor = markerAt + marker.length;
		let codeText = "";
		while (cursor < this._buffer.length && this._buffer[cursor] >= "0" && this._buffer[cursor] <= "9") {
			codeText += this._buffer[cursor];
			cursor++;
		}
		const exitCode = codeText === "" ? -1 : parseInt(codeText, 10);
		const output = this._buffer.slice(0, markerAt);
		const stderr = this._stderrTail;
		this._buffer = "";
		const exitNote = "bash exited with code " + exitCode;
		let error: string | undefined;
		if (exitCode !== 0) error = stderr ? stderr + "\n" + exitNote : exitNote;
		current.handlers.onOutput(output);
		current.handlers.onDone({ ok: exitCode === 0, error });
	}

	interrupt(_cellId: number, _reason: string): void {
		const child = this._child;
		if (child && child.pid && child.exitCode === null && child.signalCode === null) {
			try {
				process.kill(child.pid, "SIGINT");
			} catch {
				/* Already gone; the core escalates. */
			}
		}
	}

	kill(_graceful: boolean): void {
		// The child is an interactive bash without a terminal, and such a shell ignores SIGTERM
		// and SIGINT (measured 2026-12-19: the child survives both and only SIGKILL ends it) - a
		// "graceful" request therefore leaked the shell, and its open pipes held the parent's
		// loop alive: a script over the core hung until its bound, 3 runs of 3. There is nothing
		// to flush between calls - the state is the shell's own memory - so every kill ends the
		// child with SIGKILL whatever the request asked.
		const child = this._child;
		if (!child || !child.pid) return;
		try {
			process.kill(child.pid, "SIGKILL");
		} catch {
			/* Already gone. */
		}
		// The signal is asynchronous: until the exit event fires the child is dying, and ensure() must not hand it
		// to the next cell. Drop the reference so the next ensure() spawns fresh; the exit handler is scoped to the
		// child it belongs to, so the dying child cannot settle a newer cell's handler (row 2.1 of
		// the-next-cell-after-a-reset-gets-a-fresh-child).
		if (this._child === child) {
			this._child = undefined;
			this._current = undefined;
			this._buffer = "";
			this._stderrTail = "";
		}
	}

	dispose(): void {
		this._child = undefined;
		this._current = undefined;
		this._buffer = "";
	}
}
