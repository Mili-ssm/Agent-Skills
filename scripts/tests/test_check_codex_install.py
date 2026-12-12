import os
import subprocess
import sys
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "check_codex_install.py"


def run(tmp_path):
    env = dict(os.environ, CODEX_HOME=str(tmp_path / "home"))
    return subprocess.run(
        [sys.executable, str(SCRIPT), "--repo", str(tmp_path / "repo")],
        check=False,
        env=env,
        capture_output=True,
        text=True,
    )


def fixture(tmp_path):
    repo = tmp_path / "repo"
    home = tmp_path / "home"
    distribution = repo / "ports/codex/agent-skills"
    cache = home / "plugins/cache/mili-ssm/agent-skills/local"
    for path in (distribution / "agents", cache / "agents", home / "agents", repo / "user-config"):
        path.mkdir(parents=True, exist_ok=True)
    for root in (distribution, cache):
        (root / "agents/example.toml").write_text("role")
        (root / "plugin.json").write_text("plugin")
    (home / "agents/example.toml").write_text("role")
    (home / "agents/unrelated.toml").write_text("other")
    (home / "config.toml").write_text(
        '[agents]\nenabled = true\n[features]\nplugins = true\n[plugins."agent-skills@mili-ssm"]\nenabled = true\n'
    )
    for name in ("offload-policy", "routing"):
        (repo / f"user-config/{name}.codex.md").write_text(
            f"<!-- Generated -->\n\n## {name}\nbody\n"
        )
    (home / "AGENTS.md").write_text("## offload-policy\nbody\n\n## routing\nbody\n")
    subprocess.run(["git", "init", "-q", str(repo)], check=True)
    subprocess.run(["git", "-C", str(repo), "add", "."], check=True)
    return repo, home, cache


def test_match_and_drift(tmp_path):
    _, home, cache = fixture(tmp_path)
    result = run(tmp_path)
    assert result.returncode == 0, result.stdout
    (cache / "plugin.json").unlink()
    (cache / "extra").write_text("extra")
    (home / "agents/example.toml").write_text("changed")
    (home / "AGENTS.md").write_text("different")
    (home / "config.toml").write_text("[agents]\nenabled = false\n")
    result = run(tmp_path)
    assert result.returncode == 1
    for expected in (
        "plugin.json",
        "extra",
        "agents/example.toml",
        "offload-policy.codex.md",
        "routing.codex.md",
        "agents.enabled",
        "agent-skills@mili-ssm",
    ):
        assert expected in result.stdout


def test_missing_home_and_invalid_config(tmp_path):
    _, home, _ = fixture(tmp_path)
    (home / "config.toml").write_text("invalid = [")
    (home / "AGENTS.md").unlink()
    result = run(tmp_path)
    assert result.returncode == 1
    assert "config.toml" in result.stdout and "AGENTS.md" in result.stdout
