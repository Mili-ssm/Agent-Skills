"""The plugin's `subagent-start.sh` hook, and the launchers the agents and skills name (ADR 0036, 0043).

The `mem install-command` behaviors live in the memory-cli repository's tests."""

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest
from memory_cli.commands import (
    install,  # internals of the published package: the launcher names it removes
)
from support.paths import PLUGIN

HOOKS = PLUGIN / "hooks"


def test_every_mem_command_the_agents_and_skills_name_gets_a_launcher():
    root = PLUGIN
    text = "".join(
        p.read_text(encoding="utf-8")
        for p in [*(root / "agents").glob("*.md"), *(root / "skills").rglob("*")]
        if p.is_file()
    )
    named = {m for m in re.findall(r"\bmem-[a-z]+\b", text) if (root / "bin" / m).is_file()}
    assert {"mem-research", "mem-synthesize"} <= named
    assert named <= set(install.LAUNCHERS)


def _subagent(
    env: dict[str, str], script: Path = HOOKS / "subagent-start.sh", payload: str = ""
) -> str:
    r = subprocess.run(
        [str(script)],
        input=payload,
        env={"PATH": "/usr/bin:/bin", **env},
        capture_output=True,
        text=True,
        check=False,
    )
    assert r.returncode == 0
    return json.loads(r.stdout)["hookSpecificOutput"]["additionalContext"]


@pytest.mark.slow
def test_subagent_start_names_the_plugin_launcher_for_codex_without_mem(tmp_path):
    odd = tmp_path / 'we"ird\\dir'
    (odd / "hooks").mkdir(parents=True)
    script = odd / "hooks" / "subagent-start.sh"
    shutil.copy(HOOKS / "subagent-start.sh", script)
    text = _subagent({"MEM_HOST": "codex"}, script)
    assert f"{odd}/bin/mem search" in text and f"{odd}/bin/mem show" in text
    assert "Never run mem remember" not in text
    assert "mem search" in _subagent({}, script)  # Claude: the plain text
    assert "mem search" in _subagent(
        {"MEM_HOST": "codex", "PATH": str(_bin_with_mem(tmp_path))}, script
    )


CLAUDE_SUBAGENT_TEXT = (
    "memory: a store holds past decisions, constraints and pitfalls the files miss. With a shell, search "
    'on an unexplained error or code, or a choice your brief leaves open: mem search "<topic in English>"'
    ", then mem show <handle>. Skip what your brief states. [memory: ...] lines are experience, not fact."
    ' Never run mem remember. After any required format, add "worth remembering: <what>" only for a pitfa'
    "ll, constraint or decision a later session needs."
)


@pytest.mark.slow
def test_subagent_start_claude_output_is_byte_identical_to_the_original():
    r = subprocess.run(
        [str(HOOKS / "subagent-start.sh")],
        input="",
        env={"PATH": "/usr/bin:/bin"},
        capture_output=True,
        text=True,
        check=False,
    )
    expected = json.dumps({
        "hookSpecificOutput": {
            "hookEventName": "SubagentStart",
            "additionalContext": CLAUDE_SUBAGENT_TEXT,
        }
    })
    assert r.stdout == expected + "\n"


@pytest.mark.slow
@pytest.mark.parametrize(
    ("payload", "silent"),
    [
        ('{"agent_type": "memory:memory-curator"}', True),
        ('{"agent_type":"memory-status-checker","prompt":"x"}', True),
        ('{"agent_type": "Explore", "prompt": "ask memory-curator about it"}', False),
        ('{"agent_type": "memory:memory-curator-extra"}', False),
        ('{"agent_name": "memory-researcher"}', True),  # no agent_type: the name anywhere decides
        ('{"prompt": "plain"}', False),
        ("", False),
    ],
)
def test_the_hook_skips_the_plugins_own_subagents_by_agent_type(payload, silent):
    r = subprocess.run(
        [str(HOOKS / "subagent-start.sh")],
        input=payload,
        env={"PATH": "/usr/bin:/bin"},
        capture_output=True,
        text=True,
        check=False,
    )
    assert r.returncode == 0
    assert (not r.stdout) is silent


def _bin_with_mem(tmp_path: Path) -> Path:
    b = tmp_path / "pathbin"
    b.mkdir()
    for tool in ("cat", "dirname", "bash"):
        (b / tool).symlink_to(shutil.which(tool) or tool)
    (b / "mem").write_text("#!/bin/sh\n")
    (b / "mem").chmod(0o755)
    return b
