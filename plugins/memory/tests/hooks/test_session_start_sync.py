"""`session-start-sync.sh` starts the store sync detached at a `startup` session start (ADR 0050); a stub `mem`
records its command line, so nothing touches git or the network."""

import json
import os
import re
import shutil
import subprocess
import time

import pytest
from support.paths import PLUGIN

pytestmark = pytest.mark.slow

HOOKS = PLUGIN / "hooks"
COMMAND = "history commit --hook --detached --point start"
RETURN_LIMIT = 0.5  # seconds the hook may add: the command it starts sleeps longer


def _plugin(tmp_path, stub):
    root = tmp_path / "plug"
    shutil.copytree(HOOKS, root / "hooks")
    (root / "bin").mkdir()
    mem = root / "bin" / "mem"
    mem.write_text("#!/bin/sh\n" + stub)
    mem.chmod(0o755)
    return root


def _start(tmp_path, stub=None, **extra):
    calls = tmp_path / "calls.txt"
    root = _plugin(tmp_path, stub or f'echo "$*" >> "{calls}"\n')
    env = {
        "PATH": os.environ["PATH"],
        "HOME": str(tmp_path / "home"),
        "XDG_DATA_HOME": str(tmp_path / "share"),
        "XDG_CONFIG_HOME": str(tmp_path / "cfg"),
        **extra,
    }
    t0 = time.monotonic()
    r = subprocess.run(
        [str(root / "hooks" / "session-start-sync.sh")],
        env=env,
        input='{"source":"startup"}',
        capture_output=True,
        text=True,
        check=False,
        timeout=20,
    )
    return r, time.monotonic() - t0, calls


def _wait(calls, seconds=3.0):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if calls.exists() and calls.read_text():
            break
        time.sleep(0.05)
    return calls.read_text() if calls.exists() else ""


def test_starts_the_exact_command_silently(tmp_path):
    r, _, calls = _start(tmp_path, CLAUDE_PLUGIN_OPTION_STORE="/s")
    assert r.returncode == 0 and not r.stdout and not r.stderr
    assert _wait(calls).strip() == COMMAND


def test_returns_while_the_command_sleeps(tmp_path):
    stub = f'sleep 3\necho "$*" >> "{tmp_path / "calls.txt"}"\n'
    r, elapsed, calls = _start(tmp_path, stub, CLAUDE_PLUGIN_OPTION_STORE="/s")
    assert r.returncode == 0 and not r.stdout and not r.stderr
    assert elapsed < RETURN_LIMIT and not calls.exists()
    assert _wait(calls, 6).strip() == COMMAND  # it still runs after the hook returned


def test_a_marked_default_store_counts_as_configured(tmp_path):
    store = tmp_path / "share" / "agent-memory" / "store"
    store.mkdir(parents=True)
    (store / "mem-store.yaml").write_text("")
    _, _, calls = _start(tmp_path)
    assert _wait(calls).strip() == COMMAND


@pytest.mark.parametrize("extra", [{}, {"CLAUDE_PLUGIN_OPTION_STORE": "/s", "MEM_SANDBOX": "1"}])
def test_nothing_starts_without_a_store_or_in_the_sandbox(tmp_path, extra):
    r, _, calls = _start(tmp_path, **extra)
    assert r.returncode == 0 and not r.stdout and not r.stderr
    assert not _wait(calls, 1.5)


@pytest.mark.parametrize(
    ("source", "runs"),
    [("startup", True), ("resume", False), ("clear", False), ("compact", False)],
)
def test_only_the_startup_source_is_registered(source, runs):
    start = json.loads((HOOKS / "hooks.json").read_text())["hooks"]["SessionStart"]
    entry = next(
        e for e in start if e["hooks"][0]["command"].endswith("/hooks/session-start-sync.sh")
    )
    assert bool(re.fullmatch(entry["matcher"], source)) is runs
    assert entry["hooks"][0]["timeout"] <= 5
