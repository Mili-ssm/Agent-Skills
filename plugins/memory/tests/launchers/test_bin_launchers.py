"""The `bin/` launchers: a bash file that starts the installed memory-cli's console script of its own name, or says
why it cannot and exits 127 (ADR 0043)."""

import datetime
import os
import subprocess
from importlib.metadata import distribution
from pathlib import Path

import pytest
from memory_cli.core import resources
from memory_cli.settle import state as settle_state
from support.cli_launch import make_sandbox
from support.paths import PACKAGE, PLUGIN

BIN = PLUGIN / "bin"
LAUNCHERS = [
    "mem-auto",
    "mem-capture",
    "mem-corroborate",
    "mem-integrate",
    "mem-research",
    "mem-settle",
    "mem-synthesize",
]
EXIT_NO_CLI = 127


def _bin_files() -> list[Path]:
    return sorted(p for p in BIN.iterdir() if p.is_file())


def test_every_bin_file_is_a_bash_launcher_of_its_own_name():
    for path in _bin_files():
        text = path.read_text(encoding="utf-8")
        assert text.startswith("#!/usr/bin/env bash\n"), path.name
        assert os.access(path, os.X_OK), path.name
        assert f'cli_launch {path.name} "$here/.." "$@"' in text, path.name
        assert "cli_unavailable" in text and "exit 127" in text, path.name
        assert "engine" not in text and "uv run" not in text, path.name  # no bundled fallback


def test_the_bin_launchers_are_the_console_scripts_of_the_installed_package():
    """A console script without a launcher is unreachable from the plugin; a launcher without one can never run."""
    scripts = {
        ep.name for ep in distribution("memory-cli").entry_points if ep.group == "console_scripts"
    }
    assert {p.name for p in _bin_files()} == scripts


def test_the_settle_write_path_starts_the_installed_package_not_a_mem_on_path(
    monkeypatch, tmp_path
):
    started = []
    monkeypatch.setattr(
        settle_state.subprocess, "Popen", lambda cmd, **kw: started.append((cmd, kw["env"]))
    )
    monkeypatch.setattr(settle_state.settle_verdicts, "due", lambda *_: object())
    environ = {settle_state.ENV_FLAG: "1", "PYTHONPATH": "/elsewhere"}
    assert settle_state.maybe_start(tmp_path, None, environ, 0.0, datetime.date(2026, 1, 1))
    [(cmd, env)] = started
    assert cmd[: len(resources.mem_command("mem-settle"))] == resources.mem_command("mem-settle")
    assert env["PYTHONPATH"].split(os.pathsep) == [str(PACKAGE.parent), "/elsewhere"]


@pytest.mark.slow
@pytest.mark.parametrize("name", ["mem", *LAUNCHERS])
def test_launcher_without_a_cli_exits_127_with_the_status_line(name, tmp_path):
    box = make_sandbox(tmp_path)
    done = subprocess.run(
        ["/bin/bash", str(BIN / name), "--help"],
        env=box.env(),
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    )
    assert (done.returncode, done.stdout) == (EXIT_NO_CLI, "")
    assert done.stderr.startswith("memory: the memory CLI is not installed, so memory commands")
    assert "uv tool install memory-cli" in done.stderr


@pytest.mark.slow
@pytest.mark.parametrize("name", LAUNCHERS)
def test_launcher_runs_help_through_the_installed_cli(name):
    done = subprocess.run(
        [str(BIN / name), "--help"],
        env=os.environ,
        capture_output=True,
        text=True,
        check=False,
        timeout=120,
    )
    assert done.returncode == 0, done.stderr
    assert f"usage: {name}" in done.stdout
