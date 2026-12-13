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
EXEMPT = {"summarizer", "check-runner"}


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
    if (
        not cap
        or cap <= 0
        or sum(bool(WORD.search(token)) for token in text.split()) * 10 <= cap * 13
    ):
        return {}
    return {
        "decision": "block",
        "reason": (
            f"Rewrite your report once within {cap} words. Preserve mandatory evidence, "
            "including exact paths, numbers, quotes and role exceptions; cut narrative and restated brief. "
            "Do not perform new actions. Flag the report incomplete if required content cannot fit. "
            "Use `Left out: <what>` only for omitted optional content."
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
