"""plugins/agent-skills/hooks/report-cap.py: returns an over-long worker report once, or stays silent."""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
SCRIPT = ROOT / "plugins" / "agent-skills" / "hooks" / "report-cap.py"
CAP = 100
MAX_TURNS = 15
AGENT = "agent-skills:worker"


def words(count: int) -> str:
    return " ".join(["word"] * count)


@pytest.fixture
def plugin(tmp_path: Path) -> Path:
    agents = tmp_path / "plugin" / "agents"
    agents.mkdir(parents=True)
    body = (
        f'---\nmaxTurns: {MAX_TURNS}\n---\n<!-- shared:report-budget cap="{CAP} words, extra" -->\n'
    )
    (agents / "worker.md").write_text(body, encoding="utf-8")
    (agents / "summarizer.md").write_text(body, encoding="utf-8")
    (agents / "unlimited.md").write_text(
        body.replace(f"maxTurns: {MAX_TURNS}\n", ""), encoding="utf-8"
    )
    (agents / "nocap.md").write_text(f"---\nmaxTurns: {MAX_TURNS}\n---\n", encoding="utf-8")
    return tmp_path / "plugin"


def transcript(tmp_path: Path, agent_id: str, turns: int) -> Path:
    """Main transcript path; writes the subagent transcript where path A derives it."""
    main = tmp_path / "session.jsonl"
    folder = tmp_path / "session" / "subagents"
    folder.mkdir(parents=True, exist_ok=True)
    # a real turn writes one assistant entry per content block, all with one message id
    block = '{"type": "assistant", "message": {"id": "msg_%d"}}'
    lines = [block % turn for turn in range(turns) for _ in range(2)] + ['{"type": "user"}']
    (folder / f"agent-{agent_id}.jsonl").write_text("\n".join(lines), encoding="utf-8")
    return main


def event_a(
    text: str, tmp_path: Path, agent_id: str = "a1", turns: int = 3, **extra: Any
) -> dict[str, Any]:
    return {
        "hook_event_name": "PreToolUse",
        "tool_name": "SubagentHandback",
        "tool_input": {"message": text},
        "agent_type": AGENT,
        "agent_id": agent_id,
        "transcript_path": str(transcript(tmp_path, agent_id, turns)),
    } | extra


def event_b(
    text: str, tmp_path: Path, agent_id: str = "b1", turns: int = 3, **extra: Any
) -> dict[str, Any]:
    path = (
        transcript(tmp_path, agent_id, turns).with_suffix("")
        / "subagents"
        / f"agent-{agent_id}.jsonl"
    )
    return {
        "hook_event_name": "SubagentStop",
        "last_assistant_message": text,
        "agent_type": AGENT,
        "agent_id": agent_id,
        "agent_transcript_path": str(path),
    } | extra


def run(tmp_path: Path, plugin: Path, payload: Any, **env: str) -> str:
    """Run the hook with a clean environment; assert it exits 0 and return its standard output."""
    base = {
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
        "CLAUDE_PLUGIN_ROOT": str(plugin),
        "CLAUDE_PLUGIN_DATA": str(tmp_path / "data"),
    }
    stdin = payload if isinstance(payload, str) else json.dumps(payload)
    result = subprocess.run(
        [sys.executable, str(SCRIPT)],
        env=base | env,
        capture_output=True,
        text=True,
        input=stdin,
        check=False,
    )
    assert result.returncode == 0
    return result.stdout


def log_lines(tmp_path: Path) -> list[dict[str, Any]]:
    log = tmp_path / "data" / "report-cap" / "log.jsonl"
    if not log.exists():
        return []
    return [json.loads(line) for line in log.read_text(encoding="utf-8").splitlines()]


def test_path_a_over_cap_denies_with_the_return_text(tmp_path: Path, plugin: Path) -> None:
    out = json.loads(run(tmp_path, plugin, event_a(words(131), tmp_path)))
    assert out["hookSpecificOutput"]["hookEventName"] == "PreToolUse"
    assert out["hookSpecificOutput"]["permissionDecision"] == "deny"
    assert out["hookSpecificOutput"]["permissionDecisionReason"].startswith(
        "Your report has 131 words; your cap is 100. Deliver it again within 100 words:"
    )
    reason = out["hookSpecificOutput"]["permissionDecisionReason"]
    assert "Left out: <what>" in reason and "only for optional detail" in reason
    assert "incomplete" in reason and "identify the gap" in reason


def test_path_b_over_cap_blocks(tmp_path: Path, plugin: Path) -> None:
    out = json.loads(run(tmp_path, plugin, event_b(words(150), tmp_path)))
    assert out["decision"] == "block"
    assert out["reason"].startswith("Your report has 150 words; your cap is 100.")


def test_returns_once_per_agent_id(tmp_path: Path, plugin: Path) -> None:
    payload = event_a(words(150), tmp_path)
    assert run(tmp_path, plugin, payload)
    assert not run(tmp_path, plugin, payload)
    assert [e["action"] for e in log_lines(tmp_path)] == ["returned", "once"]
    # another agent_id is returned independently
    assert run(tmp_path, plugin, event_a(words(150), tmp_path, "a2"))


def test_threshold_is_one_point_three_times_the_cap(tmp_path: Path, plugin: Path) -> None:
    assert not run(tmp_path, plugin, event_a(words(130), tmp_path))
    assert run(tmp_path, plugin, event_a(words(131), tmp_path, "a2"))


def test_table_syntax_does_not_count(tmp_path: Path, plugin: Path) -> None:
    table = "\n".join(
        f"| a{i} | b{i} | --- | - |" for i in range(40)
    )  # 80 words, 200 whitespace tokens
    assert not run(tmp_path, plugin, event_a(table, tmp_path))
    assert log_lines(tmp_path)[0]["words"] == 80


def test_stop_hook_active_is_silent(tmp_path: Path, plugin: Path) -> None:
    assert not run(tmp_path, plugin, event_b(words(150), tmp_path, stop_hook_active=True))


@pytest.mark.parametrize(
    "change",
    [
        {"agent_type": "agent-skills:summarizer"},
        {"agent_type": "memory:recorder"},
        {"agent_type": "agent-skills:nocap"},
        {"agent_type": "agent-skills:missing"},
        {"agent_type": "agent-skills:../worker"},
        {"agent_id": ""},
        {"tool_name": "Bash"},
        {"hook_event_name": "PostToolUse"},
    ],
)
def test_uncovered_cases_are_silent(tmp_path: Path, plugin: Path, change: dict[str, Any]) -> None:
    assert not run(tmp_path, plugin, event_a(words(150), tmp_path) | change)


def test_missing_agent_id_is_silent(tmp_path: Path, plugin: Path) -> None:
    payload = event_a(words(150), tmp_path)
    del payload["agent_id"]
    assert not run(tmp_path, plugin, payload)


@pytest.mark.parametrize("raw", ["not json", "", "[1]", '{"hook_event_name": 3}'])
def test_malformed_input_is_silent(tmp_path: Path, plugin: Path, raw: str) -> None:
    assert not run(tmp_path, plugin, raw)


def test_turn_guard_at_max_turns_minus_two_is_silent(tmp_path: Path, plugin: Path) -> None:
    assert not run(tmp_path, plugin, event_a(words(150), tmp_path, turns=MAX_TURNS - 2))
    assert log_lines(tmp_path)[-1]["action"] == "turns"
    assert run(tmp_path, plugin, event_a(words(150), tmp_path, "a2", turns=MAX_TURNS - 3))


def test_missing_transcript_is_silent_and_keeps_the_marker_free(
    tmp_path: Path, plugin: Path
) -> None:
    payload = event_a(words(150), tmp_path, "a9") | {
        "transcript_path": str(tmp_path / "none.jsonl")
    }
    assert not run(tmp_path, plugin, payload)
    assert log_lines(tmp_path)[-1]["action"] == "turns"
    assert not (tmp_path / "data" / "report-cap" / "once").exists()


def test_option_false_is_silent(tmp_path: Path, plugin: Path) -> None:
    assert not run(
        tmp_path, plugin, event_a(words(150), tmp_path), CLAUDE_PLUGIN_OPTION_REPORT_CAP="false"
    )
    assert not log_lines(tmp_path)


def test_eval_confinement_is_silent_unless_switched_on(tmp_path: Path, plugin: Path) -> None:
    assert not run(tmp_path, plugin, event_a(words(150), tmp_path), CLAUDE_CODE_EVAL_CONFINED="1")
    assert not run(
        tmp_path,
        plugin,
        event_a(words(150), tmp_path),
        CLAUDE_CODE_EVAL_CONFINED="1",
        EVAL_REPORT_CAP_HOOK="off",
    )
    assert run(
        tmp_path,
        plugin,
        event_a(words(150), tmp_path),
        CLAUDE_CODE_EVAL_CONFINED="1",
        EVAL_REPORT_CAP_HOOK="on",
    )


def test_one_log_line_per_call_without_prompt_text(tmp_path: Path, plugin: Path) -> None:
    run(tmp_path, plugin, event_a(words(50), tmp_path))
    run(tmp_path, plugin, event_a(words(150), tmp_path, "a2"))
    first, second = log_lines(tmp_path)
    assert (first["action"], first["words"], first["cap"], first["path"]) == ("under", 50, CAP, "A")
    assert second["action"] == "returned"
    assert second["agent"] == hashlib.sha256(b"a2").hexdigest()[:12]
    assert second["agent_type"] == AGENT
    assert "word word" not in json.dumps(second)


def test_default_root_is_the_scripts_parent(tmp_path: Path) -> None:
    # the real researcher agent carries a cap; a report under it logs "under" with that cap
    env = {
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
        "CLAUDE_PLUGIN_DATA": str(tmp_path / "data"),
    }
    payload = event_a("short", tmp_path) | {"agent_type": "agent-skills:researcher"}
    result = subprocess.run(
        [sys.executable, str(SCRIPT)],
        env=env,
        capture_output=True,
        text=True,
        input=json.dumps(payload),
        check=False,
    )
    assert result.returncode == 0
    assert log_lines(tmp_path)[0]["cap"] > 0


def test_empty_report_is_silent_and_unlogged(tmp_path: Path, plugin: Path) -> None:
    # in auto mode SubagentStop carries no report text: the report went through SubagentHandback
    assert not run(tmp_path, plugin, event_b("  ", tmp_path))
    assert not log_lines(tmp_path)


def test_a_return_deletes_markers_older_than_a_day(tmp_path: Path, plugin: Path) -> None:
    folder = tmp_path / "data" / "report-cap" / "once"
    folder.mkdir(parents=True)
    old, fresh = folder / "old", folder / "fresh"
    old.touch()
    fresh.touch()
    stale = time.time() - 2 * 86400
    os.utime(old, (stale, stale))
    assert run(tmp_path, plugin, event_a(words(150), tmp_path))
    assert not old.exists()
    assert fresh.exists()


def test_agent_without_max_turns_is_returned(tmp_path: Path, plugin: Path) -> None:
    # pre-mortem has a cap and no maxTurns: no turn limit, so no turn guard
    payload = event_a(words(150), tmp_path, turns=40, agent_type="agent-skills:unlimited")
    assert run(tmp_path, plugin, payload)


@pytest.mark.parametrize("factory", [event_a, event_b])
@pytest.mark.parametrize(
    "text,blocked",
    [
        ("## Answer\n" + words(325), True),
        ("## Answer\n" + words(323), False),
        ("file.txt (3 lines)\n" + words(322), False),
        (words(261), True),
        ("file.txt:1-1\n~~~~\n" + words(400) + "\n~~~~", False),
        ("## Literal tail\n~~~~\n" + words(400) + "\n~~~~", False),
        ("~~~~\n" + words(400) + "\n~~~~", True),
        ("file.txt:1-151\n~~~~\n" + "x\n" * 151 + "~~~~", True),
        ("## Literal tail\n~~~~\n" + "x\n" * 41 + "~~~~", True),
        ("file.txt (61 lines)\n" + "x\n" * 60, True),
    ],
)
def test_operator_limits(tmp_path, plugin, factory, text, blocked):
    (plugin / "agents/operator.md").write_text(
        '<!-- shared:report-budget cap="200 words" -->', encoding="utf-8"
    )
    payload = factory(text, tmp_path, agent_type="agent-skills:operator")
    assert bool(run(tmp_path, plugin, payload)) is blocked
