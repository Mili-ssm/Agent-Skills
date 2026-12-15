"""Offline contract for the opt-in Codex report cap."""

import importlib.util
import io
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts" / "codex_report_cap.py"
spec = importlib.util.spec_from_file_location("codex_report_cap", SCRIPT)
assert spec is not None and spec.loader is not None
hook = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hook)


@pytest.fixture
def setup(tmp_path, monkeypatch):
    root = tmp_path / "repo"
    codex = tmp_path / "codex"
    for path in (
        root / "ports/codex/agent-skills/agents",
        root / "plugins/agent-skills/agents",
        codex / "agents",
    ):
        path.mkdir(parents=True)
    for role in ("worker", "summarizer", "check-runner", "operator"):
        (root / f"ports/codex/agent-skills/agents/{role}.toml").write_bytes(b"trusted")
        (codex / f"agents/{role}.toml").write_bytes(b"trusted")
        (root / f"plugins/agent-skills/agents/{role}.md").write_text(
            '<!-- shared:report-budget cap="100 words" -->'
        )
    monkeypatch.setattr(hook, "ROOT", root)
    monkeypatch.setenv("CODEX_HOME", str(codex))
    return root, codex


def event(**changes):
    return {
        "hook_event_name": "SubagentStop",
        "stop_hook_active": False,
        "agent_id": "id",
        "agent_type": "worker",
        "last_assistant_message": " ".join(["word"] * 131),
    } | changes


def test_boundary_and_reason(setup):
    assert hook.decide(event(last_assistant_message=" ".join(["word"] * 130) + " | ---")) == {}
    result = hook.decide(event())
    assert result["decision"] == "block"
    assert "100" in result["reason"]
    assert "word word" not in result["reason"]
    assert "evidence" in result["reason"].lower()
    assert "role exceptions" in result["reason"]
    assert "incomplete" in result["reason"]
    assert "optional" in result["reason"]


@pytest.mark.parametrize(
    "changes",
    [
        {"hook_event_name": "Stop"},
        {"stop_hook_active": True},
        {"stop_hook_active": None},
        {"agent_id": ""},
        {"agent_id": "  "},
        {"agent_id": 4},
        {"agent_type": "../worker"},
        {"agent_type": "unknown"},
        {"agent_type": "agent-skills:worker"},
        {"agent_type": "summarizer"},
        {"agent_type": "check-runner"},
        {"last_assistant_message": None},
    ],
)
def test_invalid_or_exempt(setup, changes):
    assert hook.decide(event(**changes)) == {}


def test_missing_or_mismatched_files(setup):
    root, codex = setup
    installed = codex / "agents/worker.toml"
    installed.write_bytes(b"other")
    assert hook.decide(event()) == {}
    installed.unlink()
    assert hook.decide(event()) == {}
    installed.write_bytes(b"trusted")
    (root / "plugins/agent-skills/agents/worker.md").write_text("no marker")
    assert hook.decide(event()) == {}


def test_main_fails_open_on_exception(setup, monkeypatch):
    monkeypatch.setattr(hook, "decide", lambda _: 1 / 0)
    monkeypatch.setattr(sys, "stdin", io.StringIO(json.dumps(event())))
    output = io.StringIO()
    monkeypatch.setattr(sys, "stdout", output)
    hook.main()
    assert json.loads(output.getvalue()) == {}


def test_entry_point_malformed_and_real_wiring(tmp_path):
    env = os.environ | {"CODEX_HOME": str(tmp_path)}
    for payload in ("{", "[]", json.dumps(event())):
        result = subprocess.run(
            [sys.executable, str(SCRIPT)],
            input=payload,
            text=True,
            capture_output=True,
            env=env,
            check=False,
        )
        assert result.returncode == 0
        assert json.loads(result.stdout) == {}
        assert not result.stderr


def test_entry_point_blocks_with_installed_matching_role(tmp_path):
    agents = tmp_path / "agents"
    agents.mkdir()
    trusted = ROOT / "ports/codex/agent-skills/agents/implementer.toml"
    (agents / "implementer.toml").write_bytes(trusted.read_bytes())
    payload = event(agent_type="implementer", last_assistant_message=" ".join(["word"] * 1000))
    result = subprocess.run(
        [sys.executable, str(SCRIPT)],
        input=json.dumps(payload),
        text=True,
        capture_output=True,
        env=os.environ | {"CODEX_HOME": str(tmp_path)},
        check=False,
    )
    assert result.returncode == 0
    assert json.loads(result.stdout)["decision"] == "block"
    assert not result.stderr


@pytest.mark.parametrize(
    "text,blocked",
    [
        ("## Answer\n" + "word " * 324, False),
        ("## Answer\n" + "word " * 325, True),
        ("file.txt (3 lines)\n" + "word " * 322, False),
        ("word " * 261, True),
        ("file.txt:1-1\n~~~~\n" + "word " * 400 + "\n~~~~", False),
        ("## Literal tail\n~~~~\n" + "word " * 400 + "\n~~~~", False),
        ("~~~~\n" + "word " * 400 + "\n~~~~", True),
        ("file.txt:1-151\n~~~~\n" + "x\n" * 151 + "~~~~", True),
        ("## Literal tail\n~~~~\n" + "x\n" * 41 + "~~~~", True),
        ("file.txt (61 lines)\n" + "x\n" * 60, True),
    ],
)
def test_operator_limits(setup, text, blocked):
    root, _ = setup
    (root / "plugins/agent-skills/agents/operator.md").write_text(
        '<!-- shared:report-budget cap="200 words" -->'
    )
    assert bool(hook.decide(event(agent_type="operator", last_assistant_message=text))) is blocked
