"""scripts/affected_tests.py maps changed paths to the suites that cover them (first matching rule wins)."""

from __future__ import annotations

import affected_tests
import pytest

ENGINE = "plugins/memory/engine"
ENGINE_BASE = [
    "uv", "run", "--with", "pytest", "--with", "pyyaml", "--with", "pytest-xdist", "pytest",
]  # fmt: skip
FAST = ["-q", "-n", "auto", "-m", "not slow"]
SCRIPTS = ["uv", "run", "--with", "pytest", "pytest", "scripts/tests", "-q"]
STUDIES = ["uv", "run", "--with", "pytest", "pytest", "docs/studies/scripts/tests", "-q"]


def engine(target: str) -> list[str]:
    return [*ENGINE_BASE, target, *FAST]


WHOLE_ENGINE = engine(f"{ENGINE}/tests")


@pytest.fixture
def engine_tree(tmp_path, monkeypatch: pytest.MonkeyPatch):
    """A repository root whose engine tests have a `settle` and a `capture` folder only."""
    for pkg in ("settle", "capture"):
        (tmp_path / ENGINE / "tests" / pkg).mkdir(parents=True)
    monkeypatch.setattr(affected_tests, "ROOT", tmp_path)
    return tmp_path


@pytest.mark.parametrize(
    ("path", "expected"),
    [
        (f"{ENGINE}/settle/state.py", engine(f"{ENGINE}/tests/settle")),
        (f"{ENGINE}/entry/capture.py", engine(f"{ENGINE}/tests/capture")),
        (f"{ENGINE}/tests/settle/test_state.py", engine(f"{ENGINE}/tests/settle")),
        (f"{ENGINE}/tests/support/paths.py", WHOLE_ENGINE),
        (f"{ENGINE}/mem.py", WHOLE_ENGINE),
        ("plugins/memory/bin/mem", WHOLE_ENGINE),
        ("scripts/validate.py", SCRIPTS),
        ("shared/models.toml", SCRIPTS),
        ("plugins/agent-skills/agents/fixer.md", SCRIPTS),
        ("user-config/routing.md", SCRIPTS),
        ("docs/studies/scripts/tests/test_x.py", STUDIES),
        ("plugins/tool-fold/x", ["claude", "plugin", "test", "plugins/tool-fold"]),
        ("plugins/plan-progress/y", ["claude", "plugin", "test", "plugins/plan-progress"]),
    ],
)
def test_commands_maps_each_rule(engine_tree, path: str, expected: list[str]) -> None:
    assert affected_tests.commands([path]) == [expected]


@pytest.mark.parametrize(
    "path",
    [f"{ENGINE}/newpkg/x.py", f"{ENGINE}/entry/nofolder.py", f"{ENGINE}/tests/test_top.py"],
)
def test_unmapped_paths_fall_back_to_whole_suite(engine_tree, path: str) -> None:
    assert affected_tests.commands([path]) == [WHOLE_ENGINE]


def test_paths_outside_every_suite_select_nothing(engine_tree) -> None:
    assert affected_tests.commands(["docs/adr/0001-x.md", "README.md"]) == []


def test_dedupes_and_keeps_order(engine_tree) -> None:
    paths = [
        "scripts/a.py",
        f"{ENGINE}/settle/a.py",
        "scripts/b.py",
        f"{ENGINE}/settle/b.py",
        f"{ENGINE}/capture/c.py",
    ]
    assert affected_tests.commands(paths) == [
        SCRIPTS,
        engine(f"{ENGINE}/tests/settle"),
        engine(f"{ENGINE}/tests/capture"),
    ]


def test_whole_engine_suite_absorbs_folder_runs(engine_tree) -> None:
    paths = [f"{ENGINE}/settle/a.py", f"{ENGINE}/mem.py", f"{ENGINE}/capture/c.py"]
    assert affected_tests.commands(paths) == [WHOLE_ENGINE]


def test_slow_flag_drops_marker_filter(engine_tree) -> None:
    [argv] = affected_tests.commands([f"{ENGINE}/settle/a.py"], slow=True)
    assert argv[-3:] == ["-q", "-n", "auto"]
    assert "-m" not in argv
