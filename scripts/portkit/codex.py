"""The OpenAI Codex target: its mappings, file builders, checks and the `CODEX` record."""

from __future__ import annotations

import tomllib
from typing import TYPE_CHECKING

from promptkit.frontmatter import as_list, inherits_general_worker_tools
from promptkit.models import derive_pairs

from portkit.core import (
    CATALOG_DATA,
    MARKETPLACE,
    PLUGIN_NAME,
    PORTS,
    Check,
    Target,
    agent_tools,
    catalog_plugins,
    frontmatter,
    q,
    stale_token,
    vendor_table,
)

if TYPE_CHECKING:
    from promptkit.models import Catalog

    from portkit.core import (
        Doc,
        Loaded,
        Sources,
    )
    from portkit.verify import Verifier


CODEX_FRAGMENT_OVERRIDES = {
    "isolated-worktree": (
        "- In an isolated worktree, resolve checkout paths against that worktree so edits stay there. "
        "Read external inputs only within the brief and sandbox permissions. If a required input is "
        "inaccessible, report the path and the blocked step."
    ),
    "summarizer-range-read": (
        "3. Read just the ranges around hits with a shell command such as `sed -n '20,45p' file`. "
        "List unread ranges under Not found. In `outline` mode return the map trimmed to the brief."
    ),
    "summarizer-extract": (
        "- In `extract` mode copy the original lines exactly, preserving indentation and blank lines. "
        "Exclude line numbers added by tools. At the brief's limit give the line range of the rest."
    ),
    "prompt-engineering-range-read": (
        "Use the printed heading and declaration ranges to read just the relevant lines "
        "(for example, `sed -n '20,45p' file`). Regenerate the map on demand because edits shift line "
        "numbers. For unstructured logs the main conversation can dispatch `summarizer`."
    ),
    "check-runner-read-only": (
        "- Leave project files unchanged. Avoid `--fix`, `--write`, formatters and snapshot updates. "
        "Build caches and temp dirs are fine. Leave fixes to the caller or `fixer`."
    ),
    "foreground-no-sleep": (
        "- Run {{commands}} with a ten-minute limit. If a session is still running, wait on that "
        "session without restarting it. A {{item}} that cannot finish in 10 minutes goes {{destination}}."
    ),
    "bash-leaves-files-unchanged": (
        "- Run only commands that leave the project's files unchanged (no `--fix`, formatters, "
        "`sed -i`, redirects into the repo; {{allowed}} are fine)."
    ),
}


# Claude (model, effort) -> Codex (model, effort), derived from shared/models.toml (levels, costs, effort policy and
# the Haiku medium pin; ADR 0017). A pair missing here is an error in --check.
CODEX_PAIRS: dict[tuple[str, str], tuple[str, str]] = derive_pairs(CATALOG_DATA, "claude", "codex")
# Where Codex caches a plugin; its manifest has no `version`, so the cache folder is `local`.
CODEX_BASE = "${CODEX_HOME:-$HOME/.codex}/plugins/cache"
CODEX_ROOT = f"{CODEX_BASE}/{MARKETPLACE}/{PLUGIN_NAME}/local"
# Codex rejects unknown keys in a role file, so only these may be emitted (features: shell_tool only).
CODEX_ROLE_KEYS = {
    "name",
    "description",
    "developer_instructions",
    "model",
    "model_reasoning_effort",
    "features",
}
# Tools whose removal makes an agent read-only; Codex cannot enforce it, so the agent is told.
WRITE_TOOLS = {"Edit", "Write"}
# Claude model names written as "(Haiku)"; Codex runs other models, so the text names its tier instead.
MODEL_LABELS = {"haiku": "Haiku", "sonnet": "Sonnet", "opus": "Opus"}
# Codex has no tool names to allow, so the rule lists what each Claude tool lets the agent do.
# None: a Claude-only tool (an optional MCP server, ADR 0024, or `Monitor`, ADR 0025); the Codex tools rule leaves it out.
TOOL_CAPABILITY: dict[str, str | None] = {
    "Read": "read files",
    "Grep": "search file contents",
    "Glob": "find files by name",
    "Bash": "shell commands",
    "Edit": "edit files",
    "Write": "create files",
    "NotebookEdit": "edit notebooks",
    "WebSearch": "web search",
    "WebFetch": "fetch web pages",
    "Skill": "use skills",
    "Monitor": None,
    "mcp__fff__grep": None,
    "mcp__fff__find_files": None,
    "mcp__fff__multi_grep": None,
}
# Codex's equivalent of Claude's disable-model-invocation: the skill runs only when the user names it.
OPENAI_YAML = "policy:\n  allow_implicit_invocation: false\n"
READ_ONLY_RULE = (
    "## Read-only\n\nLeave the project's files unchanged: do not use apply_patch or any "
    "edit tool, and run only commands that do not change them (temp dirs and build "
    "caches are fine). Claude Code enforces this; Codex does not, so it is your rule."
)
# Codex has no background dispatch flag, no `Monitor` and no per-call shell timeout parameter, and reads AGENTS.md.
# Claude source text -> Codex text, keyed by the source file (`:description` for a frontmatter description).
# Every old text must occur in its file, or the port fails: a source edit must not leave a false claim behind.
CODEX_REWRITES: dict[str, tuple[tuple[str, str], ...]] = {
    "user-config/offload-policy.md": (
        (
            "(in the background while you keep working)",
            "(spawn it, keep working, and collect its result before your final answer)",
        ),
        (
            "Run it in the background with the checks,",
            "Spawn it together with the checks and collect its result before your final answer,",
        ),
        # `spawn_agent` defaults to `fork_turns: "all"` (Codex 0.171 tool schema): the child then starts from a copy
        # of the whole parent history. Local rollouts, Nov 2026: first request 118k input tokens forked vs 25.6k fresh.
        (
            "A worker sees none of this conversation,",
            (
                'Spawn every worker with `fork_turns` set to `"none"`, because the default copies this whole conversation '
                "into the worker and makes its first request nearly five times larger. "
                "The worker then sees none of this conversation,"
            ),
        ),
        (
            "end your turn with a one-line status instead of writing messages while you wait",
            "wait with `wait_agent`, which wakes on any worker's message, instead of writing messages in between",
        ),
    ),
    "user-config/routing.md": (
        (
            "The owner's manual entries to the same skills and agents (slash commands in Claude Code) never auto-trigger, and you cannot run them.",
            "Run skills marked `allow_implicit_invocation: false` only when the owner explicitly asks to use them by name (including `$name`).",
        ),
        ("agent definition or CLAUDE.md", "agent definition or AGENTS.md"),
        ("rules that are not in `CLAUDE.md` or `AGENTS.md`", "rules that are not in `AGENTS.md`"),
        (
            "dispatched with no model parameter: the agent file fixes its model,",
            "dispatched without overriding its model or effort: the agent's TOML fixes both,",
        ),
        (
            "also with no model parameter, which replaces",
            "also without overriding its model or effort (its TOML fixes both), which replaces",
        ),
    ),
    # Copies routing.md's § Plan loop and review rules verbatim (validate.py checks), so the same rewrites apply.
    "skills/plan-loop/SKILL.md": (
        ("rules that are not in `CLAUDE.md` or `AGENTS.md`", "rules that are not in `AGENTS.md`"),
        (
            "dispatched with no model parameter: the agent file fixes its model,",
            "dispatched without overriding its model or effort: the agent's TOML fixes both,",
        ),
        (
            "also with no model parameter, which replaces",
            "also without overriding its model or effort (its TOML fixes both), which replaces",
        ),
    ),
    "agents/check-runner.md:description": (
        (
            "in the background when the main conversation can keep working meanwhile",
            "so the main conversation can keep working meanwhile",
        ),
    ),
    "agents/skeptical-reviewer.md:description": (
        (
            "run in the background with check-runner,",
            "run with check-runner while the main conversation keeps working,",
        ),
    ),
    "agents/check-runner.md": (
        (
            (
                "Set the Bash `timeout` parameter (milliseconds) to the same limit, because its default is 2 minutes and its maximum 10; "
                "a command that cannot finish within that maximum goes under `Not run:`. "
                "When the harness moves a command to the background, wait for it with `Monitor` (a condition on its output file), never `sleep`."
            ),
            (
                "Put the limit in the command itself (`timeout 300 <cmd>`), because the shell tool's own limit may be shorter; "
                "a command that cannot finish within 10 minutes goes under `Not run:`. "
                "If the tool returns a running session, wait for that session to finish without restarting the command."
            ),
        ),
    ),
    "agents/ui-verifier.md": (
        (
            "in one Bash call with the `timeout` parameter set to 5\u20139 minutes (300000\u2013540000 ms), because the 2-minute default would kill it, and because",
            "in one shell call wrapped in `timeout 540`, because a browser run can take minutes, and because",
        ),
        (
            "Use `Monitor` only to wait for a command the harness moved to the background, never `sleep`.",
            "If the tool returns a running session, wait for that session to finish without restarting the browser run.",
        ),
    ),
    "agents/implementer.md": (
        (
            "- The shell tool is `Bash` (capital B); no other shell tool exists.",
            "- The shell tool is the one this harness names; call it by its exact name.",
        ),
        (
            "with the shell tool's timeout set to its expected duration (in Claude Code the Bash `timeout` parameter, at most 10 minutes)",
            "with a time limit in the command itself (`timeout 600 <cmd>`, at most 10 minutes)",
        ),
        (
            (
                "When the harness moves a command to the background, wait for it with the waiting tool the harness names "
                "(in Claude Code, `Monitor` with a condition on its output file), never with `sleep`, which Claude Code blocks."
            ),
            "If the tool returns a running session, wait for that session to finish without restarting the command.",
        ),
    ),
    "agents/prompt-engineer.md": (
        (
            "target model → `models.md`",
            (
                "target model → Claude-specific guidance in `models.md` (for GPT use evidence from the target "
                "model or label the suggestion unverified)"
            ),
        ),
    ),
    "commands/offload.md": (
        (
            "Pick the worker by the task",
            'Set `fork_turns` to `"none"` when spawning each worker. Pick the worker for the task',
        ),
        (
            "Long runs go in the background, so this conversation keeps working",
            "Long runs are spawned as subagents, so this conversation keeps working",
        ),
    ),
}


def toml_multiline(text: str) -> str:
    """A TOML multi-line literal string; an escaped basic string when the text cannot sit in one."""
    plain = all(c in "\n\t" or (c >= " " and c != "\x7f") for c in text)
    if plain and "'''" not in text and text.endswith("\n"):
        return f"'''\n{text}'''"
    return q(text)


# Text like "(Sonnet)" names a model, not an agent; it is rewritten with the model of the pair most agents use.
CODEX_LABEL_EFFORT = {"haiku": "medium", "sonnet": "medium", "opus": "high"}


def codex_label_model(tier: str) -> str:
    """The Codex model that replaces the Claude name "(Haiku)", "(Sonnet)" or "(Opus)" in text."""
    return CODEX_PAIRS[tier, CODEX_LABEL_EFFORT[tier]][0]


def codex_capabilities(fm: dict) -> str:
    """The capabilities the Codex tools rule lists for an agent (optional MCP tools left out)."""
    capabilities = [c for t in agent_tools(fm) if (c := TOOL_CAPABILITY[t])]
    if inherits_general_worker_tools(fm):
        capabilities.append("authorized available MCP tools")
    return ", ".join(capabilities)


def needs_codex_shell(fm: dict) -> bool:
    """Codex reads and searches files through its shell, so only an agent without any of these may lose it."""
    return bool({"Bash", "Read", "Grep", "Glob"} & set(agent_tools(fm)))


def _codex_agent_errors(fm: dict, rel: object) -> list[str]:
    """A (model, effort) pair or a tool the Codex mapping does not cover."""
    errors = []
    pair = (fm.get("model"), fm.get("effort"))
    if pair not in CODEX_PAIRS:
        errors.append(f"{rel}: (model, effort) {pair!r} is not in CODEX_PAIRS")
    errors.extend(
        f"{rel}: tool '{tool}' is not in TOOL_CAPABILITY"
        for tool in as_list(fm.get("tools"))
        if tool not in TOOL_CAPABILITY
    )
    return errors


def _codex_manifest(plugin: dict) -> tuple[str, dict]:
    # No version on purpose: Codex caches an unversioned plugin under `local`, which CODEX_ROOT and the skills' printed paths rely on.
    data = {"name": PLUGIN_NAME, "description": plugin["description"], "skills": "./skills"}
    return ".codex-plugin/plugin.json", data


def _codex_command_skill(doc: Doc, description: str, body: str) -> str:
    pairs = [("name", q(doc.name)), ("description", description)]
    hint = f"Arguments hint: {doc.fm['argument-hint']}"
    return f"{frontmatter(pairs)}\n{hint}\n\n{body}\n"


def _codex_agent_rules(fm: dict) -> list[str]:
    """The tools rule, and the read-only rule when the agent may not edit."""
    tools = f"## Tools\n\nUse only these tools: {codex_capabilities(fm)}."
    if not inherits_general_worker_tools(fm):
        tools += " Claude Code enforces this list; Codex does not, so it is your rule."
    rules = [tools]
    if WRITE_TOOLS & set(as_list(fm.get("disallowedTools"))):
        rules.append(READ_ONLY_RULE)
    return rules


def _codex_agent_text(doc: Doc, description: str, instructions: str) -> str:
    fm = doc.fm
    model, effort = CODEX_PAIRS[fm["model"], fm["effort"]]
    lines = [
        f"name = {q(doc.name)}",
        f"description = {q(description)}",
        f"developer_instructions = {toml_multiline(instructions)}",
        f"model = {q(model)}",
        f"model_reasoning_effort = {q(effort)}",
    ]
    if not needs_codex_shell(fm):
        lines += ["", "[features]", "shell_tool = false"]
    return "\n".join(lines) + "\n"


def _codex_catalog(_plugin: dict, _owner: str) -> dict:
    return {
        "name": MARKETPLACE,
        "plugins": [
            {"name": name, "source": {"source": "local", "path": f"./{folder}"}}
            for name, folder in catalog_plugins(CODEX)
        ],
    }


def _codex_models_tables(catalog: Catalog) -> list[str]:
    """The Codex model table, then the derived Claude -> Codex pair table."""
    pairs = derive_pairs(catalog, "claude", "codex")
    efforts = catalog.policy.efforts
    rows = ["| Claude model | " + " | ".join(efforts) + " |", "|---|" + "---|" * len(efforts)]
    for model in catalog.models("claude"):
        cells = [" ".join((f"`{pairs[model.key, e][0]}`", pairs[model.key, e][1])) for e in efforts]
        rows.append(f"| `{model.key}` | " + " | ".join(cells) + " |")
    return [vendor_table(catalog, "codex", "Codex"), "\n".join(rows)]


def _check_codex_agent(v: Verifier, doc: Doc, folder: str) -> None:
    fm = doc.fm
    rel = f"{folder}/{doc.name}{CODEX.agent_suffix}"
    text = v.read(rel)
    if text is None:
        return
    check = Check(v.errors, rel)
    try:
        got = tomllib.loads(text)
    except tomllib.TOMLDecodeError as exc:
        check.ok(False, f"not valid TOML ({exc})")
        return
    stale = stale_token(text, CODEX)
    check.ok(stale is None, f"still contains the Claude-only token '{stale}'")
    check.eq("keys outside the allowed set", sorted(set(got) - CODEX_ROLE_KEYS), [])
    check.eq("name", got.get("name"), doc.name)
    check.eq(
        "description",
        got.get("description"),
        v.want(fm["description"], CODEX, rewrites=f"agents/{doc.name}.md:description"),
    )
    want_model, want_effort = CODEX_PAIRS[fm["model"], fm["effort"]]
    check.eq("model", got.get("model"), want_model)
    check.eq("model_reasoning_effort", got.get("model_reasoning_effort"), want_effort)
    no_shell = {"shell_tool": False}
    check.eq(
        "[features]",
        got.get("features"),
        None if needs_codex_shell(fm) else no_shell,
    )
    instructions = got.get("developer_instructions")
    check.ok(isinstance(instructions, str), "developer_instructions is not a string")
    if not isinstance(instructions, str):
        return
    v.common(check, doc, CODEX, instructions)
    tools = codex_capabilities(fm)
    check.ok(
        f"## Tools\n\nUse only these tools: {tools}." in instructions,
        "tools rule missing or different",
    )
    read_only = bool(WRITE_TOOLS & set(as_list(fm.get("disallowedTools"))))
    check.ok(
        (READ_ONLY_RULE in instructions) == read_only,
        "read-only rule is "
        + ("missing" if read_only else "present without Edit/Write disallowed"),
    )


def _check_codex_command(v: Verifier, doc: Doc, loaded: Loaded) -> None:
    check, got, body, _text = loaded
    check.eq("frontmatter keys", sorted(got), ["description", "name"])
    check.eq(
        "first body line",
        body.split("\n\n", 1)[0],
        f"Arguments hint: {doc.fm['argument-hint']}",
    )
    yaml_rel = f"{CODEX.dir}/skills/{doc.name}/agents/openai.yaml"
    yaml = v.read(yaml_rel)
    if yaml is not None:
        Check(v.errors, yaml_rel).eq("content", yaml, OPENAI_YAML)


def _check_codex_manifest(v: Verifier, plugin: dict) -> None:
    """The manifest carries the Claude plugin's name and description, no version, no commands."""
    rel = f"{CODEX.dir}/.codex-plugin/plugin.json"
    if (got := v.json_file(rel)) is not None:
        check = Check(v.errors, rel)
        check.eq(
            "keys (no version, no commands)",
            list(got),
            ["name", "description", "skills"],
        )
        check.eq("skills", got.get("skills"), "./skills")
        check.eq("description", got.get("description"), plugin.get("description"))


def _check_codex_repo(_v: Verifier) -> None:
    """Check nothing for Codex: no file shadows its catalog. Every target sets `check_repo`, so this is its no-op."""


def _codex_report_cells(src: Sources) -> tuple[str, ...]:
    """One cell per `report` row for the Codex column."""
    no_bash = ", ".join(n for n, d in src.agents.items() if not needs_codex_shell(d.fm))
    return (
        "Same, but `/agent-skills:<name>` stays and `(Haiku)`, `(Sonnet)`, `(Opus)` become the GPT tier",
        "`skills/<name>/SKILL.md` plus `agents/openai.yaml` (implicit invocation off); `Arguments hint:` line; `$ARGUMENTS` becomes a sentence (Codex skips it)",
        "`agents/<name>.toml`; `model` and `effort` together to a GPT model and `model_reasoning_effort` (table in docs/ports.md); delegation rules point to AGENTS.md. Codex plugins cannot carry agents: copy `agents/*.toml` to `~/.codex/agents/`",
        f"`## Tools` (what each tool allows, not Claude tool names) and `## Read-only` (project files unchanged, temp files allowed) rules in the text; `shell_tool = false` only without Bash, Read, Grep and Glob ({no_bash}), because Codex reads files through its shell; no per-role tool allowlist, so limits are rules, not enforcement",
        "Same",
        "Same",
        "No knob for it",
        "`user-config/offload-policy.codex.md`: bare agent names, `Explore` becomes `explorer` (built-in role)",
        "`user-config/routing.codex.md` and the README block: same naming as the policy",
        "`.codex-plugin/plugin.json` (no version, no commands); `.agents/plugins/marketplace.json` (lists agent-skills and memory)",
        "-",
    )


CODEX = Target(
    "codex",
    "OpenAI Codex",
    f"{PORTS}/codex/{PLUGIN_NAME}",
    CODEX_ROOT,
    CODEX_BASE,
    ".agents/plugins/marketplace.json",
    "user-config/offload-policy.codex.md",
    "`explorer` (built-in role)",
    "Delegation rules in AGENTS.md",
    "user-config/routing.codex.md",
    column="Codex",
    agents_dir="agents",
    agent_suffix=".toml",
    # The Codex roles of a source plugin are generated inside the plugin, because Codex's plugin cache holds only
    # that folder (the Claude plugin loads agents/*.md only, so these .toml files are inert for it).
    source_plugins=(("memory", "plugins/memory"),),
    roles_dir="codex-agents",
    invocation_swaps=(),
    label_swaps=tuple(
        (f"({label})", f"({codex_label_model(tier)})") for tier, label in MODEL_LABELS.items()
    ),
    stale_tokens=tuple(f"({label})" for label in MODEL_LABELS.values()),
    rewrites=CODEX_REWRITES,
    fragment_overrides=CODEX_FRAGMENT_OVERRIDES,
    command_extras=(("agents/openai.yaml", OPENAI_YAML),),
    agent_errors=_codex_agent_errors,
    manifest=_codex_manifest,
    command_skill=_codex_command_skill,
    agent_rules=_codex_agent_rules,
    agent_text=_codex_agent_text,
    catalog_data=_codex_catalog,
    models_tables=_codex_models_tables,
    check_agent=_check_codex_agent,
    check_command=_check_codex_command,
    check_manifest=_check_codex_manifest,
    check_repo=_check_codex_repo,
    report_cells=_codex_report_cells,
    command_prefix="",
    policy_preamble="",
)
