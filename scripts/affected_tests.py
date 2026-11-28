#!/usr/bin/env python3
"""Print (or run) the test commands that cover a change, so an edit runs seconds of tests, not the whole gate.

    python3 scripts/affected_tests.py [--base REF] [--slow] [--run] [--only engine|scripts|studies|mods] [PATH ...]

No paths: the files changed since `--base` (default `origin/dev`) plus the working tree. Rules, first match wins:
a memory-engine package or `entry/<x>.py` runs its `tests/<x>/` folder when that folder holds a `test_*.py` file (`entry/split_auto.py` runs `tests/commands/`); any other
`plugins/memory/` path runs the whole engine suite; `scripts/`, `shared/`, `plugins/agent-skills/` and
`user-config/` run the scripts suite; `docs/studies/scripts/` the studies suite; `plugins/tool-fold/` and
`plugins/plan-progress/` their `claude plugin test`. Engine runs use `-n auto` and skip `slow` tests unless `--slow`.
Standard library only, like `scripts/validate.py`.
"""

from __future__ import annotations

import argparse
import posixpath
import shlex
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENGINE = "plugins/memory/engine"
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
SCRIPTS_CMD = ["uv", "run", "--with", "pytest", "pytest", "scripts/tests", "-q"]
STUDIES_CMD = ["uv", "run", "--with", "pytest", "pytest", "docs/studies/scripts/tests", "-q"]
SCRIPTS_PREFIXES = ("scripts/", "shared/", "plugins/agent-skills/", "user-config/")
MODS = ("tool-fold", "plan-progress")
ENGINE_ARGS = ["-q", "-n", "auto"]
KINDS = ("engine", "scripts", "studies", "mods")
HELPER_FOLDERS = ("support",)  # engine test folders that hold helpers, not tests
ENTRY_FOLDERS = {"split_auto": "commands"}  # entry/<x>.py whose tests live in another folder


class GitError(RuntimeError):
    """A git query failed; the message is git's own."""


def _engine_command(target: str, slow: bool) -> list[str]:
    return [*ENGINE_CMD, target, *ENGINE_ARGS, *([] if slow else ["-m", "not slow"])]


def _folder(name: str) -> str | None:
    """`tests/<name>` relative to the repository when that folder holds a test file now (folders appear as tests move)."""
    rel = f"{ENGINE}/tests/{name}"
    folder = ROOT / rel
    return rel if folder.is_dir() and next(folder.rglob("test_*.py"), None) else None


def _engine_folder(rest: list[str]) -> str | None:
    """The test folder for a path inside the engine (`rest` = its parts), or None for the whole suite."""
    head, tail = rest[0], rest[1:]
    if head == "tests":
        name = tail[0] if len(tail) > 1 and tail[0] not in HELPER_FOLDERS else None
    elif head == "entry":
        stem = Path(tail[0]).stem if len(tail) == 1 else None
        name = ENTRY_FOLDERS.get(stem, stem) if stem else None
    else:
        name = head if tail else None  # an engine root file has no folder
    return _folder(name) if name else None


def _kind(path: str) -> str | None:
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
            _engine_folder(path[len(ENGINE) + 1 :].split("/"))
            if path.startswith(f"{ENGINE}/")
            else None
        )
        return _engine_command(folder or f"{ENGINE}/tests", slow)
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
    whole = _engine_command(f"{ENGINE}/tests", slow)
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
