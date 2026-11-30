"""The plugin manifest and the host report: `plugin.json` options and `mem diagnostics` as the hooks see them."""

import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest
from support.paths import PLUGIN

MEM = PLUGIN / "bin" / "mem"


def test_plugin_json_has_the_reword_option_off():
    config = json.loads((PLUGIN / ".claude-plugin" / "plugin.json").read_text())["userConfig"]
    assert (
        config["auto_reword"]["type"] == "boolean" and config["auto_reword"].get("default") is False
    )


@pytest.mark.slow
def test_diagnostics_reports_missing_roles_and_unknown_delivery(tmp_path, monkeypatch):
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("CODEX_HOME", str(tmp_path / "codex"))
    monkeypatch.setenv("MEM_HOST", "codex")
    shim = tmp_path / "shim"  # the tools the launcher needs, and no `claude`
    shim.mkdir()
    for tool in ("bash", "dirname", "readlink", "mkdir", "rm", "cat", "env", "timeout"):
        found = shutil.which(tool)
        assert found, tool
        (shim / tool).symlink_to(found)
    monkeypatch.setenv("PATH", str(shim))
    done = subprocess.run([str(MEM), "diagnostics"], capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stderr
    report = json.loads(done.stdout)
    assert report["host"] == "codex"
    assert Path(report["plugin_path"]).is_dir()
    assert Path(report["hooks"]["manifest"]).is_file()
    assert report["hooks"]["configured"]["SessionStart"] is True
    assert report["hooks"]["last_observed"] is None
    assert report["roles"]["installed"]["memory-researcher"] is False
    assert report["roles"]["session_visibility"] == "unknown"
    assert report["dependencies"]["claude"] is None
    assert report["store"]["path"] is None
    data = Path(os.environ["MEM_DATA"])  # only the launcher's own verdict cache may appear there
    assert not data.exists() or set(data.rglob("*")) <= {data / "cli-check"}
