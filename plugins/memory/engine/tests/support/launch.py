"""An in-process stand-in for `synthesize.pipeline.mem`: the same call, `mem.main(argv)` instead of a `bin/mem` process."""

import contextlib
import io
import os
import subprocess
import sys
from pathlib import Path

import mem


def inprocess_mem(
    store: Path, env: dict, *args: str, stdin: str | None = None
) -> subprocess.CompletedProcess[str]:
    """Run `mem *args` on `store` with `env` as the whole environment and the store as the working folder, as
    `pipeline.mem` does; the environment, folder and standard input come back after the call, also on an error."""
    saved_env, saved_cwd, saved_stdin = dict(os.environ), Path.cwd(), sys.stdin
    out, err = io.StringIO(), io.StringIO()
    os.environ.clear()
    os.environ.update({**env, "MEM_STORE": str(store)})
    os.chdir(store)
    sys.stdin = io.StringIO(stdin or "")
    try:
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            try:
                code = mem.main(list(args))
            except SystemExit as stop:
                code = stop.code if isinstance(stop.code, int) else int(stop.code is not None)
    finally:
        sys.stdin = saved_stdin
        os.chdir(saved_cwd)
        os.environ.clear()
        os.environ.update(saved_env)
    return subprocess.CompletedProcess(list(args), code, out.getvalue(), err.getvalue())
