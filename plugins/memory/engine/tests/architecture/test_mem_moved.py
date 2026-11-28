"""`mem` keeps serving the names that moved out of it until the last reader is retargeted; at zero names this file is deleted with `_MOVED` (ADR 0042)."""

import ast

import mem
import pytest
from support.paths import ENGINE


@pytest.mark.parametrize("name", sorted(mem._MOVED))
def test_moved_name_resolves_through_mem(name):
    """`mem.<name>` is the very object of the module `_MOVED` names, not a copy or another module's namesake."""
    assert getattr(mem, name) is getattr(mem._MOVED_MODULES[mem._MOVED[name]], name)


def _defined_names(source: str) -> set[str]:
    names: set[str] = set()
    for node in ast.parse(source).body:
        if isinstance(node, ast.FunctionDef | ast.ClassDef):
            names.add(node.name)
        elif isinstance(node, ast.Assign):
            names.update(t.id for t in node.targets if isinstance(t, ast.Name))
        elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
            names.add(node.target.id)
    return names


@pytest.mark.parametrize("name", sorted(mem._MOVED))
def test_moved_name_maps_to_the_module_that_defines_it(name):
    """`_MOVED` names one defining module per name: a name a module only re-exports would hide a second definition."""
    module = mem._MOVED[name]
    path = ENGINE / (module.replace(".", "/") + ".py")
    assert name in _defined_names(path.read_text(encoding="utf-8"))
    assert module in mem._MOVED_MODULES


FROZEN_MOVED = frozenset({
    "NO_STORE",
    "_INDEX_LIMIT",
    "_INDEX_RULES",
    "_check_terms",
    "data_dir",
    "log_usage",
    "passages",
    "resolve_root",
    "session_index",
    "signal_text",
    "tokenize",
})  # ADR 0042: only shrinks; delete a name once no test reads it as `mem.<name>`; the file goes at zero


def test_moved_shim_does_not_grow():
    """Equality, so a retired name must leave `FROZEN_MOVED` with `_MOVED`; a new name is refused."""
    assert set(mem._MOVED) == FROZEN_MOVED, (
        "retarget the reader to the defining module instead of adding a name to `_MOVED`; "
        "drop a retired name from `FROZEN_MOVED` too"
    )
