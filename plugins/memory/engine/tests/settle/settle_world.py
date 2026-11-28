"""A settle store with a fake `claude`, and the calls both settle test files share: the run in-process through
`settle.main` (the `mem` calls dispatched in-process too) or as a real `bin/mem-settle` process."""

import contextlib
import io
import itertools
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path
from types import SimpleNamespace

import mem
import pytest
from entry import settle
from settle import state as settle_state
from support.launch import inprocess_mem
from support.paths import PLUGIN
from synthesize import pipeline

SETTLE = [sys.executable, str(PLUGIN / "engine" / "run.py"), "--bin", "mem-settle"]
OLD, NEW = (
    "Use the build cache for every release build.",
    "Use the build cache for every release build today.",
)
RUN_STAMP = "%Y%m%d-%H%M%S"  # the run folder name in `entry/settle._open_job`
needs_uv = pytest.mark.skipif(shutil.which("uv") is None, reason="uv is not installed")

FAKE = """#!/usr/bin/env python3
import json, os, sys
with open(os.environ["FAKE_CALLS"], "a") as f:
    f.write(json.dumps(sys.argv[1:]) + "\\n")
mode = os.environ.get("FAKE_MODE", "good")
if mode in ("good", "badjson"):
    if mode == "badjson":
        open("verdicts.json", "w").write("not json")
    else:
        pairs = json.load(open("pairs.json"))
        json.dump([{"a": p["a"], "b": p["b"], "decision": "supersede", "reason": "the newer one corrects it"}
                   for p in pairs], open("verdicts.json", "w"))
if mode == "error":
    print(json.dumps({"type": "result", "is_error": True, "result": "boom", "total_cost_usd": 0.02}))
else:
    print(json.dumps({"type": "result", "is_error": False, "result": "2", "total_cost_usd": 0.03}))
"""


def put(folder, handle, claim, created):
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{handle}.md").write_text(
        f"---\nkind: lesson\nclaim: {claim}\ncreated: '{created}'\nobserved: 1\nstatus: active\n---\n",
        encoding="utf-8",
    )


@pytest.fixture
def world(tmp_path, monkeypatch):
    monkeypatch.setattr(pipeline, "mem", inprocess_mem)  # what `settle` looks up as `sp.mem`
    # A run folder is named by second and process id: runs of one process within a second would share it.
    real_strftime, runs = time.strftime, itertools.count()
    monkeypatch.setattr(
        settle.time,
        "strftime",
        lambda fmt, *a: real_strftime(fmt, *a) + (f"-{next(runs)}" if fmt == RUN_STAMP else ""),
    )
    store = tmp_path / "store"
    assert mem.main(["init", str(store)]) == 0
    folder = store / "memories"
    folder.mkdir(exist_ok=True)
    fake = tmp_path / "fake-claude"
    fake.write_text(FAKE)
    fake.chmod(0o755)
    monkeypatch.setenv("FAKE_CALLS", str(tmp_path / "calls"))
    monkeypatch.setenv("MEM_STORE", str(store))
    monkeypatch.setenv("HOME", str(tmp_path))

    w = SimpleNamespace()
    w.store, w.folder, w.fake, w.calls, w.tmp = store, folder, fake, tmp_path / "calls", tmp_path
    w.state = settle_state.settle_dir(Path(os.environ["MEM_DATA"]), store)
    w.monkeypatch = monkeypatch
    return w


def seed(w, new=True):
    """An old memory judged by the first use, then (optionally) a new look-alike."""
    put(w.folder, "old-one", OLD, "2026-11-01")
    assert mem.main(["--root", str(w.store), "settle", "log"]) == 0
    if new:
        put(w.folder, "new-one", NEW, "2026-11-16")


def settle_main(*argv):
    """`settle.main(argv)` with its output captured; the process environment must come back unchanged. `--runner`
    pins `MEM_RUNNER` on purpose: it is registered with a monkeypatch (and so restored) around the call, and the
    environment is compared without it."""
    out, err = io.StringIO(), io.StringIO()
    with pytest.MonkeyPatch.context() as patch:
        current = os.environ.get("MEM_RUNNER")
        patch.setenv("MEM_RUNNER", "")  # records the original state (absent or set) for the undo
        if current is None:
            patch.delenv("MEM_RUNNER")
        else:
            patch.setenv("MEM_RUNNER", current)
        before = dict(os.environ)
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = settle.main(list(argv))
        if "--runner" not in argv:  # only the flag may change it
            assert os.environ.get("MEM_RUNNER") == current
        assert {k: v for k, v in os.environ.items() if k != "MEM_RUNNER"} == {
            k: v for k, v in before.items() if k != "MEM_RUNNER"
        }
    return SimpleNamespace(returncode=code, stdout=out.getvalue(), stderr=err.getvalue())


def settle_run(w, *args, mode="good", env=None):
    w.monkeypatch.setenv("FAKE_MODE", mode)
    for name, value in (env or {}).items():
        w.monkeypatch.setenv(name, value)
    return settle_main("run", "--store", str(w.store), "--claude", str(w.fake), *args)


def settle_process(w, *args, mode="good", env=None):
    """The same call as a real `bin/mem-settle` process."""
    return subprocess.run(
        [*SETTLE, *args],
        env={**os.environ, "FAKE_MODE": mode, **(env or {})},
        capture_output=True,
        text=True,
        check=False,
    )


def calls(w):
    return len(w.calls.read_text().splitlines()) if w.calls.exists() else 0


def status(w):
    return json.loads((w.state / "status.json").read_text())


def wait_status(w, seconds=30):
    end = time.time() + seconds
    while time.time() < end:
        if (w.state / "status.json").exists() and status(w).get("state") in {"ok", "failed"}:
            return True
        time.sleep(0.2)
    return False


def text_of(w, capsys):
    capsys.readouterr()
    assert mem.main(["--root", str(w.store), "session-index"]) == 0
    return capsys.readouterr().out


@pytest.fixture
def on(monkeypatch, world):
    monkeypatch.setenv(settle_state.ENV_FLAG, "1")
    monkeypatch.setenv(settle_state.ENV_MINUTES, "30")
    monkeypatch.setenv(settle_state.ENV_CLAUDE, str(world.fake))


def remember(w, *extra, claim=NEW):
    return mem.main([
        "--root",
        str(w.store),
        "remember",
        "--global",
        "--kind",
        "lesson",
        "--claim",
        claim,
        *extra,
    ])
