"""scripts/affected_tests.py maps changed paths to the suites that cover them (first matching rule wins)."""

from __future__ import annotations

import subprocess
import time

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


def folders(*names: str) -> list[str]:
    return [*ENGINE_BASE, *(f"{ENGINE}/tests/{name}" for name in names), *FAST]


WHOLE_ENGINE = engine(f"{ENGINE}/tests")
HOST = [
    "uv", "run", "-q", "--with", "memory-cli==0.2.0", "--with", "pytest", "--with", "pyyaml",
    "--with", "pytest-xdist", "pytest", "plugins/memory/tests", "-q", "-n", "auto",
    "-p", "no:cacheprovider",
]  # fmt: skip


@pytest.fixture
def engine_tree(tmp_path, monkeypatch: pytest.MonkeyPatch):
    """A repository root whose engine tests have a `settle`, a `capture` and a `commands` folder with a test, and an empty `notes`."""
    for pkg in ("settle", "capture", "commands"):
        folder = tmp_path / ENGINE / "tests" / pkg
        folder.mkdir(parents=True)
        (folder / "nested").mkdir()
        (folder / "nested" / "test_x.py").touch()
    (tmp_path / ENGINE / "tests" / "notes" / "__pycache__").mkdir(parents=True)  # no test file
    (tmp_path / ENGINE / "tests" / "commands" / "test_split_auto.py").write_text(
        "from entry import split_auto\n"
    )
    monkeypatch.setattr(affected_tests, "ROOT", tmp_path)
    return tmp_path


@pytest.mark.parametrize(
    ("path", "expected"),
    [
        (f"{ENGINE}/settle/state.py", engine(f"{ENGINE}/tests/settle")),
        (f"{ENGINE}/memory_cli/settle/state.py", engine(f"{ENGINE}/tests/settle")),
        (f"{ENGINE}/entry/capture.py", engine(f"{ENGINE}/tests/capture")),
        (f"{ENGINE}/entry/split_auto.py", engine(f"{ENGINE}/tests/commands")),
        (f"{ENGINE}/tests/settle/test_state.py", engine(f"{ENGINE}/tests/settle")),
        (f"{ENGINE}/tests/support/paths.py", WHOLE_ENGINE),
        (f"{ENGINE}/mem.py", WHOLE_ENGINE),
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
    [
        "plugins/memory/bin/mem",
        "plugins/memory/hooks/session-end.sh",
        "plugins/memory/agents/memory-researcher.md",
        "plugins/memory/skills/memory-recall/SKILL.md",
        "plugins/memory/codex-agents/memory-researcher.toml",
        "plugins/memory/tests/hooks/test_plugin_shell.py",
    ],
)
def test_host_layer_runs_the_host_suite_against_the_published_cli(engine_tree, path: str) -> None:
    assert affected_tests.commands([path]) == [[*HOST, "-m", "not slow"]]
    assert affected_tests.commands([path], slow=True) == [HOST]


@pytest.mark.parametrize(
    "path",
    [
        f"{ENGINE}/newpkg/x.py",
        f"{ENGINE}/entry/nofolder.py",
        f"{ENGINE}/tests/test_top.py",
        # formerly test_folder_without_test_files_falls_back_to_whole_suite
        pytest.param(f"{ENGINE}/notes/x.py", id="folder_without_test_files-notes-x"),
        pytest.param(f"{ENGINE}/tests/notes/test_x.py", id="folder_without_test_files-tests-notes"),
    ],
)
def test_unmapped_paths_fall_back_to_whole_suite(engine_tree, path: str) -> None:
    assert affected_tests.commands([path]) == [WHOLE_ENGINE]


def _write(root, rel: str, source: str = "") -> None:
    path = root / ENGINE / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(source)


@pytest.fixture
def import_tree(tmp_path, monkeypatch: pytest.MonkeyPatch):
    """Engine modules and tests that import them in the ways the scan must follow."""
    monkeypatch.setattr(affected_tests, "ROOT", tmp_path)
    for rel in ("notes/due.py", "notes/links.py", "memories/records.py", "entry/check.py"):
        _write(tmp_path, rel)
    _write(tmp_path, "tests/notes/test_a.py")
    _write(tmp_path, "tests/session/test_due.py", "from notes import due\n")
    _write(tmp_path, "tests/commands/test_links.py", "import notes.links as links\n")
    _write(tmp_path, "tests/settle/test_records.py", "import mem\nfrom memories.records import r\n")
    _write(tmp_path, "tests/capture/test_none.py", "import mem\n")
    _write(tmp_path, "tests/integrate/test_check.py")
    _write(tmp_path, "tests/integrate/integrate_world.py", "from entry import check\n")
    return tmp_path


@pytest.mark.parametrize(
    ("path", "expected"),
    [
        ("notes/due.py", ["notes", "session"]),  # `from a import b`
        ("notes/links.py", ["notes", "commands"]),  # `import a.b as x`
        ("memories/records.py", ["settle"]),  # `from a.b import x`; no own folder with tests
        ("entry/check.py", ["integrate"]),  # a `_world` file counts; `entry/<x>` folder absent
    ],
)
def test_engine_module_runs_its_folder_and_the_folders_importing_it(
    import_tree, path: str, expected: list[str]
) -> None:
    assert affected_tests.commands([f"{ENGINE}/{path}"]) == [folders(*expected)]


def test_support_module_counts_through_the_folders_importing_it(import_tree) -> None:
    _write(import_tree, "tests/support/store.py", "from notes import due\nimport pytest\n")
    _write(import_tree, "tests/capture/test_store.py", "from support.store import put\n")
    _write(import_tree, "tests/auto/test_s.py", "from support import store\n")
    _write(import_tree, "tests/support/helper.py", "from notes import links\n")  # nobody imports it
    assert affected_tests.commands([f"{ENGINE}/notes/due.py"]) == [
        folders("notes", "auto", "capture", "session")
    ]
    assert affected_tests.commands([f"{ENGINE}/notes/links.py"]) == [folders("notes", "commands")]


def test_engine_root_module_and_unimported_module_run_the_whole_suite(import_tree) -> None:
    _write(import_tree, "orphan/mod.py")
    paths = [f"{ENGINE}/mem.py", f"{ENGINE}/orphan/mod.py"]
    assert affected_tests.commands(paths[:1]) == [WHOLE_ENGINE]
    assert affected_tests.commands(paths[1:]) == [WHOLE_ENGINE]


def test_import_scan_ignores_unparsable_and_relative_imports(import_tree) -> None:
    _write(import_tree, "tests/session/test_bad.py", "def (:\n")
    _write(import_tree, "tests/auto/test_rel.py", "from . import due\nfrom .notes import links\n")
    assert affected_tests.commands([f"{ENGINE}/notes/links.py"]) == [folders("notes", "commands")]


def test_real_tree_selects_the_importing_folders_in_well_under_a_second() -> None:
    affected_tests._consumers.cache_clear()
    start = time.perf_counter()
    [due] = affected_tests.commands([f"{ENGINE}/memory_cli/notes/due.py"])
    assert time.perf_counter() - start < 1
    assert f"{ENGINE}/tests/session" in due
    [check] = affected_tests.commands([f"{ENGINE}/memory_cli/entry/integrate_self_check.py"])
    assert check == folders("integrate")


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


def test_support_helpers_run_the_whole_engine_suite(engine_tree) -> None:
    (engine_tree / ENGINE / "tests" / "support").mkdir()
    for name in ("support/paths.py", "conftest.py", "pytest.ini"):
        assert affected_tests.commands([f"{ENGINE}/tests/{name}"]) == [WHOLE_ENGINE]


def test_paths_are_normalized_to_repo_relative(engine_tree) -> None:
    paths = [
        "./scripts/validate.py",
        str(engine_tree / ENGINE / "settle/a.py"),
        "/elsewhere/scripts/x.py",
    ]
    assert affected_tests.commands(paths) == [SCRIPTS, engine(f"{ENGINE}/tests/settle")]


def _git(cwd, *args: str) -> None:
    subprocess.run(
        ["git", "-c", "user.name=t", "-c", "user.email=t@t", *args],
        cwd=cwd, check=True, capture_output=True,
    )  # fmt: skip


def test_changed_paths_lists_old_and_new_path_of_a_rename(tmp_path, monkeypatch) -> None:
    _git(tmp_path, "init", "-q", "-b", "dev")
    (tmp_path / "a").mkdir()
    (tmp_path / "a/x.py").write_text("print(1)\n" * 20)
    _git(tmp_path, "add", ".")
    _git(tmp_path, "commit", "-qm", "init")
    (tmp_path / "b").mkdir()
    _git(tmp_path, "mv", "a/x.py", "b/x.py")
    monkeypatch.setattr(affected_tests, "ROOT", tmp_path)
    assert set(affected_tests.changed_paths("dev")) == {"a/x.py", "b/x.py"}


def test_changed_paths_fails_on_unknown_base(tmp_path, monkeypatch) -> None:
    _git(tmp_path, "init", "-q")
    monkeypatch.setattr(affected_tests, "ROOT", tmp_path)
    with pytest.raises(affected_tests.GitError, match="nope"):
        affected_tests.changed_paths("origin/nope")


def test_main_with_failing_base_exits_nonzero_with_git_message(monkeypatch, capsys) -> None:
    def boom(base: str) -> list[str]:
        raise affected_tests.GitError(f"fatal: bad revision '{base}'")

    monkeypatch.setattr(affected_tests, "changed_paths", boom)
    assert affected_tests.main(["--base", "origin/nope"]) != 0
    captured = capsys.readouterr()
    assert "origin/nope" in captured.err
    assert not captured.out


def test_printed_command_is_shell_quoted(engine_tree, capsys) -> None:
    assert affected_tests.main([f"{ENGINE}/settle/a.py"]) == 0
    assert "-m 'not slow'" in capsys.readouterr().out


MISSING = -1  # stands for a command that is not installed
SKIPPED = 2


def _fake_run(monkeypatch, codes: dict[str, int]):
    calls: list[list[str]] = []

    def run(cmd, **_kwargs):
        calls.append(cmd)
        code = codes[cmd[0]]
        if code == MISSING:
            raise FileNotFoundError(cmd[0])
        return subprocess.CompletedProcess(cmd, code)

    monkeypatch.setattr(affected_tests.subprocess, "run", run)
    return calls


def test_run_stops_at_first_failing_command(engine_tree, monkeypatch) -> None:
    calls = _fake_run(monkeypatch, {"uv": 1, "claude": 0})
    assert affected_tests.main(["--run", "scripts/a.py", "plugins/tool-fold/x"]) == 1
    assert [c[0] for c in calls] == ["uv"]


def test_run_skips_a_missing_command_and_continues(engine_tree, monkeypatch, capsys) -> None:
    calls = _fake_run(monkeypatch, {"uv": 0, "claude": MISSING})
    paths = ["plugins/tool-fold/x", "plugins/plan-progress/y", "scripts/a.py"]
    assert affected_tests.main(["--run", *paths]) == 0
    assert [c[0] for c in calls] == ["claude", "claude", "uv"]
    assert capsys.readouterr().out.count("skipped") == SKIPPED
