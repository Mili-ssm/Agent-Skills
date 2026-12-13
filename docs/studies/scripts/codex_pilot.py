"""Summarize explicitly selected Codex rollout JSONL files without writing data.

Usage: python codex_pilot.py --cohort LABEL path/to/rollout.jsonl [...]

Cohort, role and model labels appear verbatim. Use non-sensitive labels only.
No messages or session IDs are emitted. Metrics cover the selected files only;
unknown fields remain missing and do not imply zero usage. Percentiles use the
nearest-rank method. Completion and duration refer to the last observed task
in each selected session. Spawn requests, legacy spawn-begin events and
selected child sessions are separate observations, not counts to add together.
Mixed-model session totals are grouped under "mixed", not attributed to one model.
"""

import argparse
import json
import math
import statistics
from datetime import datetime
from pathlib import Path


def duration(start, end):
    try:
        value = (datetime.fromisoformat(end) - datetime.fromisoformat(start)).total_seconds()
        return value if value >= 0 else None
    except (ValueError, TypeError, AttributeError):
        return None


def summary(values):
    if not values:
        return {"count": 0, "median": None, "p95": None}
    values = sorted(values)
    return {
        "count": len(values),
        "median": statistics.median(values),
        "p95": values[math.ceil(0.95 * len(values)) - 1],
    }


def read_session(path):  # ruff: ignore[complex-structure, too-many-branches]
    session = {
        "id": None,
        "role": "unknown",
        "model": "unknown",
        "starts": 0,
        "spawn_requests": 0,
        "is_child": False,
        "models": set(),
        "complete": False,
        "input": None,
        "cached": None,
        "chars": 0,
        "outputs": 0,
        "words": None,
        "duration": None,
    }
    started = None
    with path.open(encoding="utf-8") as source:  # ruff: ignore[too-many-nested-blocks]
        for line in source:
            record = json.loads(line)
            payload = record.get("payload") or {}
            kind = record.get("type")
            if kind == "session_meta":
                session["id"] = payload.get("id")
                origin = payload.get("source")
                if isinstance(origin, dict):
                    spawn = origin.get("subagent", {}).get("thread_spawn")
                    session["is_child"] = isinstance(spawn, dict)
                    role = spawn.get("agent_role") if isinstance(spawn, dict) else None
                    if isinstance(role, str):
                        session["role"] = role
                elif origin in ("cli", "exec"):  # ruff: ignore[literal-membership]
                    session["role"] = "main"
            elif kind == "turn_context" and isinstance(payload.get("model"), str):
                session["models"].add(payload["model"])
                session["model"] = payload["model"] if len(session["models"]) == 1 else "mixed"
            elif (
                kind == "response_item"
                and payload.get("type") == "function_call"
                and payload.get("name") == "spawn_agent"
            ):
                session["spawn_requests"] += 1
            elif kind == "response_item" and payload.get("type") in {
                "function_call_output",
                "custom_tool_call_output",
            }:
                output = payload.get("output")
                if isinstance(output, str):
                    session["chars"] += len(output)
                    session["outputs"] += 1
            elif kind == "event_msg":
                event = payload.get("type")
                if event == "collab_agent_spawn_begin":
                    session["starts"] += 1
                elif event == "task_started":
                    started = record.get("timestamp")
                    session["complete"] = False
                    session["words"] = session["duration"] = None
                elif event == "task_complete":
                    session["complete"] = True
                    message = payload.get("last_agent_message")
                    session["words"] = len(message.split()) if isinstance(message, str) else None
                    session["duration"] = duration(started, record.get("timestamp"))
                elif event == "token_count":
                    info = payload.get("info") or {}
                    usage = info.get("total_token_usage")
                    if isinstance(usage, dict):
                        for source_key, key in (
                            ("input_tokens", "input"),
                            ("cached_input_tokens", "cached"),
                        ):
                            value = usage.get(source_key)
                            session[key] = (
                                value
                                if isinstance(value, int)
                                and not isinstance(value, bool)
                                and value >= 0
                                else None
                            )
    return session


def aggregate(paths, cohort):
    groups = {}
    seen = set()
    for path in paths:
        session = read_session(path)
        # A session without an ID cannot be safely deduplicated across copies.
        if not isinstance(session["id"], str) or not session["id"]:
            raise ValueError("session metadata ID missing")
        if session["id"] in seen:
            continue
        seen.add(session["id"])
        key = (session["role"], session["model"])
        groups.setdefault(key, []).append(session)
    results = []
    for (role, model), sessions in sorted(groups.items()):
        group = {
            "role": role,
            "model": model,
            "sessions": len(sessions),
            "child_starts": sum(s["starts"] for s in sessions),
            "spawn_requests": sum(s["spawn_requests"] for s in sessions),
            "selected_child_sessions": sum(s["is_child"] for s in sessions),
            "missing_completions": sum(not s["complete"] for s in sessions),
            "function_output_chars": sum(s["chars"] for s in sessions),
            "function_outputs": sum(s["outputs"] for s in sessions),
        }
        for key, name in (("input", "input_tokens"), ("cached", "cached_input_tokens")):
            values = [s[key] for s in sessions if s[key] is not None]
            group[name] = sum(values) if values else None
            group[name + "_missing_sessions"] = len(sessions) - len(values)
        group["final_words"] = summary([s["words"] for s in sessions if s["words"] is not None])
        group["duration_seconds"] = summary([
            s["duration"] for s in sessions if s["duration"] is not None
        ])
        results.append(group)
    return {"cohort": cohort, "groups": results}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cohort", required=True, help="non-sensitive label for this run")
    parser.add_argument("paths", nargs="+", type=Path, help="explicit rollout JSONL files")
    args = parser.parse_args()
    if not args.cohort.strip():
        parser.error("cohort must not be empty")
    try:
        report = aggregate(args.paths, args.cohort)
    except (OSError, ValueError, TypeError, AttributeError):
        parser.exit(1, "Cannot read or parse a selected rollout, or session ID is missing.\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
