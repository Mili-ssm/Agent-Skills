"""The SessionEnd hook that launches the automatic curation run and commits the store (ADR 0043: against the
published memory-cli, with a fake `claude`)."""

import json
import os
import subprocess
import time
from pathlib import Path
from types import SimpleNamespace

import pytest
from memory_cli.core import (  # internals of the published package: the run's state and its lock
    auto_state,
    jobs,
)
from support.markers import needs_uv
from support.paths import PLUGIN

RETURN_LIMIT = 5  # seconds a hook may take to return: the run must be detached
SESSION_END = PLUGIN / "hooks" / "session-end.sh"
MEM = PLUGIN / "bin" / "mem"

FAKE = """#!/bin/sh
echo call >> "$FAKE_CALLS"
if [ -n "$FAKE_FAIL" ]; then
  echo '{"type":"result","is_error":true,"result":"boom","total_cost_usd":0.02}'
else
  echo '{"type":"result","is_error":false,"result":"applied 0, left 0","total_cost_usd":0.05}'
fi
"""


@pytest.fixture
def world(tmp_path):
    """A temporary store, a fake claude, and the environment a hook would give."""
    store = tmp_path / "store"
    done = subprocess.run(
        [str(MEM), "init", str(store)], capture_output=True, text=True, check=False
    )
    assert done.returncode == 0, done.stderr
    (store / "memories").mkdir(exist_ok=True)
    fake = tmp_path / "fake-claude"
    fake.write_text(FAKE)
    fake.chmod(0o755)
    home = tmp_path / "home"
    home.mkdir()
    env = {
        "PATH": os.environ["PATH"],
        "MEM_CLI_BIN": os.environ["MEM_CLI_BIN"],
        "HOME": str(home),
        "MEM_DATA": os.environ["MEM_DATA"],
        "XDG_CONFIG_HOME": os.environ["XDG_CONFIG_HOME"],
        "XDG_DATA_HOME": os.environ["XDG_DATA_HOME"],
        "MEM_PROJECT": os.environ["MEM_PROJECT"],
        "FAKE_CALLS": str(tmp_path / "calls"),
        "CLAUDE_PLUGIN_OPTION_AUTO_CURATION": "true",
    }
    w = SimpleNamespace(store=store, fake=fake, env=env, calls=tmp_path / "calls")
    w.data = Path(env["MEM_DATA"])
    w.state = auto_state.auto_dir(w.data, store)
    return w


def memories(w, n):
    for i in range(n):
        (w.store / "memories" / f"m{i}.md").write_text(
            f"---\nkind: lesson\nclaim: claim number {i} about topic {i}\ncreated: '2026-11-01'\nobserved: 1\n"
            "status: active\n---\n",
            encoding="utf-8",
        )


def calls(w):
    return len(w.calls.read_text().split()) if w.calls.exists() else 0


def status(w):
    return json.loads((w.state / "status.json").read_text())


def hook(w, **env):
    e = {
        **w.env,
        "CLAUDE_PLUGIN_OPTION_STORE": str(w.store),
        "CLAUDE_CODE_EXECPATH": str(w.fake),
        "CLAUDE_PLUGIN_OPTION_AUTO_CURATION_THRESHOLD": "3",
        **env,
    }
    return subprocess.run(
        [str(SESSION_END)],
        input="{}",
        env=e,
        capture_output=True,
        text=True,
        timeout=20,
        check=False,
    )


def wait_status(w, seconds=20):
    end = time.time() + seconds
    while time.time() < end:
        if (w.state / "status.json").exists() and status(w).get("state") in {"ok", "failed"}:
            return True
        time.sleep(0.2)
    return False


@pytest.mark.slow
@needs_uv
def test_session_end_hook_starts_the_run_detached_only_when_the_option_is_true(world):
    memories(world, 3)
    for value in ("false", ""):
        r = hook(world, CLAUDE_PLUGIN_OPTION_AUTO_CURATION=value)
        assert r.returncode == 0 and not r.stdout and not r.stderr
    time.sleep(1.5)
    assert calls(world) == 0 and not (world.state / "status.json").exists()
    started = time.time()
    r = hook(world)
    assert (
        r.returncode == 0 and not r.stdout and time.time() - started < RETURN_LIMIT
    )  # it returns: the run is detached
    assert wait_status(world) and status(world)["state"] == "ok" and calls(world) == 1


@pytest.mark.slow
@needs_uv
def test_session_end_hook_below_the_threshold_starts_no_model(world):
    memories(world, 1)
    hook(world)
    time.sleep(2)
    assert calls(world) == 0


def _session_end_done(w):
    path = w.data / "hooks" / "log.jsonl"
    if not path.exists():
        return []
    recs = [json.loads(x) for x in path.read_text().splitlines() if x.strip()]
    return [r for r in recs if r.get("hook") == "session-end" and r.get("phase") == "done"]


def _store_log(w) -> str:
    return subprocess.run(
        ["git", "-C", str(w.store), "log", "--format=%s"],
        capture_output=True,
        text=True,
        check=False,
    ).stdout


@pytest.mark.slow
@needs_uv
def test_session_end_commit_skips_while_a_run_holds_the_lock(world):
    git_env = {"GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_SYSTEM": os.devnull}
    init = subprocess.run(
        [str(MEM), "history", "init"],
        env={**world.env, **git_env, "MEM_STORE": str(world.store)},
        capture_output=True,
        text=True,
        check=False,
    )
    assert init.returncode == 0, init.stderr
    (world.store / "scratch-x.txt").write_text(
        "x\n"
    )  # a valid change: an invalid note would be held back
    held = jobs.take_run_lock(world.state)
    assert held is not None
    try:
        hook(world, CLAUDE_PLUGIN_OPTION_AUTO_CURATION="false", **git_env)
        # the commit is detached: keep the lock until its run has logged that it looked and did not commit
        end = time.time() + 10
        while time.time() < end and not _session_end_done(world):
            time.sleep(0.1)
        done = _session_end_done(world)
        assert done and done[-1]["committed"] is False
    finally:
        os.close(held)
    log = _store_log(world)
    assert "session end" not in log
    hook(world, CLAUDE_PLUGIN_OPTION_AUTO_CURATION="false", **git_env)
    deadline = time.time() + 5
    while time.time() < deadline and "session end" not in log:
        time.sleep(0.1)
        log = _store_log(world)
    assert "session end" in log
