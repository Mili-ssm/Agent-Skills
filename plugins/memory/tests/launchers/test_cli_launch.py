"""The `bin/` launchers run the installed `memory-cli` when one is found and verified, else the bundled engine
(ADR 0043): resolution order, loop guards, the verification cache and the status line the session text shows."""

import os
import shutil
import subprocess
from pathlib import Path

import pytest
from support.cli_launch import (
    PROTOCOL_OK,
    fake_cli,
    fake_install,
    make_sandbox,
    run_launcher,
    write_script,
)
from support.paths import PLUGIN

pytestmark = pytest.mark.slow
FALLBACK = "FALLBACK-OUTPUT"
NOT_INSTALLED = "the memory CLI is not installed"
INCOMPATIBLE = "is not a compatible memory-cli"


@pytest.mark.parametrize("name", ["mem", "mem-capture"])
def test_candidate_order_is_mem_cli_bin_then_uv_bin_then_path(tmp_path, name):
    box = make_sandbox(tmp_path)
    explicit, uvbin, onpath = tmp_path / "explicit", box.home / "uvbin", tmp_path / "onpath"
    for folder, tag in ((explicit, "explicit"), (uvbin, "uv"), (onpath, "path")):
        fake_install(box, folder, tag, name)
    env = box.env(onpath, MEM_CLI_BIN=str(explicit))
    done = run_launcher(box, name, "a", "b", env=env)
    assert done.returncode == 0 and FALLBACK not in done.stdout
    assert box.lines() == [
        "PROTOCOL explicit active=1",
        "RUN explicit a b",
        f"ENV root={box.root} require=1 active=1",
    ]
    shutil.rmtree(explicit)
    box.log.unlink()
    run_launcher(box, name, env=env)
    assert box.lines()[0] == "PROTOCOL uv active=1"
    shutil.rmtree(uvbin)
    box.log.unlink()
    run_launcher(box, name, env=env)
    assert box.lines()[0] == "PROTOCOL path active=1"


@pytest.mark.bundled_fallback
def test_a_marker_launcher_is_skipped_and_never_loops(tmp_path):
    box = make_sandbox(tmp_path)
    marker = write_script(
        box.home / "uvbin" / "mem",
        f'# agent-memory launcher (mem install-command)\nexec "{box.root}/bin/mem" "$@"\n',
        shebang="#!/usr/bin/env bash",
    )
    done = run_launcher(box, "mem", "x", env=box.env())
    assert (done.returncode, done.stdout.strip()) == (0, FALLBACK) and marker.exists()
    assert box.lines() == ["FALLBACK run --quiet --script " + f"{box.root}/bin/../engine/run.py x"]
    assert NOT_INSTALLED in box.status()


def test_a_marker_launcher_does_not_hide_a_later_candidate(tmp_path):
    box = make_sandbox(tmp_path)
    write_script(
        box.home / "uvbin" / "mem", "# agent-memory launcher (mem install-command)\nexit 99\n"
    )
    fake_cli(box, tmp_path / "onpath" / "mem", "path")
    run_launcher(box, "mem", env=box.env(tmp_path / "onpath"))
    assert box.lines()[0] == "PROTOCOL path active=1"


@pytest.mark.bundled_fallback
def test_a_plugin_bin_folder_on_path_is_skipped(tmp_path):
    box = make_sandbox(tmp_path)
    other = tmp_path / "other"
    shutil.copytree(box.root, other)
    done = run_launcher(box, "mem", env=box.env(other / "bin", box.root / "bin"))
    assert done.stdout.strip() == FALLBACK and NOT_INSTALLED in box.status()


@pytest.mark.bundled_fallback
def test_launcher_active_forces_the_fallback(tmp_path):
    box = make_sandbox(tmp_path)
    fake_cli(box, box.home / "uvbin" / "mem", "uv")
    done = run_launcher(box, "mem", env=box.env(MEM_LAUNCHER_ACTIVE="1"))
    assert done.stdout.strip() == FALLBACK
    assert box.lines() == [f"FALLBACK run --quiet --script {box.root}/bin/../engine/run.py"]
    assert not box.status()


def test_the_cache_skips_the_second_check_and_a_newer_candidate_is_checked_again(tmp_path):
    box = make_sandbox(tmp_path)
    cand = fake_cli(box, box.home / "uvbin" / "mem", "uv")
    run_launcher(box, "mem", env=box.env())
    run_launcher(box, "mem", env=box.env())
    assert [x for x in box.lines() if x.startswith("PROTOCOL")] == ["PROTOCOL uv active=1"]
    cache = box.state / "cli-check"
    assert cache.read_text(encoding="utf-8") == f"{cand.parent}\tok\n"
    later = cache.stat().st_mtime + 100
    os.utime(cand, (later, later))
    run_launcher(box, "mem", env=box.env())
    assert [x for x in box.lines() if x.startswith("PROTOCOL")] == ["PROTOCOL uv active=1"] * 2


@pytest.mark.parametrize(
    ("protocol", "code"),
    [
        (PROTOCOL_OK, 2),  # 0.1.0: no `protocol` command
        ('{"version": "9", "protocols": [2]}', 0),
        ('{"version": "9", "protocols": [10, 11]}', 0),
        ('{"version": "9", "protocols": []}', 0),
        ("not json", 0),
    ],
)
@pytest.mark.bundled_fallback
def test_a_refused_candidate_gets_the_fallback_and_a_status_line(tmp_path, protocol, code):
    box = make_sandbox(tmp_path)
    cand = fake_cli(box, box.home / "uvbin" / "mem", "uv", protocol, code)
    fake_cli(box, tmp_path / "onpath" / "mem", "path")
    done = run_launcher(box, "mem", env=box.env(tmp_path / "onpath"))
    assert done.stdout.strip() == FALLBACK
    assert not any(x.startswith("RUN") for x in box.lines())  # the search ended at the refused one
    assert f"memory: {cand} {INCOMPATIBLE}" in box.status()
    assert (box.state / "cli-check").read_text(encoding="utf-8") == f"{cand.parent}\tbad\n"


def test_a_refused_candidate_is_not_checked_again_until_it_changes(tmp_path):
    box = make_sandbox(tmp_path)
    cand = fake_cli(
        box, box.home / "uvbin" / "mem", "uv", PROTOCOL_OK, 2
    )  # 0.1.0: no `protocol` command
    run_launcher(box, "mem", env=box.env())
    run_launcher(box, "mem", env=box.env())
    assert [x for x in box.lines() if x.startswith("PROTOCOL")] == ["PROTOCOL uv active=1"]
    later = (box.state / "cli-check").stat().st_mtime + 100
    os.utime(cand, (later, later))  # an upgrade rewrites the console script
    run_launcher(box, "mem", env=box.env())
    assert [x for x in box.lines() if x.startswith("PROTOCOL")] == ["PROTOCOL uv active=1"] * 2


@pytest.mark.parametrize("protocols", ["[1]", "[1, 2]", "[0,1]", "[ 1 ]"])
def test_a_candidate_listing_protocol_1_is_accepted(tmp_path, protocols):
    box = make_sandbox(tmp_path)
    fake_cli(box, box.home / "uvbin" / "mem", "uv", f'{{"protocols": {protocols}}}')
    done = run_launcher(box, "mem", env=box.env())
    assert FALLBACK not in done.stdout and any(x.startswith("RUN uv") for x in box.lines())


@pytest.mark.bundled_fallback
def test_a_missing_shebang_interpreter_is_refused_with_its_status(tmp_path):
    box = make_sandbox(tmp_path)
    cand = write_script(box.home / "uvbin" / "mem", "exit 0\n", shebang="#!/gone/python")
    done = run_launcher(box, "mem", env=box.env())
    assert done.stdout.strip() == FALLBACK
    assert box.status().startswith(f"memory: {cand} points to a Python that no longer exists")


def test_an_accepted_candidate_gets_the_plugin_root_the_protocol_variable_and_the_argv(tmp_path):
    box = make_sandbox(tmp_path)
    fake_install(box, box.home / "uvbin", "uv", "mem-capture")
    box.state.mkdir()
    (box.state / "cli-status").write_text("memory: stale\n", encoding="utf-8")
    run_launcher(
        box, "mem-capture", "sweep", "--claude", "x y", env=box.env(MEM_REQUIRE_PROTOCOL="9")
    )
    assert box.lines() == [
        "PROTOCOL uv active=1",  # the check runs without the caller's MEM_REQUIRE_PROTOCOL
        "RUN uv sweep --claude x y",
        f"ENV root={box.root} require=1 active=1",
    ]
    assert not (box.state / "cli-status").exists()


def test_the_status_line_is_written_once_and_the_session_text_shows_it(tmp_path):
    box = make_sandbox(tmp_path)
    run_launcher(box, "mem", env=box.env())
    status = box.state / "cli-status"
    first = status.stat().st_mtime_ns
    run_launcher(box, "mem", env=box.env())
    assert status.stat().st_mtime_ns == first
    done = subprocess.run(
        ["/bin/bash", str(box.root / "hooks" / "session-index.sh")],
        env=box.env(),
        input="{}",
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    )
    assert done.stdout.splitlines()[0] == status.read_text(encoding="utf-8").strip()
    assert NOT_INSTALLED in done.stdout


@pytest.mark.skipif(shutil.which("uv") is None, reason="uv is not installed")
@pytest.mark.bundled_fallback
def test_without_a_candidate_the_bundled_engine_runs(tmp_path):
    uv = shutil.which("uv")
    assert uv
    only_uv = tmp_path / "only-uv"  # uv's own folder may hold a mem
    only_uv.mkdir()
    (only_uv / "uv").symlink_to(uv)
    path = [str(only_uv), "/usr/bin", "/bin"]
    if any(Path(d, name).exists() for d in path for name in ("mem", "memory-cli")):
        pytest.skip("a mem is installed in a system folder")
    env = {
        "PATH": os.pathsep.join(path),
        "HOME": os.environ[
            "HOME"
        ],  # uv finds its managed Pythons there; no candidate is looked up under it:
        "UV_TOOL_BIN_DIR": str(tmp_path / "nobin"),
        "MEM_DATA": str(tmp_path / "state"),
        "UV_CACHE_DIR": os.environ.get("TEST_UV_CACHE_DIR", ""),
    }
    env = {k: v for k, v in env.items() if v}
    done = subprocess.run(
        [str(PLUGIN / "bin" / "mem"), "--help"],
        env=env,
        capture_output=True,
        text=True,
        check=False,
        timeout=120,
    )
    assert done.returncode == 0, done.stderr
    assert "usage: mem" in done.stdout
    assert NOT_INSTALLED in (tmp_path / "state" / "cli-status").read_text(encoding="utf-8")
