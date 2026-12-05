"""The `bin/` launchers run the installed `memory-cli` when one is found and verified, else print the status line and
exit 127 (ADR 0043): resolution order, loop guards, the verification cache and the status line the session text shows."""

import os
import shutil
import subprocess

import pytest
from support.cli_launch import (
    FLOOR,
    PROTOCOL_OK,
    fake_cli,
    fake_install,
    make_sandbox,
    protocol_answer,
    run_launcher,
    write_script,
)
from support.paths import PLUGIN, TESTS

pytestmark = pytest.mark.slow
EXIT_NO_CLI = 127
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
    assert done.returncode == 0
    assert box.lines() == [
        "PROTOCOL explicit active=check",
        "RUN explicit a b",
        f"ENV root={box.root} require=1 active=pid",
    ]
    shutil.rmtree(explicit)
    box.log.unlink()
    run_launcher(box, name, env=env)
    assert box.lines()[0] == "PROTOCOL uv active=check"
    shutil.rmtree(uvbin)
    box.log.unlink()
    run_launcher(box, name, env=env)
    assert box.lines()[0] == "PROTOCOL path active=check"


@pytest.mark.parametrize("name", ["mem", "mem-capture"])
def test_an_exe_candidate_is_found_when_the_bare_name_is_missing(tmp_path, name):
    """Git Bash on Windows: uv installs `mem.exe` and `mem-capture.exe`, with no extensionless file."""
    box = make_sandbox(tmp_path)
    uvbin = box.home / "uvbin"
    for exe in dict.fromkeys(["mem.exe", f"{name}.exe"]):
        fake_cli(box, uvbin / exe, "exe")
    done = run_launcher(box, name, "a", env=box.env(OSTYPE="msys"))
    assert done.returncode == 0, done.stderr
    assert box.lines() == [
        "PROTOCOL exe active=check",
        "RUN exe a",
        f"ENV root={box.root} require=1 active=pid",
    ]


def test_an_exe_is_ignored_on_posix_and_a_later_bare_name_wins(tmp_path):
    box = make_sandbox(tmp_path)
    onpath = tmp_path / "onpath"
    fake_cli(box, box.home / "uvbin" / "mem.exe", "exe")
    fake_cli(box, onpath / "mem", "path")
    done = run_launcher(box, "mem", env=box.env(onpath, OSTYPE="linux-gnu"))
    assert done.returncode == 0, done.stderr
    assert box.lines()[0] == "PROTOCOL path active=check"


def test_git_bash_checks_userprofile_after_home_when_they_differ(tmp_path):
    box = make_sandbox(tmp_path)
    profile = tmp_path / "profile"
    env = box.env(OSTYPE="msys", USERPROFILE=str(profile))
    del env["UV_TOOL_BIN_DIR"]
    fake_cli(box, profile / ".local" / "bin" / "mem.exe", "profile")
    assert run_launcher(box, "mem", env=env).returncode == 0
    assert box.lines()[0] == "PROTOCOL profile active=check"
    fake_cli(box, box.home / ".local" / "bin" / "mem.exe", "home")
    box.log.unlink()
    run_launcher(box, "mem", env=env)
    assert box.lines()[0] == "PROTOCOL home active=check"


@pytest.mark.parametrize(
    ("given", "expected"),
    [
        ("c:\\Users\\u", "/c/Users/u"),
        ("Z:/x", "/z/x"),
        ("\\\\srv\\share\\bin", "//srv/share/bin"),
        ("//srv/share/bin", "//srv/share/bin"),
        ("C:/Users/u/.local/bin", "/c/Users/u/.local/bin"),
        ("C:\\Users\\u\\.local\\bin", "/c/Users/u/.local/bin"),
        ("D:\\", "/d/"),
        ("/c/Users/u", "/c/Users/u"),
        ("relative/dir", "relative/dir"),
        ("", ""),
    ],
)
def test_windows_folders_become_bash_paths(given, expected):
    done = subprocess.run(
        [
            "/bin/bash",
            "-c",
            f'. "{PLUGIN}/hooks/cli.sh"; cli_posix_dir "$1"; printf %s "$CLI_DIR"',
            "x",
            given,
        ],
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    )
    assert done.stdout == expected, done.stderr


def test_a_marker_launcher_is_skipped_and_never_loops(tmp_path):
    box = make_sandbox(tmp_path)
    marker = write_script(
        box.home / "uvbin" / "mem",
        f'# agent-memory launcher (mem install-command)\nexec "{box.root}/bin/mem" "$@"\n',
        shebang="#!/usr/bin/env bash",
    )
    done = run_launcher(box, "mem", "x", env=box.env())
    assert (done.returncode, done.stdout) == (EXIT_NO_CLI, "") and marker.exists()
    assert NOT_INSTALLED in done.stderr and NOT_INSTALLED in box.status()
    assert box.lines() == []  # the marker launcher never ran


def test_a_marker_launcher_does_not_hide_a_later_candidate(tmp_path):
    box = make_sandbox(tmp_path)
    write_script(
        box.home / "uvbin" / "mem", "# agent-memory launcher (mem install-command)\nexit 99\n"
    )
    fake_cli(box, tmp_path / "onpath" / "mem", "path")
    run_launcher(box, "mem", env=box.env(tmp_path / "onpath"))
    assert box.lines()[0] == "PROTOCOL path active=check"


def test_a_plugin_bin_folder_on_path_is_skipped(tmp_path):
    box = make_sandbox(tmp_path)
    other = tmp_path / "other"
    shutil.copytree(box.root, other)
    done = run_launcher(box, "mem", env=box.env(other / "bin", box.root / "bin"))
    assert done.returncode == EXIT_NO_CLI and NOT_INSTALLED in box.status()


def test_an_exec_loop_through_the_cli_is_detected_and_stops(tmp_path):
    box = make_sandbox(tmp_path)
    fake_cli(box, box.home / "uvbin" / "mem", "uv", on_run=f'exec "{box.root}/bin/mem" again')
    done = run_launcher(box, "mem", env=box.env())
    assert (done.returncode, done.stdout) == (EXIT_NO_CLI, "")
    assert "exec loop" in done.stderr
    assert [x for x in box.lines() if x.startswith("RUN")] == [
        "RUN uv "
    ]  # the CLI ran once, not again


def test_a_launcher_started_during_a_protocol_check_refuses_without_resolving(tmp_path):
    box = make_sandbox(tmp_path)
    fake_cli(box, box.home / "uvbin" / "mem", "uv")
    done = run_launcher(box, "mem", env=box.env(MEM_LAUNCHER_ACTIVE="check"))
    assert (done.returncode, done.stdout) == (EXIT_NO_CLI, "")
    assert "protocol check" in done.stderr
    assert box.lines() == [] and not box.status()


def test_a_child_process_with_an_inherited_value_resolves_and_runs_the_cli(tmp_path):
    """The CLI's background sessions run bin/* from their own shells: another PID is no loop."""
    box = make_sandbox(tmp_path)
    child = f'[ "$1" = child ] || "{box.root}/bin/mem" child'
    fake_cli(box, box.home / "uvbin" / "mem", "uv", on_run=child)
    done = run_launcher(box, "mem", env=box.env(MEM_LAUNCHER_ACTIVE="12345"))
    assert done.returncode == 0, done.stderr
    assert [x for x in box.lines() if x.startswith("RUN")] == ["RUN uv ", "RUN uv child"]
    # both launches exec'd the CLI with their own PID: the stranger's value is replaced, not kept
    assert box.lines().count(f"ENV root={box.root} require=1 active=pid") == 2
    assert not box.status()


def test_the_cache_skips_the_second_check_and_a_newer_candidate_is_checked_again(tmp_path):
    box = make_sandbox(tmp_path)
    cand = fake_cli(box, box.home / "uvbin" / "mem", "uv")
    run_launcher(box, "mem", env=box.env())
    run_launcher(box, "mem", env=box.env())
    assert [x for x in box.lines() if x.startswith("PROTOCOL")] == ["PROTOCOL uv active=check"]
    cache = box.state / "cli-check"
    assert cache.read_text(encoding="utf-8") == f"{cand.parent}\tok\t{FLOOR}\t-\n"
    later = cache.stat().st_mtime + 100
    os.utime(cand, (later, later))
    run_launcher(box, "mem", env=box.env())
    assert [x for x in box.lines() if x.startswith("PROTOCOL")] == ["PROTOCOL uv active=check"] * 2


@pytest.mark.parametrize(
    ("protocol", "code"),
    [
        ('{"version": "9", "protocols": [2]}', 0),
        ('{"version": "9", "protocols": [10, 11]}', 0),
        ('{"version": "9", "protocols": []}', 0),
    ],
)
def test_a_refused_candidate_exits_127_with_a_status_line(tmp_path, protocol, code):
    box = make_sandbox(tmp_path)
    cand = fake_cli(box, box.home / "uvbin" / "mem", "uv", protocol, code)
    fake_cli(box, tmp_path / "onpath" / "mem", "path")
    done = run_launcher(box, "mem", env=box.env(tmp_path / "onpath"))
    assert (done.returncode, done.stdout) == (EXIT_NO_CLI, "")
    assert f"memory: {cand} {INCOMPATIBLE}" in done.stderr
    assert not any(x.startswith("RUN") for x in box.lines())  # the search ended at the refused one
    assert f"memory: {cand} {INCOMPATIBLE}" in box.status()
    assert (box.state / "cli-check").read_text(encoding="utf-8").startswith(f"{cand.parent}\tbad\t")


def _protocol_runs(box):
    return [x for x in box.lines() if x.startswith("PROTOCOL")]


def _session_start(box):
    return subprocess.run(
        ["/bin/bash", str(box.root / "hooks" / "session-index.sh")],
        env=box.env(),
        input="{}",
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    )


@pytest.mark.parametrize(
    ("protocol", "code"),
    [(PROTOCOL_OK, 2), ("", 0), ("", 1), ("warning: something", 0), ("not json", 0)],
)
def test_a_failed_check_is_cached_in_a_session_and_dropped_at_the_next_start(
    tmp_path, protocol, code
):
    box = make_sandbox(tmp_path)
    cand = fake_cli(box, box.home / "uvbin" / "mem", "uv", protocol, code)  # code 2: a 0.1.0 CLI
    for _ in range(2):
        done = run_launcher(box, "mem", env=box.env())
        assert done.returncode == EXIT_NO_CLI and "failed its protocol check" in done.stderr
        assert (
            "checked again at the next session start" in done.stderr
            and "Upgrade" not in done.stderr
        )
    assert (box.state / "cli-check").read_text(encoding="utf-8") == f"{cand.parent}\tfail\t-\n"
    assert len(_protocol_runs(box)) == 1  # the second call used the cache
    fake_cli(box, cand, "uv")  # healthy now, but not newer than the cache entry
    later = (box.state / "cli-check").stat().st_mtime - 100
    os.utime(cand, (later, later))
    done = run_launcher(box, "mem", env=box.env())
    assert done.returncode == EXIT_NO_CLI and len(_protocol_runs(box)) == 1  # still cached
    _session_start(box)  # forgets the failure, then its `mem` call checks the healthy candidate
    assert len(_protocol_runs(box)) == 2
    assert (box.state / "cli-check").read_text(
        encoding="utf-8"
    ) == f"{cand.parent}\tok\t{FLOOR}\t-\n"
    assert not box.status()
    assert run_launcher(box, "mem", env=box.env()).returncode == 0


def test_a_session_start_keeps_a_refused_verdict(tmp_path):
    box = make_sandbox(tmp_path)
    fake_cli(box, box.home / "uvbin" / "mem", "uv", protocol_answer("9.0.0", "[2]"))
    run_launcher(box, "mem", env=box.env())
    _session_start(box)
    assert (box.state / "cli-check").read_text(encoding="utf-8").split("\t")[1] == "bad"


def test_a_refused_candidate_is_not_checked_again_until_it_changes(tmp_path):
    box = make_sandbox(tmp_path)
    cand = fake_cli(box, box.home / "uvbin" / "mem", "uv", protocol_answer("9.0.0", "[2]"))
    run_launcher(box, "mem", env=box.env())
    run_launcher(box, "mem", env=box.env())
    assert [x for x in box.lines() if x.startswith("PROTOCOL")] == ["PROTOCOL uv active=check"]
    later = (box.state / "cli-check").stat().st_mtime + 100
    os.utime(cand, (later, later))  # an upgrade rewrites the console script
    run_launcher(box, "mem", env=box.env())
    assert [x for x in box.lines() if x.startswith("PROTOCOL")] == ["PROTOCOL uv active=check"] * 2


@pytest.mark.parametrize("protocols", ["[1]", "[1, 2]", "[0,1]", "[ 1 ]"])
def test_a_candidate_listing_protocol_1_is_accepted(tmp_path, protocols):
    box = make_sandbox(tmp_path)
    fake_cli(box, box.home / "uvbin" / "mem", "uv", f'{{"protocols": {protocols}}}')
    done = run_launcher(box, "mem", env=box.env())
    assert done.returncode == 0 and any(x.startswith("RUN uv") for x in box.lines())


def test_a_missing_shebang_interpreter_is_refused_with_its_status(tmp_path):
    box = make_sandbox(tmp_path)
    cand = write_script(box.home / "uvbin" / "mem", "exit 0\n", shebang="#!/gone/python")
    done = run_launcher(box, "mem", env=box.env())
    assert done.returncode == EXIT_NO_CLI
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
        "PROTOCOL uv active=check",  # the check runs without the caller's MEM_REQUIRE_PROTOCOL
        "RUN uv sweep --claude x y",
        f"ENV root={box.root} require=1 active=pid",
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


def _session_text(box, env):
    return subprocess.run(
        ["/bin/bash", str(box.root / "hooks" / "session-index.sh")],
        env=env,
        input="{}",
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    ).stdout


def _old_line(installed):
    return (
        f"memory: memory-cli {installed} is installed; this plugin needs {FLOOR} or later, and commands "
        f"the skills name may fail. Upgrade: uv tool install --upgrade 'memory-cli>={FLOOR}'"
    )


def test_an_engine_at_the_floor_leaves_no_version_line(tmp_path):
    box = make_sandbox(tmp_path)
    fake_cli(box, box.home / "uvbin" / "mem", "uv", protocol_answer(FLOOR))
    done = run_launcher(box, "mem", env=box.env())
    assert done.returncode == 0 and not box.status()


def test_an_older_engine_still_runs_and_the_session_text_names_both_versions_and_the_command(
    tmp_path,
):
    box = make_sandbox(tmp_path)
    fake_cli(box, box.home / "uvbin" / "mem", "uv", protocol_answer("0.5.9"))
    done = run_launcher(box, "mem", "search", "x", env=box.env())
    assert done.returncode == 0 and "RUN uv search x" in box.lines()
    run_launcher(box, "mem", "again", env=box.env())  # the warm path keeps the line, once
    assert box.status() == _old_line("0.5.9")
    text = _session_text(box, box.env()).splitlines()
    assert text.count(_old_line("0.5.9")) == 1 and text[0] == _old_line("0.5.9")


def test_a_non_protocol_1_engine_is_refused_with_the_floor_in_the_text(tmp_path):
    box = make_sandbox(tmp_path)
    fake_cli(box, box.home / "uvbin" / "mem", "uv", protocol_answer("9.0.0", "[2]"))
    done = run_launcher(box, "mem", env=box.env())
    assert done.returncode == EXIT_NO_CLI
    assert f"needs protocol 1, memory-cli {FLOOR} or later" in done.stderr
    assert f"'memory-cli>={FLOOR}'" in done.stderr


@pytest.mark.parametrize(
    ("installed", "warns"),
    [
        ("0.10.0", False),
        ("0.9.0", True),
        ("0.6", True),
        ("0.9.5.1", False),
        ("0.9.5", False),
        ("1.0.0", False),
        ("0.9.5rc1", False),  # the suffix is stripped before the comparison: no arithmetic error
        ("0.9.5.dev2", False),
        ("0.9.0rc1", True),
        ("0.9.0.dev2", True),
    ],
)
def test_versions_compare_numerically_per_component(tmp_path, installed, warns):
    box = make_sandbox(tmp_path)
    (box.root / "hooks" / "cli-min-version").write_text("0.9.5\n", encoding="utf-8")
    fake_cli(box, box.home / "uvbin" / "mem", "uv", protocol_answer(installed))
    done = run_launcher(box, "mem", env=box.env())
    assert done.returncode == 0
    assert ("this plugin needs 0.9.5 or later" in box.status()) is warns
    assert "syntax error" not in done.stderr and "RUN uv" in "".join(box.lines())


def test_a_crlf_floor_file_still_applies(tmp_path):
    """A Windows checkout may convert hooks/cli-min-version to CRLF."""
    box = make_sandbox(tmp_path)
    (box.root / "hooks" / "cli-min-version").write_bytes(b"0.9.5\r\n")
    fake_cli(box, box.home / "uvbin" / "mem", "uv", protocol_answer("0.9.0"))
    assert run_launcher(box, "mem", env=box.env()).returncode == 0
    assert "this plugin needs 0.9.5 or later" in box.status()


def test_the_floor_file_matches_the_version_the_host_suite_runs_against():
    assert (PLUGIN / "hooks" / "cli-min-version").read_text(encoding="utf-8") == (
        TESTS / "cli-version"
    ).read_text(encoding="utf-8")


def test_the_warm_path_reads_the_cached_version_without_running_protocol(tmp_path):
    box = make_sandbox(tmp_path)
    fake_cli(box, box.home / "uvbin" / "mem", "uv", protocol_answer("0.5.0"))
    run_launcher(box, "mem", env=box.env())
    (box.state / "cli-status").unlink()  # the warm run must rebuild the line from the cache alone
    run_launcher(box, "mem", env=box.env())
    assert [x for x in box.lines() if x.startswith("PROTOCOL")] == ["PROTOCOL uv active=check"]
    assert box.status() == _old_line("0.5.0")


def test_the_status_mode_prints_only_the_status_line_for_a_resumed_session(tmp_path):
    box = make_sandbox(tmp_path)
    fake_cli(box, box.home / "uvbin" / "mem", "uv", protocol_answer("0.5.9"))
    run_launcher(box, "mem", env=box.env())
    done = subprocess.run(
        ["/bin/bash", str(box.root / "hooks" / "session-index.sh"), "status"],
        env=box.env(),
        input="{}",
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    )
    assert done.returncode == 0 and done.stdout == _old_line("0.5.9") + "\n"
    (box.state / "cli-status").unlink()
    done = subprocess.run(
        ["/bin/bash", str(box.root / "hooks" / "session-index.sh"), "status"],
        env=box.env(),
        input="{}",
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    )
    assert (done.returncode, done.stdout) == (0, "")
