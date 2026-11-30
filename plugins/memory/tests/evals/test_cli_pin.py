"""The CLI version is pinned once, in `tests/cli-version`: it is the installed one; the only other copy is pre-commit's."""

import re
from importlib.metadata import version

from support.paths import PLUGIN, TESTS

REPO = PLUGIN.parents[1]

NAMED = re.compile(r"memory-cli\s*==\s*\d")
UNPINNED = re.compile(r"--with\s+memory-cli(?![=\w-])")
SOURCES = {".md", ".py", ".sh", ".json", ".toml", ".yaml", ".yml"}
SELF = {"test_cli_pin.py"}


def test_pin_file_is_the_installed_cli_version() -> None:
    assert (TESTS / "cli-version").read_text(encoding="utf-8").strip() == version("memory-cli")


def test_no_other_file_names_a_version_or_runs_an_unpinned_cli() -> None:
    offenders = []
    for path in PLUGIN.rglob("*"):
        if path.suffix not in SOURCES or path.name in SELF or "results" in path.parts:
            continue
        if "__pycache__" in path.parts or not path.is_file():
            continue
        text = path.read_text(encoding="utf-8", errors="replace")
        if NAMED.search(text) or UNPINNED.search(text):
            offenders.append(str(path.relative_to(PLUGIN)))
    assert not offenders, f'use --with "$MEM_CLI" (docs/tests-and-evals.md): {offenders}'


def test_the_pre_commit_type_check_installs_the_pinned_cli() -> None:
    """pre-commit cannot read `cli-version`, so its copy of the pin is checked here."""
    config = (REPO / ".pre-commit-config.yaml").read_text(encoding="utf-8")
    pinned = (TESTS / "cli-version").read_text(encoding="utf-8").strip()
    assert f"memory-cli=={pinned}" in config
