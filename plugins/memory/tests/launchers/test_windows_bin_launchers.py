"""Windows only (the temporary `memory-windows` workflow, ADR 0059): `bin/mem` and `bin/mem-*` run by Git Bash, which
is the Bash tool's shell on Windows, find and run the `mem.exe` that `uv tool install` of memory-cli puts in a
`.local/bin` folder, whether the folder comes from HOME, from `MEM_CLI_BIN` written as a Windows path, or from PATH."""

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest
from support.paths import PLUGIN

pytestmark = [
    pytest.mark.slow,
    pytest.mark.skipif(sys.platform != "win32", reason="the Windows launcher cases"),
]
GIT_BASH = r"C:\Program Files\Git\bin\bash.exe"
# The pinned release (tests/cli-version) predates the Windows port (it imports fcntl): install a pinned engine commit.
# The workflow sets MEM_CLI_SPEC (its `env:`), so this default only serves a local run; keep both equal. TODO: after the
# memory-cli release with the Windows port, pin both to that version.
SPEC = os.environ.get(
    "MEM_CLI_SPEC",
    "git+https://github.com/Mili-ssm/memory-cli@f8511a190b7ef8f60c5c8012dfe98ba074559bdd",
)
LAUNCHER_ENV = ("MEM_CLI_BIN", "UV_TOOL_BIN_DIR", "XDG_BIN_HOME", "MEM_DATA", "MEM_LAUNCHER_ACTIVE")


@pytest.fixture(scope="module")
def install(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, Path]:
    """memory-cli installed by uv into <home>/.local/bin (uv's default folder for that home)."""
    home = tmp_path_factory.mktemp("home")
    bindir = home / ".local" / "bin"
    env = {
        **os.environ,
        "UV_TOOL_BIN_DIR": str(bindir),
        "UV_TOOL_DIR": str(home / "uv-tools"),
    }
    subprocess.run(
        ["uv", "tool", "install", SPEC],
        check=True,
        capture_output=True,
        env=env,
        timeout=300,
    )
    assert (bindir / "mem.exe").is_file() and (bindir / "mem-capture.exe").is_file()
    return home, bindir


def installed_version(bindir: Path) -> str:
    done = subprocess.run(
        [str(bindir / "mem.exe"), "protocol"],
        check=True,
        capture_output=True,
        text=True,
        timeout=60,
    )
    return json.loads(done.stdout)["version"]


def run_launcher(
    name: str, *args: str, home: Path, tmp_path: Path, **extra: str
) -> subprocess.CompletedProcess[str]:
    env = {k: v for k, v in os.environ.items() if k not in LAUNCHER_ENV}
    # The workflow's other steps put a mem.exe on PATH: drop it, so only the folder under test can answer.
    env["PATH"] = os.pathsep.join(
        d for d in os.environ["PATH"].split(os.pathsep) if not (Path(d) / "mem.exe").exists()
    )
    env.update(HOME=str(home), USERPROFILE=str(home), MEM_DATA=str(tmp_path / "state"))
    env.update(extra)
    bin_dir = (PLUGIN / "bin").as_posix()
    return subprocess.run(
        [GIT_BASH, "-c", f'"{bin_dir}/{name}" "$@"', "x", *args],
        env=env,
        capture_output=True,
        text=True,
        check=False,
        timeout=120,
    )


def test_mem_runs_the_exe_in_the_default_uv_folder(install: tuple[Path, Path], tmp_path: Path):
    home, bindir = install
    done = run_launcher("mem", "protocol", home=home, tmp_path=tmp_path)
    assert done.returncode == 0, done.stderr
    assert json.loads(done.stdout)["version"] == installed_version(bindir)


def test_mem_capture_reaches_its_exe_too(install: tuple[Path, Path], tmp_path: Path):
    home, _ = install
    done = run_launcher("mem-capture", "--help", home=home, tmp_path=tmp_path)
    assert done.returncode == 0, done.stderr
    assert "usage" in done.stdout.lower()


@pytest.mark.parametrize("style", ["backslash", "forward"])
def test_mem_cli_bin_may_be_a_windows_path(install: tuple[Path, Path], tmp_path: Path, style: str):
    _, bindir = install
    given = str(bindir) if style == "backslash" else bindir.as_posix()
    done = run_launcher(
        "mem", "protocol", home=tmp_path / "empty", tmp_path=tmp_path, MEM_CLI_BIN=given
    )
    assert done.returncode == 0, done.stderr
    assert json.loads(done.stdout)["version"] == installed_version(bindir)


def test_mem_is_found_on_path(install: tuple[Path, Path], tmp_path: Path):
    _, bindir = install
    path = os.pathsep.join([str(bindir), os.environ["PATH"]])
    done = run_launcher("mem", "protocol", home=tmp_path / "empty", tmp_path=tmp_path, PATH=path)
    assert done.returncode == 0, done.stderr
    assert json.loads(done.stdout)["version"] == installed_version(bindir)


def test_userprofile_is_used_when_it_differs_from_home(install: tuple[Path, Path], tmp_path: Path):
    home, bindir = install
    done = run_launcher(
        "mem", "protocol", home=tmp_path / "empty", tmp_path=tmp_path, USERPROFILE=str(home)
    )
    assert done.returncode == 0, done.stderr
    assert json.loads(done.stdout)["version"] == installed_version(bindir)


def test_without_an_install_the_launcher_says_so_and_exits_127(tmp_path: Path):
    done = run_launcher("mem", "protocol", home=tmp_path / "empty", tmp_path=tmp_path)
    assert done.returncode == 127
    assert "not installed" in done.stderr
