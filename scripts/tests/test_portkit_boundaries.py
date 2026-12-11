"""Import and naming boundaries of scripts/portkit/, scripts/promptkit/ and port.py: shared code knows no target, targets know no sibling, generators never import the checker.

Keys come from TARGETS, so adding a target extends every check without editing this file.
"""

from __future__ import annotations

import ast
import dataclasses
from pathlib import Path

import pytest
from portkit.targets import TARGETS

SCRIPTS = Path(__file__).resolve().parent.parent
PORTKIT = SCRIPTS / "portkit"
KEYS = tuple(t.key for t in TARGETS)
SHARED = ("__init__", "core", "generate", "verify")
SHARED_FILES = [PORTKIT / f"{n}.py" for n in SHARED] + [SCRIPTS / "port.py"]
PATCHED_PATHS = {"ROOT", "PLUGIN", "CLAUDE_MARKETPLACE", "POLICY", "ROUTING", "README", "PORTS_DOC"}


def _tree(path: Path) -> ast.Module:
    return ast.parse(path.read_text(encoding="utf-8"), filename=str(path))


def _imports(tree: ast.Module, *, runtime_only: bool = False) -> list[ast.ImportFrom | ast.Import]:
    """Import statements; with `runtime_only`, those outside `if TYPE_CHECKING:` blocks."""
    skip: set[int] = set()
    if runtime_only:
        for node in ast.walk(tree):
            if isinstance(node, ast.If) and ast.unparse(node.test) == "TYPE_CHECKING":
                skip.update(id(n) for n in ast.walk(node))
    return [
        n
        for n in ast.walk(tree)
        if isinstance(n, ast.Import | ast.ImportFrom) and id(n) not in skip
    ]


def _imported_modules(node: ast.Import | ast.ImportFrom) -> list[str]:
    """Dotted names an import reaches, including `from portkit import codex` as portkit.codex."""
    if isinstance(node, ast.Import):
        return [a.name for a in node.names]
    base = node.module or ""
    if node.level:  # every relative import in these files stays inside the portkit package
        base = f"portkit.{base}" if base else "portkit"
    return [base, *(f"{base}.{a.name}" for a in node.names)]


def _target_module(name: str) -> str | None:
    for key in KEYS:
        if name == f"portkit.{key}" or name.startswith(f"portkit.{key}."):
            return key
    return None


def _module_strings(tree: ast.Module) -> list[tuple[int, str]]:
    """String constants that name a target module, as in importlib.import_module("portkit.codex")."""
    return [
        (n.lineno, n.value)
        for n in ast.walk(tree)
        if isinstance(n, ast.Constant)
        and isinstance(n.value, str)
        and n.value.startswith("portkit.")
        and _target_module(n.value) is not None
    ]


def test_there_are_targets_so_the_key_checks_cannot_pass_vacuously():
    assert KEYS
    assert len(set(KEYS)) == len(KEYS)


def test_the_portkit_modules_are_the_shared_ones_plus_one_per_target():
    assert {p.stem for p in PORTKIT.glob("*.py")} == {*SHARED, "targets", *KEYS}
    for t in TARGETS:
        for field in dataclasses.fields(t):
            value = getattr(t, field.name)
            if callable(value):
                assert value.__module__ == f"portkit.{t.key}", f"{t.key}.{field.name}"


def _identifiers(node: ast.AST) -> list[str]:
    """Names a node uses as code: variables, attributes and imported names (never docstrings)."""
    if isinstance(node, ast.Name):
        return [node.id]
    if isinstance(node, ast.Attribute):
        return [node.attr]
    if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef | ast.ClassDef):
        return [node.name]
    if isinstance(node, ast.keyword | ast.arg):
        return [name for name in [getattr(node, "arg", None)] if name]
    if isinstance(node, ast.ImportFrom):
        return [a.name for a in node.names]
    return []


@pytest.mark.parametrize("path", SHARED_FILES, ids=lambda p: p.name)
def test_shared_code_imports_no_target_module(path):
    for node in _imports(_tree(path)):
        for name in _imported_modules(node):
            assert _target_module(name) is None, f"{path.name} imports {name}"


@pytest.mark.parametrize("path", SHARED_FILES, ids=lambda p: p.name)
def test_shared_code_has_no_target_identifier(path):
    for node in ast.walk(_tree(path)):
        for ident in _identifiers(node):
            for key in KEYS:
                assert key not in ident.lower(), f"{path.name} names {ident}"


@pytest.mark.parametrize("path", SHARED_FILES, ids=lambda p: p.name)
def test_shared_code_has_no_target_key_string(path):
    for node in ast.walk(_tree(path)):
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            assert node.value not in KEYS, f"{path.name}:{node.lineno} string {node.value!r}"
    for lineno, value in _module_strings(_tree(path)):
        pytest.fail(f"{path.name}:{lineno} names the target module {value!r}")


@pytest.mark.parametrize("key", KEYS)
def test_a_target_module_imports_no_sibling_target_and_no_generator_at_runtime(key):
    tree = _tree(PORTKIT / f"{key}.py")
    for node in _imports(tree):
        for name in _imported_modules(node):
            other = _target_module(name)
            assert other in {None, key}, f"{key} imports {name}"
    for node in _imports(tree, runtime_only=True):
        for name in _imported_modules(node):
            assert name not in {"portkit.generate", "portkit.verify"}, f"{key} imports {name}"
    for lineno, value in _module_strings(tree):
        assert _target_module(value) == key, f"{key}:{lineno} names {value!r}"


GENERATOR_FILES = [
    *PORTKIT.glob("*.py"),
    *(SCRIPTS / "promptkit").glob("*.py"),
    SCRIPTS / "port.py",
]


def _reaches_checker(tree: ast.Module) -> list[str]:
    """Imported names with a `validate` component: `validate`, `scripts.validate`, `from scripts import validate`."""
    return [
        name
        for node in _imports(tree)
        for name in _imported_modules(node)
        if "validate" in name.split(".")
    ]


@pytest.mark.parametrize("path", GENERATOR_FILES, ids=lambda p: f"{p.parent.name}/{p.name}")
def test_generators_never_import_the_checker(path):
    """ADR 0061: shared prompt-file helpers live in promptkit; validate.py (the checker) depends on them, not the reverse."""
    assert _reaches_checker(_tree(path)) == [], path.name


@pytest.mark.parametrize(
    "source",
    [
        "import validate",
        "import scripts.validate",
        "from validate import as_list",
        "from scripts import validate",
        "from scripts.validate import as_list",
    ],
)
def test_the_checker_import_guard_catches_every_import_form(source):
    assert _reaches_checker(ast.parse(source))


@pytest.mark.parametrize(
    "source",
    [
        "import validated",
        "from promptkit import frontmatter",
        "from promptkit.frontmatter import as_list",
    ],
)
def test_the_checker_import_guard_ignores_other_modules(source):
    assert _reaches_checker(ast.parse(source)) == []


def test_nothing_imports_a_patched_path_by_name_from_core():
    for root in (SCRIPTS, SCRIPTS.parent / "plugins"):
        for path in root.rglob("*.py"):
            if ".venv" in path.parts or "node_modules" in path.parts:
                continue
            for node in _imports(_tree(path)):
                if isinstance(node, ast.ImportFrom) and node.module == "portkit.core":
                    taken = {a.name for a in node.names} & PATCHED_PATHS
                    assert not taken, f"{path} imports {sorted(taken)} from portkit.core"


@pytest.mark.parametrize("t", TARGETS, ids=lambda t: t.key)
def test_roles_dir_is_one_folder_set_with_source_plugins(t):
    assert bool(t.source_plugins) == bool(t.roles_dir)
    assert "/" not in t.roles_dir
    assert ".." not in t.roles_dir


SOURCE = (("memory", "plugins/memory"),)


@pytest.mark.parametrize("t", TARGETS, ids=lambda t: t.key)
@pytest.mark.parametrize(
    ("roles_dir", "source_plugins"),
    [(".", SOURCE), ("..", SOURCE), ("a/b", SOURCE), ("", SOURCE), ("x", ())],
)
def test_target_guard_rejects_a_roles_dir_that_could_reach_the_plugin_root(
    t, roles_dir, source_plugins
):
    with pytest.raises(ValueError, match=t.key):
        dataclasses.replace(t, roles_dir=roles_dir, source_plugins=source_plugins)
