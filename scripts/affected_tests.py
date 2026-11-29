#!/usr/bin/env python3
"""Print (or run) the test commands that cover a change, so an edit runs seconds of tests, not the whole gate.

    python3 scripts/affected_tests.py [--base REF] [--slow] [--run] [--only engine|host|scripts|studies|mods] [PATH ...]

No paths: the files changed since `--base` (default `origin/dev`) plus the working tree. Rules, first match wins:
a memory-engine module runs its own `tests/<package>/` folder (`entry/<x>.py`: `tests/<x>/`) when that folder holds a `test_*.py` file, plus every
test folder whose `test_*.py` or `*_world.py` files import the module (found with `ast`; a `tests/support/` module that imports it counts through the folders importing that support module);
`plugins/memory/{bin,hooks,agents,skills,codex-agents,tests}/` runs the host suite (the plugin layer against the published memory-cli);
any other `plugins/memory/` path, and a module nobody imports, runs the whole engine suite; `scripts/`, `shared/`, `plugins/agent-skills/` and
`user-config/` run the scripts suite; `docs/studies/scripts/` the studies suite; `plugins/tool-fold/` and
`plugins/plan-progress/` their `claude plugin test`. Engine runs use `-n auto` and skip `slow` tests unless `--slow`.
Standard library only, like `scripts/validate.py`.
"""

from __future__ import annotations

import argparse
import ast
import functools
import posixpath
import shlex
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENGINE = "plugins/memory/engine"
PACKAGE = "memory_cli"  # the import package under the engine folder
ENGINE_CMD = [
    "uv",
    "run",
    "--with",
    "pytest",
    "--with",
    "pyyaml",
    "--with",
    "pytest-xdist",
    "pytest",
]
MEMORY_CLI = "memory-cli==0.2.0"  # the published CLI the host suite runs against (ADR 0043)
HOST_CMD = [
    "uv",
    "run",
    "-q",
    "--with",
    MEMORY_CLI,
    "--with",
    "pytest",
    "--with",
    "pyyaml",
    "--with",
    "pytest-xdist",
    "pytest",
    "plugins/memory/tests",
    "-q",
    "-n",
    "auto",
    "-p",
    "no:cacheprovider",
]
HOST_PREFIXES = tuple(
    f"plugins/memory/{part}/"
    for part in ("bin", "hooks", "agents", "skills", "codex-agents", "tests")
)
SCRIPTS_CMD = ["uv", "run", "--with", "pytest", "pytest", "scripts/tests", "-q"]
STUDIES_CMD = ["uv", "run", "--with", "pytest", "pytest", "docs/studies/scripts/tests", "-q"]
SCRIPTS_PREFIXES = ("scripts/", "shared/", "plugins/agent-skills/", "user-config/")
MODS = ("tool-fold", "plan-progress")
ENGINE_ARGS = ["-q", "-n", "auto"]
KINDS = ("engine", "host", "scripts", "studies", "mods")
HELPER_FOLDERS = ("support",)  # engine test folders that hold helpers, not tests


class GitError(RuntimeError):
    """A git query failed; the message is git's own."""


def _engine_command(targets: list[str], slow: bool) -> list[str]:
    return [*ENGINE_CMD, *targets, *ENGINE_ARGS, *([] if slow else ["-m", "not slow"])]


def _folder(name: str) -> str | None:
    """`tests/<name>` relative to the repository when that folder holds a test file now (folders appear as tests move)."""
    rel = f"{ENGINE}/tests/{name}"
    folder = ROOT / rel
    return rel if folder.is_dir() and next(folder.rglob("test_*.py"), None) else None


def _imported(tree: ast.AST) -> set[str]:
    """Dotted names a module may import: `import a.b`, `from a.b import x` (also `a.b.x`, a module) and their parents."""
    names: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            names.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module and not node.level:
            names.add(node.module)
            names.update(f"{node.module}.{alias.name}" for alias in node.names)
    parents = {".".join(n.split(".")[:i]) for n in names for i in range(1, n.count(".") + 1)}
    return names | parents


def _module_name(parts: list[str]) -> str:
    """Dotted module name of a path under a source root (`a/b.py` -> `a.b`, `a/__init__.py` -> `a`)."""
    return ".".join([*parts[:-1], parts[-1].removesuffix(".py")]).removesuffix(".__init__")


def _imports_of(path: Path) -> set[str]:
    try:
        return _imported(ast.parse(path.read_text(encoding="utf-8")))
    except (SyntaxError, UnicodeDecodeError):
        return set()


def _test_importers(tests: Path) -> dict[str, set[str]]:
    """Imported name -> folders (first level under `tests/`, "" at the top) of the `test_*.py` and `*_world.py` files importing it."""
    importers: dict[str, set[str]] = {}
    for pattern in ("test_*.py", "*_world.py"):
        for file in tests.rglob(pattern):
            rel = file.relative_to(tests).parts
            if rel[0] not in HELPER_FOLDERS:
                for name in _imports_of(file):
                    importers.setdefault(name, set()).add(rel[0] if len(rel) > 1 else "")
    return importers


@functools.cache
def _consumers(root: Path) -> dict[str, frozenset[str]]:
    """Engine module -> test folders whose tests import it, directly or through one `tests/support` module."""
    tests = root / ENGINE / "tests"
    importers = _test_importers(tests)
    found = {name: set(folders) for name, folders in importers.items()}
    for file in (tests / "support").rglob("*.py"):
        user = _module_name(["support", *file.relative_to(tests / "support").parts])
        for name in _imports_of(file):
            found.setdefault(name, set()).update(importers.get(user, ()))
    return {name: frozenset(folders) for name, folders in found.items()}


def _engine_folders(rest: list[str], root: Path) -> list[str] | None:
    """Test folders for a path inside the engine (`rest` = its parts), or None for the whole suite."""
    head, tail = rest[0], rest[1:]
    if head == "tests":
        name = tail[0] if len(tail) > 1 and tail[0] not in HELPER_FOLDERS else None
        folder = _folder(name) if name else None
        return [folder] if folder else None
    inner = rest[1:] if head == PACKAGE else rest  # the sources sit in the `memory_cli` package
    head, tail = inner[0], inner[1:]
    if not tail or not rest[-1].endswith(".py"):
        return None  # an engine root file (`mem.py`) or a non-Python file has no folder
    own = _folder(Path(tail[0]).stem if head == "entry" and len(tail) == 1 else head)
    folders = [
        _folder(name) if name else None
        for name in sorted(_consumers(root).get(_module_name(rest), ()))
    ]
    if None in folders:
        return None  # a test file outside any folder, or in one without tests
    targets = dict.fromkeys([own, *folders])  # own first, then the importers, once each
    chosen = [target for target in targets if target]
    return chosen or None


def _kind(path: str) -> str | None:
    if path.startswith(HOST_PREFIXES):
        return "host"
    if path.startswith("plugins/memory/"):
        return "engine"
    if path.startswith(SCRIPTS_PREFIXES):
        return "scripts"
    if path.startswith("docs/studies/scripts/"):
        return "studies"
    if any(path.startswith(f"plugins/{mod}/") for mod in MODS):
        return "mods"
    return None


def _command(path: str, kind: str, slow: bool) -> list[str]:
    if kind == "engine":
        folder = (
            _engine_folders(path[len(ENGINE) + 1 :].split("/"), ROOT)
            if path.startswith(f"{ENGINE}/")
            else None
        )
        return _engine_command(folder or [f"{ENGINE}/tests"], slow)
    if kind == "host":
        return [*HOST_CMD, *([] if slow else ["-m", "not slow"])]
    if kind == "mods":
        return ["claude", "plugin", "test", "/".join(path.split("/")[:2])]
    return SCRIPTS_CMD if kind == "scripts" else STUDIES_CMD


def _normalize(path: str) -> str | None:
    """Repository-relative POSIX path; None for a path outside the repository."""
    if Path(path).is_absolute():
        try:
            path = Path(path).relative_to(ROOT).as_posix()
        except ValueError:
            return None
    rel = posixpath.normpath(path)
    return None if rel == ".." or rel.startswith("../") else rel


def _tagged(paths: list[str], slow: bool) -> list[tuple[str, list[str]]]:
    rels = [rel for rel in map(_normalize, paths) if rel]
    kinds = [(path, _kind(path)) for path in rels]
    found = [(kind, _command(path, kind, slow)) for path, kind in kinds if kind]
    whole = _engine_command([f"{ENGINE}/tests"], slow)
    has_whole = ("engine", whole) in found
    unique: list[tuple[str, list[str]]] = []
    for kind, argv in found:
        if (kind, argv) not in unique and not (has_whole and kind == "engine" and argv != whole):
            unique.append((kind, argv))
    return unique


def commands(paths: list[str], *, slow: bool = False) -> list[list[str]]:
    """Deduplicated argv lists in first-seen order; a whole-engine run absorbs the engine folder runs."""
    return [argv for _, argv in _tagged(paths, slow)]


def changed_paths(base: str) -> list[str]:
    """Files changed since `base` (merge-base diff), staged or not, plus untracked files.

    Renames list both paths, so the old location's tests run too. Raises GitError when git fails.
    """
    queries = (
        ["git", "diff", "--name-only", "--no-renames", f"{base}...HEAD"],
        ["git", "diff", "--name-only", "--no-renames", "HEAD"],
        ["git", "ls-files", "--others", "--exclude-standard"],
    )
    names: list[str] = []
    for query in queries:
        out = subprocess.run(query, cwd=ROOT, capture_output=True, text=True, check=False)
        if out.returncode:
            raise GitError(out.stderr.strip() or f"{shlex.join(query)} failed")
        names += [line for line in out.stdout.splitlines() if line and line not in names]
    return names


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Print or run the tests a change affects.")
    parser.add_argument("paths", nargs="*", metavar="PATH")
    parser.add_argument("--base", default="origin/dev")
    parser.add_argument("--slow", action="store_true", help="include tests marked slow")
    parser.add_argument(
        "--run", action="store_true", help="run the commands; stop at the first failure"
    )
    parser.add_argument("--only", choices=KINDS)
    args = parser.parse_args(argv)
    try:
        paths = args.paths or changed_paths(args.base)
    except GitError as err:
        print(f"affected_tests: {err}", file=sys.stderr)
        return 2
    chosen = [argv for kind, argv in _tagged(paths, args.slow) if args.only in {None, kind}]
    for cmd in chosen:
        print(shlex.join(cmd), flush=True)
        if not args.run:
            continue
        try:
            failed = subprocess.run(cmd, cwd=ROOT, check=False).returncode
        except FileNotFoundError:
            print(f"affected_tests: skipped {shlex.join(cmd)} ({cmd[0]} not found)", flush=True)
            continue
        if failed:
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
