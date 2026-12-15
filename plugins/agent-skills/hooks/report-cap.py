#!/usr/bin/env python3
"""PreToolUse (SubagentHandback) and SubagentStop hook: return an over-long worker report once.

A report longer than 1.3 x the agent's word cap (read from its own agent file) makes the worker deliver
it again within the cap. Once per agent_id; skipped near the worker's turn limit. Always exit 0, silent
on any error: a lost report costs more than a long one. Design: docs/superpowers/plans/2026-12-04-report-cap-hook.md.
"""

from __future__ import annotations

import contextlib
import hashlib
import json
import os
import re
import sys
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

PREFIX = "agent-skills:"
EXEMPT = {"summarizer"}  # its extract mode copies text verbatim
FACTOR = 1.3
NAME = re.compile(r"[a-z0-9][a-z0-9-]*")
CAP = re.compile(r'shared:report-budget cap="(\d+) words')
MAX_TURNS = re.compile(r"^maxTurns:\s*(\d+)\s*$", re.MULTILINE)
WORD = re.compile(r"\w")
OUTLINE_LINES = 60
EXTRACT_LINES = 150
TAIL_LINES = 40


def count_words(text: str) -> int:
    """Whitespace tokens holding a word character: table pipes, rules and bullets do not count."""
    return sum(1 for token in text.split() if WORD.search(token))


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


def data_dir() -> Path:
    base = os.environ.get("CLAUDE_PLUGIN_DATA") or tempfile.gettempdir()
    return Path(base) / "report-cap"


@dataclass(frozen=True)
class Report:
    path: str  # "A" (PreToolUse on SubagentHandback) or "B" (SubagentStop)
    agent_type: str
    agent_id: str
    words: int
    data: dict[str, Any]

    @property
    def name(self) -> str:
        return self.agent_type.removeprefix(PREFIX)

    def log(self, cap: int, action: str) -> None:
        try:
            folder = data_dir()
            folder.mkdir(parents=True, exist_ok=True)
            entry = {
                "time": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
                "path": self.path,
                "agent_type": self.agent_type,
                "agent": hashlib.sha256(self.agent_id.encode()).hexdigest()[:12],
                "words": self.words,
                "cap": cap,
                "action": action,
            }
            with (folder / "log.jsonl").open("a", encoding="utf-8") as handle:
                handle.write(json.dumps(entry) + "\n")
        except OSError:
            pass


MARKER_DAYS = 1  # older markers are deleted, so the folder stays small


def prune(folder: Path) -> None:
    cutoff = time.time() - MARKER_DAYS * 86400
    for marker in folder.iterdir():
        with contextlib.suppress(OSError):
            if marker.stat().st_mtime < cutoff:
                marker.unlink()


def claim(agent_id: str) -> bool:
    """True only for the call that creates the marker of this agent_id."""
    folder = data_dir() / "once"
    folder.mkdir(parents=True, exist_ok=True)
    marker = folder / hashlib.sha256(agent_id.encode()).hexdigest()[:32]
    try:
        os.close(os.open(marker, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
    except FileExistsError:
        return False
    prune(folder)
    return True


def turns_used(transcript: Path) -> int | None:
    """Distinct assistant message ids: one per model turn (a turn writes one entry per content block)."""
    try:
        lines = transcript.read_text(encoding="utf-8").splitlines()
    except OSError:
        return None
    ids: set[str] = set()
    for line in lines:
        try:
            entry = json.loads(line)
        except ValueError:
            continue
        if not isinstance(entry, dict) or entry.get("type") != "assistant":  # pyright: ignore[reportUnknownMemberType]
            continue
        message = entry.get("message")  # pyright: ignore[reportUnknownMemberType, reportUnknownVariableType]
        message_id = message.get("id") if isinstance(message, dict) else None  # pyright: ignore[reportUnknownMemberType, reportUnknownVariableType]
        ids.add(message_id if isinstance(message_id, str) else f"line-{len(ids)}")
    return len(ids)


def subagent_transcript(report: Report) -> Path | None:
    if report.path == "B":
        given = report.data.get("agent_transcript_path")
        return Path(given) if isinstance(given, str) and given else None
    main = report.data.get("transcript_path")
    if not isinstance(main, str) or not main:
        return None
    return Path(main.removesuffix(".jsonl")) / "subagents" / f"agent-{report.agent_id}.jsonl"


def parse(data: dict[str, Any]) -> Report | None:
    """The report of a covered event, or None for any other event, tool or agent."""
    event = data.get("hook_event_name")
    if event == "PreToolUse" and data.get("tool_name") == "SubagentHandback":
        tool_input = data.get("tool_input")
        text = tool_input.get("message") if isinstance(tool_input, dict) else None  # pyright: ignore[reportUnknownMemberType]
        path = "A"
    elif event == "SubagentStop" and not data.get("stop_hook_active"):
        text = data.get("last_assistant_message")
        path = "B"
    else:
        return None
    agent_type = data.get("agent_type")
    if not isinstance(text, str) or not text.strip() or not isinstance(agent_type, str):
        return None
    if not agent_type.startswith(PREFIX):
        return None
    agent_id = data.get("agent_id")
    return Report(
        path, agent_type, agent_id if isinstance(agent_id, str) else "", count_words(text), data
    )


def read_agent(name: str) -> tuple[int, int | None] | None:
    """(word cap, maxTurns) from the agent's own file; None when it has no cap."""
    root = os.environ.get("CLAUDE_PLUGIN_ROOT") or str(Path(__file__).resolve().parent.parent)
    source = (Path(root) / "agents" / f"{name}.md").read_text(encoding="utf-8")
    cap = CAP.search(source)
    if not cap:
        return None
    turns = MAX_TURNS.search(source)
    return int(cap.group(1)), int(turns.group(1)) if turns else None


def near_turn_limit(report: Report, max_turns: int | None) -> bool:
    """An agent without maxTurns has no turn limit; otherwise an unreadable transcript counts as near."""
    if max_turns is None:
        return False
    transcript = subagent_transcript(report)
    used = turns_used(transcript) if transcript else None
    return used is None or used >= max_turns - 2


def judge(report: Report) -> tuple[int, str]:  # ruff: ignore[complex-structure]
    """(cap, action) for one report; the action is one of the log's words."""
    if not report.agent_id or not NAME.fullmatch(report.name):
        return 0, "error"
    if report.name in EXEMPT:
        return 0, "exempt"
    agent = read_agent(report.name)
    if agent is None:
        return 0, "exempt"
    cap, max_turns = agent
    words, invalid = report.words, False
    if report.name == "operator":
        text = (
            report.data["tool_input"]["message"]
            if report.path == "A"
            else report.data["last_assistant_message"]
        )
        cap, words, invalid = operator_measure(text)
    if not invalid and words <= FACTOR * cap:
        return cap, "under"
    if near_turn_limit(report, max_turns):
        return cap, "turns"
    return cap, "returned" if claim(report.agent_id) else "once"


def answer(report: Report, cap: int) -> dict[str, Any]:
    reason = (
        f"Your report has {report.words} words; your cap is {cap}. Deliver it again within {cap} words: "
        "keep required sections, evidence, qualifications, risks and pending work. "
        "Keep paths, numbers and quotes exact. Cut repetition and narrative. "
        "If required content cannot fit, flag the report incomplete and identify the gap. "
        "Use `Left out: <what>` only for optional detail or an explicit role exception."
    )
    if report.name == "operator":
        reason += (
            " Obey operator limits: outline 60 lines, extract 150 lines, literal tail 40 lines."
        )
    if report.path == "B":
        return {"decision": "block", "reason": reason}
    return {
        "hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": reason,
        }
    }


def decide(data: dict[str, Any]) -> dict[str, Any] | None:
    report = parse(data)
    if report is None:
        return None
    cap, action = judge(report)
    report.log(cap, action)
    return answer(report, cap) if action == "returned" else None


def main() -> None:
    if os.environ.get("CLAUDE_PLUGIN_OPTION_REPORT_CAP") == "false":
        return
    if "CLAUDE_CODE_EVAL_CONFINED" in os.environ and os.environ.get("EVAL_REPORT_CAP_HOOK") != "on":
        return
    try:
        data = json.loads(sys.stdin.read())
        if not isinstance(data, dict):
            return
        output = decide(data)  # pyright: ignore[reportUnknownArgumentType]
    except Exception:  # ruff: ignore[blind-except] - fail open, never disturb the worker
        Report("?", "", "", 0, {}).log(0, "error")
        return
    if output:
        sys.stdout.write(json.dumps(output))


if __name__ == "__main__":
    with contextlib.suppress(Exception):
        main()
    sys.exit(0)
