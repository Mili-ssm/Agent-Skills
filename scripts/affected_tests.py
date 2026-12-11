#!/usr/bin/env python3
"""Print (or run) the test commands that cover a change, so an edit runs seconds of tests, not the whole gate.

    python3 scripts/affected_tests.py [--base REF] [--slow] [--run] [--only host|scripts|studies|mods|validate] [PATH ...]

No paths: the files changed since `--base` (default `origin/dev`) plus the working tree. Rules, first match wins:
any `plugins/memory/` path runs the host suite (the plugin layer against the published memory-cli, pinned in
`plugins/memory/tests/cli-version`; the engine lives in the memory-cli repository); `scripts/`, `shared/`,
`plugins/agent-skills/` and `user-config/` run the scripts suite (`shared/models.toml`, `scripts/promptkit/`,
`scripts/port.py` and `scripts/portkit/` also the host suite: it checks memory-cli's Codex model table); `docs/studies/scripts/` the studies suite;
`plugins/tool-fold/` and `plugins/plan-progress/` their `claude plugin test`; docs, plugin, port, shared and
user-config paths (`VALIDATE_PREFIXES`) also run `scripts/validate.py`, once. A path no rule maps prints a note to
stderr. Host and scripts runs skip `slow` tests unless `--slow`. Standard library only, like `scripts/validate.py`.
"""

from __future__ import annotations

import argparse
import posixpath
import shlex
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CLI_VERSION_FILE = (
    "plugins/memory/tests/cli-version"  # the one place the tested memory-cli version is written
)
MEMORY_CLI = "memory-cli==" + (ROOT / CLI_VERSION_FILE).read_text(encoding="utf-8").strip()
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
SCRIPTS_CMD = ["uv", "run", "--with", "pytest", "pytest", "scripts/tests", "-q"]
VALIDATE_CMD = ["python3", "scripts/validate.py"]
STUDIES_CMD = ["uv", "run", "--with", "pytest", "pytest", "docs/studies/scripts/tests", "-q"]
# the derivation behind the Codex model table that plugins/memory/tests/models compares with memory-cli's copy
HOST_ALSO = ("shared/models.toml", "scripts/promptkit/", "scripts/port.py", "scripts/portkit/")
SCRIPTS_PREFIXES = ("scripts/", "shared/", "plugins/agent-skills/", "user-config/")
VALIDATE_PREFIXES = (
    "docs/",
    "README.md",
    "CLAUDE.md",
    "plugins/",
    "ports/",
    "shared/",
    "user-config/",
    "user-agents/",
    ".pre-commit-config.yaml",
)
MODS = ("tool-fold", "plan-progress")
KINDS = ("host", "scripts", "studies", "mods", "validate")


class GitError(RuntimeError):
    """A git query failed; the message is git's own."""


def _kinds(path: str) -> list[str]:
    kinds = []
    if path.startswith("plugins/memory/") or path.startswith(HOST_ALSO):
        kinds.append("host")
    if path.startswith(SCRIPTS_PREFIXES):
        kinds.append("scripts")
    elif path.startswith("docs/studies/scripts/"):
        kinds.append("studies")
    elif any(path.startswith(f"plugins/{mod}/") for mod in MODS):
        kinds.append("mods")
    if path.startswith(VALIDATE_PREFIXES):
        kinds.append("validate")
    return kinds


def _command(path: str, kind: str, slow: bool) -> list[str]:
    if kind == "host":
        return [*HOST_CMD, *([] if slow else ["-m", "not slow"])]
    if kind == "mods":
        return ["claude", "plugin", "test", "/".join(path.split("/")[:2])]
    if kind == "scripts":
        return [*SCRIPTS_CMD, *([] if slow else ["-m", "not slow"])]
    return VALIDATE_CMD if kind == "validate" else STUDIES_CMD


def _normalize(path: str) -> str | None:
    """Repository-relative POSIX path, with a trailing `/` kept for a directory; None outside the repository."""
    if Path(path).is_absolute():
        try:
            path = Path(path).relative_to(ROOT).as_posix()
        except ValueError:
            return None
    rel = posixpath.normpath(path)
    if rel == ".." or rel.startswith("../"):
        return None
    return rel + "/" if path.endswith("/") and rel != "." else rel


def _relative(paths: list[str]) -> list[str]:
    return [rel for rel in map(_normalize, paths) if rel]


def unmapped(paths: list[str]) -> list[str]:
    """Paths that no rule maps to a suite, including those outside the repository."""
    rels = [(path, _normalize(path)) for path in paths]
    return [rel or path for path, rel in rels if not (rel and _kinds(rel))]


def _tagged(paths: list[str], slow: bool) -> list[tuple[str, list[str]]]:
    rels = _relative(paths)
    found = [(kind, _command(path, kind, slow)) for path in rels for kind in _kinds(path)]
    unique: list[tuple[str, list[str]]] = []
    for item in found:
        if item not in unique:
            unique.append(item)
    return unique


def commands(paths: list[str], *, slow: bool = False) -> list[list[str]]:
    """Deduplicated argv lists in first-seen order."""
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


def _note_unmapped(paths: list[str], only: str | None) -> None:
    """Silence is visible only when every kind was asked for."""
    for path in unmapped(paths) if only is None else []:
        print(f"affected_tests: no suite covers {path}", file=sys.stderr)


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
    _note_unmapped(paths, args.only)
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
