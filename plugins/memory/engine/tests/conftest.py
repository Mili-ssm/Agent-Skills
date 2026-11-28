import os
import shutil
import sys
from pathlib import Path

import pytest
from support.paths import ENGINE, FIXTURE
from support.store import usage_log_path  # ruff: ignore[unused-import]  re-export for the importers that wait for Task 10

# Resolved on purpose: `pythonpath = ..` in pytest.ini keeps a literal `tests/..`, and engine modules derive
# `bin/mem` from their own `__file__` (`corroborate/run.py`).
sys.path.insert(0, str(ENGINE))

from support.isolation import drop_inherited_env

# Read before any test points HOME at a temp dir: `bin/mem` runs `uv run --script`, and an empty uv cache
# per test costs about 0.35 s per launch plus a network fetch of its dependencies.
UV_CACHE = os.environ.get("UV_CACHE_DIR") or str(
    Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache") / "uv"
)


@pytest.fixture
def hub_root(tmp_path: Path) -> Path:
    root = tmp_path / "hub"
    shutil.copytree(FIXTURE, root)
    shutil.copytree(ENGINE / "templates", root / "templates")
    (root / "mem-store.yaml").write_text(
        "format: 1\n", encoding="utf-8"
    )  # the marker that makes a store writable
    return root


@pytest.fixture(autouse=True)
def isolated_env(monkeypatch, tmp_path):
    drop_inherited_env(monkeypatch)
    monkeypatch.setenv("MEM_DATA", str(tmp_path / "mem-data"))
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path / "mem-config"))
    monkeypatch.setenv(
        "XDG_DATA_HOME", str(tmp_path / "mem-share")
    )  # the default store never lands in the real home
    monkeypatch.delenv("MEM_STORE", raising=False)
    monkeypatch.setenv("UV_CACHE_DIR", UV_CACHE)  # the real cache, even where a test sets HOME
    # not the repository the tests run in: its own .memory/ would leak into every command that reads project memories
    monkeypatch.setenv("MEM_PROJECT", str(tmp_path / "mem-project"))
    monkeypatch.delenv("MEM_MEMORIES", raising=False)
    # a session sets MEM_* and the plugin options (user config) in its environment; the tests must not read them
    for name in [n for n in os.environ if n.startswith(("MEM_", "CLAUDE_PLUGIN_OPTION_"))]:
        if name not in {"MEM_DATA", "MEM_PROJECT"}:
            monkeypatch.delenv(name, raising=False)


# Files (and single tests, as `file::test`) that need the `slow` mark but still have Ruff or basedpyright findings,
# so a mark line inside them would fail the pre-commit check on the whole file. Task 10 moves each mark into its
# file once the findings are fixed and empties this set. Paths are relative to this folder.
SLOW_UNTIL_CLEAN: frozenset[str] = frozenset({
    "test_rules_session.py",
    "test_compact_log.py",
    "test_case_log.py::test_confirm_records_outcome_and_day",
    "test_case_log.py::test_confirm_refuses_a_wrong_day",
    "test_case_log.py::test_remember_of_a_known_claim_passes_the_case",
    "test_case_log.py::test_confirm_adds_a_case_to_a_counted_session_and_says_so",
    "test_case_log.py::test_confirm_of_a_counted_session_without_outcome_changes_nothing",
    "test_case_log.py::test_remember_of_a_known_claim_adds_a_case_to_a_counted_session",
    "test_case_log.py::test_confirm_needs_source_for_outcome_and_day",
    "test_case_log.py::test_remember_needs_source_for_outcome_and_day",
    "test_case_log.py::test_a_case_cannot_be_dated_in_the_future",
    "test_case_log.py::test_confirm_with_a_new_case_and_until_says_both",
    "test_case_log.py::test_a_lesson_left_out_by_the_cap_is_listed_as_such",
    "test_case_log.py::test_rules_more_has_the_column",
    "research/test_research_checks.py::test_apply_writes_the_marks_and_the_finding",
    "research/test_research_checks.py::test_apply_reports_a_failing_command",
})


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    for item in items:
        rel = item.path.relative_to(Path(__file__).parent).as_posix()
        name = getattr(item, "originalname", item.name)
        if rel in SLOW_UNTIL_CLEAN or f"{rel}::{name}" in SLOW_UNTIL_CLEAN:
            item.add_marker(pytest.mark.slow)
