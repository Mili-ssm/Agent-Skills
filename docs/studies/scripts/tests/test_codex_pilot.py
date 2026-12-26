import json
import subprocess
import sys
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "codex_pilot.py"


def test_aggregates_selected_sessions_without_disclosing_content(tmp_path):
    path = tmp_path / "private-name.jsonl"
    records = [
        {
            "type": "session_meta",
            "payload": {
                "id": "secret-id",
                "source": {"subagent": {"thread_spawn": {"agent_role": "worker"}}},
            },
        },
        {"type": "turn_context", "payload": {"model": "model-a"}},
        {
            "timestamp": "2026-01-01T00:00:00Z",
            "type": "event_msg",
            "payload": {"type": "task_started"},
        },
        {"type": "event_msg", "payload": {"type": "collab_agent_spawn_begin"}},
        {
            "type": "response_item",
            "payload": {"type": "function_call_output", "output": "private output"},
        },
        {
            "type": "event_msg",
            "payload": {
                "type": "token_count",
                "info": {"total_token_usage": {"input_tokens": 10, "cached_input_tokens": 3}},
            },
        },
        {
            "type": "event_msg",
            "payload": {
                "type": "token_count",
                "info": {"total_token_usage": {"input_tokens": 20, "cached_input_tokens": 7}},
            },
        },
        {
            "timestamp": "2026-01-01T00:00:10Z",
            "type": "event_msg",
            "payload": {"type": "task_complete", "last_agent_message": "private final words"},
        },
    ]
    path.write_text("\n".join(json.dumps(record) for record in records))
    result = subprocess.run(
        [sys.executable, str(SCRIPT), "--cohort", "test", str(path), str(path)],
        capture_output=True,
        text=True,
        check=True,
    )
    report = json.loads(result.stdout)
    group = report["groups"][0]
    assert group["sessions"] == 1
    assert group["child_starts"] == 1 and group["missing_completions"] == 0
    assert group["input_tokens"] == 20 and group["cached_input_tokens"] == 7
    assert group["function_output_chars"] == 14
    assert group["final_words"]["median"] == 3
    assert group["duration_seconds"]["p95"] == 10
    assert all(
        secret not in result.stdout
        for secret in ("secret-id", "private output", "private final", "private-name")
    )


def test_missing_fields_are_explicit_and_cohort_required(tmp_path):
    path = tmp_path / "empty.jsonl"
    path.write_text(json.dumps({"type": "session_meta", "payload": {"id": "one"}}))
    result = subprocess.run(
        [sys.executable, str(SCRIPT), "--cohort", "test", str(path)],
        capture_output=True,
        text=True,
        check=True,
    )
    group = json.loads(result.stdout)["groups"][0]
    assert group["role"] == group["model"] == "unknown"
    assert group["input_tokens"] is None and group["duration_seconds"]["median"] is None
    assert group["missing_completions"] == 1
    missing_cohort = subprocess.run(
        [sys.executable, str(SCRIPT), str(path)], capture_output=True, text=True, check=False
    )
    assert missing_cohort.returncode != 0


def test_spawn_requests_child_sessions_custom_outputs_and_mixed_models(tmp_path):
    parent = tmp_path / "parent.jsonl"
    child = tmp_path / "child.jsonl"
    parent_records = [
        {"type": "session_meta", "payload": {"id": "parent", "source": "exec"}},
        {"type": "turn_context", "payload": {"model": "model-a"}},
        {"type": "response_item", "payload": {"type": "function_call", "name": "spawn_agent"}},
        {"type": "event_msg", "payload": {"type": "collab_agent_spawn_begin"}},
        {"type": "response_item", "payload": {"type": "custom_tool_call_output", "output": "abcd"}},
        {"type": "turn_context", "payload": {"model": "model-b"}},
        {
            "type": "event_msg",
            "payload": {
                "type": "token_count",
                "info": {"total_token_usage": {"input_tokens": 9, "cached_input_tokens": 2}},
            },
        },
    ]
    child_records = [
        {
            "type": "session_meta",
            "payload": {
                "id": "child",
                "source": {"subagent": {"thread_spawn": {"agent_role": "worker"}}},
            },
        },
        {"type": "turn_context", "payload": {"model": "model-b"}},
    ]
    for path, records in ((parent, parent_records), (child, child_records)):
        path.write_text("\n".join(json.dumps(record) for record in records))
    result = subprocess.run(
        [sys.executable, str(SCRIPT), "--cohort", "test", str(parent), str(child)],
        capture_output=True,
        text=True,
        check=True,
    )
    groups = json.loads(result.stdout)["groups"]
    main = next(group for group in groups if group["role"] == "main")
    worker = next(group for group in groups if group["role"] == "worker")
    assert main["model"] == "mixed"
    assert main["input_tokens"] == 9
    assert main["spawn_requests"] == 1 and main["child_starts"] == 1
    assert main["selected_child_sessions"] == 0
    assert main["function_output_chars"] == 4
    assert worker["selected_child_sessions"] == 1
