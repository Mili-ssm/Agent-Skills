"""Characterization of `scripts/port.py --check`: each tamper of a generated or source file must be rejected.

The suite runs the script by path on a tmp copy of the repository, so it never imports `port` and never writes
into the real tree. Two kinds of case:
- `CASES` assert the line of the check that owns the rule: the `Verifier` for a generated file, the source
  check (`load_sources`, which stops `--check` before the `Verifier` runs) for a bad source agent. They never
  accept a drift line: drift lines (they end with `; run python3 scripts/port.py`) fire on any edited generated
  file and would mask a deleted check.
- `DRIFT_CASES` tamper what only `drift()` can see (a deleted or extra generated file, a flipped executable
  bit) and assert the drift line itself.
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
ANTIGRAVITY = "ports/antigravity/agent-skills"
AG_FIXER = f"{ANTIGRAVITY}/agents/fixer.md"
AG_RESEARCHER = f"{ANTIGRAVITY}/agents/researcher.md"
AG_ARCHITECT = f"{ANTIGRAVITY}/agents/architect.md"
AG_MANIFEST = f"{ANTIGRAVITY}/plugin.json"
AG_ROUTING = "user-config/routing.antigravity.md"
AG_READ_ONLY_RULE = (
    "## Read-only\n\nLeave the project's files unchanged. `edit_file` and `write_file` are not "
    "granted to you, and `run_command` must not change files either: run only commands that do "
    "not change them (temp dirs and build caches are fine). Nothing enforces this for "
    "`run_command`, so it is your rule."
)
AG_BRIEF = f"{ANTIGRAVITY}/skills/brief/SKILL.md"
AG_SKILLS_REF = f"{ANTIGRAVITY}/skills/prompt-engineering/references/skills-and-agents.md"
AG_OUTLINE = f"{ANTIGRAVITY}/skills/prompt-engineering/scripts/outline.py"
COPILOT_FIXER = f"{COPILOT}/com.github.copilot/agents/fixer.agent.md"
CODEX_FIXER = f"{CODEX}/agents/fixer.toml"
CODEX_ARCHITECT = f"{CODEX}/agents/architect.toml"
CODEX_SECURITY = f"{CODEX}/agents/security-reviewer.toml"
COPILOT_ARCHITECT = f"{COPILOT}/com.github.copilot/agents/architect.agent.md"
COPILOT_BRIEF = f"{COPILOT}/skills/brief/SKILL.md"
CODEX_BRIEF = f"{CODEX}/skills/brief/SKILL.md"
OUTLINE = f"{CODEX}/skills/prompt-engineering/scripts/outline.py"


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


def swap_sections(rel: str, first: str, second: str, end: str | None) -> Callable[[Path], None]:
    """Swap the `## Preloaded skill:` sections of `first` and `second`; the second one ends at `end` (or the file end)."""

    def tamper(root: Path) -> None:
        path = root / rel
        text = path.read_text(encoding="utf-8")
        start_a = text.index(f"## Preloaded skill: {first}\n")
        start_b = text.index(f"## Preloaded skill: {second}\n")
        stop = text.index(end, start_b) if end else len(text)
        block_a, block_b = text[start_a:start_b], text[start_b:stop]
        body_a, body_b = block_a.rstrip("\n"), block_b.rstrip("\n")
        path.write_text(
            text[:start_a] + body_b + "\n\n" + body_a + block_b[len(body_b) :] + text[stop:],
            encoding="utf-8",
        )

    return tamper


def delete(rel: str) -> Callable[[Path], None]:
    def tamper(root: Path) -> None:
        (root / rel).unlink()

    return tamper


def toggle_exec(rel: str) -> Callable[[Path], None]:
    def tamper(root: Path) -> None:
        path = root / rel
        path.chmod(path.stat().st_mode ^ 0o111)

    return tamper


def create(rel: str, text: str) -> Callable[[Path], None]:
    def tamper(root: Path) -> None:
        (root / rel).write_text(text, encoding="utf-8")

    return tamper


def create_in(rel: str, text: str) -> Callable[[Path], None]:
    """Like `create`, making the parent folder first."""

    def tamper(root: Path) -> None:
        (root / rel).parent.mkdir(parents=True, exist_ok=True)
        (root / rel).write_text(text, encoding="utf-8")

    return tamper


def _codex_catalog(data: dict) -> None:
    data["plugins"][0]["source"] = {"source": "local", "path": "./ports/codex/other"}


def _copilot_catalog(data: dict) -> None:
    data["plugins"] = []


# (id, tamper, fragment(s) the verifier's own lines must contain: one line per fragment)
CASES: list[tuple[str, Callable[[Path], None], str | tuple[str, ...]]] = [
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
        f"{COPILOT_FIXER}: model is 'bogus', expected",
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
        "codex-environment-variant",
        sub(CODEX_FIXER, "Run checks with a ten-minute limit", "Run checks without a limit"),
        "instructions do not start with the transformed Claude body",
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
        "codex-preloaded-skill-missing",
        sub(CODEX_ARCHITECT, "## Preloaded skill: decision-records", "## Preloaded skill: x"),
        f"{CODEX_ARCHITECT}: preloaded skill 'decision-records' is missing or out of order",
    ),
    (
        "codex-preloaded-skill-order",
        swap_sections(
            CODEX_ARCHITECT,
            "architecture-principles",
            "decision-records",
            "\nUse only these tools:",
        ),
        f"{CODEX_ARCHITECT}: preloaded skill 'decision-records' is missing or out of order",
    ),
    (
        "copilot-preloaded-skill-order",
        swap_sections(COPILOT_ARCHITECT, "architecture-principles", "decision-records", None),
        f"{COPILOT_ARCHITECT}: preloaded skill 'decision-records' is missing or out of order",
    ),
    (
        "copilot-command-keys",
        sub(COPILOT_BRIEF, "disable-model-invocation: true\n", ""),
        f"{COPILOT_BRIEF}: frontmatter keys is",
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
        sub(CODEX_BRIEF, "Arguments hint:", "Hint:"),
        f"{CODEX_BRIEF}: first body line is 'Hint:",
    ),
    (
        "codex-openai-yaml",
        create(f"{CODEX}/skills/brief/agents/openai.yaml", "policy:\n  other: true\n"),
        f"{CODEX}/skills/brief/agents/openai.yaml: content is 'policy:\\n  other: true",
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
        "codex-manifest-hooks-key",
        edit_json(f"{CODEX}/.codex-plugin/plugin.json", lambda d: d.update(hooks="./x.json")),
        "hooks is './x.json'",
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
        "user-config/offload-policy.copilot.md: first line is '<!-- Made by",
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
        "antigravity-agent-undocumented-key",
        sub(AG_FIXER, "mainAgent: false\n", "mainAgent: false\nbogus: 1\n"),
        f"{AG_FIXER}: frontmatter keys is",
    ),
    (
        "antigravity-agent-undocumented-tool",
        sub(AG_FIXER, '"run_command"', '"run_command", "bogus_tool"'),
        f"{AG_FIXER}: tools ['bogus_tool'] are not among the ids this port emits",
    ),
    (
        "antigravity-researcher-without-search-web",
        sub(AG_RESEARCHER, '"search_web"', '"run_command"'),
        f"{AG_RESEARCHER}: search_web is missing on a web agent",
    ),
    (
        "antigravity-search-web-on-non-web-agent",
        sub(AG_FIXER, '"edit_file"]', '"edit_file", "search_web"]'),
        f"{AG_FIXER}: search_web is present on a non-web agent",
    ),
    (
        "antigravity-main-agent",
        sub(AG_FIXER, "mainAgent: false", "mainAgent: true"),
        f"{AG_FIXER}: mainAgent is True, expected False",
    ),
    (
        "antigravity-model-tier",
        sub(AG_FIXER, 'model: "inherit"', 'model: "pro"'),
        f"{AG_FIXER}: model is 'pro', expected 'inherit'",
    ),
    (
        "antigravity-agent-unquoted-description",
        sub(AG_FIXER, 'description: "', 'description: x: "'),
        f"{AG_FIXER}: frontmatter value of 'description' is not valid YAML",
    ),
    (
        "antigravity-read-only-rule-removed",
        sub(AG_ARCHITECT, "\n" + AG_READ_ONLY_RULE, ""),
        f"{AG_ARCHITECT}: read-only rule is missing or present on an agent that may edit",
    ),
    (
        "antigravity-read-only-rule-on-writing-agent",
        append(AG_FIXER, "\n" + AG_READ_ONLY_RULE + "\n"),
        f"{AG_FIXER}: read-only rule is missing or present on an agent that may edit",
    ),
    (
        "antigravity-preloaded-skill-order",
        swap_sections(
            AG_ARCHITECT, "architecture-principles", "decision-records", "\n## Read-only"
        ),
        f"{AG_ARCHITECT}: preloaded skill 'decision-records' is missing or out of order",
    ),
    (
        "antigravity-command-invocation-false",
        sub(AG_BRIEF, "disable-model-invocation: true", "disable-model-invocation: false"),
        f"{AG_BRIEF}: disable-model-invocation is False, expected True",
    ),
    (
        "antigravity-manifest-name",
        edit_json(AG_MANIFEST, lambda d: d.update(name="other")),
        f"{AG_MANIFEST}: name is 'other', expected 'agent-skills'",
    ),
    (
        "antigravity-manifest-version",
        edit_json(AG_MANIFEST, lambda d: d.update(version="0.0.1")),
        f"{AG_MANIFEST}: version is '0.0.1', expected",
    ),
    (
        "antigravity-skill-description-too-long",
        sub(
            f"{ANTIGRAVITY}/skills/api-design/SKILL.md",
            "description: ",
            "description: " + "x" * 1100 + " ",
        ),
        f"{ANTIGRAVITY}/skills/api-design/SKILL.md: description is over 1024 characters",
    ),
    (
        "antigravity-routing-over-size-limit",
        append(AG_ROUTING, "x" * 24000),
        f"{AG_ROUTING}: is ",
    ),
    (
        "antigravity-source-agent-unmapped-model",
        sub("plugins/agent-skills/agents/fixer.md", "model: sonnet", "model: mystery"),
        "plugins/agent-skills/agents/fixer.md: model 'mystery' has no antigravity tier in shared/models.toml",
    ),
    (
        "antigravity-agent-stale-token",
        append(AG_FIXER, "\n${CLAUDE_PLUGIN_ROOT}\n"),
        f"{AG_FIXER}: still contains the Claude-only token '${{CLAUDE_",
    ),
    (
        "antigravity-reference-stale-token",
        append(AG_SKILLS_REF, "\n${CLAUDE_SKILL_DIR}\n"),
        f"{AG_SKILLS_REF}: still contains the Claude-only token '${{CLAUDE_",
    ),
    (
        "antigravity-command-invocation-field",
        sub(AG_BRIEF, "disable-model-invocation: true\n", ""),
        f"{AG_BRIEF}: frontmatter keys is",
    ),
    (
        "antigravity-command-description-prefix",
        sub(
            AG_BRIEF,
            "Runs only when the user types its slash command; never invoke it on your own. ",
            "",
        ),
        f"{AG_BRIEF}: description does not open with the user-only rule",
    ),
    (
        "antigravity-manifest-key",
        edit_json(f"{ANTIGRAVITY}/plugin.json", lambda d: d.update(skills="./skills")),
        f"{ANTIGRAVITY}/plugin.json: keys ['skills'] are not documented",
    ),
    (
        "antigravity-routing-preamble",
        sub("user-config/routing.antigravity.md", "trigger: always_on", "trigger: model_decision"),
        'user-config/routing.antigravity.md: first line is "(missing preamble',
    ),
    (
        "antigravity-rules-folder",
        create_in(f"{ANTIGRAVITY}/rules/x.md", "x\n"),
        f"{ANTIGRAVITY}/rules: not allowed",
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
        (
            "plugins/agent-skills/agents/fixer.md: tool 'Bogus' is not in TOOL_MAP",
            "plugins/agent-skills/agents/fixer.md: tool 'Bogus' is not in TOOL_CAPABILITY",
        ),
    ),
    (
        "memory-agent-unmapped-model",
        sub("plugins/memory/agents/memory-curator.md", "model: haiku", "model: mystery"),
        "plugins/memory/agents/memory-curator.md: model 'mystery' is not in MODEL_MAP",
    ),
]

# Only `drift()` sees these: the verifier reads the tree back through the same files it compares.
DRIFT_CASES: list[tuple[str, Callable[[Path], None], str]] = [
    (
        "drift-deleted-generated-file",
        delete(f"{CODEX}/skills/api-design/SKILL.md"),
        f"{CODEX}/skills/api-design/SKILL.md: missing",
    ),
    (
        "drift-extra-generated-file",
        create(f"{CODEX}/skills/api-design/stray.md", "x\n"),
        f"{CODEX}/skills/api-design/stray.md: extra file, not generated",
    ),
    (
        "drift-executable-bit",
        toggle_exec(OUTLINE),
        f"{OUTLINE}: executable bit differs",
    ),
    (
        "drift-codex-hook-script-content",
        append(f"{CODEX}/hooks/offload-policy.sh", "# tamper\n"),
        f"{CODEX}/hooks/offload-policy.sh: differs from the generated version",
    ),
    (
        "drift-codex-hook-script-executable-bit",
        toggle_exec(f"{CODEX}/hooks/offload-policy.sh"),
        f"{CODEX}/hooks/offload-policy.sh: executable bit differs",
    ),
    (
        "drift-codex-hook-json",
        sub(f"{CODEX}/hooks/codex.json", "SessionStart", "Stop"),
        f"{CODEX}/hooks/codex.json: differs from the generated version",
    ),
    (
        "drift-codex-hook-policy-banner",
        append(f"{CODEX}/hooks/offload-policy.md", "<!-- banner -->\n"),
        f"{CODEX}/hooks/offload-policy.md: differs from the generated version",
    ),
    (
        "drift-antigravity-deleted-file",
        delete(AG_BRIEF),
        f"{AG_BRIEF}: missing",
    ),
    (
        "drift-antigravity-extra-file",
        create(f"{ANTIGRAVITY}/skills/brief/stray.md", "x\n"),
        f"{ANTIGRAVITY}/skills/brief/stray.md: extra file, not generated",
    ),
    (
        "drift-antigravity-executable-bit",
        toggle_exec(AG_OUTLINE),
        f"{AG_OUTLINE}: executable bit differs",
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
    name: str, tamper: Callable[[Path], None], fragment: str | tuple[str, ...], repo_copy: Path
) -> None:
    tamper(repo_copy)
    result = _run_check(repo_copy)
    _dump(name, result)
    assert result.returncode == 1, result.stdout + result.stderr
    own = [ln for ln in result.stdout.splitlines() if not ln.endswith(DRIFT_SUFFIX)]
    for part in (fragment,) if isinstance(fragment, str) else fragment:
        assert any(part in ln for ln in own), f"no verifier line with {part!r}:\n{result.stdout}"


@pytest.mark.slow
@pytest.mark.parametrize(
    ("name", "tamper", "fragment"), DRIFT_CASES, ids=[c[0] for c in DRIFT_CASES]
)
def test_check_reports_drift(
    name: str, tamper: Callable[[Path], None], fragment: str, repo_copy: Path
) -> None:
    tamper(repo_copy)
    result = _run_check(repo_copy)
    _dump(name, result)
    assert result.returncode == 1, result.stdout + result.stderr
    drift_lines = [ln for ln in result.stdout.splitlines() if ln.endswith(DRIFT_SUFFIX)]
    assert any(fragment in ln for ln in drift_lines), (
        f"no drift line with {fragment!r}:\n{result.stdout}"
    )
