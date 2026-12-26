#!/usr/bin/env python3
"""Opt-in Codex SubagentStop filter; errors leave the report untouched."""

import contextlib
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NAME = re.compile(r"[a-z0-9][a-z0-9-]*\Z")
CAP = re.compile(r'shared:report-budget cap="(\d+) words')
WORD = re.compile(r"\w")
OUTLINE_LINES = 60
EXTRACT_LINES = 150
TAIL_LINES = 40
EXEMPT = {"summarizer", "check-runner"}


def operator_measure(text: str) -> tuple[int, int, bool]:  # ruff: ignore[complex-structure, too-many-locals]
    """Count operator prose and validate the bounded, explicitly labelled verbatim blocks."""
    lines = text.splitlines()
    first = lines[0].strip() if lines else ""
    outline = bool(re.fullmatch(r".+ \(\d+ lines\)", first))
    cap = 250 if first == "## Answer" or outline else 200
    invalid = outline and len(lines) > OUTLINE_LINES
    counted = []
    extract_lines = tail_lines = 0
    i = 0
    while i < len(lines):
        line = lines[i]
        if line.strip() == "~~~~" and i > 0:
            label = lines[i - 1].strip()
            extract = re.fullmatch(r".+:(\d+)-(\d+)", label)
            tail = label == "## Literal tail"
            end = i + 1
            while end < len(lines) and lines[end].strip() != "~~~~":
                end += 1
            if (extract or tail) and end < len(lines):
                size = end - i - 1
                if extract:
                    extract_lines += size
                else:
                    tail_lines += size
                invalid |= extract_lines > EXTRACT_LINES or tail_lines > TAIL_LINES
                if extract:
                    start, stop = map(int, extract.groups())
                    invalid |= start < 1 or stop < start or stop - start + 1 != size
                i = end + 1
                continue
        counted.append(line)
        i += 1
    return cap, sum(bool(WORD.search(token)) for token in "\n".join(counted).split()), invalid


def valid_event(data):
    if not isinstance(data, dict):
        return False
    agent_id = data.get("agent_id")
    name = data.get("agent_type")
    text = data.get("last_assistant_message")
    return (
        data.get("hook_event_name") == "SubagentStop"
        and data.get("stop_hook_active") is False
        and isinstance(agent_id, str)
        and bool(agent_id.strip())
        and isinstance(name, str)
        and bool(NAME.fullmatch(name))
        and name not in EXEMPT
        and isinstance(text, str)
        and bool(text.strip())
    )


def role_cap(name):
    trusted = ROOT / "ports" / "codex" / "agent-skills" / "agents" / f"{name}.toml"
    codex_home = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex")
    installed = codex_home / "agents" / f"{name}.toml"
    try:
        if trusted.read_bytes() != installed.read_bytes():
            return None
        source = (ROOT / "plugins" / "agent-skills" / "agents" / f"{name}.md").read_text(
            encoding="utf-8"
        )
    except (OSError, UnicodeError):
        return None
    match = CAP.search(source)
    if not match:
        return None
    return int(match.group(1))


def decide(data):
    if not valid_event(data):
        return {}
    cap = role_cap(data["agent_type"])
    text = data["last_assistant_message"]
    words = sum(bool(WORD.search(token)) for token in text.split())
    invalid = False
    if cap and data["agent_type"] == "operator":
        cap, words, invalid = operator_measure(text)
    if not cap or cap <= 0 or (not invalid and words * 10 <= cap * 13):
        return {}
    return {
        "decision": "block",
        "reason": (
            f"Rewrite your report once within {cap} words. Preserve mandatory evidence, "
            "including exact paths, numbers, quotes and role exceptions; cut narrative and restated brief. "
            "Do not perform new actions. Flag the report incomplete if required content cannot fit. "
            "Use `Left out: <what>` only for omitted optional content."
            + (
                " Obey operator limits: outline 60 lines, extract 150 lines, literal tail 40 lines."
                if data["agent_type"] == "operator"
                else ""
            )
        ),
    }


def main():
    try:
        result = decide(json.load(sys.stdin))
    except (OSError, ValueError, RecursionError, ArithmeticError, TypeError, UnicodeError):
        result = {}
    with contextlib.suppress(OSError):
        sys.stdout.write(json.dumps(result))


if __name__ == "__main__":
    main()
