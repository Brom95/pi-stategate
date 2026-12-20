/**
 * The python stateful tool's transport: a persistent python kept alive between calls, the language's face
 * on the persistent-environment core (the-codemode-door-carries-a-runtime). A runtime is a store of state;
 * this runner is how a cell's python source reaches that state and its result comes back, over stdio.
 *
 * A line-oriented interpreter cannot frame a multi-line cell or survive an exception, so the runner drives
 * a small harness (a mini kernel) written beside it: each cell arrives as one base64 line, the harness
 * exec's it in a namespace that stands between cells, captures the cell's stdout and stderr, and answers
 * with the captured output followed by a marker carrying the status. A cell that raises is framed as an
 * error with its traceback, never a silent cut or a hung read.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CellHandlers, ChildRunner } from "./persistent-env.ts";

const MARKER = "__PI_PY_DONE__:";

/** The interpreter inside a venv: bin/python on the machine's own shells, Scripts/python.exe on Windows. */
function venvInterpreter(venvPath: string): string {
	return process.platform === "win32" ? join(venvPath, "Scripts", "python.exe") : join(venvPath, "bin", "python");
}

/**
 * The venv the python runtime runs under, created on first use at envDir/pyvenv and reused after - the
 * symmetrical stand of the node REPL's REPL_ENV directory: pip installs stand across resets and sessions and
 * import bare. Answers the venv's interpreter, or undefined when the venv could not be stood - the caller then
 * runs the system interpreter rather than refusing a cell over packaging.
 */
export function ensurePythonVenv(envDir: string): string | undefined {
	const venvPath = join(envDir, "pyvenv");
	const interpreter = venvInterpreter(venvPath);
	if (existsSync(interpreter)) return interpreter;
	try {
		mkdirSync(envDir, { recursive: true });
		const made = spawnSync("python3", ["-m", "venv", venvPath], { stdio: "pipe", timeout: 120000 });
		if (made.status === 0 && existsSync(interpreter)) return interpreter;
	} catch {
		/* The venv could not be stood; the caller falls back to the system interpreter. */
	}
	return undefined;
}

const PY_HARNESS = [
	"import sys, base64, io, traceback",
	"ns = {'__name__': '__main__', '__builtins__': __builtins__}",
	"for line in sys.stdin:",
	"    line = line.strip()",
	"    if not line:",
	"        continue",
	"    try:",
	"        src = base64.b64decode(line).decode('utf-8')",
	"    except Exception:",
	"        traceback.print_exc(file=sys.stdout)",
	"        sys.stdout.write('" + MARKER + "decode_error\\n')",
	"        sys.stdout.flush()",
	"        continue",
	"    out, err = io.StringIO(), io.StringIO()",
	"    status = 'ok'",
	"    old_out, old_err = sys.stdout, sys.stderr",
	"    try:",
	"        sys.stdout, sys.stderr = out, err",
	"        exec(compile(src, '<cell>', 'exec'), ns)",
	"    except SystemExit:",
	"        status = 'exit'",
	"    except BaseException:",
	"        status = 'error'",
	"        err.write(traceback.format_exc())",
	"    finally:",
	"        sys.stdout, sys.stderr = old_out, old_err",
	"    sys.stdout.write(out.getvalue())",
	"    sys.stdout.write(err.getvalue())",
	"    sys.stdout.write('" + MARKER + "' + status + '\\n')",
	"    sys.stdout.flush()",
].join("\n") + "\n";

export interface PythonRunnerOptions {
	python?: string;
	cwd?: string;
	/** The persistent environment directory; when named, the runtime runs under the venv at envDir/pyvenv. */
	envDir?: string;
}

export class PythonRunner implements ChildRunner {
	private _child: ChildProcess | undefined;
	private _buffer = "";
	private _current: { cellId: number; handlers: CellHandlers; child: ChildProcess } | undefined;
	private readonly _python: string;
	private readonly _cwd: string | undefined;
	private readonly _envDir: string | undefined;

	constructor(options: PythonRunnerOptions = {}) {
		this._python = options.python ?? "python3";
		this._cwd = options.cwd;
		this._envDir = options.envDir;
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
		const dir = mkdtempSync(join(tmpdir(), "pi-python-harness-"));
		const harnessPath = join(dir, "pi_python_harness.py");
		writeFileSync(harnessPath, PY_HARNESS, "utf8");
		let interpreter = this._python;
		if (this._envDir) {
			const venvPython = ensurePythonVenv(this._envDir);
			if (venvPython) interpreter = venvPython;
		}
		const child = spawn(interpreter, [harnessPath], {
			cwd: this._cwd,
			stdio: ["pipe", "pipe", "pipe"],
			windowsHide: true,
		});
		this._child = child;
		this._buffer = "";
		child.stdout?.on("data", (chunk: Buffer | string) => this._onStdout(chunk));
		child.stderr?.on("data", () => {
			/* The harness frames everything through stdout; stderr stays empty. */
		});
		child.on("exit", () => {
			const current = this._current;
			// A dying child settles only the cell that belongs to it: once a kill was requested the next cell runs in
			// a fresh child, and an old child's exit must not clear or fail that newer cell's handler.
			if (!current || current.child !== child) return;
			this._current = undefined;
			current.handlers.onDone({ ok: false, error: "python exited before the cell settled" });
		});
		child.on("error", () => {
			const current = this._current;
			if (!current || current.child !== child) return;
			this._current = undefined;
			current.handlers.onDone({ ok: false, error: "python process error" });
		});
		return child;
	}

	run(cellId: number, source: string, handlers: CellHandlers): void {
		const child = this.ensure();
		this._buffer = "";
		this._current = { cellId, handlers, child };
		const encoded = Buffer.from(source, "utf8").toString("base64");
		child.stdin?.write(encoded + "\n");
	}

	private _onStdout(chunk: Buffer | string): void {
		const current = this._current;
		if (!current) return;
		this._buffer += typeof chunk === "string" ? chunk : chunk.toString("utf8");
		const markerAt = this._buffer.indexOf(MARKER);
		if (markerAt === -1) return;
		this._current = undefined;
		const afterMarker = this._buffer.slice(markerAt + MARKER.length);
		const newlineAt = afterMarker.indexOf("\n");
		const status = (newlineAt === -1 ? afterMarker : afterMarker.slice(0, newlineAt)).trim();
		const output = this._buffer.slice(0, markerAt);
		this._buffer = "";
		current.handlers.onOutput(output);
		current.handlers.onDone({
			ok: status === "ok",
			error: status === "ok" ? undefined : "python cell ended with status " + status,
		});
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

	kill(graceful: boolean): void {
		const child = this._child;
		if (!child || !child.pid) return;
		try {
			process.kill(child.pid, graceful ? "SIGTERM" : "SIGKILL");
		} catch {
			/* Already gone. */
		}
		// The signal is asynchronous: until the exit event fires the child is dying, and ensure() must not hand it
		// to the next cell. Drop the reference so the next ensure() spawns fresh; the exit handler is scoped to the
		// child it belongs to, so the dying child cannot settle a newer cell's handler (row 1.1 of
		// the-next-cell-after-a-reset-gets-a-fresh-child).
		if (this._child === child) {
			this._child = undefined;
			this._current = undefined;
			this._buffer = "";
		}
	}

	dispose(): void {
		this._child = undefined;
		this._current = undefined;
		this._buffer = "";
	}
}
