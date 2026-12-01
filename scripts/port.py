#!/usr/bin/env python3
"""Generate the GitHub Copilot CLI and OpenAI Codex ports of the agent-skills plugin (ADR 0015, docs/ports.md).

  python3 scripts/port.py            write ports/, both catalogs and both policy variants
  python3 scripts/port.py --check    prove the copies are current and equivalent to the Claude sources
  python3 scripts/port.py --report   print what each artifact type maps to and what does not map

The Claude sources (plugins/, .claude-plugin/, user-config/offload-policy.md) are only read, except one output:
plugins/agent-skills/hooks/offload-policy.md, the copy the session start hook prints (an installed hook reads
only files under its plugin root). Claude Code behaves as before otherwise. No CLAUDE.md or AGENTS.md is generated (Claude Code would load it).

Standard library only (Python 3.11+, tomllib). Exit code 0 = ok, 1 = errors (printed one per line).
"""

from __future__ import annotations

import argparse
import sys
from typing import TYPE_CHECKING

from portkit import core
from portkit.core import PortError
from portkit.generate import generate, load_sources, sync
from portkit.targets import TARGETS
from portkit.verify import check
from validate import is_true

if TYPE_CHECKING:
    from portkit.core import Blob, Sources


def report(src: Sources) -> str:
    """A Markdown table: per artifact type, what each port does and what is not mapped."""
    n_agents, n_skills, n_commands = len(src.agents), len(src.skills), len(src.commands)
    preload = sum(1 for d in src.agents.values() if d.fm.get("skills"))
    turns = sum(1 for d in src.agents.values() if d.fm.get("maxTurns"))
    omit = sum(1 for d in src.agents.values() if is_true(d.fm.get("omitClaudeMd")))
    rows = [
        (
            f"Skills ({n_skills})",
            "`references/` and `scripts/` are copied byte-identical, so their Claude path mentions stay",
        ),
        (
            f"Commands ({n_commands})",
            "No argument substitution in either tool; no command files (Codex skips `$ARGUMENTS`); `Explore` becomes the tool's built-in explorer; the Claude-only line on Explore's Haiku override is dropped",
        ),
        (
            f"Agents ({n_agents}): identity",
            "Codex plugins cannot carry agents: copy `agents/*.toml` to `~/.codex/agents/`",
        ),
        ("Agents: tools", "Codex: no per-role tool allowlist; limits are rules, not enforcement"),
        (f"Agents: `skills:` ({preload})", "Neither tool preloads skills"),
        (f"Agents: `maxTurns` ({turns})", "Not enforced by either tool"),
        (f"Agents: `omitClaudeMd` ({omit})", "Codex: no knob for it"),
        (
            "Offload policy",
            "The built-in explorers keep their own model (the Haiku override is Claude-only)",
        ),
        ("Routing table, recommended prompt", "Superpowers skill names are the same in every tool"),
        ("Manifest, catalog", "Only agent-skills is listed"),
        ("Mods, evals", "Not ported (Claude-only)"),
    ]
    columns = [t.report_cells(src) for t in TARGETS]
    for t, cells in zip(TARGETS, columns, strict=True):
        if len(cells) != len(rows):
            raise PortError(
                f"{t.key}: report_cells returned {len(cells)} cells for {len(rows)} rows"
            )
    header = ["Artifact", *(t.column for t in TARGETS), "Not mapped"]
    lines = [f"| {' | '.join(header)} |", "|---" * len(header) + "|"]
    for i, (label, not_mapped) in enumerate(rows):
        lines.append(f"| {' | '.join((label, *(c[i] for c in columns), not_mapped))} |")
    return "\n".join(lines)


def _parser() -> argparse.ArgumentParser:
    """The command line: write by default, or `--check`, or `--report`."""
    parser = argparse.ArgumentParser(description="Generate and verify the Copilot and Codex ports.")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--check",
        action="store_true",
        help="verify that the ports are current and equivalent",
    )
    mode.add_argument(
        "--report",
        action="store_true",
        help="print what maps to what and what does not",
    )
    return parser


def _fail(errors: list[str]) -> int:
    """Print every error, one per line, and return the failing exit code."""
    for error in errors:
        print(error)
    return 1


def main(argv: list[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    src, errors = load_sources()
    files: dict[str, Blob] = {}
    if not errors:
        files, errors = generate(src)
    if errors:
        return _fail(errors)
    if args.report:
        print(report(src))
        return 0
    if args.check:
        errors = check(src, files)
        if errors:
            return _fail(errors)
        print(
            f"OK: {len(src.agents)} agents, {len(src.skills)} skills, {len(src.commands)} commands "
            f"ported to {' and '.join(t.key for t in TARGETS)} ({len(files)} files current and equivalent)"
        )
        return 0
    written, removed = sync(files, core.ROOT)
    print(f"Wrote {written} of {len(files)} files, removed {removed} stale")
    return 0


if __name__ == "__main__":
    sys.exit(main())
