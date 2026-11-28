"""`mem` keeps serving the names that moved out of it: callers and tests read them as `mem.<name>`."""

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


MAX_MOVED = (
    41  # ADR 0042: `_MOVED` only shrinks; Tasks 10-12 of the test reorganization lower it to zero
)


def test_moved_shim_does_not_grow():
    assert len(mem._MOVED) <= MAX_MOVED, (
        "retarget the reader to the defining module instead of adding a name to `_MOVED`"
    )
