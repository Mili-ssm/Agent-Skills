"""An in-process stand-in for `synthesize.pipeline.mem`: the same call, `mem.main(argv)` instead of a `bin/mem` process."""

import contextlib
import io
import os
import subprocess
import sys
import traceback
from pathlib import Path

import mem
from support.paths import PLUGIN

MEM = PLUGIN / "bin" / "mem"


def inprocess_run(
    args: list[str], env: dict, cwd: Path, stdin: str | None = None
) -> subprocess.CompletedProcess[str]:
    """Run `mem *args` with `env` as the whole environment and `cwd` as the working folder, as a `bin/mem` process
    would; the environment, folder and standard input come back after the call, also on an error."""
    saved_env, saved_cwd, saved_stdin = dict(os.environ), Path.cwd(), sys.stdin
    out, err = io.StringIO(), io.StringIO()
    try:
        os.environ.clear()
        os.environ.update(env)
        os.chdir(cwd)
        sys.stdin = io.StringIO(stdin or "")
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            try:
                code = mem.main(list(args))
            except SystemExit as stop:
                if isinstance(stop.code, int) or stop.code is None:
                    code = stop.code or 0
                else:  # a process prints the message to stderr and exits 1
                    print(stop.code, file=sys.stderr)
                    code = 1
            except Exception:  # ruff: ignore[blind-except]  # a process prints the traceback to stderr and exits 1
                traceback.print_exc()
                code = 1
    finally:
        sys.stdin = saved_stdin
        os.chdir(saved_cwd)
        os.environ.clear()
        os.environ.update(saved_env)
    return subprocess.CompletedProcess(list(args), code, out.getvalue(), err.getvalue())


def inprocess_mem(
    store: Path, env: dict, *args: str, stdin: str | None = None
) -> subprocess.CompletedProcess[str]:
    """`inprocess_run` as `synthesize.pipeline.mem` calls it: `store` is the working folder and `MEM_STORE`."""
    return inprocess_run(list(args), {**env, "MEM_STORE": str(store)}, store, stdin)


def mem_run(*args, env=None, cwd=None, stdin=None):
    """`bin/mem *args` in-process, with `env` (default: the test's environment) as the whole environment."""
    return inprocess_run(
        list(args), dict(os.environ if env is None else env), cwd or Path.cwd(), stdin
    )


def dispatch_mem(real_run, run_mem=mem_run):
    """A `subprocess.run` that answers the `bin/mem` calls with `run_mem` (in-process) and leaves any other command
    (a fake `claude`) to `real_run`."""

    def dispatch(command, *a, **kw):
        if command and command[0] == str(MEM):
            done = run_mem(
                *command[1:], env=kw.get("env"), cwd=kw.get("cwd"), stdin=kw.get("input")
            )
            return subprocess.CompletedProcess(command, done.returncode, done.stdout, done.stderr)
        return real_run(command, *a, **kw)

    return dispatch
