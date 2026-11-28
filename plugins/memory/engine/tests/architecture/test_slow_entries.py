"""Every `SLOW_UNTIL_CLEAN` entry in `conftest.py` names a file under `tests/` and, for `file::test`, a function in it.

A renamed or deleted file or test would otherwise leave its entry matching nothing, and the test it covered would
silently lose its `slow` mark.
"""

import ast
from pathlib import Path

import pytest

TESTS = Path(__file__).resolve().parent.parent


def slow_entries(conftest: Path) -> list[str]:
    """The string members of the `SLOW_UNTIL_CLEAN` literal, read from the source: tests import no conftest."""
    for node in ast.parse(conftest.read_text(encoding="utf-8")).body:
        if (
            isinstance(node, ast.AnnAssign)
            and isinstance(node.target, ast.Name)
            and node.target.id == "SLOW_UNTIL_CLEAN"
        ):
            return [
                str(n.value)
                for n in ast.walk(node)
                if isinstance(n, ast.Constant) and isinstance(n.value, str)
            ]
    msg = "SLOW_UNTIL_CLEAN not found"
    raise AssertionError(msg)


def stale_entries(entries: list[str], root: Path) -> list[str]:
    stale = []
    for entry in entries:
        rel, _, name = entry.partition("::")
        path = root / rel
        if not path.is_file() or (
            name
            and not any(
                isinstance(n, ast.FunctionDef | ast.AsyncFunctionDef) and n.name == name
                for n in ast.walk(ast.parse(path.read_text(encoding="utf-8")))
            )
        ):
            stale.append(entry)
    return stale


def test_every_slow_until_clean_entry_names_an_existing_file_and_test():
    assert stale_entries(slow_entries(TESTS / "conftest.py"), TESTS) == []


@pytest.mark.parametrize("entry", ["no_such_file.py", "test_compact_log.py::no_such_test"])
def test_a_stale_entry_is_reported(entry):
    assert stale_entries(["test_compact_log.py", entry], TESTS) == [entry]
