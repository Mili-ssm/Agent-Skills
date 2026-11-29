"""Shared setup for the trial scripts: everything a trial touches lives under `<repo>/target/`.

The sessions get their own config, data and work folders there and never the owner's real store or global
memories; the installed plugin's `bin/` is dropped from PATH so sessions run the `mem` under test."""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
PLUGIN = Path(__file__).resolve().parents[1]
# The published memory_cli finds the plugin folder through MEM_PLUGIN_ROOT, else the owner's state record (the
# installed plugin cache): every eval imports this module first, so the sessions and `synthesize.pipeline.PLUGIN`
# use this repository's plugin. Children inherit it through `make_env`.
os.environ.setdefault("MEM_PLUGIN_ROOT", str(PLUGIN))

import memory_cli

TARGET = REPO / "target" / "mem-trials"
FIXTURE = PLUGIN / "evals" / "fixtures" / "valid"  # a valid store the trials copy and seed
TEMPLATES = (
    Path(memory_cli.__file__).resolve().parent / "templates"
)  # of the published package, not a plugin folder


def work_dir(prefix: str) -> Path:
    TARGET.mkdir(parents=True, exist_ok=True)
    return Path(tempfile.mkdtemp(prefix=prefix, dir=TARGET)).resolve()


def make_env(work: Path) -> dict:
    # The plugin's hooks turn CLAUDE_PLUGIN_OPTION_* into MEM_* variables, so an inherited option would point a
    # session at the owner's store or global memories: drop both families.
    env = {
        k: v
        for k, v in os.environ.items()
        if k
        not in {
            "MEM_STORE",
            "MEM_MEMORIES",
            "MEM_PROJECT",
            "MEM_RUNNER",
            "MEM_RUNNER_OPTION",
            "MEM_CODEX",
            "MEM_CODEX_TOKENS",
        }
        # MEM_SETTLE_*: an inherited trigger would start real settling runs on a trial's writes
        and not k.startswith(("CLAUDE_PLUGIN_OPTION_", "MEM_SETTLE_"))
    }
    env.update(
        XDG_CONFIG_HOME=str(work / "cfg"),
        XDG_DATA_HOME=str(work / "xdg-data"),
        MEM_DATA=str(work / "data"),
    )
    env["PATH"] = os.pathsep.join(
        p for p in env.get("PATH", "").split(os.pathsep) if "/plugins/cache/" not in p
    )
    (work / "cfg" / "agent-memory").mkdir(parents=True, exist_ok=True)
    (work / "cfg" / "agent-memory" / "forbidden-terms").write_text("")
    return env


def newest_codex() -> str | None:
    """The newest `codex` binary of the VS Code extension, by version folder; None when there is none."""
    found = sorted(
        (Path.home() / ".vscode" / "extensions").glob("openai.chatgpt-*/bin/linux-x86_64/codex"),
        key=lambda p: [int(n) for n in re.findall(r"\d+", p.parts[-4])],
    )
    return str(found[-1]) if found else None


def apply_runner(env: dict, runner: str) -> None:
    """Pick the runner for the passes a trial starts. `make_env` drops the runner settings, so the Codex arm
    names its binary and the real `CODEX_HOME` (its `auth.json` is linked into each run's private codex home)."""
    if runner != "codex":
        return
    codex = newest_codex()
    if codex is None:
        raise SystemExit("--runner codex: no codex binary found under ~/.vscode/extensions")
    env["MEM_CODEX"] = codex
    env["CODEX_HOME"] = str(Path.home() / ".codex")


def leftover_folders(work: Path) -> list[Path]:
    """The `~/.claude/projects` folders the sessions created for `work` and the projects inside it."""
    encoded = re.sub(r"[^A-Za-z0-9]", "-", str(work.resolve()))
    root = Path.home() / ".claude" / "projects"
    if not root.is_dir():
        return []
    return [p for p in root.iterdir() if p.name == encoded or p.name.startswith(encoded + "-")]


def keep_diag(work: Path) -> None:
    """`MEM_DIAG_DIR` set: copy the work folder (session inputs, raw event streams, run logs; not the stores' git
    objects or Codex homes) to `$MEM_DIAG_DIR/<work name>` before it is removed, so a trial's raw output can be read."""
    target = os.environ.get("MEM_DIAG_DIR")
    if target and work.is_dir():
        shutil.copytree(
            work,
            Path(target) / work.name,
            ignore=shutil.ignore_patterns(".git", "home", "xdg"),
            dirs_exist_ok=True,
        )


def clean(work: Path) -> None:
    keep_diag(work)
    for leftover in leftover_folders(work):
        shutil.rmtree(leftover, ignore_errors=True)
    shutil.rmtree(work, ignore_errors=True)


def _real_store() -> Path:
    data = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    return Path(data) / "agent-memory" / "store"


def _snapshot(folder: Path) -> dict[str, int]:
    """Every file under the owner's store with its modification time; empty when there is no store."""
    if not folder.is_dir():
        return {}
    return {
        str(p.relative_to(folder)): p.stat().st_mtime_ns for p in folder.rglob("*") if p.is_file()
    }


def self_check(prefix: str) -> int:
    """No model: prove that a session's `mem` sees only the folders under `target/`.

    Run it while nothing else writes to the owner's store: it compares the store's files before and after."""
    real = _real_store()
    before = _snapshot(real)
    work = work_dir(prefix)
    env = make_env(work)
    project = work / "self-check-project"
    project.mkdir()
    subprocess.run(["git", "init", "-q"], cwd=project, check=True)
    out = subprocess.run(
        [str(PLUGIN / "bin" / "mem"), "session-index"],
        cwd=project,
        env=env,
        check=True,
        capture_output=True,
        text=True,
    ).stdout
    assert "Store:" not in out, f"a store was found from the real home:\n{out}"
    assert "Global memories:" not in out, f"global memories were found outside target/:\n{out}"
    assert not any(k.startswith("CLAUDE_PLUGIN_OPTION_") for k in env), (
        "a plugin option reaches the session"
    )
    assert Path(env["XDG_DATA_HOME"]).resolve().is_relative_to(TARGET.parent), env["XDG_DATA_HOME"]
    assert not any("/plugins/cache/" in p for p in env["PATH"].split(os.pathsep)), (
        "installed plugin on PATH"
    )
    found = shutil.which("mem", path=env["PATH"])
    # the plugin launcher, or the `mem` of the environment that runs the trial (`uv run --with "$MEM_CLI"`)
    assert (
        found is None
        or Path(found).resolve() == (PLUGIN / "bin" / "mem").resolve()
        or Path(found).parent == Path(sys.executable).parent
    ), f"another mem on PATH: {found}"
    assert _snapshot(real) == before, "a file of the owner's store changed"
    clean(work)
    print("self-check passed")
    return 0
