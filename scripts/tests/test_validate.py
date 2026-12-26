"""One negative test per rule of scripts/validate.py: each mutates the mini repo once and expects exactly one error."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest
import validate
from conftest import EXTRA_AGENT, MEMORY_AGENT, MEMORY_SKILL, SKILL, run_checks
from gitrepo import commit_and_tag

PLUGIN = "plugins/agent-skills"
PLUGIN_JSON = f"{PLUGIN}/.claude-plugin/plugin.json"
SKILL_MD = f"{PLUGIN}/skills/{SKILL}/SKILL.md"
THIRD_PERSON = f"{SKILL_MD}: description must be third person (found 'we')"
AGENT_MD = f"{PLUGIN}/agents/{EXTRA_AGENT}.md"
WORKER_MD = f"{PLUGIN}/agents/fixer.md"
EXTRA_CMD = f"{PLUGIN}/commands/{EXTRA_AGENT}.md"
OFFLOAD_CMD = f"{PLUGIN}/commands/offload.md"
GRADERS = f"{PLUGIN}/evals"
MEMORY = "plugins/memory"
MEMORY_AGENT_MD = f"{MEMORY}/agents/{MEMORY_AGENT}.md"
MEMORY_SKILL_MD = f"{MEMORY}/skills/{MEMORY_SKILL}/SKILL.md"


def edit(root: Path, rel: str, old: str, new: str) -> None:
    path = root / rel
    text = path.read_text(encoding="utf-8")
    assert old in text, f"{old!r} not in {rel}"
    path.write_text(text.replace(old, new, 1), encoding="utf-8")


def put(root: Path, rel: str, text: str) -> None:
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def test_mini_repo_is_valid(mini_repo):
    assert run_checks(mini_repo) == []


# --- skills ---------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("old", "new", "expected"),
    [
        pytest.param(
            f"name: {SKILL}",
            "name: other",
            f"{SKILL_MD}: frontmatter name must be '{SKILL}'",
            id="test_skill_name_differs_from_folder",
        ),
        pytest.param(
            "Explains the demo. Use when a demo is needed.",
            "Explains the demo.",
            f"{SKILL_MD}: description must state its trigger ('Use when…')",
            id="test_description_without_trigger",
        ),
        pytest.param(
            "Explains the demo.",
            "Explains what we do.",
            THIRD_PERSON,
            id="test_description_first_person",
        ),
        pytest.param(
            "Explains the demo.",
            "Explains what do we know about X.",
            THIRD_PERSON,
            id="test_unquoted_we_fails",
        ),
        pytest.param(
            "Explains the demo. Use when",
            "Use when",
            f"{SKILL_MD}: description must say what it does before 'Use when…'",
            id="test_description_starts_with_trigger",
        ),
        pytest.param(
            "Use when a demo",
            "Use proactively when a demo",
            f"{SKILL_MD}: only offload workers may say 'Use proactively' (ADR 0010)",
            id="test_skill_says_use_proactively",
        ),
        pytest.param(
            "Body.\n",
            "See [x](references/missing.md).\n",
            f"{SKILL_MD}: broken link 'references/missing.md'",
            id="test_broken_relative_link",
        ),
    ],
)
def test_skill_edit_is_reported(mini_repo, old, new, expected):
    edit(mini_repo, SKILL_MD, old, new)
    assert run_checks(mini_repo) == [expected]


@pytest.mark.parametrize(
    "new",
    [
        pytest.param(
            'Explains the demo for questions such as "what do we know about X".',
            id="test_quoted_we_passes",
        ),
        pytest.param("Explains “what we do”.", id="test_curly_quoted_we_passes"),
    ],
)
def test_we_in_quotes_passes(mini_repo, new):
    edit(mini_repo, SKILL_MD, "Explains the demo.", new)
    assert run_checks(mini_repo) == []


def test_quoted_phrase_only_is_stripped(mini_repo):
    for desc in (
        '"Explains what we do. Use when asked."',  # whole description quoted
        'Explains "x. Explains what we do. Use when "a" asked.',  # unbalanced quotes
        'Explains "' + "we " * 30 + '". Use when asked.',  # phrase over 60 characters
    ):
        edit(mini_repo, SKILL_MD, "Explains the demo. Use when a demo is needed.", desc)
        errors = run_checks(mini_repo)
        assert f"{SKILL_MD}: description must be third person (found 'we')" in errors, desc
        edit(mini_repo, SKILL_MD, desc, "Explains the demo. Use when a demo is needed.")


def test_description_over_max_length(mini_repo):
    edit(mini_repo, SKILL_MD, "Explains the demo.", "Explains the demo" + " a" * 600 + ".")
    desc = (mini_repo / SKILL_MD).read_text().splitlines()[2].removeprefix("description: ")
    assert run_checks(mini_repo) == [f"{SKILL_MD}: description {len(desc)} chars > 1024"]


def test_skill_name_format(mini_repo):
    (mini_repo / PLUGIN / "skills" / SKILL).rename(mini_repo / PLUGIN / "skills" / "Bad_Name")
    edit(mini_repo, f"{PLUGIN}/skills/Bad_Name/SKILL.md", f"name: {SKILL}", "name: Bad_Name")
    edit(mini_repo, "README.md", f"| `{SKILL}` |", "| `Bad_Name` |")
    bad = f"{PLUGIN}/skills/Bad_Name/SKILL.md"
    silent = f"{GRADERS}/no-trigger/neg-demo/graders/silent.md"
    fired = f"{GRADERS}/trigger/{SKILL}/graders/fired.md"
    assert (
        run_checks(mini_repo)
        == [
            f"{bad}: name must be <= 64 chars of lowercase letters, digits, hyphens",
            f"{silent}: pattern names unknown skill '{SKILL}'",  # the graders still name the renamed skill
            f"{silent}: no-trigger pattern misses skill(s) Bad_Name",
            f"{fired}: pattern names unknown skill '{SKILL}'",
        ]
    )


def test_skill_over_line_budget(mini_repo):
    edit(mini_repo, SKILL_MD, "Body.\n", "Body.\n" + "line\n" * 150)
    lines = len((mini_repo / SKILL_MD).read_text().splitlines())
    assert run_checks(mini_repo) == [f"{SKILL_MD}: {lines} lines > 150"]


def test_reference_nested_folder(mini_repo):
    put(mini_repo, f"{PLUGIN}/skills/{SKILL}/references/deep/inner.md", "Inner.\n")
    assert run_checks(mini_repo) == [
        f"{PLUGIN}/skills/{SKILL}/references/deep: nested folder in references/ (keep it one level deep)"
    ]


def test_long_reference_without_contents(mini_repo):
    ref = f"{PLUGIN}/skills/{SKILL}/references/long.md"
    put(mini_repo, ref, "# Long\n" + "line\n" * 100)
    assert run_checks(mini_repo) == [
        f"{ref}: > 100 lines without a '## Contents' heading in the first 15"
    ]


def test_long_reference_with_contents_passes(mini_repo):
    put(
        mini_repo,
        f"{PLUGIN}/skills/{SKILL}/references/long.md",
        "# Long\n\n## Contents\n\n" + "line\n" * 100,
    )
    assert run_checks(mini_repo) == []


def test_reference_links_another_reference(mini_repo):
    base = f"{PLUGIN}/skills/{SKILL}/references"
    put(mini_repo, f"{base}/a.md", "See [b](b.md).\n")
    put(mini_repo, f"{base}/b.md", "B.\n")
    assert run_checks(mini_repo) == [
        f"{base}/a.md: links another reference 'b.md' (link it from SKILL.md)"
    ]


# --- agents ---------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("rel", "old", "new", "expected"),
    [
        pytest.param(
            AGENT_MD,
            "tools: [Read, Grep]\n",
            "",
            f"{AGENT_MD}: missing 'tools'",
            id="test_agent_without_tools",
        ),
        pytest.param(
            AGENT_MD,
            "effort: low\n",
            "",
            f"{AGENT_MD}: missing 'effort'",
            id="test_agent_missing_effort",
        ),
        pytest.param(
            AGENT_MD,
            f"name: {EXTRA_AGENT}",
            "name: other",
            f"{AGENT_MD}: frontmatter name must be '{EXTRA_AGENT}'",
            id="test_agent_name_differs_from_file",
        ),
        pytest.param(
            WORKER_MD,
            "maxTurns: 10\n",
            "",
            f"{WORKER_MD}: worker must set 'maxTurns' to a positive integer",
            id="test_worker_without_max_turns",
        ),
        pytest.param(
            WORKER_MD,
            "maxTurns: 10",
            "maxTurns: 0",
            f"{WORKER_MD}: 'maxTurns' must be a positive integer (got '0')",
            id="test_worker_with_zero_max_turns",
        ),
        pytest.param(
            AGENT_MD,
            "effort: low",
            "effort: xhigh",
            f"{AGENT_MD}: 'effort' must be high | low | medium (got 'xhigh')",
            id="test_agent_effort_outside_allowed_set",
        ),
        pytest.param(
            AGENT_MD,
            "effort: low",
            "effort: low\nomitClaudeMd: maybe",
            f"{AGENT_MD}: 'omitClaudeMd' must be true or false",
            id="test_agent_omit_claude_md_not_boolean",
        ),
        pytest.param(
            AGENT_MD,
            "effort: low",
            "effort:\n  - low",
            f"{AGENT_MD}: 'effort' must be high | low | medium (got ['low'])",
            id="test_agent_effort_as_list_is_reported_not_crashing",
        ),
        pytest.param(
            AGENT_MD,
            "effort: low",
            "effort: low\nmaxTurns: ²",
            f"{AGENT_MD}: 'maxTurns' must be a positive integer (got '²')",
            id="test_agent_max_turns_non_ascii_digit",
        ),
        pytest.param(
            AGENT_MD,
            "Use when asked for it.",
            "Use proactively when asked for it.",
            f"{AGENT_MD}: only offload workers may say 'Use proactively' (ADR 0010)",
            id="test_non_worker_says_use_proactively",
        ),
    ],
)
def test_agent_edit_is_reported(mini_repo, rel, old, new, expected):
    edit(mini_repo, rel, old, new)
    assert run_checks(mini_repo) == [expected]


def test_agent_invalid_model(mini_repo):
    edit(mini_repo, AGENT_MD, "model: haiku", "model: gpt")
    edit(mini_repo, "README.md", f"| `{EXTRA_AGENT}` | haiku |", f"| `{EXTRA_AGENT}` | gpt |")
    assert run_checks(mini_repo) == [
        f"{AGENT_MD}: 'model' must be fable | haiku | inherit | opus | sonnet or a full claude- id (got 'gpt')"
    ]


def test_agent_full_model_id_passes(mini_repo):
    edit(mini_repo, AGENT_MD, "model: haiku", "model: claude-haiku-4-5")
    edit(
        mini_repo,
        "README.md",
        f"| `{EXTRA_AGENT}` | haiku |",
        f"| `{EXTRA_AGENT}` | claude-haiku-4-5 |",
    )
    assert run_checks(mini_repo) == []


def test_check_ports_does_not_repeat_an_error_already_found(mini_repo, monkeypatch):
    line = f"{AGENT_MD}: 'effort' must be high | low | medium (got 'xhigh')"
    fake = subprocess.CompletedProcess([], 1, stdout=f"{line}\nother\n", stderr="")
    monkeypatch.setattr(validate.subprocess, "run", lambda *a, **k: fake)
    errors = [line]
    validate.check_ports(errors)
    assert errors == [line, "other"]


def test_check_ports_keeps_its_own_repeated_lines(mini_repo, monkeypatch):
    fake = subprocess.CompletedProcess([], 1, stdout="other\nother\n", stderr="")
    monkeypatch.setattr(validate.subprocess, "run", lambda *a, **k: fake)
    errors: list[str] = []
    validate.check_ports(errors)
    assert errors == ["other", "other"]


def make_read_only(root: Path, tools: str = "[Read, Grep]", omit: bool = True) -> None:
    put(
        root,
        AGENT_MD,
        f"---\nname: {EXTRA_AGENT}\ndescription: Runs the job. Read-only. Use when asked for it.\ntools: {tools}\n"
        f"disallowedTools: [Edit, Write, NotebookEdit]\neffort: low\nmodel: haiku\n"
        + ("omitClaudeMd: true\n" if omit else "")
        + "---\nBody.\n",
    )


def test_read_only_agent_valid(mini_repo):
    make_read_only(mini_repo)
    assert run_checks(mini_repo) == []


@pytest.mark.parametrize(
    ("kwargs", "expected"),
    [
        pytest.param(
            {"tools": "[Read, Edit]"},
            f"{AGENT_MD}: Read-only agent must not grant Edit in tools",
            id="test_read_only_agent_grants_edit",
        ),
        pytest.param(
            {"omit": False},
            f"{AGENT_MD}: Read-only agent must set omitClaudeMd: true",
            id="test_read_only_agent_without_omit_claude_md",
        ),
    ],
)
def test_read_only_agent_edit_is_reported(mini_repo, kwargs, expected):
    make_read_only(mini_repo, **kwargs)
    assert run_checks(mini_repo) == [expected]


def test_read_only_agent_without_disallowed_tools(mini_repo):
    make_read_only(mini_repo)
    edit(
        mini_repo,
        AGENT_MD,
        "disallowedTools: [Edit, Write, NotebookEdit]\n",
        "disallowedTools: [Edit]\n",
    )
    assert run_checks(mini_repo) == [
        f"{AGENT_MD}: Read-only agent must list NotebookEdit, Write in disallowedTools"
    ]


def test_agent_preloads_unknown_skill(mini_repo):
    edit(mini_repo, AGENT_MD, "model: haiku\n", "model: haiku\nskills: [ghost]\n")
    edit(
        mini_repo,
        "README.md",
        f"| `{EXTRA_AGENT}` | haiku | — |",
        f"| `{EXTRA_AGENT}` | haiku | ghost |",
    )
    assert run_checks(mini_repo) == [f"{AGENT_MD}: preloads unknown skill 'ghost'"]


def test_agent_over_line_budget(mini_repo):
    edit(mini_repo, AGENT_MD, "Body.\n", "Body.\n" + "line\n" * 120)
    lines = len((mini_repo / AGENT_MD).read_text().splitlines())
    assert run_checks(mini_repo) == [f"{AGENT_MD}: {lines} lines > 120"]


def test_worker_agent_file_missing(mini_repo):
    (mini_repo / WORKER_MD).unlink()
    assert run_checks(mini_repo) == [
        f"{WORKER_MD}: worker 'fixer' has no agent file",
        f"{PLUGIN}/commands/offload.md: references unknown agent/skill 'fixer'",
        f"{GRADERS}/no-trigger/neg-demo/graders/silent.md: pattern names unknown agent 'fixer'",
        "README.md: Agents table has extra row 'fixer' (no such item in the plugin)",
    ]


# --- commands -------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("cmd", "old", "new", "expected"),
    [
        pytest.param(
            EXTRA_CMD,
            " $ARGUMENTS",
            "",
            f"{EXTRA_CMD}: body must use $ARGUMENTS",
            id="test_command_without_arguments",
        ),
        pytest.param(
            EXTRA_CMD,
            "description: A command.\n",
            "",
            f"{EXTRA_CMD}: missing 'description'",
            id="test_command_without_description",
        ),
        pytest.param(
            EXTRA_CMD,
            'argument-hint: "[task]"\n',
            "",
            f"{EXTRA_CMD}: missing 'argument-hint'",
            id="test_command_without_argument_hint",
        ),
        pytest.param(
            EXTRA_CMD,
            "disable-model-invocation: true",
            "disable-model-invocation: false",
            f"{EXTRA_CMD}: commands must set disable-model-invocation: true (user-only)",
            id="test_command_model_invocable",
        ),
        pytest.param(
            EXTRA_CMD,
            f"agent-skills:{EXTRA_AGENT}",
            "agent-skills:" + SKILL,
            f"{AGENT_MD}: no command names 'agent-skills:{EXTRA_AGENT}'",
            id="test_non_worker_agent_without_command",
        ),
        pytest.param(
            EXTRA_CMD,
            "Run ",
            "Run agent-skills:ghost and ",
            f"{EXTRA_CMD}: references unknown agent/skill 'ghost'",
            id="test_command_names_unknown_agent",
        ),
        pytest.param(
            OFFLOAD_CMD,
            "| agent-skills:fixer |",
            "",
            f"{OFFLOAD_CMD}: no row for worker 'agent-skills:fixer'",
            id="test_offload_command_misses_worker_row",
        ),
    ],
)
def test_command_edit_is_reported(mini_repo, cmd, old, new, expected):
    edit(mini_repo, cmd, old, new)
    assert run_checks(mini_repo) == [expected]


# --- eval graders and offload policy --------------------------------------------------------------------------


def test_trigger_grader_names_unknown_agent(mini_repo):
    grader = f"{GRADERS}/trigger/{SKILL}/graders/fired.md"
    # a trigger grader through subagent_type: same function, agent group
    put(
        mini_repo,
        grader,
        "---\ntype: regex\npattern: 'subagent_type\\W{1,8}(agent-skills:)?ghost\\b'\n---\n",
    )
    assert run_checks(mini_repo) == [f"{grader}: pattern names unknown agent 'ghost'"]


def test_trigger_grader_names_unknown_skill(mini_repo):
    grader = f"{GRADERS}/trigger/{SKILL}/graders/fired.md"
    edit(mini_repo, grader, SKILL, "ghost")
    assert run_checks(mini_repo) == [f"{grader}: pattern names unknown skill 'ghost'"]


def test_no_trigger_grader_misses_agent(mini_repo):
    grader = f"{GRADERS}/no-trigger/neg-demo/graders/silent.md"
    edit(mini_repo, grader, f"|{EXTRA_AGENT}", "")
    assert run_checks(mini_repo) == [f"{grader}: no-trigger pattern misses agent(s) {EXTRA_AGENT}"]


def test_no_trigger_grader_misses_skill(mini_repo):
    grader = f"{GRADERS}/no-trigger/neg-demo/graders/silent.md"
    edit(mini_repo, grader, f"({SKILL})", "(other-skill)")
    errors = run_checks(mini_repo)
    assert errors == [
        f"{grader}: pattern names unknown skill 'other-skill'",
        f"{grader}: no-trigger pattern misses skill(s) {SKILL}",
    ]


def test_worker_routing_requires_chain_case(mini_repo):
    case = f"{GRADERS}/offload/general-worker-chain/case.yaml"
    put(mini_repo, "user-config/routing.md", "| Work | Use `agent-skills:general-worker` |")
    assert f"{case}: missing general-worker routing eval" in run_checks(mini_repo)


def test_worker_chain_rejects_stale_routing(mini_repo):
    case = f"{GRADERS}/offload/general-worker-chain/case.yaml"
    put(mini_repo, case, "append_system_prompt: |\n  - Delegate an episode\n  stale row\n")
    put(mini_repo, "user-config/routing.md", "| Work | Use `agent-skills:general-worker` |")
    put(mini_repo, "user-config/offload-policy.md", "- Delegate an episode")
    errors = run_checks(mini_repo)
    assert (
        f"{case}: embed the current delegation threshold and general-worker routing row" in errors
    )


def test_policy_embed_differs(mini_repo):
    case = f"{GRADERS}/offload/summarizer-with-policy/case.yaml"
    edit(mini_repo, "user-config/offload-policy.md", "x", "changed")
    assert run_checks(mini_repo) == [
        f"{case}: append_system_prompt differs from user-config/offload-policy.md (first difference at line 1)"
    ]


def test_policy_embed_missing_block(mini_repo):
    case = f"{GRADERS}/offload/summarizer-with-policy/case.yaml"
    put(mini_repo, case, "name: x\n")
    assert run_checks(mini_repo) == [
        f"{case}: no 'append_system_prompt: |' block (it must embed the offload policy)"
    ]


def test_policy_file_missing(mini_repo):
    (mini_repo / "user-config" / "offload-policy.md").unlink()
    assert run_checks(mini_repo) == [
        "user-config/offload-policy.md: missing (offload with-policy evals embed it)",
        "user-config/offload-policy.md: public path is missing (ADR 0026)",
    ]


# --- README catalog -------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("old", "new", "expected"),
    [
        pytest.param(
            f"| `{EXTRA_AGENT}` | haiku | — | does it |\n",
            "",
            f"README.md: Agents table is missing a row for '{EXTRA_AGENT}'",
            id="test_readme_catalog_missing_agent",
        ),
        pytest.param(
            f"| `{SKILL}` | does it |",
            f"| `{SKILL}` | does it |\n| `ghost` | does it |",
            "README.md: Skills table has extra row 'ghost' (no such item in the plugin)",
            id="test_readme_catalog_extra_skill",
        ),
        pytest.param(
            f"| `{EXTRA_AGENT}` | haiku |",
            f"| `{EXTRA_AGENT}` | opus |",
            f"README.md: Agents table: '{EXTRA_AGENT}' has model 'opus', frontmatter says 'haiku'",
            id="test_readme_catalog_wrong_model",
        ),
        pytest.param(
            f"| `{EXTRA_AGENT}` | haiku | — |",
            f"| `{EXTRA_AGENT}` | haiku | {SKILL} |",
            f"README.md: Agents table: '{EXTRA_AGENT}' preloads ['{SKILL}'], frontmatter says []",
            id="test_readme_catalog_wrong_preloads",
        ),
        pytest.param(
            f"| `/agent-skills:{EXTRA_AGENT}` | does it |\n",
            "",
            f"README.md: Commands table is missing a row for '{EXTRA_AGENT}'",
            id="test_readme_catalog_missing_command",
        ),
    ],
)
def test_readme_catalog_edit_is_reported(mini_repo, old, new, expected):
    edit(mini_repo, "README.md", old, new)
    assert run_checks(mini_repo) == [expected]


# --- public paths and versions --------------------------------------------------------------------------------


def test_public_path_missing(mini_repo):
    (mini_repo / "LICENSE").unlink()
    assert run_checks(mini_repo) == ["LICENSE: public path is missing (ADR 0026)"]


def test_catalog_source_path_missing(mini_repo):
    (mini_repo / PLUGIN / ".claude-plugin" / "plugin.json").unlink()
    errors = run_checks(mini_repo)
    assert f"{PLUGIN}/.claude-plugin/plugin.json: missing or not valid JSON" in errors


def test_readme_anchor_missing(mini_repo):
    edit(mini_repo, "README.md", "## Update\n\n", "")
    assert run_checks(mini_repo) == ["README.md: missing heading '## Update' (ADR 0026)"]


@pytest.mark.parametrize(
    ("new", "expected"),
    [
        pytest.param(
            "1.1.0",
            f"{PLUGIN}/CHANGELOG.md: no heading '## [1.1.0] - YYYY-MM-DD' (ADR 0027)",
            id="test_version_without_changelog_entry",
        ),
        pytest.param(
            "1.0",
            f"{PLUGIN_JSON}: 'version' is '1.0', expected SemVer X.Y.Z (ADR 0027)",
            id="test_version_not_semver",
        ),
    ],
)
def test_version_edit_is_reported(mini_repo, new, expected):
    edit(mini_repo, PLUGIN_JSON, "1.0.0", new)
    assert run_checks(mini_repo) == [expected]


def test_changelog_missing(mini_repo):
    (mini_repo / PLUGIN / "CHANGELOG.md").unlink()
    assert run_checks(mini_repo) == [f"{PLUGIN}/CHANGELOG.md: missing (ADR 0027)"]


def test_marketplace_entry_carries_version(mini_repo):
    rel = ".claude-plugin/marketplace.json"
    put(
        mini_repo,
        rel,
        json.dumps({
            "plugins": [
                {"name": "agent-skills", "source": "./plugins/agent-skills", "version": "1.0.0"}
            ]
        }),
    )
    assert run_checks(mini_repo) == [
        f"{rel}: entry 'agent-skills' carries 'version'; plugin.json is the only source (ADR 0027)"
    ]


# --- frontmatter, version_key, block_scalar -------------------------------------------------------------------


def test_parse_frontmatter_values():
    fm = validate.parse_frontmatter(
        "---\nname: x\ndescription: 'quoted: value'\ntools: [Read, \"Grep\"]\nskills:\n  - a\n  - b\nargument-hint: [x]\n---\nbody\n"
    )
    assert fm == {
        "name": "x",
        "description": "quoted: value",
        "tools": ["Read", "Grep"],
        "skills": ["a", "b"],
        "argument-hint": "[x]",
    }


@pytest.mark.parametrize(
    ("text", "message"),
    [
        ("name: x\n", "missing frontmatter"),
        ("---\nname: x\n", "unterminated frontmatter"),
        ("---\ndescription: |\n  text\n---\n", "uses a YAML block scalar"),
        ("---\ndescription: a\n  continued\n---\n", "cannot read indented line"),
        ("---\njust text\n---\n", "expected 'key: value'"),
    ],
)
def test_parse_frontmatter_malformed(text, message):
    with pytest.raises(validate.FrontmatterError, match=message):
        validate.parse_frontmatter(text)


def test_version_key_orders_versions():
    key = validate.version_key
    assert key("1.10.0") > key("1.9.0")
    assert key("1.0.0-rc.1") < key("1.0.0")
    assert key("1.0.0-alpha") < key("1.0.0-beta")


def test_block_scalar_decodes_literal_block():
    text = "a:\n  key: |\n    one\n\n    two\n  other: x\n"
    assert validate.block_scalar(text, "key") == "one\n\ntwo"
    assert validate.block_scalar(text, "absent") is None


# --- rules over every plugin (A9) -----------------------------------------------------------------------------


def test_memory_agent_invalid_model(mini_repo):
    edit(mini_repo, MEMORY_AGENT_MD, "model: haiku", "model: gpt")
    assert run_checks(mini_repo) == [
        f"{MEMORY_AGENT_MD}: 'model' must be fable | haiku | inherit | opus | sonnet or a full claude- id (got 'gpt')"
    ]


def test_memory_skill_second_person_description(mini_repo):
    edit(mini_repo, MEMORY_SKILL_MD, "Keeps notes.", "You keep notes.")
    assert run_checks(mini_repo) == [
        f"{MEMORY_SKILL_MD}: description must be third person (found 'You')"
    ]


def test_memory_agent_preloads_skill_of_another_plugin(mini_repo):
    edit(mini_repo, MEMORY_AGENT_MD, f"skills: [{MEMORY_SKILL}]", f"skills: [{SKILL}]")
    assert run_checks(mini_repo) == [f"{MEMORY_AGENT_MD}: preloads unknown skill '{SKILL}'"]


def test_memory_agent_without_command_passes(mini_repo):
    assert not list((mini_repo / MEMORY / "commands").glob("*")), (
        "fixture gives the memory plugin no commands"
    )
    assert run_checks(mini_repo) == []


def test_memory_agent_and_skill_say_use_proactively_fail(mini_repo):
    # the rule is repo-wide (CLAUDE.md, ADR 0007, 0010): only the agent-skills workers may say it
    edit(mini_repo, MEMORY_AGENT_MD, "Use when asked for it.", "Use proactively when asked for it.")
    edit(mini_repo, MEMORY_SKILL_MD, "Use when a note", "Use proactively when a note")
    assert sorted(run_checks(mini_repo)) == sorted([
        f"{MEMORY_SKILL_MD}: only offload workers may say 'Use proactively' (ADR 0010)",
        f"{MEMORY_AGENT_MD}: only offload workers may say 'Use proactively' (ADR 0010)",
    ])


def test_run_checks_reports_a_drifted_shared_block(mini_repo):
    (mini_repo / "shared" / "fragments").mkdir(parents=True)
    (mini_repo / "shared" / "fragments" / "rule.md").write_text("Never guess.\n", encoding="utf-8")
    edit(mini_repo, AGENT_MD, "effort: low", "effort: low")  # file exists
    path = mini_repo / AGENT_MD
    path.write_text(
        path.read_text(encoding="utf-8") + "\n<!-- shared:rule -->\nstale\n<!-- /shared:rule -->\n",
        encoding="utf-8",
    )
    assert run_checks(mini_repo) == [
        f"{AGENT_MD}: block 'rule' differs from shared/fragments/rule.md"
    ]


def test_memory_state_table_version_must_match_plugin_json(mini_repo):
    plan = mini_repo / "docs" / "superpowers" / "plans" / "2026-11-17-memory-plugin.md"
    plan.parent.mkdir(parents=True, exist_ok=True)
    manifest = mini_repo / "plugins" / "memory" / ".claude-plugin" / "plugin.json"
    manifest.parent.mkdir(parents=True, exist_ok=True)
    manifest.write_text('{"name": "memory", "version": "0.2.0"}', encoding="utf-8")
    plan.write_text("| Released | `memory` 0.1.0 (see plugin.json) |\n", encoding="utf-8")
    validate.check_state_table_version(errors := [])
    assert errors == [
        "docs/superpowers/plans/2026-11-17-memory-plugin.md: state table says released 0.1.0, plugin.json says 0.2.0"
    ]
    plan.write_text("| Released | `memory` 0.2.0 (see plugin.json) |\n", encoding="utf-8")
    validate.check_state_table_version(errors := [])
    assert errors == []


def test_memory_state_table_without_released_row_fails(mini_repo):
    plan = mini_repo / "docs" / "superpowers" / "plans" / "2026-11-17-memory-plugin.md"
    plan.parent.mkdir(parents=True, exist_ok=True)
    manifest = mini_repo / "plugins" / "memory" / ".claude-plugin" / "plugin.json"
    manifest.parent.mkdir(parents=True, exist_ok=True)
    manifest.write_text('{"name": "memory", "version": "0.2.0"}', encoding="utf-8")
    plan.write_text("| Shipped | memory 0.2.0 |\n", encoding="utf-8")
    errors: list[str] = []
    validate.check_state_table_version(errors)
    assert errors == [
        "docs/superpowers/plans/2026-11-17-memory-plugin.md: no '| Released | `memory` X.Y.Z' row in the state table"
    ]


PLANS = "docs/superpowers/plans"


@pytest.mark.parametrize(
    ("folder", "text", "expected"),
    [
        ("", "# Plan\n\nStatus: in progress · task 3 open\n", None),
        ("", "# Plan\nStatus: not started\n", None),
        ("", "# Plan\nStatus: waiting (owner check)\n", None),
        ("done/", "# Plan\nStatus: done, merged in #1\n", None),
        ("", "# Plan\nStatus: done · merged\n", "is done: move it to done/"),
        ("done/", "# Plan\nStatus: in progress\n", "is in done/ but its status is 'in progress'"),
        ("", "# Plan\n\n**Status** — open\n", "needs a line 'Status: <state>'"),
        ("", "# Plan\nStatus: doing\n", "needs a line 'Status: <state>'"),
        ("", "# Plan\nStatus: done in the reduced scope\n", "needs a line 'Status: <state>'"),
        ("", "\n" * 12 + "Status: done\n", "needs a line 'Status: <state>'"),
    ],
)
def test_plan_status_must_match_folder(mini_repo, folder, text, expected):
    plan = mini_repo / PLANS / f"{folder}2026-12-02-x.md"
    plan.parent.mkdir(parents=True, exist_ok=True)
    plan.write_text(text, encoding="utf-8")
    errors: list[str] = []
    validate.check_plan_status(errors)
    rel = f"{PLANS}/{folder}2026-12-02-x.md"
    if expected is None:
        assert errors == []
    else:
        assert len(errors) == 1
        assert errors[0].startswith(f"{rel}: ")
        assert expected in errors[0]


CODEX_MANIFEST = f"{MEMORY}/.codex-plugin/plugin.json"


def codex_memory_repo(root: Path) -> None:
    """The Codex catalog lists memory, whose Codex manifest mirrors the Claude one."""
    claude = {"name": "memory", "version": "1.0.0", "description": "Keeps notes."}
    put(root, f"{MEMORY}/.claude-plugin/plugin.json", json.dumps(claude))
    codex = {
        "name": "memory",
        "version": "1.0.0",
        "description": "Keeps notes.",
        "hooks": "hooks/hooks.json",
    }
    put(root, CODEX_MANIFEST, json.dumps(codex))
    put(root, f"{MEMORY}/hooks/hooks.json", "{}")
    plugins = [
        {"name": n, "source": {"source": "local", "path": f"./plugins/{n}"}}
        for n in ("agent-skills", "memory")
    ]
    put(root, ".agents/plugins/marketplace.json", json.dumps({"plugins": plugins}))


def codex_errors() -> list[str]:
    errors: list[str] = []
    validate.check_codex_manifest(errors)
    return errors


def test_codex_manifest_matching_passes(mini_repo):
    codex_memory_repo(mini_repo)
    assert codex_errors() == []


def test_codex_manifest_is_not_required_without_a_memory_entry(mini_repo):
    assert codex_errors() == []


def test_codex_manifest_missing(mini_repo):
    codex_memory_repo(mini_repo)
    (mini_repo / CODEX_MANIFEST).unlink()
    assert codex_errors() == [f"{CODEX_MANIFEST}: missing or not valid JSON (ADR 0036)"]


@pytest.mark.parametrize("key", ["name", "version", "description"])
def test_codex_manifest_key_differs(mini_repo, key):
    codex_memory_repo(mini_repo)
    manifest = json.loads((mini_repo / CODEX_MANIFEST).read_text(encoding="utf-8"))
    manifest[key] = "other"
    put(mini_repo, CODEX_MANIFEST, json.dumps(manifest))
    [error] = codex_errors()
    assert f"'{key}' is 'other'" in error


def test_codex_manifest_hooks_file_missing(mini_repo):
    codex_memory_repo(mini_repo)
    (mini_repo / MEMORY / "hooks" / "hooks.json").unlink()
    [error] = codex_errors()
    assert "'hooks' 'hooks/hooks.json' does not name a file" in error


def test_codex_manifest_without_hooks_key(mini_repo):
    codex_memory_repo(mini_repo)
    manifest = json.loads((mini_repo / CODEX_MANIFEST).read_text(encoding="utf-8"))
    del manifest["hooks"]
    put(mini_repo, CODEX_MANIFEST, json.dumps(manifest))
    [error] = codex_errors()
    assert "'hooks' None" in error


def test_codex_manifest_with_broken_claude_manifest(mini_repo):
    codex_memory_repo(mini_repo)
    put(mini_repo, f"{MEMORY}/.claude-plugin/plugin.json", "{bad json")
    assert codex_errors() == [
        f"{MEMORY}/.claude-plugin/plugin.json: missing or not valid JSON (ADR 0036)"
    ]


def test_codex_catalog_not_valid_json(mini_repo):
    put(mini_repo, ".agents/plugins/marketplace.json", "{bad json")
    [error] = codex_errors()
    assert "without a 'plugins' list" in error


def test_codex_catalog_entry_not_an_object(mini_repo):
    put(mini_repo, ".agents/plugins/marketplace.json", json.dumps({"plugins": ["x"]}))
    [error] = codex_errors()
    assert "plugin entry 'x' is not an object" in error


# --- release gate (ADR 0027): latest_tag, check_tag_manifest, check_release_tag ---

TAGS = "memory-v1.2.0 memory-v1.10.0 memory-v1.10.0-rc1 agent-skills-v9.0.0 junk"


@pytest.mark.parametrize(
    ("name", "stdout", "expected"),
    [
        ("memory", TAGS, ("memory-v1.10.0", "1.10.0")),
        ("agent-skills", TAGS, ("agent-skills-v9.0.0", "9.0.0")),
        ("memory", "", None),
        ("other", TAGS, None),
    ],
    ids=["highest-semver", "only-its-plugin", "empty", "no-match"],
)
def test_latest_tag_picks_highest_semver_of_its_plugin(name, stdout, expected):
    assert validate.latest_tag(name, stdout) == expected


def release_repo(root: Path, monkeypatch: pytest.MonkeyPatch, *, tag: bool = True) -> str:
    """Git repo with plugin `p` at 1.0.0, tagged `p-v1.0.0` unless `tag` is False; returns the manifest path."""
    manifest = "plugins/p/.claude-plugin/plugin.json"
    put(root, manifest, json.dumps({"name": "p", "version": "1.0.0"}))
    put(root, "plugins/p/notes.md", "one\n")
    commit_and_tag(root, "p-v1.0.0" if tag else None)
    monkeypatch.setattr(validate, "ROOT", root)
    return manifest


def release_errors(version: str | None) -> list[str]:
    errors: list[str] = []
    validate.check_release_tag("p", version, errors)
    return errors


@pytest.mark.parametrize(
    ("case", "expected"),
    [
        ("same-version-no-change", None),
        ("same-version-changed", "bump it"),
        ("below-latest-tag", "below the latest tag"),
        ("bumped-with-changes", None),
        ("no-tags", None),
    ],
)
def test_release_tag_decision_table(tmp_path, monkeypatch, case, expected):
    manifest = release_repo(tmp_path, monkeypatch, tag=case != "no-tags")
    version = "1.0.0"
    if case == "same-version-changed":
        put(tmp_path, "plugins/p/notes.md", "two\n")
    elif case in {"below-latest-tag", "bumped-with-changes"}:
        version = "0.9.0" if case == "below-latest-tag" else "1.1.0"
        put(tmp_path, manifest, json.dumps({"name": "p", "version": version}))
        put(tmp_path, "plugins/p/notes.md", "two\n")
    errors = release_errors(version)
    if expected is None:
        assert errors == []
    else:
        [error] = errors
        assert expected in error


@pytest.mark.parametrize(
    ("committed", "found"),
    [
        (json.dumps({"version": "2.0.0"}), "'2.0.0'"),
        ("{bad json", "None"),
        (None, "None"),
    ],
    ids=["other-version", "unparsable-json", "no-manifest"],
)
def test_tag_manifest_mismatch_is_reported(tmp_path, monkeypatch, committed, found):
    manifest = "plugins/p/.claude-plugin/plugin.json"
    put(tmp_path, "plugins/p/notes.md", "one\n")
    if committed is not None:
        put(tmp_path, manifest, committed)
    commit_and_tag(tmp_path, "p-v1.0.0")
    monkeypatch.setattr(validate, "ROOT", tmp_path)
    errors: list[str] = []
    validate.check_tag_manifest(manifest, "p-v1.0.0", "1.0.0", errors)
    assert errors == [f"{manifest}: at tag p-v1.0.0 the version is {found}, the tag says '1.0.0'"]


def test_release_tag_outside_git_reports_error(tmp_path, monkeypatch):
    monkeypatch.setattr(validate, "ROOT", tmp_path)
    monkeypatch.setenv("GIT_CEILING_DIRECTORIES", str(tmp_path.parent))
    [error] = release_errors("1.0.0")
    assert error.startswith("p: cannot list git tags")


# --- plan-loop copy and memory offload table: missing inputs are errors, not crashes -----------------------------

ROUTING = "user-config/routing.md"
PLAN_LOOP_SKILL = "plugins/agent-skills/skills/plan-loop/SKILL.md"
LOOP_TEXT = "Loop: one task at a time."
REVIEW_TEXT = "Review brief: paths, intent."
ROUTING_TEXT = f"### Plan loop\n\n{LOOP_TEXT}\n\n### Reviews\n\n{REVIEW_TEXT}\n\n### Worker reports and models\n\nx\n"
SKILL_TEXT = f"---\nname: plan-loop\n---\n{LOOP_TEXT}\n\n{REVIEW_TEXT}\n"


def plan_loop_errors(root: Path, monkeypatch: pytest.MonkeyPatch) -> list[str]:
    monkeypatch.setattr(validate, "ROOT", root)
    errors: list[str] = []
    validate.check_plan_loop_copy(errors)
    return errors


def test_plan_loop_copy_identical_passes(tmp_path, monkeypatch):
    put(tmp_path, ROUTING, ROUTING_TEXT)
    put(tmp_path, PLAN_LOOP_SKILL, SKILL_TEXT)
    assert plan_loop_errors(tmp_path, monkeypatch) == []


def test_plan_loop_copy_changed_word_names_the_skill(tmp_path, monkeypatch):
    put(tmp_path, ROUTING, ROUTING_TEXT)
    put(tmp_path, PLAN_LOOP_SKILL, SKILL_TEXT.replace("one task", "two tasks"))
    [error] = plan_loop_errors(tmp_path, monkeypatch)
    assert error.startswith(f"{PLAN_LOOP_SKILL}: differs from user-config/routing.md")


@pytest.mark.parametrize("missing", [ROUTING, PLAN_LOOP_SKILL])
def test_plan_loop_copy_missing_file_is_an_error(tmp_path, monkeypatch, missing):
    for rel, text in ((ROUTING, ROUTING_TEXT), (PLAN_LOOP_SKILL, SKILL_TEXT)):
        if rel != missing:
            put(tmp_path, rel, text)
    [error] = plan_loop_errors(tmp_path, monkeypatch)
    assert error.startswith(f"{missing}: missing")


@pytest.mark.parametrize("heading", ["### Plan loop\n", "Review brief:", "\n### Worker reports"])
def test_plan_loop_copy_missing_heading_is_an_error(tmp_path, monkeypatch, heading):
    put(tmp_path, ROUTING, ROUTING_TEXT.replace(heading, "gone\n", 1))
    put(tmp_path, PLAN_LOOP_SKILL, SKILL_TEXT)
    [error] = plan_loop_errors(tmp_path, monkeypatch)
    assert error.startswith(f"{ROUTING}: plan-loop copy check cannot find its anchor")


MEMORY_TABLE = f"{MEMORY}/user-config/offload-policy.md"
MEMORY_AGENT_PATH = f"{MEMORY}/agents/recorder.md"


def memory_offload_errors(root: Path, monkeypatch: pytest.MonkeyPatch) -> list[str]:
    monkeypatch.setattr(validate, "ROOT", root)
    errors: list[str] = []
    validate.check_memory_offload(errors)
    return errors


def test_memory_offload_row_per_agent_passes(tmp_path, monkeypatch):
    put(tmp_path, MEMORY_AGENT_PATH, "x\n")
    put(tmp_path, MEMORY_TABLE, "| Situation | Agent |\n| a | `memory:recorder` |\n")
    assert memory_offload_errors(tmp_path, monkeypatch) == []


def test_memory_offload_agent_without_row_fails(tmp_path, monkeypatch):
    put(tmp_path, MEMORY_AGENT_PATH, "x\n")
    put(tmp_path, MEMORY_TABLE, "| Situation | Agent |\n")
    assert memory_offload_errors(tmp_path, monkeypatch) == [
        f"{MEMORY_TABLE}: no row for `memory:recorder` (ADR 0030)"
    ]


def test_memory_offload_row_for_unknown_agent_fails(tmp_path, monkeypatch):
    put(tmp_path, MEMORY_AGENT_PATH, "x\n")
    put(tmp_path, MEMORY_TABLE, "| a | `memory:recorder` |\n| b | `memory:ghost` |\n")
    assert memory_offload_errors(tmp_path, monkeypatch) == [
        f"{MEMORY_TABLE}: row for `memory:ghost`, which is not an agent (ADR 0030)"
    ]


def test_memory_offload_missing_table_is_one_missing_file_error(tmp_path, monkeypatch):
    put(tmp_path, MEMORY_AGENT_PATH, "x\n")
    put(tmp_path, f"{MEMORY}/agents/other.md", "x\n")
    assert memory_offload_errors(tmp_path, monkeypatch) == [
        f"{MEMORY_TABLE}: missing (needed by the memory offload check)"
    ]


def test_plan_loop_copy_misordered_anchors_is_an_error(tmp_path, monkeypatch):
    routing = "intro\n### Worker reports and models\n\nx\n\n### Plan loop\n\nLoop: one task at a time.\n\n### Reviews\n\nReview brief: paths, intent.\n"
    put(tmp_path, ROUTING, routing)
    put(tmp_path, PLAN_LOOP_SKILL, SKILL_TEXT)
    [error] = plan_loop_errors(tmp_path, monkeypatch)
    assert error == (
        f"{ROUTING}: plan-loop copy check expects 'Review brief:' before '### Worker reports'"
    )


# --- eval coverage: every agent and skill is named by a trigger/ or offload/ grader ------------------------------


def coverage_errors(agents: set[str]) -> list[str]:
    errors: list[str] = []
    validate.check_eval_coverage(errors, {SKILL}, agents)
    return errors


def offload_grader(mini_repo: Path, text: str) -> None:
    put(mini_repo, f"{GRADERS}/offload/{EXTRA_AGENT}/graders/used.md", text)


REGEX_HEAD = "---\ntype: regex\ntarget: trace\n"
USED_PATTERN = f"pattern: 'subagent_type\\W{{1,8}}(agent-skills:)?{EXTRA_AGENT}\\b'\n---\n"


@pytest.fixture
def allowlist(monkeypatch):
    entries: dict[str, str] = {}
    monkeypatch.setattr(validate, "EVAL_COVERAGE_ALLOWLIST", entries)
    return entries


def test_eval_coverage_covered_agent_passes(mini_repo, allowlist):
    offload_grader(mini_repo, REGEX_HEAD + USED_PATTERN)
    assert coverage_errors({EXTRA_AGENT}) == []


def test_eval_coverage_uncovered_agent_fails(mini_repo, allowlist):
    # the no-trigger grader of the mini repo names every agent and must not count
    [error] = coverage_errors({EXTRA_AGENT})
    assert error.startswith(f"{PLUGIN}/agents/{EXTRA_AGENT}.md: no eval case names it")


def test_eval_coverage_uncovered_skill_fails(mini_repo, allowlist):
    (mini_repo / GRADERS / "trigger" / SKILL / "graders" / "fired.md").unlink()
    [error] = coverage_errors(set())
    assert error.startswith(f"{PLUGIN}/skills/{SKILL}: no eval case names it")


def test_eval_coverage_allowlisted_agent_passes(mini_repo, allowlist):
    allowlist[EXTRA_AGENT] = "no case yet"
    assert coverage_errors({EXTRA_AGENT}) == []


def test_eval_coverage_stale_allowlist_entry_covered(mini_repo, allowlist):
    allowlist[EXTRA_AGENT] = "no case yet"
    offload_grader(mini_repo, REGEX_HEAD + USED_PATTERN)
    assert coverage_errors({EXTRA_AGENT}) == [
        f"EVAL_COVERAGE_ALLOWLIST: '{EXTRA_AGENT}' now has an eval case; remove the entry"
    ]


def test_eval_coverage_stale_allowlist_entry_unknown_agent(mini_repo, allowlist):
    allowlist["ghost"] = "no case yet"
    offload_grader(mini_repo, REGEX_HEAD + USED_PATTERN)
    assert coverage_errors({EXTRA_AGENT}) == [
        "EVAL_COVERAGE_ALLOWLIST: 'ghost' is not an agent; remove the entry"
    ]


def test_eval_coverage_regex_grader_without_pattern_fails(mini_repo, allowlist):
    offload_grader(mini_repo, REGEX_HEAD + "---\n")
    errors = coverage_errors({EXTRA_AGENT})
    assert f"{GRADERS}/offload/{EXTRA_AGENT}/graders/used.md: regex grader has no pattern" in errors


def test_eval_coverage_ignores_llm_graders(mini_repo, allowlist):
    offload_grader(mini_repo, f"---\ntype: llm\n---\nPASS if {EXTRA_AGENT} ran.\n")
    [error] = coverage_errors({EXTRA_AGENT})
    assert error.startswith(f"{PLUGIN}/agents/{EXTRA_AGENT}.md: no eval case names it")


def test_main_runs_the_eval_coverage_check(mini_repo, monkeypatch, capsys):
    """main() must call check_eval_coverage: a marker error from a stub reaches its output and exit code."""
    monkeypatch.setattr(validate, "check_ports", lambda errors: None)  # spawns port.py
    monkeypatch.setattr(
        validate,
        "check_eval_coverage",
        lambda errors, skills, agents: errors.append("COVERAGE RAN"),
    )
    monkeypatch.setattr(sys, "argv", ["validate.py"])
    code = validate.main()
    assert "COVERAGE RAN" in capsys.readouterr().out
    assert code == 1


def test_eval_coverage_grader_without_frontmatter_is_its_own_error(mini_repo, allowlist):
    offload_grader(mini_repo, "type: regex\n" + USED_PATTERN)
    errors = coverage_errors({EXTRA_AGENT})
    assert (
        f"{GRADERS}/offload/{EXTRA_AGENT}/graders/used.md: grader has no frontmatter "
        "(opening '---' missing)"
    ) in errors


@pytest.mark.parametrize(
    "tools,denies,own,valid",
    [
        (None, ["Agent", "AskUserQuestion", "Skill"], True, True),
        (None, ["Agent", "Skill"], True, False),
        (None, ["Agent", "AskUserQuestion", "Skill", "Bash"], True, False),
        (["Read"], ["Agent", "AskUserQuestion", "Skill"], True, False),
        ([], ["Agent", "AskUserQuestion", "Skill"], True, False),
        (None, ["Agent", "AskUserQuestion", "Skill"], False, False),
    ],
)
@pytest.mark.parametrize("name", ["general-worker", "implementer"])
def test_general_worker_tools_exception(tools, denies, own, valid, name):
    fm = {
        "name": name,
        "description": "Runs work. Use when asked.",
        "model": "sonnet",
        "effort": "medium",
        "maxTurns": "30",
        "disallowedTools": denies,
    }
    if tools is not None:
        fm["tools"] = tools
    errors = []
    validate.check_agent_frontmatter(Path(f"{name}.md"), name, fm, (own, set()), errors)
    assert (not errors) == valid


@pytest.mark.parametrize("name", ["implementer", "general-worker", "fixer"])
def test_inherited_tools_restricted_to_workers(name):
    fm = {
        "name": name,
        "description": "Runs work. Use when asked.",
        "model": "sonnet",
        "effort": "medium",
        "maxTurns": "30",
        "disallowedTools": ["Agent", "AskUserQuestion", "Skill"],
    }
    errors = []
    validate.check_agent_frontmatter(Path(f"{name}.md"), name, fm, (True, set()), errors)
    assert (not errors) == (name in {"implementer", "general-worker"})
