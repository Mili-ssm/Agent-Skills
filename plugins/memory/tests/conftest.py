import os
import shutil
import sys
import tempfile
from pathlib import Path

import pytest
from support.isolation import drop_inherited_env
from support.paths import FIXTURE, PACKAGE

# The launchers and hooks run `uv run --script` or the CLI: the slow tier needs a uv cache that no other session shares
# (two suites at once from two worktrees raced on the user's real one) and that survives the test HOME. The pytest
# controller creates one per session; xdist workers inherit its path through this variable.
UV_CACHE_VAR = "TEST_UV_CACHE_DIR"


def pytest_configure(config: pytest.Config) -> None:
    if not hasattr(config, "workerinput"):  # the controller, or a run without xdist
        config.stash[_CACHE_KEY] = tempfile.mkdtemp(prefix="mem-tests-uv-cache-")
        os.environ[UV_CACHE_VAR] = config.stash[_CACHE_KEY]


def pytest_unconfigure(config: pytest.Config) -> None:
    if _CACHE_KEY in config.stash:
        shutil.rmtree(config.stash[_CACHE_KEY], ignore_errors=True)
        os.environ.pop(UV_CACHE_VAR, None)


_CACHE_KEY = pytest.StashKey[str]()


@pytest.fixture(autouse=True)
def isolated_env(monkeypatch, tmp_path):
    drop_inherited_env(monkeypatch)
    monkeypatch.setenv("MEM_DATA", str(tmp_path / "mem-data"))
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path / "mem-config"))
    monkeypatch.setenv(
        "XDG_DATA_HOME", str(tmp_path / "mem-share")
    )  # the default store never lands in the real home
    monkeypatch.delenv("MEM_STORE", raising=False)
    monkeypatch.setenv(
        "UV_CACHE_DIR", os.environ[UV_CACHE_VAR]
    )  # the session's cache, even where a test sets HOME
    # not the repository the tests run in: its own .memory/ would leak into every command that reads project memories
    monkeypatch.setenv("MEM_PROJECT", str(tmp_path / "mem-project"))
    monkeypatch.delenv("MEM_MEMORIES", raising=False)
    # a session sets MEM_* and the plugin options (user config) in its environment; the tests must not read them
    for name in [n for n in os.environ if n.startswith(("MEM_", "CLAUDE_PLUGIN_OPTION_"))]:
        if name not in {"MEM_DATA", "MEM_PROJECT"}:
            monkeypatch.delenv(name, raising=False)
    # The bin/ launchers and hooks run the memory-cli of the test interpreter's environment (the published package
    # the run installs with `--with "$MEM_CLI"`), never one installed on this machine. MEM_LAUNCHER_ACTIVE stays
    # unset: set, the launchers stop with a loop line (ADR 0043).
    cli_bin = Path(sys.executable).parent
    assert any((cli_bin / name).is_file() for name in ("mem", "mem.exe")), (
        f"no `mem` console script beside {sys.executable}: run with the pinned CLI (plugins/memory/docs/tests-and-evals.md)"
    )
    monkeypatch.setenv("MEM_CLI_BIN", str(cli_bin))


@pytest.fixture
def hub_root(tmp_path: Path) -> Path:
    root = tmp_path / "hub"
    shutil.copytree(FIXTURE, root)
    shutil.copytree(PACKAGE / "templates", root / "templates")
    (root / "mem-store.yaml").write_text(
        "format: 1\n", encoding="utf-8"
    )  # the marker that makes a store writable
    return root
