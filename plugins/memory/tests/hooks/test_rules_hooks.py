"""The session hooks that load the rules: `session-index.sh` prints them, `session-env.sh` exports the layout, and
the plugin options that switch them (run against the published memory-cli, ADR 0043)."""

import json
import os
import subprocess
import time
from pathlib import Path

import pytest
from memory_cli.commands import (
    hooks as engine_hooks,  # internals of the published package: the rules text
)
from memory_cli.digest import (
    lessons as digest_lessons,  # internals of the published package: the digest file
)
from memory_cli.memories import records, rules
from support.cli_launch import make_sandbox
from support.paths import PLUGIN

MEM = PLUGIN / "bin" / "mem"
K1, K2 = "0123456789ab", "ba9876543210"  # session keys the rules need as sources


def _rule_store(tmp_path: Path) -> tuple[dict[str, str], Path, Path]:
    """A store, a git project and the hook environment (`MEM_STORE` only, as a user sets it)."""
    home, store, proj = tmp_path / "home", tmp_path / "store", tmp_path / "work" / "proj"
    for d in (home, store, proj):
        d.mkdir(parents=True)
    (store / "mem-store.yaml").write_text("format: 1\n", encoding="utf-8")
    subprocess.run(["git", "-C", str(proj), "init", "-q"], check=True)
    env = {
        "HOME": str(home),
        "PATH": os.environ["PATH"],
        "MEM_CLI_BIN": os.environ["MEM_CLI_BIN"],
        "MEM_STORE": str(store),
        "MEM_DATA": str(tmp_path / "data"),
    }
    return env, store, proj


def _mem(env, proj, *args, check=True):
    done = subprocess.run(
        [str(MEM), *args], cwd=proj, env=env, capture_output=True, text=True, check=False
    )
    assert not check or done.returncode == 0, done.stderr
    return done


def _global_rule(env, store, proj, claim, short, *extra):
    """A global lesson with a short form, confirmed by the owner so that it loads; returns its handle."""
    _mem(
        env,
        proj,
        "remember",
        "--global",
        "--kind",
        "lesson",
        "--claim",
        claim,
        "--origin",
        "transcript",
        "--reach",
        "general",
        "--short",
        short,
        "--source",
        f"session a project {K1}",
        "--source",
        f"session b project {K2}",
        *extra,
    )
    handle = next(p.stem for p in (store / "memories").glob("*.md"))
    _mem(env, proj, "confirm", f"m:{handle}", "--global", "--by-owner")
    return handle


def _session_index(env, proj, **options):
    return subprocess.run(
        [str(PLUGIN / "hooks" / "session-index.sh")],
        input=json.dumps({"cwd": str(proj), "source": "startup"}),
        env={**env, **options},
        capture_output=True,
        text=True,
        check=False,
    )


def _session_env(tmp_path, env, **options):
    envfile = tmp_path / "envfile"
    envfile.write_text("")
    done = subprocess.run(
        [str(PLUGIN / "hooks" / "session-env.sh")],
        env={
            **env,
            "CLAUDE_ENV_FILE": str(envfile),
            "XDG_CONFIG_HOME": str(tmp_path / "c"),
            "XDG_DATA_HOME": str(tmp_path / "d"),
            **options,
        },
        capture_output=True,
        text=True,
        check=False,
    )
    assert done.returncode == 0 and not done.stdout
    return envfile.read_text().splitlines()


@pytest.mark.slow
def test_the_real_hook_script_with_only_mem_store(tmp_path):
    env, store, proj = _rule_store(tmp_path)
    handle = _global_rule(
        env, store, proj, "Global lesson for the hook.", "Global rule for the hook."
    )
    _mem(
        env,
        proj,
        "remember",
        "--kind",
        "lesson",
        "--claim",
        "Project lesson for the hook.",
        "--origin",
        "transcript",
        "--short",
        "Project rule for the hook.",
        "--source",
        f"session c project {K1}",
        "--source",
        f"session d project {K1}",
    )
    out = _session_index(env, proj).stdout
    assert rules.HEADER in out
    assert "- Global rule for the hook. (the user vouched for it)" in out
    assert "- Project rule for the hook. (held in 2 sessions)" in out
    assert (store / "memories" / f"{handle}.md").is_file()


@pytest.mark.slow
@pytest.mark.parametrize("value, loads", [("false", False), ("true", True), (None, True)])
def test_the_hook_exports_the_switch_only_for_false(tmp_path, value, loads):
    env, store, proj = _rule_store(tmp_path)
    _global_rule(env, store, proj, "Global lesson.", "Global rule for the hook.")
    options = {} if value is None else {"CLAUDE_PLUGIN_OPTION_LOADED_RULES": value}
    out = _session_index(env, proj, **options).stdout
    assert (rules.HEADER in out) is loads and ("Global rule for the hook." in out) is loads


def test_plugin_json_has_the_layout_option():
    option = json.loads((PLUGIN / ".claude-plugin" / "plugin.json").read_text())["userConfig"][
        "rules_layout"
    ]
    assert option["type"] == "string" and option["default"] == "flat"


@pytest.mark.slow
@pytest.mark.parametrize(
    "value, grouped",
    [("grouped", True), ("digest", True), ("flat", False), (None, False), ("nonsense", False)],
)
def test_the_hook_passes_the_layout(tmp_path, value, grouped):
    env, store, proj = _rule_store(tmp_path)
    _global_rule(env, store, proj, "Global lesson.", "Global rule for the hook.")
    options = {} if value is None else {"CLAUDE_PLUGIN_OPTION_RULES_LAYOUT": value}
    out = _session_index(env, proj, **options).stdout
    assert "Global rule for the hook." in out
    assert ("other:\n- Global rule for the hook." in out) is grouped


@pytest.mark.slow
@pytest.mark.parametrize(
    "layout, exported", [("grouped", True), ("flat", False), (None, False), ("nonsense", False)]
)
def test_session_env_exports_the_layout(tmp_path, layout, exported):
    options = {"CLAUDE_PLUGIN_OPTION_RULES_LAYOUT": layout} if layout else {}
    lines = _session_env(tmp_path, {"PATH": os.environ["PATH"], "HOME": str(tmp_path)}, **options)
    assert ("export MEM_RULES_LAYOUT=grouped" in lines) is exported


@pytest.mark.slow
def test_the_hooks_pass_the_digest_value(tmp_path):
    env, store, proj = _rule_store(tmp_path)
    for i in range(2):
        _mem(
            env,
            proj,
            "remember",
            "--global",
            "--kind",
            "lesson",
            "--claim",
            f"Hook lesson {i}.",
            "--origin",
            "transcript",
            "--reach",
            "general",
            "--short",
            f"Hook rule {i}.",
            "--topic",
            "a",
            "--source",
            f"session a project {K1}",
            "--source",
            "session b project ba9876543210",
        )
    lessons = records.load_memories(store / "memories", "global")
    for m in lessons:
        _mem(env, proj, "confirm", f"m:{m.handle}", "--global", "--by-owner")
    heading = digest_lessons.heading_print(lessons)
    digest_lessons.write(
        Path(env["MEM_DATA"]),
        {
            "topics": {
                "a": {
                    "heading": "when doing x",
                    "of": heading,
                    "lines": {
                        m.handle: {
                            "text": f"text {m.handle}",
                            "of": digest_lessons.line_print(m),
                            "under": heading,
                        }
                        for m in lessons
                    },
                }
            }
        },
    )
    assert (
        "a: when doing x\n- text "
        in _session_index(env, proj, CLAUDE_PLUGIN_OPTION_RULES_LAYOUT="digest").stdout
    )
    assert (
        "a:\n- Hook rule"
        in _session_index(env, proj, CLAUDE_PLUGIN_OPTION_RULES_LAYOUT="grouped").stdout
    )
    lines = _session_env(tmp_path, env, CLAUDE_PLUGIN_OPTION_RULES_LAYOUT="digest")
    assert "export MEM_RULES_LAYOUT=digest" in lines


@pytest.mark.slow
@pytest.mark.parametrize(
    ("host", "rules", "status"),
    [
        ("claude", "_INDEX_RULES", "_STATUS_LINE"),
        ("codex", "_INDEX_RULES_CODEX", "_STATUS_LINE_CODEX"),
    ],
)
def test_the_shell_fallback_is_the_engines_rules_text_with_its_status_line(
    tmp_path, host, rules, status
):
    """No CLI answers: session-index.sh prints its own copy of the rules; it must not drift from the engine's."""
    box = make_sandbox(tmp_path)
    done = subprocess.run(
        ["/bin/bash", str(box.root / "hooks" / "session-index.sh")],
        env=box.env(MEM_HOST=host),
        input="{}",
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    )
    expected = f"{getattr(engine_hooks, rules)}\n{getattr(engine_hooks, status)}\n"
    assert done.stdout.split("\n", 1)[1] == expected  # the first line is the launcher's status line


@pytest.mark.slow
def test_session_env_fits_its_5_second_hook_time_out(tmp_path):
    """An init that uses its whole bound leaves the settle log at most the rest of 4 s."""
    box = make_sandbox(tmp_path)
    log = tmp_path / "timeouts"
    data = tmp_path / "data"
    fake = box.tools / "timeout"
    fake.unlink()
    fake.write_text(
        f"""#!/bin/bash
echo "$1 ${{@: -1}}" >> "{log}"
if [ "${{@: -1}}" = init ]; then
  mkdir -p "{data}/agent-memory/store" && : > "{data}/agent-memory/store/mem-store.yaml"
  /bin/sleep 3
fi
""",
        encoding="utf-8",
    )
    fake.chmod(0o755)
    envfile = tmp_path / "envfile"
    envfile.write_text("")
    started = time.monotonic()
    done = subprocess.run(
        ["/bin/bash", str(box.root / "hooks" / "session-env.sh")],
        env=box.env(
            CLAUDE_ENV_FILE=str(envfile),
            XDG_DATA_HOME=str(data),
            XDG_CONFIG_HOME=str(tmp_path / "c"),
            CLAUDE_PLUGIN_OPTION_AUTO_SETTLE="true",
        ),
        capture_output=True,
        text=True,
        check=False,
    )
    assert done.returncode == 0
    assert log.read_text().splitlines() == [
        "3 init",
        "1 log",
    ]  # init at most 3 s; 1 s of the 4 s is left
    assert time.monotonic() - started < 5
