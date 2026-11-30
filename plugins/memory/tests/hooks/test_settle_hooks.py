"""The plugin hooks that start background settling: `session-env.sh` exports the switches, `session-end.sh` starts
the detached run (ADR 0043: against the published memory-cli, with a fake `claude`)."""

import json
import os
import subprocess
import time
from pathlib import Path
from types import SimpleNamespace

import pytest
from memory_cli.settle import (
    state as settle_state,  # internals of the published package: where the run keeps its state
)
from memory_cli.settle import verdicts as settle_verdicts
from support.fakes import claude as claude_fake
from support.markers import needs_uv
from support.paths import PLUGIN

SESSION_ENV = PLUGIN / "hooks" / "session-env.sh"
SESSION_END = PLUGIN / "hooks" / "session-end.sh"
MEM = PLUGIN / "bin" / "mem"
# How long to wait before concluding that a hook did NOT start a detached run: measured at 0.33-0.45 s from the hook
# to the first fake-claude call; a cold uv cache adds about 0.35 s, so the window stays at 1.5 s.
NEGATIVE_WINDOW = 1.5
RETURN_LIMIT = 5  # seconds a hook may take to return: the run must be detached
OLD, NEW = (
    "Use the build cache for every release build.",
    "Use the build cache for every release build today.",
)
VERDICTS = (  # the step of a session that judges every pair as superseded, as the real one writes `verdicts.json`
    'pairs = json.load(open("pairs.json"))\n'
    'json.dump([{"a": p["a"], "b": p["b"], "decision": "supersede", "reason": "newer"} for p in pairs],'
    ' open("verdicts.json", "w"))'
)


def slow_process(test):
    """A real process, a detached run or a negative wait: the slow tier, and it needs `uv`."""
    return pytest.mark.slow(needs_uv(test))


def _put(folder: Path, handle: str, claim: str, created: str) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{handle}.md").write_text(
        f"---\nkind: lesson\nclaim: {claim}\ncreated: '{created}'\nobserved: 1\nstatus: active\n---\n",
        encoding="utf-8",
    )


def _mem(*args: str) -> None:
    done = subprocess.run([str(MEM), *args], capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stderr


@pytest.fixture
def world(tmp_path, monkeypatch):
    store = tmp_path / "store"
    _mem("init", str(store))
    folder = store / "memories"
    folder.mkdir(exist_ok=True)
    claude = claude_fake.install(tmp_path, monkeypatch)
    claude.plan(default={"py": VERDICTS, "result": "2"})
    monkeypatch.setenv("MEM_STORE", str(store))
    monkeypatch.setenv("HOME", str(tmp_path))
    w = SimpleNamespace(store=store, folder=folder, claude=claude, tmp=tmp_path)
    w.state = settle_state.settle_dir(Path(os.environ["MEM_DATA"]), store)
    return w


def _seed(w) -> None:
    """An old memory judged by the first use, then a new look-alike."""
    _put(w.folder, "old-one", OLD, "2026-11-01")
    _mem("--root", str(w.store), "settle", "log")
    _put(w.folder, "new-one", NEW, "2026-11-16")


def _status(w) -> dict:
    return json.loads((w.state / "status.json").read_text())


def _wait_status(w, seconds=30) -> bool:
    end = time.time() + seconds
    while time.time() < end:
        if (w.state / "status.json").exists() and _status(w).get("state") in {"ok", "failed"}:
            return True
        time.sleep(0.2)
    return False


def _hook_env(w, **extra):
    env = {k: v for k, v in os.environ.items() if not k.startswith("CLAUDE_")}
    return {
        **env,
        "CLAUDE_PLUGIN_OPTION_STORE": str(w.store),
        "CLAUDE_CODE_EXECPATH": str(w.claude.binary),
        **extra,
    }


@slow_process
def test_session_start_hook_exports_the_variables_and_initializes_the_state_only_when_on(world):
    _put(world.folder, "old-one", OLD, "2026-11-01")
    off = world.tmp / "env-off"
    subprocess.run(
        [str(SESSION_ENV)],
        env=_hook_env(world, CLAUDE_ENV_FILE=str(off)),
        input="{}",
        text=True,
        timeout=20,
        check=False,
    )
    assert "MEM_SETTLE" not in (off.read_text() if off.exists() else "")
    assert not (world.folder / settle_verdicts.STATE_NAME).exists()
    on_file = world.tmp / "env-on"
    done = subprocess.run(
        [str(SESSION_ENV)],
        env=_hook_env(
            world,
            CLAUDE_ENV_FILE=str(on_file),
            CLAUDE_PLUGIN_OPTION_AUTO_SETTLE="true",
            CLAUDE_PLUGIN_OPTION_AUTO_SETTLE_MINUTES="12",
        ),
        input="{}",
        text=True,
        capture_output=True,
        timeout=20,
        check=False,
    )
    text = on_file.read_text()
    assert done.returncode == 0 and not done.stdout and "export MEM_SETTLE_AUTO=1" in text
    assert "MEM_SETTLE_MINUTES=12" in text and f"MEM_SETTLE_CLAUDE={world.claude.binary}" in text
    assert (
        "old-one" in json.loads((world.folder / settle_verdicts.STATE_NAME).read_text())["judged"]
    )


@slow_process
def test_session_end_hook_starts_the_run_only_when_the_option_is_true(world):
    _seed(world)
    for value in ("false", ""):
        done = subprocess.run(
            [str(SESSION_END)],
            env=_hook_env(world, CLAUDE_PLUGIN_OPTION_AUTO_SETTLE=value),
            input="{}",
            text=True,
            capture_output=True,
            timeout=20,
            check=False,
        )
        assert done.returncode == 0 and not done.stdout and not done.stderr
    time.sleep(NEGATIVE_WINDOW)
    assert not world.claude.calls
    started = time.time()
    done = subprocess.run(
        [str(SESSION_END)],
        env=_hook_env(world, CLAUDE_PLUGIN_OPTION_AUTO_SETTLE="true"),
        input="{}",
        text=True,
        capture_output=True,
        timeout=20,
        check=False,
    )
    assert done.returncode == 0 and time.time() - started < RETURN_LIMIT
    assert _wait_status(world) and _status(world)["state"] == "ok" and len(world.claude.calls) == 1
