"""Table tests for the pure text and tool transforms in scripts/portkit/."""

from __future__ import annotations

import json
import re
import shutil
import tomllib
from dataclasses import replace
from types import SimpleNamespace
from typing import cast

import port
import pytest
from portkit import codex, copilot, core, generate, verify
from portkit.targets import TARGETS
from promptkit.frontmatter import as_list

AGENTS = {"implementer", "fixer", "check-runner"}


@pytest.mark.parametrize(
    ("text", "want"),
    [
        ("Use agent-skills:implementer now", "Use implementer now"),
        ("(agent-skills:fixer)", "(fixer)"),
        ("agent-skills:fixer, agent-skills:check-runner.", "fixer, check-runner."),
        # not an agent: skills and commands keep their namespace
        ("agent-skills:prompt-engineering", "agent-skills:prompt-engineering"),
        # a longer word on either side is not a reference
        ("my-agent-skills:implementer", "my-agent-skills:implementer"),
        ("xagent-skills:implementer", "xagent-skills:implementer"),
        ("agent-skills:implementerx", "agent-skills:implementerx"),
        ("agent-skills:implementer_2", "agent-skills:implementer_2"),
        ("no references here", "no references here"),
        # a bare agent name in prose is already unqualified
        ("use fixer", "use fixer"),
    ],
)
def test_rename_agents(text, want):
    assert core.rename_agents(text, AGENTS) == want


@pytest.mark.parametrize(
    ("text", "want"),
    [
        ("plain\n", "'''\nplain\n'''"),
        ('has """ inside\n', "'''\nhas \"\"\" inside\n'''"),
        ("back\\slash \\n\n", "'''\nback\\slash \\n\n'''"),
        ("tab\there\nline two\n", "'''\ntab\there\nline two\n'''"),
        # cannot sit in a literal string: escaped basic string instead
        ("no trailing newline", '"no trailing newline"'),
        ("has ''' inside\n", "\"has ''' inside\\n\""),
        ("bell\x07\n", '"bell\\u0007\\n"'),
        ("del\x7f\n", '"del\\u007f\\n"'),
    ],
)
def test_toml_multiline(text, want):
    assert codex.toml_multiline(text) == want
    assert tomllib.loads("v = " + codex.toml_multiline(text))["v"] == text


@pytest.mark.parametrize(
    ("value", "want"),
    [
        ("plain", '"plain"'),
        ('say "hi"', '"say \\"hi\\""'),
        ("a\\b", '"a\\\\b"'),
        ("a: [b]", '"a: [b]"'),
        ("line\nbreak", '"line\\nbreak"'),
        ("é", '"é"'),
        ("\x7f", '"\\u007f"'),
    ],
)
def test_q(value, want):
    assert core.q(value) == want
    assert json.loads(core.q(value)) == value


@pytest.mark.parametrize(
    ("tools", "disallowed", "want"),
    [
        (["Read", "Grep"], None, ["read", "search"]),
        (["Edit", "Write"], None, ["edit"]),
        (["Read", "Edit", "Write", "NotebookEdit"], None, ["read", "edit"]),
        (["Read", "Skill"], None, ["read"]),
        (["Grep", "Glob", "Bash"], None, ["search", "execute"]),
        (["WebSearch", "WebFetch"], None, ["web"]),
        (["Read", "mcp__fff__grep"], None, ["read"]),
        (["Read", "Edit", "Write"], ["Edit", "Write"], ["read"]),
        ("Read, Bash", None, ["read", "execute"]),
        ([], None, []),
    ],
)
def test_copilot_tools(tools, disallowed, want):
    fm = {"tools": tools}
    if disallowed is not None:
        fm["disallowedTools"] = disallowed
    assert copilot.copilot_tools(fm) == want


@pytest.mark.parametrize(
    ("fm", "want"),
    [
        (
            {"tools": ["Read", "Grep", "Glob"]},
            "read files, search file contents, find files by name",
        ),
        ({"tools": ["Read", "Bash"]}, "read files, shell commands"),
        ({"tools": ["Read", "Edit", "Write"]}, "read files, edit files, create files"),
        (
            {"tools": ["Read", "Edit", "Write"], "disallowedTools": ["Edit", "Write"]},
            "read files",
        ),
        ({"tools": ["Read", "mcp__fff__grep", "Skill"]}, "read files, use skills"),
        ({"tools": []}, ""),
    ],
)
def test_codex_capabilities(fm, want):
    assert codex.codex_capabilities(fm) == want


READ_ONLY_LINE = "- `Explore` runs on Haiku only with the user-scope override (see the README)."


@pytest.mark.parametrize(
    ("target", "text", "kwargs", "want"),
    [
        # command-only transforms
        (copilot.COPILOT, f"keep\n{READ_ONLY_LINE}\nafter\n", {"command": True}, "keep\nafter\n"),
        (codex.CODEX, f"keep\n{READ_ONLY_LINE}", {"command": True}, "keep\n"),
        # outside a command the line stays; only the built-in name is rewritten
        (
            copilot.COPILOT,
            f"keep\n{READ_ONLY_LINE}\n",
            {},
            "keep\n- `explore` (built-in agent) runs on Haiku only with the user-scope override (see the README).\n",
        ),
        (codex.CODEX, "Do $ARGUMENTS", {"command": True}, f"Do {core.ARGUMENTS_TEXT}"),
        (codex.CODEX, "Do $ARGUMENTS", {}, "Do $ARGUMENTS"),
        # slash invocations: bare name on Copilot only
        (copilot.COPILOT, "run /agent-skills:review now", {}, "run /review now"),
        (codex.CODEX, "run /agent-skills:review now", {}, "run /agent-skills:review now"),
        # agent references lose the namespace on both
        (copilot.COPILOT, "ask agent-skills:fixer", {}, "ask fixer"),
        (codex.CODEX, "ask agent-skills:fixer", {}, "ask fixer"),
        # model labels: Codex only
        (codex.CODEX, "Haiku (Haiku) reads", {}, "Haiku (gpt-6-luna) reads"),
        (codex.CODEX, "(Sonnet) and (Opus)", {}, "(gpt-6.1-terra) and (gpt-6.2-sol)"),
        (copilot.COPILOT, "(Haiku) and (Sonnet)", {}, "(Haiku) and (Sonnet)"),
        # paths and built-ins
        (copilot.COPILOT, "${CLAUDE_PLUGIN_ROOT}/x", {}, f"{copilot.COPILOT_ROOT}/x"),
        (codex.CODEX, "${CLAUDE_PLUGIN_ROOT}/x", {}, f"{codex.CODEX_ROOT}/x"),
        (codex.CODEX, "~/.claude/plugins/p", {}, f"{codex.CODEX_BASE}/p"),
        (copilot.COPILOT, "~/.claude/plugins/p", {}, f"{copilot.COPILOT_BASE}/p"),
        (
            copilot.COPILOT,
            "${CLAUDE_SKILL_DIR}/a.md",
            {"skill": "s"},
            f"{copilot.COPILOT_ROOT}/skills/s/a.md",
        ),
        (codex.CODEX, "use `Explore`", {}, "use `explorer` (built-in role)"),
        (copilot.COPILOT, "use `Explore`", {}, "use `explore` (built-in agent)"),
        (codex.CODEX, "`AskUserQuestion`", {}, core.ASK_USER_TEXT),
        # delegation rule: agents only
        (codex.CODEX, "Delegation rules in CLAUDE.md", {"agent": True}, codex.CODEX.delegation),
        (
            copilot.COPILOT,
            "Delegation rules in CLAUDE.md",
            {"agent": True},
            copilot.COPILOT.delegation,
        ),
        (codex.CODEX, "Delegation rules in CLAUDE.md", {}, "Delegation rules in CLAUDE.md"),
    ],
)
def test_transform(target, text, kwargs, want):
    assert core.transform(text, target, AGENTS, **kwargs) == want


def test_transform_skill_dir_outside_a_skill_stops():
    with pytest.raises(core.PortError):
        core.transform("${CLAUDE_SKILL_DIR}/a", codex.CODEX, AGENTS)


@pytest.mark.parametrize(
    ("target", "text", "want"),
    [
        (copilot.COPILOT, "clean text", None),
        (codex.CODEX, "clean text", None),
        (copilot.COPILOT, "run /agent-skills:review", "/agent-skills:"),
        (codex.CODEX, "run /agent-skills:review", None),  # only Copilot rewrites it
        (codex.CODEX, "Haiku (Haiku)", "(Haiku)"),
        (codex.CODEX, "(Opus)", "(Opus)"),
        (copilot.COPILOT, "(Sonnet)", None),  # Copilot keeps model labels
        (copilot.COPILOT, "${CLAUDE_PLUGIN_ROOT}", "${CLAUDE_"),
        (codex.CODEX, "see ~/.claude/plugins", "~/.claude/"),
        (codex.CODEX, "use `AskUserQuestion`", "`AskUserQuestion`"),
        (copilot.COPILOT, "use `Explore`", "`Explore`"),
    ],
)
def test_stale_token(target, text, want):
    assert core.stale_token(text, target) == want


@pytest.mark.parametrize("target", TARGETS)
def test_transformed_text_has_no_stale_token(target):
    text = (
        "${CLAUDE_PLUGIN_ROOT}/a ~/.claude/plugins/b `Explore` `AskUserQuestion` "
        "/agent-skills:review (Haiku) (Sonnet) (Opus) agent-skills:fixer"
    )
    assert core.stale_token(core.transform(text, target, AGENTS), target) is None


def test_check_passes_with_block(tmp_path, monkeypatch, capsys):
    """Shared-block markers in a skill reference and an agent must not reach the ports, and --check must still pass."""
    for name in (
        "plugins/agent-skills",
        "plugins/memory",
        "ports",
        "user-config",
        ".claude-plugin",
        ".github",
        ".agents",
    ):
        shutil.copytree(core.ROOT / name, tmp_path / name)
    shutil.copy(core.ROOT / "README.md", tmp_path / "README.md")
    (tmp_path / "docs").mkdir()
    shutil.copy(core.ROOT / "docs" / "ports.md", tmp_path / "docs" / "ports.md")
    monkeypatch.setattr(core, "ROOT", tmp_path)
    monkeypatch.setattr(core, "PLUGIN", tmp_path / "plugins" / "agent-skills")
    monkeypatch.setattr(
        core, "CLAUDE_MARKETPLACE", tmp_path / ".claude-plugin" / "marketplace.json"
    )
    monkeypatch.setattr(core, "POLICY", tmp_path / "user-config" / "offload-policy.md")
    monkeypatch.setattr(core, "ROUTING", tmp_path / "user-config" / "routing.md")
    monkeypatch.setattr(core, "README", tmp_path / "README.md")
    monkeypatch.setattr(core, "PORTS_DOC", tmp_path / "docs" / "ports.md")

    reference = (
        core.PLUGIN / "skills" / "prompt-engineering" / "references" / "skills-and-agents.md"
    )
    agent = core.PLUGIN / "agents" / "fixer.md"
    for path, line in (
        (reference, "## Skills"),
        (agent, "## Rules"),
    ):
        text = path.read_text(encoding="utf-8")
        assert text.count(line) == 1
        path.write_text(
            text.replace(line, f"<!-- shared:x -->\n{line}\n<!-- /shared:x -->"),
            encoding="utf-8",
        )

    assert port.main(["--check"]) == 0, capsys.readouterr().out


def test_models_block_is_regenerated_and_requires_markers():
    doc = f"intro\n{core.MODELS_BEGIN}\nstale\n{core.MODELS_END}\noutro\n"
    out = generate.models_block(doc, core.CATALOG_DATA)
    assert out is not None
    assert out.startswith(f"intro\n{core.MODELS_BEGIN}\n\n") and out.endswith(
        f"{core.MODELS_END}\noutro\n"
    )
    assert "stale" not in out
    assert "| Fable 5.2 (`fable`) | `gpt-6.3-astra` low |" in out
    assert generate.models_block("no markers", core.CATALOG_DATA) is None


def test_ports_doc_block_is_current():
    doc = core.PORTS_DOC.read_text(encoding="utf-8")
    assert generate.models_block(doc, core.CATALOG_DATA) == doc, "run python3 scripts/port.py"


def test_unused_max_cells_follow_the_effort_policy():
    assert codex.CODEX_PAIRS["haiku", "max"] == ("gpt-6.1-terra", "low")
    assert codex.CODEX_PAIRS["sonnet", "max"] == ("gpt-6.2-sol", "low")
    assert codex.CODEX_PAIRS["opus", "max"] == ("gpt-6.3-astra", "low")
    assert codex.CODEX_PAIRS["fable", "max"] == ("gpt-6.3-astra", "xhigh")
    assert copilot.COPILOT_MODELS["fable"] == "claude-fable-5.2"


def codex_catalog(plugins: list[tuple[str, str]]) -> str:
    entries = [{"name": n, "source": {"source": "local", "path": f"./{f}"}} for n, f in plugins]
    return json.dumps({"name": core.MARKETPLACE, "plugins": entries})


def test_catalog_plugins_add_memory_to_codex_only():
    assert core.catalog_plugins(codex.CODEX) == [
        ("agent-skills", codex.CODEX.dir),
        ("memory", "plugins/memory"),
    ]
    assert core.catalog_plugins(copilot.COPILOT) == [("agent-skills", copilot.COPILOT.dir)]


def test_generated_catalogs_list_memory_for_codex_only():
    codex_catalog_path = codex.CODEX.catalog
    copilot_catalog_path = copilot.COPILOT.catalog
    assert codex_catalog_path is not None
    assert copilot_catalog_path is not None
    codex_data = json.loads((core.ROOT / codex_catalog_path).read_text(encoding="utf-8"))
    copilot_data = json.loads((core.ROOT / copilot_catalog_path).read_text(encoding="utf-8"))
    assert [p["name"] for p in codex_data["plugins"]] == ["agent-skills", "memory"]
    assert codex_data["plugins"][1]["source"] == {"source": "local", "path": "./plugins/memory"}
    assert [p["name"] for p in copilot_data["plugins"]] == ["agent-skills"]


def test_codex_port_ships_the_offload_hook(sources):
    files, errors = generate.generate(sources)
    assert errors == []
    hooks = codex.CODEX.dir + "/hooks"
    assert sorted(f for f in files if f.startswith(hooks)) == [
        f"{hooks}/codex.json",
        f"{hooks}/offload-policy.md",
        f"{hooks}/offload-policy.sh",
    ]
    assert files[f"{hooks}/offload-policy.sh"].executable
    assert not files[f"{hooks}/codex.json"].executable
    for name in ("offload-policy.sh", "codex.json"):
        assert files[f"{hooks}/{name}"].data == (codex.HOOK_SOURCES / name).read_bytes()
    manifest = json.loads(files[f"{codex.CODEX.dir}/.codex-plugin/plugin.json"].data)
    assert manifest["hooks"] == "./hooks/codex.json"


def test_codex_hook_policy_is_the_pasted_text_without_banner(sources):
    files, _ = generate.generate(sources)
    hook = files[f"{codex.CODEX.dir}/hooks/offload-policy.md"].data.decode()
    generated = (core.ROOT / codex.CODEX.policy).read_text(encoding="utf-8")
    banner_line, blank, pasted = generated.split("\n", 2)
    assert banner_line == core.POLICY_BANNER
    assert hook == pasted
    assert hook.startswith("## Offload policy (main conversation only)\n")
    assert core.POLICY_BANNER not in hook
    assert not blank


@pytest.mark.parametrize(
    ("plugins", "fragment"),
    [
        ([("agent-skills", "ports/codex/agent-skills")], "listed plugins"),
        ([("agent-skills", "ports/codex/agent-skills"), ("memory", "plugins")], "source"),
        (
            [("agent-skills", "ports/codex/agent-skills"), ("memory", "plugins/nope")],
            "is not a folder",
        ),
    ],
)
def test_checker_rejects_a_missing_or_mispathed_memory_entry(
    tmp_path, monkeypatch, plugins, fragment
):
    (tmp_path / "plugins" / "memory").mkdir(parents=True)
    (tmp_path / "ports" / "codex" / "agent-skills").mkdir(parents=True)
    (tmp_path / ".agents" / "plugins").mkdir(parents=True)
    catalog_path = codex.CODEX.catalog
    assert catalog_path is not None
    (tmp_path / catalog_path).write_text(codex_catalog(plugins), encoding="utf-8")
    monkeypatch.setattr(core, "ROOT", tmp_path)
    verifier = verify.Verifier.__new__(verify.Verifier)
    verifier.errors = []
    verifier.src = cast("core.Sources", SimpleNamespace(marketplace={"name": core.MARKETPLACE}))
    verifier.catalog(codex.CODEX)
    assert any(fragment in e for e in verifier.errors), verifier.errors


# --- Codex wording rewrites ---------------------------------------------------------------------


@pytest.fixture(scope="module")
def sources():
    src, errors = generate.load_sources()
    assert errors == []
    return src


def _source_text(src, key):
    """The Claude source text a CODEX_REWRITES key names."""
    name, _, part = key.partition(":")
    if name == "user-config/offload-policy.md":
        return src.policy
    if name == "user-config/routing.md":
        return src.routing
    folder, _, stem = name.partition("/")
    if folder == "skills":
        return src.skills[stem.split("/")[0]].text
    doc = {"agents": src.agents, "commands": src.commands}[folder][stem.removesuffix(".md")]
    return doc.fm["description"] if part else doc.body


@pytest.mark.parametrize("key", sorted(codex.CODEX_REWRITES))
def test_codex_rewrites_apply_to_the_real_sources(sources, key):
    text = _source_text(sources, key)
    out = core.rewrite(text, codex.CODEX, key)
    for old, new in codex.CODEX_REWRITES[key]:
        assert old in text
        assert old not in out
        assert new in out


@pytest.mark.parametrize("key", sorted(codex.CODEX_REWRITES))
def test_codex_rewrites_fail_when_the_source_text_is_gone(key):
    with pytest.raises(core.PortError, match="source text not found"):
        core.rewrite("a source that no longer says it", codex.CODEX, key)


def test_codex_rewrites_leave_copilot_and_unkeyed_text_alone(sources):
    key = "user-config/routing.md"
    text = _source_text(sources, key)
    assert "slash commands in Claude Code" in core.transform(
        text, copilot.COPILOT, AGENTS, rewrites=key
    )
    assert core.transform("plain", codex.CODEX, AGENTS) == "plain"


# --- memory agents as Codex roles (ADR 0038) ----------------------------------------------------

MEMORY_ROLES = core.ROOT / "plugins" / "memory" / "codex-agents"
MEMORY_AGENT_COUNT = 5
MEMORY_AGENT_FILES = sorted((core.ROOT / "plugins" / "memory" / "agents").glob("*.md"))


def test_memory_agents_exist():
    assert len(MEMORY_AGENT_FILES) == MEMORY_AGENT_COUNT
    assert sorted(p.stem for p in MEMORY_ROLES.glob("*.toml")) == [
        p.stem for p in MEMORY_AGENT_FILES
    ]


@pytest.mark.parametrize("source", MEMORY_AGENT_FILES, ids=lambda p: p.stem)
def test_memory_agent_becomes_a_codex_role(sources, source):
    doc = sources.source_agents["memory"][source.stem]
    text = (MEMORY_ROLES / f"{doc.name}.toml").read_text(encoding="utf-8")
    role = tomllib.loads(text)
    model, effort = codex.CODEX_PAIRS[doc.fm["model"], doc.fm["effort"]]
    assert role["name"] == doc.name
    assert role["description"]
    assert role["model"] == model
    assert role["model_reasoning_effort"] == effort
    assert role["developer_instructions"].startswith(
        core.transform(doc.body, codex.CODEX, set(), agent=True, rewrites=f"agents/{doc.name}.md")
    )
    assert "~/.claude" not in text
    assert core.stale_token(text, codex.CODEX) is None
    read_only = bool(codex.WRITE_TOOLS & set(as_list(doc.fm.get("disallowedTools"))))
    assert (codex.READ_ONLY_RULE in role["developer_instructions"]) == read_only


def test_synthesizer_skill_lookup_searches_the_codex_cache():
    role = tomllib.loads((MEMORY_ROLES / "memory-synthesizer.toml").read_text(encoding="utf-8"))
    assert f"find {codex.CODEX.base} -path" in role["developer_instructions"]


def _fake_repo(tmp_path, monkeypatch):
    for name in (
        "plugins/agent-skills",
        "plugins/memory",
        "ports",
        "user-config",
        ".claude-plugin",
        ".github",
        ".agents",
    ):
        shutil.copytree(core.ROOT / name, tmp_path / name)
    shutil.copy(core.ROOT / "README.md", tmp_path / "README.md")
    (tmp_path / "docs").mkdir()
    shutil.copy(core.ROOT / "docs" / "ports.md", tmp_path / "docs" / "ports.md")
    monkeypatch.setattr(core, "ROOT", tmp_path)
    monkeypatch.setattr(core, "PLUGIN", tmp_path / "plugins" / "agent-skills")
    monkeypatch.setattr(
        core, "CLAUDE_MARKETPLACE", tmp_path / ".claude-plugin" / "marketplace.json"
    )
    monkeypatch.setattr(core, "POLICY", tmp_path / "user-config" / "offload-policy.md")
    monkeypatch.setattr(core, "ROUTING", tmp_path / "user-config" / "routing.md")
    monkeypatch.setattr(core, "README", tmp_path / "README.md")
    monkeypatch.setattr(core, "PORTS_DOC", tmp_path / "docs" / "ports.md")


@pytest.mark.parametrize("change", ["stale", "missing", "model"])
def test_check_fails_when_a_memory_role_is_stale(tmp_path, monkeypatch, capsys, change):
    _fake_repo(tmp_path, monkeypatch)
    role = tmp_path / "plugins" / "memory" / "codex-agents" / "memory-curator.toml"
    if change == "stale":
        role.write_text(role.read_text(encoding="utf-8") + "# edited\n", encoding="utf-8")
    elif change == "missing":
        role.unlink()
    else:
        role.write_text(
            re.sub(
                r'(?m)^model = ".*"$', 'model = "other-model"', role.read_text(encoding="utf-8")
            ),
            encoding="utf-8",
        )
    assert port.main(["--check"]) == 1
    assert "memory-curator.toml" in capsys.readouterr().out


def test_fragment_variant_in_agent_skill_preload_and_references(tmp_path, sources):
    marker = (
        '<!-- shared:bash-leaves-files-unchanged allowed="temporary files" -->\n'
        "original text\n<!-- /shared:bash-leaves-files-unchanged -->"
    )
    expected = (
        "- Run only commands that leave the project's files unchanged (no `--fix`, formatters, "
        "`sed -i`, redirects into the repo; temporary files are fine)."
    )
    skill_dir = tmp_path / "sample"
    skill_dir.mkdir()
    skill_path = skill_dir / "SKILL.md"
    skill_path.write_text(marker, encoding="utf-8")
    for name in ("ordinary.md", "rewritten.md"):
        (skill_dir / name).write_text(marker + "\nrewrite me", encoding="utf-8")
    skill = core.Doc("sample", skill_path, marker, {}, marker)
    agent = replace(
        sources.agents["fixer"],
        body=marker,
        fm={**sources.agents["fixer"].fm, "skills": ["sample"]},
    )
    src = replace(sources, skills={"sample": skill}, agents={"fixer": agent})
    target = replace(
        codex.CODEX, rewrites={"skills/sample/rewritten.md": (("rewrite me", "rewritten"),)}
    )
    gen = generate.Generator(src)
    gen.skills(target)
    instructions = gen.instructions(agent, target)
    assert instructions.count(expected) == 2
    assert "original text" not in instructions
    prefix = f"{target.dir}/skills/sample/"
    for name in ("SKILL.md", "ordinary.md", "rewritten.md"):
        assert expected in gen.files[prefix + name].data.decode()
    assert "rewritten" in gen.files[prefix + "rewritten.md"].data.decode()
    assert core.transform(marker, copilot.COPILOT, set()) == "original text"
    assert not gen.errors


def test_codex_environment_in_real_prompts(sources):
    files, errors = generate.generate(sources)
    assert not errors
    root = codex.CODEX.dir
    roles = {
        name: tomllib.loads(files[f"{root}/agents/{name}.toml"].data.decode())[
            "developer_instructions"
        ]
        for name in sources.agents
    }
    for body in roles.values():
        for assumption in (
            "Edit is blocked",
            "open it with Read",
            "Read with offset",
            "`sleep` (blocked)",
        ):
            assert assumption not in body
    assert "sandbox permissions" in roles["implementer"]
    assert "## Read-only" not in roles["implementer"]
    assert "## Read-only" in roles["operator"]
    assert "Monitor" not in roles["operator"]
    assert "sed -n" in roles["prompt-engineer"]
    assert "explicitly asks to use them" in files["user-config/routing.codex.md"].data.decode()


def test_general_worker_generated_ports(sources):
    files, errors = generate.generate(sources)
    assert errors == []
    copilot_doc = files[
        "ports/copilot/agent-skills/com.github.copilot/agents/general-worker.agent.md"
    ].data.decode()
    agy_doc = files["ports/antigravity/agent-skills/agents/general-worker.md"].data.decode()
    codex_doc = files["ports/codex/agent-skills/agents/general-worker.toml"].data.decode()
    assert 'tools: ["read", "search", "execute", "edit"]' in copilot_doc
    assert 'tools: ["read_file", "run_command", "edit_file", "write_file"]' in agy_doc
    assert "authorized available MCP tools" in codex_doc
    assert "Claude Code enforces this list" not in codex_doc
    for doc in (copilot_doc, agy_doc):
        assert "authorized installed CLI" in doc
        assert "named MCP servers and operations" not in doc
        assert "multi-step MCP, CLI and browser tasks" not in doc
    for doc in (sources.agents["general-worker"].text, codex_doc):
        assert "named MCP servers and operations" in doc
        assert "multi-step MCP, CLI and browser tasks" in doc
    for doc in (sources.agents["general-worker"].text, copilot_doc, agy_doc, codex_doc):
        assert "If an effect is unspecified, limit work to authorized reads" in doc
        assert "knowledge skills explicitly assigned by the caller" in doc
        assert "within 200 words" in doc

    assert (
        "${COPILOT_HOME:-$HOME/.copilot}/installed-plugins/mili-ssm/agent-skills/skills/<name>/SKILL.md"
        in copilot_doc
    )
    assert (
        "${CODEX_HOME:-$HOME/.codex}/plugins/cache/mili-ssm/agent-skills/local/skills/<name>/SKILL.md"
        in codex_doc
    )
    assert "~/.gemini/config/plugins/agent-skills/skills/<name>/SKILL.md" in agy_doc
    fixer = files["ports/codex/agent-skills/agents/fixer.toml"].data.decode()
    assert (
        "Use only these tools: read files, search file contents, find files by name, shell commands, edit files. Claude Code enforces this list; Codex does not, so it is your rule."
        in fixer
    )


def test_general_worker_knowledge_skill_port_parity(sources):
    files, errors = generate.generate(sources)
    assert errors == []
    copilot_doc = files[
        "ports/copilot/agent-skills/com.github.copilot/agents/general-worker.agent.md"
    ].data.decode()
    agy_doc = files["ports/antigravity/agent-skills/agents/general-worker.md"].data.decode()
    codex_doc = files["ports/codex/agent-skills/agents/general-worker.toml"].data.decode()
    for worker, impl_path in (
        (codex_doc, "ports/codex/agent-skills/agents/implementer.toml"),
        (agy_doc, "ports/antigravity/agent-skills/agents/implementer.md"),
        (copilot_doc, "ports/copilot/agent-skills/com.github.copilot/agents/implementer.agent.md"),
    ):
        impl = files[impl_path].data.decode()
        rules = [
            rule
            for rule in worker.splitlines()
            if "skills/<name>/SKILL.md" in rule or "A skill grants no extra permissions" in rule
        ]
        assert len(rules) == 2
        for rule in rules:
            assert rule in impl


def test_ports_carry_no_claude_waiting_or_messaging_mechanics(sources):
    """The 3-minute move, its output marker and `SendMessage` exist only in Claude Code (ADR 0069)."""
    files, errors = generate.generate(sources)
    assert errors == []
    conduct = {path: file for path, file in files.items() if "subagent-conduct/SKILL.md" in path}
    implementers = {path: file for path, file in files.items() if "/agents/implementer" in path}
    assert len(conduct) == len(implementers) == 3
    for path, file in files.items():
        if not path.endswith((".md", ".toml")):
            continue
        text = file.data.decode()
        for mechanic in ("exited with code", "SendMessage", "after 3 minutes"):
            assert mechanic not in text, f"{path} names {mechanic!r}"
    for file in (*conduct.values(), *implementers.values()):
        text = file.data.decode()
        assert "one blocking call at a time" in text
        assert "Only your final message reaches the caller" in text


def test_operator_generated_ports(sources):
    files, errors = generate.generate(sources)
    assert errors == []
    paths = (
        "ports/codex/agent-skills/agents/operator.toml",
        "ports/antigravity/agent-skills/agents/operator.md",
        "ports/copilot/agent-skills/com.github.copilot/agents/operator.agent.md",
    )
    for path in paths:
        doc = files[path].data.decode()
        assert "Monitor" not in doc
        assert "FFF" not in doc
        assert "skills/<name>/SKILL.md" in doc
        assert "timeout 300" in doc
    for target in ("codex", "antigravity", "copilot"):
        assert "FFF" not in files[f"user-config/offload-policy.{target}.md"].data.decode()
    assert "## Read-only" in files[paths[0]].data.decode()
    assert "## Read-only" in files[paths[1]].data.decode()
    assert '"edit"' not in files[paths[2]].data.decode().split("---", 2)[1]
    role = tomllib.loads(files[paths[0]].data.decode())
    assert (role["model"], role["model_reasoning_effort"]) == codex.CODEX_PAIRS["haiku", "medium"]


def test_implementer_mcp_generated_ports(sources):
    files, errors = generate.generate(sources)
    assert errors == []
    source = sources.agents["implementer"]
    assert "tools" not in source.fm
    assert set(source.fm["disallowedTools"].split(", ")) == {"Agent", "AskUserQuestion", "Skill"}
    codex_doc = files["ports/codex/agent-skills/agents/implementer.toml"].data.decode()
    assert "authorized available MCP tools" in codex_doc
    for path in (
        "ports/copilot/agent-skills/com.github.copilot/agents/implementer.agent.md",
        "ports/antigravity/agent-skills/agents/implementer.md",
    ):
        doc = files[path].data.decode()
        assert "Discover relevant host-provided MCP" not in doc
        assert "MCP tools are unavailable" in doc
        assert (
            'tools: ["read", "search", "execute", "edit"]' in doc
            or 'tools: ["read_file", "run_command", "edit_file", "write_file"]' in doc
        )
    for doc in (source.text, codex_doc):
        assert "Discover relevant host-provided MCP" in doc
        assert "Never disclose private data" in doc
        assert "Any state change needs explicit authorization for that operation and target" in doc


def test_operator_inherits_mcp_with_read_only_boundaries(sources):
    operator = sources.agents["operator"]
    assert "tools" not in operator.fm
    assert set(operator.fm["disallowedTools"].split(", ")) == {
        "Agent",
        "AskUserQuestion",
        "Skill",
        "Edit",
        "Write",
        "NotebookEdit",
    }
    files, errors = generate.generate(sources)
    assert not errors
    codex_doc = files["ports/codex/agent-skills/agents/operator.toml"].data.decode()
    assert (
        b'tools: ["read", "search", "execute"]'
        in files["ports/copilot/agent-skills/com.github.copilot/agents/operator.agent.md"].data
    )
    assert (
        b'tools: ["read_file", "run_command"]'
        in files["ports/antigravity/agent-skills/agents/operator.md"].data
    )
    assert "read-only MCP lookups" in codex_doc
    assert "authorized available read-only MCP operations" in codex_doc
    assert (
        "authorized read-only MCP"
        in files["ports/codex/agent-skills/skills/offload/SKILL.md"].data.decode()
    )
    for doc in (operator.text, codex_doc):
        assert "named MCP servers, operations and targets" in doc
        assert "minimal public queries or identifiers" in doc
        assert "Never upload private content" in doc
        assert "Never bypass a denial" in doc
        assert "Decline all" in doc
    for target in ("copilot", "antigravity"):
        assert (
            "authorized read-only MCP"
            not in files[f"user-config/offload-policy.{target}.md"].data.decode()
        )
