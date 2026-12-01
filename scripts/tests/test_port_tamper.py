"""Characterization of `scripts/port.py --check`: each tamper of a generated or source file must be rejected.

The suite runs the script by path on a tmp copy of the repository, so it never imports `port` and never writes
into the real tree. A case passes only when the verifier prints its own line for the rule; the drift lines (they
end with `; run python3 scripts/port.py`) fire on any edited generated file and would mask a deleted verifier check.
Set `PORT_TAMPER_DUMP=<dir>` to also write each case's full `--check` output there.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import TYPE_CHECKING

import pytest

if TYPE_CHECKING:
    from collections.abc import Callable

REPO = Path(__file__).resolve().parents[2]
DRIFT_SUFFIX = "; run python3 scripts/port.py"
TEMPLATE_PATHS = (
    "plugins",
    "ports",
    "user-config",
    ".github",
    ".agents",
    ".claude-plugin",
    "README.md",
    "docs/ports.md",
    "shared",
    "scripts",
)

COPILOT = "ports/copilot/agent-skills"
CODEX = "ports/codex/agent-skills"
COPILOT_FIXER = f"{COPILOT}/com.github.copilot/agents/fixer.agent.md"
CODEX_FIXER = f"{CODEX}/agents/fixer.toml"
CODEX_ARCHITECT = f"{CODEX}/agents/architect.toml"
CODEX_SECURITY = f"{CODEX}/agents/security-reviewer.toml"


def sub(rel: str, old: str, new: str) -> Callable[[Path], None]:
    """A tamper that replaces `old` by `new` in the file, failing loudly when `old` is not there."""

    def tamper(root: Path) -> None:
        path = root / rel
        text = path.read_text(encoding="utf-8")
        assert old in text, f"{rel}: tamper anchor {old!r} not found"
        path.write_text(text.replace(old, new, 1), encoding="utf-8")

    return tamper


def append(rel: str, extra: str) -> Callable[[Path], None]:
    def tamper(root: Path) -> None:
        with (root / rel).open("a", encoding="utf-8") as handle:
            handle.write(extra)

    return tamper


def edit_json(rel: str, change: Callable[[dict], None]) -> Callable[[Path], None]:
    def tamper(root: Path) -> None:
        path = root / rel
        data = json.loads(path.read_text(encoding="utf-8"))
        change(data)
        path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")

    return tamper


def create(rel: str, text: str) -> Callable[[Path], None]:
    def tamper(root: Path) -> None:
        (root / rel).write_text(text, encoding="utf-8")

    return tamper


def _codex_catalog(data: dict) -> None:
    data["plugins"][0]["source"] = {"source": "local", "path": "./ports/codex/other"}


def _copilot_catalog(data: dict) -> None:
    data["plugins"] = []


# (id, tamper, fragment the verifier's own line must contain)
CASES: list[tuple[str, Callable[[Path], None], str]] = [
    (
        "skill-support-file-edited",
        append(f"{CODEX}/skills/architecture-principles/references/laws.md", "\nextra\n"),
        "differs from the Claude source",
    ),
    (
        "skill-md-edited",
        append(f"{CODEX}/skills/api-design/SKILL.md", "\nextra\n"),
        "is not the transformed Claude SKILL.md",
    ),
    (
        "copilot-stale-token",
        append(COPILOT_FIXER, "\n${CLAUDE_PLUGIN_ROOT}\n"),
        "still contains the Claude-only token '${CLAUDE_'",
    ),
    (
        "codex-stale-token",
        sub(CODEX_FIXER, "here it is your rule.", "here it is your rule. ${CLAUDE_PLUGIN_ROOT}"),
        "still contains the Claude-only token '${CLAUDE_'",
    ),
    (
        "copilot-model",
        sub(COPILOT_FIXER, 'model: "claude-sonnet-5.5"', 'model: "bogus"'),
        "model is 'bogus', expected",
    ),
    (
        "copilot-reasoning-effort",
        sub(COPILOT_FIXER, 'reasoningEffort: "medium"', 'reasoningEffort: "high"'),
        "reasoningEffort is 'high', expected",
    ),
    (
        "copilot-duplicate-tools",
        sub(COPILOT_FIXER, '"edit"]', '"edit", "read"]'),
        "tools listed twice",
    ),
    (
        "copilot-tools-section",
        append(COPILOT_FIXER, "\n## Tools\n"),
        "has Codex-only sections",
    ),
    (
        "copilot-turn-limit",
        sub(COPILOT_FIXER, "Stop and report what you have after 30 turns.", "Stop soon."),
        "turn limit rule missing",
    ),
    (
        "codex-model",
        sub(CODEX_FIXER, 'model = "gpt-6.1-terra"', 'model = "bogus"'),
        "model is 'bogus', expected",
    ),
    (
        "codex-reasoning-effort",
        sub(CODEX_FIXER, 'model_reasoning_effort = "low"', 'model_reasoning_effort = "high"'),
        "model_reasoning_effort is 'high', expected",
    ),
    (
        "codex-turn-limit",
        sub(CODEX_FIXER, "Stop and report what you have after 30 turns.", "Stop soon."),
        "turn limit rule missing",
    ),
    (
        "codex-tools-section",
        sub(CODEX_ARCHITECT, "Use only these tools:", "Use these tools:"),
        "tools rule missing or different",
    ),
    (
        "codex-read-only-rule",
        sub(CODEX_SECURITY, "## Read-only", "## Read-onl"),
        "read-only rule is missing",
    ),
    (
        "codex-preloaded-skill",
        sub(CODEX_ARCHITECT, "## Preloaded skill: decision-records", "## Preloaded skill: x"),
        "preloaded skill 'decision-records' is missing or out of order",
    ),
    (
        "copilot-command-keys",
        sub(f"{COPILOT}/skills/brief/SKILL.md", "disable-model-invocation: true\n", ""),
        "frontmatter keys is",
    ),
    (
        "copilot-command-argument-hint",
        sub(
            f"{COPILOT}/skills/brief/SKILL.md",
            'argument-hint: "<feature or change>"',
            'argument-hint: "other"',
        ),
        "argument-hint is 'other', expected",
    ),
    (
        "codex-command-hint-line",
        sub(f"{CODEX}/skills/brief/SKILL.md", "Arguments hint:", "Hint:"),
        "first body line is",
    ),
    (
        "codex-openai-yaml",
        create(f"{CODEX}/skills/brief/agents/openai.yaml", "policy:\n  other: true\n"),
        "content is",
    ),
    (
        "copilot-manifest-version",
        sub(f"{COPILOT}/plugin.json", '"version": "', '"version": "9'),
        "version is '9",
    ),
    (
        "codex-manifest-keys",
        sub(f"{CODEX}/.codex-plugin/plugin.json", '"skills"', '"version": "1",\n  "skills"'),
        "keys (no version, no commands) is",
    ),
    (
        "copilot-catalog-entry",
        edit_json(".github/plugin/marketplace.json", _copilot_catalog),
        "listed plugins is",
    ),
    (
        "codex-catalog-source",
        edit_json(".agents/plugins/marketplace.json", _codex_catalog),
        "source './ports/codex/other' is not a folder",
    ),
    (
        "copilot-policy-banner",
        sub("user-config/offload-policy.copilot.md", "<!-- Generated by", "<!-- Made by"),
        "first line is",
    ),
    (
        "codex-policy-explore",
        append("user-config/offload-policy.codex.md", "\n`Explore`\n"),
        "still names `Explore`",
    ),
    (
        "codex-routing-agent-token",
        append("user-config/routing.codex.md", "\nagent-skills:fixer\n"),
        "agent-skills:<agent> references left is ['fixer']",
    ),
    (
        "agents-md-under-ports",
        create(f"{CODEX}/AGENTS.md", "x\n"),
        "Claude Code would load this file; delete it",
    ),
    (
        "root-marketplace-json",
        create("marketplace.json", "{}\n"),
        "Copilot would read it before its own catalog; delete it",
    ),
    (
        "source-agent-unknown-tool",
        sub(
            "plugins/agent-skills/agents/fixer.md",
            "tools: Read, Grep, Glob, Bash, Edit",
            "tools: Read, Grep, Glob, Bash, Edit, Bogus",
        ),
        "tool 'Bogus' is not in TOOL_MAP",
    ),
    (
        "memory-agent-unmapped-model",
        sub("plugins/memory/agents/memory-curator.md", "model: haiku", "model: mystery"),
        "model 'mystery' is not in MODEL_MAP",
    ),
]


def _run_check(root: Path) -> subprocess.CompletedProcess[str]:
    env = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1"}
    return subprocess.run(
        [sys.executable, str(root / "scripts" / "port.py"), "--check"],
        cwd=root,
        capture_output=True,
        text=True,
        check=False,
        env=env,
    )


@pytest.fixture(scope="session")
def template(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """The tracked files a `--check` run reads, copied once; `tests/` stays out."""
    listed = subprocess.run(
        ["git", "ls-files", "-z", "--", *TEMPLATE_PATHS],
        cwd=REPO,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.split("\0")
    root = tmp_path_factory.mktemp("port-template")
    for rel in filter(None, listed):
        if rel.startswith("scripts/tests/"):
            continue
        dest = root / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(REPO / rel, dest, follow_symlinks=False)
    return root


@pytest.fixture
def repo_copy(template: Path, tmp_path: Path) -> Path:
    copy = tmp_path / "repo"
    shutil.copytree(template, copy, symlinks=True)
    return copy


def _dump(name: str, result: subprocess.CompletedProcess[str]) -> None:
    folder = os.environ.get("PORT_TAMPER_DUMP")
    if folder:
        Path(folder).mkdir(parents=True, exist_ok=True)
        (Path(folder) / f"{name}.txt").write_text(
            f"exit {result.returncode}\n{result.stdout}--- stderr\n{result.stderr}",
            encoding="utf-8",
        )


@pytest.mark.slow
def test_check_passes_untampered(repo_copy: Path) -> None:
    result = _run_check(repo_copy)
    _dump("untampered", result)
    assert result.returncode == 0, result.stdout + result.stderr
    assert re.match(r"OK: \d+ agents, \d+ skills, \d+ commands", result.stdout)


@pytest.mark.slow
@pytest.mark.parametrize(("name", "tamper", "fragment"), CASES, ids=[c[0] for c in CASES])
def test_check_rejects_tamper(
    name: str, tamper: Callable[[Path], None], fragment: str, repo_copy: Path
) -> None:
    tamper(repo_copy)
    result = _run_check(repo_copy)
    _dump(name, result)
    assert result.returncode == 1, result.stdout + result.stderr
    own = [ln for ln in result.stdout.splitlines() if not ln.endswith(DRIFT_SUFFIX)]
    assert any(fragment in ln for ln in own), (
        f"no verifier line with {fragment!r}:\n{result.stdout}"
    )
