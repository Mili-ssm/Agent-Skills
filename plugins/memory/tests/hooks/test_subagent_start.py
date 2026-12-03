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


def _subagent(env: dict[str, str], script: Path = HOOKS / "subagent-start.sh") -> str:
    r = subprocess.run(
        [str(script)],
        input="",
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
    assert "Do not run mem remember" not in text
    assert "mem search" in _subagent({}, script)  # Claude: the plain text
    assert "mem search" in _subagent(
        {"MEM_HOST": "codex", "PATH": str(_bin_with_mem(tmp_path))}, script
    )


CLAUDE_SUBAGENT_TEXT = (
    "memory: a searchable memory holds past decisions, constraints and pitfalls the files miss. Search it"
    " on an unexplained error, a choice your brief leaves open, or code with unknown history: mem search "
    '"<topic in English>", then mem show <handle>. Skip what your brief states. [memory: ...] lines are e'
    'xperience, not fact. Do not run mem remember; end your report with one "worth remembering:" line per'
    " pitfall, constraint or decision to keep, if any."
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


def _bin_with_mem(tmp_path: Path) -> Path:
    b = tmp_path / "pathbin"
    b.mkdir()
    for tool in ("cat", "dirname", "bash"):
        (b / tool).symlink_to(shutil.which(tool) or tool)
    (b / "mem").write_text("#!/bin/sh\n")
    (b / "mem").chmod(0o755)
    return b
