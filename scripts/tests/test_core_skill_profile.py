import importlib.util
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "core_skill_profile.py"
ROOT = SCRIPT.parent.parent


def test_profile_and_refusal(tmp_path):
    out = tmp_path / "profile"
    result = subprocess.run(
        [sys.executable, str(SCRIPT), str(out)], capture_output=True, text=True, check=False
    )
    assert result.returncode == 0, result.stderr
    routing = (ROOT / "user-config/routing.codex.md").read_text()
    offload = (ROOT / "user-config/offload-policy.codex.md").read_text()
    skills = {
        name: (out / "skills" / name / "SKILL.md").read_text()
        for name in ("delegation", "workflow-routing", "review-workflow")
    }
    assert offload[offload.index("## Offload policy") :].strip() in skills["delegation"]
    assert routing[routing.index("### Worker reports and models") :].strip() in skills["delegation"]
    assert (
        routing[routing.index("## Routing:") : routing.index("### Plan loop")].strip()
        in skills["workflow-routing"]
    )
    assert (
        routing[
            routing.index("### Reviews and proof of done") : routing.index(
                "### Worker reports and models"
            )
        ].strip()
        in skills["review-workflow"]
    )
    assert (out / "core-skills.md").read_bytes() == (
        ROOT / "user-config/core-skills.codex.md"
    ).read_bytes()
    assert (
        subprocess.run(
            [sys.executable, str(SCRIPT), str(out)], capture_output=True, check=False
        ).returncode
        != 0
    )


def test_exact_heading_boundaries():
    spec = importlib.util.spec_from_file_location("profile", SCRIPT)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    for text in ("## First\nbody\n", "## Second\n## First\n", "### First\n## Second\n"):
        with TestCase().assertRaises(ValueError):
            module.sections(text, ["## First", "## Second"])


def test_loop_must_match_installed_skill(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location("profile", SCRIPT)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    monkeypatch.setattr(module, "ROOT", tmp_path)
    config = tmp_path / "user-config"
    config.mkdir()
    for name in ("routing.codex.md", "offload-policy.codex.md", "core-skills.codex.md"):
        (config / name).write_bytes((ROOT / "user-config" / name).read_bytes())
    skill = tmp_path / "ports/codex/agent-skills/skills/plan-loop/SKILL.md"
    skill.parent.mkdir(parents=True)
    skill.write_text("missing loop")
    out = tmp_path / "output"
    monkeypatch.setattr(sys, "argv", ["profile", str(out)])
    with TestCase().assertRaises(SystemExit):
        module.main()
    assert not out.exists()


def test_failed_write_allows_retry(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location("profile", SCRIPT)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    out = tmp_path / "output"
    monkeypatch.setattr(sys, "argv", ["profile", str(out)])
    with patch.object(Path, "write_bytes", side_effect=OSError), TestCase().assertRaises(OSError):
        module.main()
    assert not out.exists()
    module.main()
    assert (out / "core-skills.md").is_file()


def test_plugin_profile(tmp_path, monkeypatch):
    source = tmp_path / "source"
    shutil.copytree(ROOT / "user-config", source / "user-config")
    shutil.copytree(ROOT / "ports/codex/agent-skills", source / "ports/codex/agent-skills")
    short = (ROOT / "user-config/core-skills-hook.codex.md").read_text()
    for name in ("workflow-routing", "delegation", "plan-loop", "review-workflow"):
        assert f"`{name}`" in short
    spec = importlib.util.spec_from_file_location("profile_plugin", SCRIPT)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    monkeypatch.setattr(module, "ROOT", source)
    out = tmp_path / "output"
    monkeypatch.setattr(sys, "argv", ["profile", "--plugin", str(out)])
    module.main()
    plugin = out / "agent-skills"
    assert all(
        (plugin / "skills" / name / "SKILL.md").is_file()
        for name in ("delegation", "workflow-routing", "review-workflow", "plan-loop")
    )
    assert (out / "core-skills.md").read_bytes() == (
        source / "user-config/core-skills.codex.md"
    ).read_bytes()
    assert "core" in json.loads((plugin / "hooks/codex.json").read_text())["description"].lower()
    env = {**os.environ, "XDG_CONFIG_HOME": str(tmp_path / "config")}
    hook = plugin / "hooks/offload-policy.sh"
    assert (
        subprocess.run(
            ["bash", str(hook)], env=env, capture_output=True, text=True, check=True
        ).stdout
        == short
    )
    option = tmp_path / "config/agent-skills/offload_policy"
    option.parent.mkdir(parents=True)
    option.write_text("false\n")
    assert not subprocess.run(
        ["bash", str(hook)], env=env, capture_output=True, text=True, check=True
    ).stdout
    nested = source / "ports/codex/agent-skills/nested"
    for flags in ([], ["--plugin"]):
        monkeypatch.setattr(sys, "argv", ["profile", *flags, str(nested)])
        with TestCase().assertRaises(SystemExit):
            module.main()
        assert not nested.exists()


def test_claude_profile_and_reminders(tmp_path):
    for host in ("codex", "claude"):
        out = tmp_path / host
        result = subprocess.run(
            [sys.executable, str(SCRIPT), "--host", host, str(out)],
            capture_output=True,
            text=True,
            check=False,
        )
        assert result.returncode == 0, result.stderr
        assert (out / "skills/workflow-routing/reminder.md").read_bytes() == (
            ROOT / "user-config/core-skills-hook.codex.md"
        ).read_bytes()
        if host == "claude":
            routing = (ROOT / "user-config/routing.md").read_text()
            assert (
                routing[routing.index("## Routing:") : routing.index("### Plan loop")].strip()
                in (out / "skills/workflow-routing/SKILL.md").read_text()
            )
            assert (out / "core-skills.md").read_bytes() == (
                ROOT / "user-config/core-skills.md"
            ).read_bytes()
            assert "codex" not in "\n".join(p.read_text().lower() for p in out.rglob("SKILL.md"))
    rejected = subprocess.run(
        [sys.executable, str(SCRIPT), "--host", "claude", "--plugin", str(tmp_path / "bad")],
        capture_output=True,
        text=True,
        check=False,
    )
    assert rejected.returncode != 0
    assert not (tmp_path / "bad").exists()


def test_session_hooks_use_complete_user_profile(tmp_path):
    for host, hook, variable, document in (
        (
            "claude",
            ROOT / "plugins/agent-skills/hooks/offload-policy.sh",
            "CLAUDE_CONFIG_DIR",
            "CLAUDE.md",
        ),
        (
            "codex",
            ROOT / "ports/codex/agent-skills/hooks/offload-policy.sh",
            "CODEX_HOME",
            "AGENTS.md",
        ),
    ):
        config = tmp_path / host
        config.mkdir()
        (config / document).write_text("## Core skills (main conversation only)\n")
        env = {
            **os.environ,
            variable: str(config),
            "HOME": str(tmp_path),
            "XDG_CONFIG_HOME": str(tmp_path / "xdg"),
        }

        def run(hook=hook, env=env):
            return subprocess.run(
                ["bash", str(hook)], env=env, capture_output=True, text=True, check=True
            ).stdout

        legacy = run()
        assert legacy
        for name in (
            "delegation/SKILL.md",
            "workflow-routing/SKILL.md",
            "review-workflow/SKILL.md",
            "workflow-routing/reminder.md",
        ):
            path = config / "skills" / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("profile reminder\n" if name.endswith("reminder.md") else "skill\n")
        assert run() == "profile reminder\n"
        (config / "skills/review-workflow/SKILL.md").write_text("")
        assert run() == legacy
