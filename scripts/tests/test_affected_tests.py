"""scripts/affected_tests.py maps changed paths to the suites that cover them (first matching rule wins)."""

from __future__ import annotations

import subprocess
from pathlib import Path

import affected_tests
import pytest

SCRIPTS_ALL = ["uv", "run", "--with", "pytest", "pytest", "scripts/tests", "-q"]
SCRIPTS = [*SCRIPTS_ALL, "-m", "not slow"]
VALIDATE = ["python3", "scripts/validate.py"]
STUDIES = ["uv", "run", "--with", "pytest", "pytest", "docs/studies/scripts/tests", "-q"]
PIN = (Path(__file__).resolve().parents[2] / "plugins/memory/tests/cli-version").read_text().strip()
HOST = [
    "uv", "run", "-q", "--with", f"memory-cli=={PIN}", "--with", "pytest", "--with", "pyyaml",
    "--with", "pytest-xdist", "pytest", "plugins/memory/tests", "-q", "-n", "auto",
    "-p", "no:cacheprovider",
]  # fmt: skip


@pytest.mark.parametrize(
    ("path", "expected"),
    [
        ("scripts/validate.py", [SCRIPTS]),
        ("plugins/agent-skills/agents/fixer.md", [SCRIPTS, VALIDATE]),
        ("user-config/routing.md", [SCRIPTS, VALIDATE]),
        ("docs/studies/scripts/tests/test_x.py", [STUDIES, VALIDATE]),
        ("plugins/tool-fold/x", [["claude", "plugin", "test", "plugins/tool-fold"], VALIDATE]),
        (
            "plugins/plan-progress/y",
            [["claude", "plugin", "test", "plugins/plan-progress"], VALIDATE],
        ),
        ("docs/adr/0001-x.md", [VALIDATE]),
        ("README.md", [VALIDATE]),
        (".pre-commit-config.yaml", [VALIDATE]),
    ],
)
def test_commands_maps_each_rule(path: str, expected: list[list[str]]) -> None:
    assert affected_tests.commands([path]) == expected


def test_scripts_suite_includes_slow_tests_only_on_request() -> None:
    assert affected_tests.commands(["scripts/validate.py"], slow=True) == [SCRIPTS_ALL]


def test_many_validate_paths_run_validate_once() -> None:
    assert affected_tests.commands(["docs/a.md", "docs/b.md", "README.md"]) == [VALIDATE]


@pytest.mark.parametrize(
    "path",
    [
        "plugins/memory/bin/mem",
        "plugins/memory/hooks/session-end.sh",
        "plugins/memory/agents/memory-researcher.md",
        "plugins/memory/skills/memory-recall/SKILL.md",
        "plugins/memory/codex-agents/memory-researcher.toml",
        "plugins/memory/tests/hooks/test_plugin_shell.py",
        "plugins/memory/docs/tests-and-evals.md",
        "plugins/memory/evals/trial_env.py",
    ],
)
def test_memory_plugin_paths_run_the_host_suite_against_the_published_cli(path: str) -> None:
    assert affected_tests.commands([path]) == [[*HOST, "-m", "not slow"], VALIDATE]
    assert affected_tests.commands([path], slow=True) == [HOST, VALIDATE]


def test_paths_outside_every_suite_select_nothing_and_are_noted(capsys) -> None:
    assert affected_tests.commands(["foo.txt"]) == []
    assert affected_tests.main(["foo.txt", "scripts/a.py"]) == 0
    captured = capsys.readouterr()
    assert "foo.txt" in captured.err
    assert "scripts/a.py" not in captured.err


@pytest.mark.parametrize(
    ("path", "expected"),
    [("docs/", [VALIDATE]), ("scripts/", [SCRIPTS]), ("plugins/tool-fold/", [["claude", "plugin", "test", "plugins/tool-fold"], VALIDATE])],
)  # fmt: skip
def test_directory_argument_maps_like_the_files_under_it(path: str, expected) -> None:
    assert affected_tests.commands([path]) == expected
    assert affected_tests.unmapped([path]) == []


def test_path_outside_the_repository_is_noted(capsys) -> None:
    assert affected_tests.main(["/etc/hosts"]) == 0
    assert "no suite covers /etc/hosts" in capsys.readouterr().err


def test_dedupes_and_keeps_order() -> None:
    paths = [
        "scripts/a.py",
        "plugins/memory/bin/mem",
        "scripts/b.py",
        "plugins/memory/hooks/cli.sh",
    ]
    assert affected_tests.commands(paths) == [SCRIPTS, [*HOST, "-m", "not slow"], VALIDATE]


@pytest.mark.parametrize(
    "path",
    [
        "shared/models.toml",
        "scripts/promptkit/models.py",
        "scripts/port.py",
        "scripts/portkit/codex.py",
    ],
)
def test_model_table_sources_also_run_the_host_suite_that_compares_the_codex_table(path) -> None:
    assert affected_tests.commands([path]) == [
        [*HOST, "-m", "not slow"],
        SCRIPTS,
        *([VALIDATE] if path.startswith("shared/") else []),
    ]


def test_the_pin_is_read_from_the_one_file() -> None:
    assert f"memory-cli=={PIN}" == affected_tests.MEMORY_CLI


def test_paths_are_normalized_to_repo_relative(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(affected_tests, "ROOT", tmp_path)
    paths = [
        "./scripts/validate.py",
        str(tmp_path / "plugins/memory/bin/mem"),
        "/elsewhere/scripts/x.py",
    ]
    assert affected_tests.commands(paths) == [SCRIPTS, [*HOST, "-m", "not slow"], VALIDATE]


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


def test_printed_command_is_shell_quoted(capsys) -> None:
    assert affected_tests.main(["plugins/memory/bin/mem"]) == 0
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


def test_run_stops_at_first_failing_command(monkeypatch) -> None:
    calls = _fake_run(monkeypatch, {"uv": 1, "claude": 0})
    assert affected_tests.main(["--run", "scripts/a.py", "plugins/tool-fold/x"]) == 1
    assert [c[0] for c in calls] == ["uv"]


def test_run_skips_a_missing_command_and_continues(monkeypatch, capsys) -> None:
    calls = _fake_run(monkeypatch, {"uv": 0, "claude": MISSING, "python3": 0})
    paths = ["plugins/tool-fold/x", "plugins/plan-progress/y", "scripts/a.py"]
    assert affected_tests.main(["--run", *paths]) == 0
    assert [c[0] for c in calls] == ["claude", "python3", "claude", "uv"]
    assert capsys.readouterr().out.count("skipped") == SKIPPED
