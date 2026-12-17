"""scripts/portkit/codex_hooks: the Codex offload hook prints the table only when opted in and not pasted."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
SOURCE_DIR = ROOT / "scripts" / "portkit" / "codex_hooks"
HEADING = "## Offload policy (main conversation only)"
POLICY = f"{HEADING}\n\n| a | b |\n|---|---|\n| x | last row |\n"


@pytest.fixture
def script(tmp_path: Path) -> Path:
    """A temporary copy of the source script with a fixture policy beside it."""
    hooks = tmp_path / "plugin" / "hooks"
    hooks.mkdir(parents=True)
    shutil.copy(SOURCE_DIR / "offload-policy.sh", hooks / "offload-policy.sh")
    (hooks / "offload-policy.md").write_bytes(POLICY.encode())
    return hooks / "offload-policy.sh"


def run(tmp_path: Path, script: Path, *, unset_home: bool = False, **env: str) -> str:
    home = tmp_path / "home"
    home.mkdir(exist_ok=True)
    base = {"PATH": os.environ.get("PATH", "/usr/bin:/bin")}
    if not unset_home:
        base["HOME"] = str(home)
    result = subprocess.run(
        [str(script)], env=base | env, capture_output=True, text=True, input="", check=False
    )
    assert result.returncode == 0
    return result.stdout


def set_option(tmp_path: Path, content: str | bytes) -> None:
    folder = tmp_path / "home" / ".config" / "agent-skills"
    folder.mkdir(parents=True, exist_ok=True)
    data = content.encode() if isinstance(content, str) else content
    (folder / "offload_policy").write_bytes(data)


def write_agents(tmp_path: Path, text: str, folder: str = ".codex") -> None:
    config = tmp_path / "home" / folder
    config.mkdir(parents=True, exist_ok=True)
    (config / "AGENTS.md").write_text(text, encoding="utf-8")


def test_silent_without_option_file(tmp_path: Path, script: Path) -> None:
    assert not run(tmp_path, script)


@pytest.mark.parametrize("content", ["", "\n", "false\n", "True\n", "yes\n", "truex\n", "1\n"])
def test_silent_unless_option_is_true(tmp_path: Path, script: Path, content: str) -> None:
    set_option(tmp_path, content)
    assert not run(tmp_path, script)


@pytest.mark.parametrize(
    "content", ["true", "true\n", "  true  \n", "true\r\n", "\ttrue \r\nsecond\n"]
)
def test_prints_policy_verbatim_when_true(tmp_path: Path, script: Path, content: str) -> None:
    set_option(tmp_path, content)
    assert run(tmp_path, script) == POLICY


def test_silent_when_agents_md_holds_the_heading(tmp_path: Path, script: Path) -> None:
    set_option(tmp_path, "true\n")
    write_agents(tmp_path, f"# Mine\n\n{HEADING}\n\ntext\n")
    assert not run(tmp_path, script)


def test_prints_when_agents_md_only_mentions_the_heading(tmp_path: Path, script: Path) -> None:
    set_option(tmp_path, "true\n")
    write_agents(tmp_path, f"see {HEADING} elsewhere\n")
    assert run(tmp_path, script) == POLICY


def test_codex_home_wins_over_home(tmp_path: Path, script: Path) -> None:
    set_option(tmp_path, "true\n")
    other = tmp_path / "home" / "other"
    write_agents(tmp_path, f"{HEADING}\n")  # under $HOME/.codex, ignored
    write_agents(tmp_path, "# Mine\n", "other")
    assert run(tmp_path, script, CODEX_HOME=str(other)) == POLICY
    write_agents(tmp_path, f"{HEADING}\n", "other")
    assert not run(tmp_path, script, CODEX_HOME=str(other))


def test_xdg_config_home_is_used(tmp_path: Path, script: Path) -> None:
    xdg = tmp_path / "xdg"
    (xdg / "agent-skills").mkdir(parents=True)
    (xdg / "agent-skills" / "offload_policy").write_text("true\n", encoding="utf-8")
    assert run(tmp_path, script, XDG_CONFIG_HOME=str(xdg)) == POLICY


def test_missing_policy_file_is_silent(tmp_path: Path, script: Path) -> None:
    set_option(tmp_path, "true\n")
    (script.parent / "offload-policy.md").unlink()
    assert not run(tmp_path, script)


def test_unset_home_is_silent(tmp_path: Path, script: Path) -> None:
    assert not run(tmp_path, script, unset_home=True)


def test_codex_json_shape() -> None:
    data = json.loads((SOURCE_DIR / "codex.json").read_text(encoding="utf-8"))
    assert data["description"]
    assert list(data["hooks"]) == ["SessionStart"]
    (group,) = data["hooks"]["SessionStart"]
    assert "matcher" not in group
    (hook,) = group["hooks"]
    assert hook["type"] == "command"
    assert hook["timeout"] == 5
    assert hook["commandWindows"] == "exit 0"
    assert "${PLUGIN_ROOT}" in hook["command"]
    assert "offload-policy.sh" in hook["command"]


def test_source_script_is_executable() -> None:
    assert os.access(SOURCE_DIR / "offload-policy.sh", os.X_OK)
