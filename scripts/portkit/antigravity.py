"""The Google Antigravity target: its mappings, file builders, checks and the `ANTIGRAVITY` record.

Built from Google's documentation, not run (ADR 0044): every field it emits is one the pages list.
"""

from __future__ import annotations

import json
from typing import TYPE_CHECKING

from validate import as_list

from portkit.core import (
    CATALOG_DATA,
    PLUGIN_NAME,
    PORTS,
    Check,
    Target,
    agent_tools,
    frontmatter,
    q,
)

if TYPE_CHECKING:
    from promptkit.models import Catalog

    from portkit.core import (
        Doc,
        Loaded,
        Sources,
    )
    from portkit.verify import Verifier


# Agents have no folder of their own, so they use the documented global plugin path (ADR 0044 § 1).
ANTIGRAVITY_ROOT = f"~/.gemini/config/plugins/{PLUGIN_NAME}"
# Where the IDE keeps every global plugin; `~/.claude/plugins` text is pointed here.
ANTIGRAVITY_BASE = "~/.gemini/config/plugins"
# Each Claude model's `model` tier (shared/models.toml); a model without one is reported by `agent_errors`.
ANTIGRAVITY_MODELS = {m.key: m.antigravity for m in CATALOG_DATA.models("claude") if m.antigravity}
ANTIGRAVITY_LICENSE = "MIT"  # the repository's LICENSE; the Claude manifest has no such key
# Claude tool -> Antigravity tool id; None drops it (no documented id). Only the ids the subagents page names.
TOOL_MAP: dict[str, str | None] = {
    "Read": "read_file",
    "Grep": "run_command",
    "Glob": "run_command",
    "Bash": "run_command",
    "Edit": "edit_file",
    "Write": "write_file",
    "NotebookEdit": None,
    "WebSearch": "search_web",
    "WebFetch": "search_web",
    "Skill": None,
    "Monitor": None,
    "mcp__fff__grep": None,
    "mcp__fff__find_files": None,
    "mcp__fff__multi_grep": None,
}
WEB_TOOLS = {"WebSearch", "WebFetch"}
WRITE_TOOLS = {"Edit", "Write"}
# The ids a generated agent may carry; a misspelled id may hang the subagent (ADR 0044).
ANTIGRAVITY_TOOL_IDS = {"read_file", "edit_file", "write_file", "run_command", "search_web"}
# Claude model names written as "(Haiku)"; the text names the tier instead (Antigravity runs other models).
MODEL_LABELS = {"haiku": "Haiku", "sonnet": "Sonnet", "opus": "Opus"}
LABEL_SWAPS = (("(Haiku)", "(Flash)"), ("(Sonnet)", "(main model)"), ("(Opus)", "(Pro)"))
# The shared turn-limit sentence claims Claude Code enforces it; Antigravity documents no turn limit.
CLAUDE_TURN_LIMIT = "Claude Code enforces this limit; here it is your rule."
TURN_LIMIT = "Antigravity documents no turn limit; it is your own rule."
ANTIGRAVITY_READ_ONLY_RULE = (
    "## Read-only\n\nLeave the project's files unchanged. `edit_file` and `write_file` are not "
    "granted to you, and `run_command` must not change files either: run only commands that do "
    "not change them (temp dirs and build caches are fine). Nothing enforces this for "
    "`run_command`, so it is your rule."
)
# Antigravity runs a command skill only when the user types `/<name>`; one page omits the field, so the
# description also says it (ADR 0044 § 3). Prepended to every command description by the generator.
COMMAND_PREFIX = "Runs only when the user types its slash command; never invoke it on your own. "
# The opt-in rule files are discarded without this frontmatter (ADR 0044 § 6).
POLICY_PREAMBLE = "---\ntrigger: always_on\n---\n\n"
# Skills name their bundled scripts relative to the skill's own folder (the documented form); these swaps run after
# `${CLAUDE_SKILL_DIR}` is resolved, so the generator and the verifier apply them to SKILL.md and to the preloaded copy alike.
# Only a call at the start of a line is swapped: agent prose calls the script by its absolute plugin path, as agents have no folder.
SKILL_SCRIPT_CALLS = ("outline.py", "prompt-engineering"), ("ux_audit.py", "ux-principles")
SCRIPT_SWAPS = tuple(
    (
        f"\npython3 {ANTIGRAVITY_ROOT}/skills/{skill}/scripts/{script}",
        f"\n# From this skill's folder:\npython3 scripts/{script}",
    )
    for script, skill in SKILL_SCRIPT_CALLS
)
# Text with no Antigravity equivalent: background dispatch, `Monitor` and the Bash `timeout` parameter.
# Claude source text -> Antigravity text, keyed by the source file (`:description` for a frontmatter description).
# Every old text must occur in its file, or the port fails: a source edit must not leave a false claim behind.
ANTIGRAVITY_REWRITES: dict[str, tuple[tuple[str, str], ...]] = {
    "user-config/offload-policy.md": (
        (
            "(in the background while you keep working)",
            "(as a subagent, while you keep working)",
        ),
        (
            "Run it in the background with the checks,",
            "Run it alongside the checks, without blocking,",
        ),
    ),
    "user-config/routing.md": (
        (
            "(slash commands in Claude Code)",
            "(slash commands)",
        ),
        ("agent definition or CLAUDE.md", "agent definition or rule file"),
        (
            "rules that are not in `CLAUDE.md` or `AGENTS.md`",
            "rules that are not in your rule files or `AGENTS.md`",
        ),
        (
            "dispatched with no model parameter: the agent file fixes its model,",
            "dispatched without a model override: the agent file fixes its `model` tier,",
        ),
        (
            "also with no model parameter, which replaces",
            "also without a model override, which replaces",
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
                "Put the limit in the command itself (`timeout 300 <cmd>`), because the tool's own limit may be shorter; "
                "a command that cannot finish within 10 minutes goes under `Not run:`. "
                "To wait for a slow command, poll by rerunning a short check on its output instead of one long `sleep`."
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
            "To wait for a slow command, poll by rerunning a short check instead of one long `sleep`.",
        ),
    ),
    "agents/implementer.md": (
        (
            "with the shell tool's timeout set to its expected duration (in Claude Code the Bash `timeout` parameter, at most 10 minutes)",
            "with a time limit in the command itself (`timeout 600 <cmd>`, at most 10 minutes)",
        ),
        (
            (
                "When the harness moves a command to the background, wait for it with the waiting tool the harness names "
                "(in Claude Code, `Monitor` with a condition on its output file), never with `sleep`, which Claude Code blocks."
            ),
            "To wait for a slow command, poll by rerunning a short check on its output instead of one long `sleep`.",
        ),
    ),
    "commands/offload.md": (
        (
            "Long runs go in the background, so this conversation keeps working",
            "Long runs go to subagents, so this conversation keeps working",
        ),
        (
            "(Explore has no report format of ours)",
            "(a read-only subagent has no report format of ours)",
        ),
    ),
}


def antigravity_tools(fm: dict) -> list[str]:
    """The tool ids of an agent: web agents get search, read-only ones read and run, the rest the mapped ids."""
    tools = agent_tools(fm)
    if WEB_TOOLS & set(tools):
        return ["read_file", "search_web"]
    if WRITE_TOOLS & set(as_list(fm.get("disallowedTools"))):
        return ["read_file", "run_command"]
    mapped: list[str] = []
    for tool in tools:
        tool_id = TOOL_MAP.get(tool)
        if tool_id and tool_id not in mapped:
            mapped.append(tool_id)
    return mapped


def is_read_only(fm: dict) -> bool:
    """Whether the agent gets the read-only rule: a web agent, or one that may not edit."""
    return bool(WEB_TOOLS & set(agent_tools(fm))) or bool(
        WRITE_TOOLS & set(as_list(fm.get("disallowedTools")))
    )


def _antigravity_agent_errors(fm: dict, rel: object) -> list[str]:
    """A model without a tier or a tool the mapping does not cover."""
    errors = []
    if fm.get("model") not in ANTIGRAVITY_MODELS:
        errors.append(
            f"{rel}: model {fm.get('model')!r} has no antigravity tier in shared/models.toml"
        )
    errors.extend(
        f"{rel}: tool '{tool}' has no antigravity mapping in TOOL_MAP"
        for tool in as_list(fm.get("tools"))
        if tool not in TOOL_MAP
    )
    return errors


def _antigravity_manifest(plugin: dict) -> tuple[str, dict]:
    data = {
        "name": PLUGIN_NAME,
        "description": plugin["description"],
        "version": plugin["version"],
        "author": plugin["author"],
        "repository": plugin["repository"],
        "license": ANTIGRAVITY_LICENSE,
    }
    return "plugin.json", data


def _antigravity_command_skill(doc: Doc, description: str, body: str) -> str:
    pairs = [
        ("name", q(doc.name)),
        ("description", description),
        ("disable-model-invocation", "true"),
    ]
    hint = f"Arguments hint: {doc.fm['argument-hint']}"
    return f"{frontmatter(pairs)}\n{hint}\n\n{body}\n"


def _antigravity_agent_rules(fm: dict) -> list[str]:
    """The read-only rule for web agents and agents that may not edit."""
    return [ANTIGRAVITY_READ_ONLY_RULE] if is_read_only(fm) else []


def _antigravity_agent_text(doc: Doc, description: str, instructions: str) -> str:
    pairs = [
        ("name", q(doc.name)),
        ("description", q(description)),
        ("model", q(ANTIGRAVITY_MODELS[doc.fm["model"]])),
        ("mainAgent", "false"),
        ("tools", json.dumps(antigravity_tools(doc.fm))),
    ]
    return f"{frontmatter(pairs)}\n{instructions.replace(CLAUDE_TURN_LIMIT, TURN_LIMIT)}"


def _antigravity_catalog(_plugin: dict, _owner: str) -> dict:
    """Never called: Antigravity has no catalog file (`catalog=None`, ADR 0044 § 1)."""
    return {}


def _antigravity_models_tables(catalog: Catalog) -> list[str]:
    """The Claude model -> `model` tier table."""
    rows = ["| Claude model | Antigravity `model` |", "|---|---|"]
    rows += [
        f"| `{m.key}` | `{m.antigravity}` |" for m in catalog.models("claude") if m.antigravity
    ]
    return ["\n".join(rows)]


def _check_antigravity_agent(v: Verifier, doc: Doc, folder: str) -> None:
    """The agent file carries the five documented keys, the mapped tier and tools, and the common text."""
    rel = f"{folder}/{doc.name}{ANTIGRAVITY.agent_suffix}"
    loaded = v.frontmatter(rel, ANTIGRAVITY)
    if loaded is None:
        return
    check, got, body, _text = loaded
    check.eq(
        "frontmatter keys", sorted(got), ["description", "mainAgent", "model", "name", "tools"]
    )
    check.eq("name", got.get("name"), doc.name)
    check.eq("model", got.get("model"), ANTIGRAVITY_MODELS[doc.fm["model"]])
    check.eq("mainAgent", got.get("mainAgent"), False)
    check.eq("tools", got.get("tools"), antigravity_tools(doc.fm))
    ids = set(got["tools"]) if isinstance(got.get("tools"), list) else set()
    check.ok(
        ids <= ANTIGRAVITY_TOOL_IDS,
        f"tools {sorted(ids - ANTIGRAVITY_TOOL_IDS)} are not documented ids",
    )
    v.common(check, doc, ANTIGRAVITY, body)
    check.ok(
        (ANTIGRAVITY_READ_ONLY_RULE in body) == is_read_only(doc.fm),
        "read-only rule is missing or present on an agent that may edit",
    )


def _check_antigravity_command(_v: Verifier, _doc: Doc, loaded: Loaded) -> None:
    check, got, _body, _text = loaded
    check.eq("frontmatter keys", sorted(got), ["description", "disable-model-invocation", "name"])
    check.eq("disable-model-invocation", got.get("disable-model-invocation"), True)


def _check_antigravity_manifest(v: Verifier, plugin: dict) -> None:
    """The manifest carries the Claude plugin's fields and the license, nothing else."""
    rel = f"{ANTIGRAVITY.dir}/plugin.json"
    if (got := v.json_file(rel)) is not None:
        check = Check(v.errors, rel)
        keys = ["name", "description", "version", "author", "repository", "license"]
        check.eq("keys", list(got), keys)
        for key in ("name", "description", "version", "author", "repository"):
            check.eq(key, got.get(key), plugin.get(key))


def _check_antigravity_repo(_v: Verifier) -> None:
    """Check nothing for Antigravity: it has no catalog file that another file could shadow."""


def _antigravity_report_cells(_src: Sources) -> tuple[str, ...]:
    """One cell per `report` row for the Antigravity column."""
    return (
        'Folder copied. In SKILL.md: `${CLAUDE_SKILL_DIR}/scripts/…` becomes "from this skill\'s folder, run `scripts/…`"; `agent-skills:<agent>` becomes `<agent>`, `/agent-skills:<name>` becomes `/<name>`; `Explore` becomes "a read-only subagent"',
        "`skills/<name>/SKILL.md` with `disable-model-invocation: true` and a description that opens with the user-only rule; `Arguments hint:` line; `$ARGUMENTS` becomes a sentence",
        "`agents/<name>.md`; `model` to the tier (`flash`, `inherit`, `pro`; table in docs/ports.md); `mainAgent: false`; delegation rules point to your rule files and AGENTS.md",
        "`tools` = `read_file`, `run_command`, `edit_file`, `write_file` (`search_web` for the web agent only); `Skill`, `Monitor`, `NotebookEdit` and `mcp__*` dropped; read-only agents get a `## Read-only` rule, because `run_command` cannot be limited",
        "Skill body appended as `## Preloaded skill: <name>`, after a line giving the skill's base directory",
        "Stated as a rule in the text",
        "No knob for it",
        '`user-config/offload-policy.antigravity.md`: bare agent names, `Explore` becomes "a read-only subagent", opens with `trigger: always_on` frontmatter; opt-in, copy it to `~/.gemini/config/rules/`',
        "`user-config/routing.antigravity.md`: same naming as the policy, same frontmatter and opt-in; the README block shows the text without the frontmatter",
        "`plugin.json` (with version and license); no catalog file: install with `agy plugin install ./ports/antigravity/agent-skills`",
        "-",
    )


ANTIGRAVITY = Target(
    "antigravity",
    "Antigravity",
    f"{PORTS}/antigravity/{PLUGIN_NAME}",
    ANTIGRAVITY_ROOT,
    ANTIGRAVITY_BASE,
    None,
    "user-config/offload-policy.antigravity.md",
    "a read-only subagent",
    "Delegation rules in your rule files (`~/.gemini/config/rules/`, AGENTS.md)",
    "user-config/routing.antigravity.md",
    column="Antigravity",
    agents_dir="agents",
    agent_suffix=".md",
    source_plugins=(),
    roles_dir="",
    invocation_swaps=(*SCRIPT_SWAPS, ("/agent-skills:", "/"), ("agent-skills:", "")),
    label_swaps=LABEL_SWAPS,
    stale_tokens=(
        "/agent-skills:",
        "agent-skills:",
        "${CLAUDE_PLUGIN_ROOT}",
        "${CLAUDE_SKILL_DIR}",
        "~/.claude/plugins",
        f"\npython3 {ANTIGRAVITY_ROOT}/skills/",  # a skill script called on its own line by absolute path: add its swap
        "Monitor",
        *(f"({label})" for label in MODEL_LABELS.values()),
    ),
    rewrites=ANTIGRAVITY_REWRITES,
    command_extras=(),
    agent_errors=_antigravity_agent_errors,
    manifest=_antigravity_manifest,
    command_skill=_antigravity_command_skill,
    agent_rules=_antigravity_agent_rules,
    agent_text=_antigravity_agent_text,
    catalog_data=_antigravity_catalog,
    models_tables=_antigravity_models_tables,
    check_agent=_check_antigravity_agent,
    check_command=_check_antigravity_command,
    check_manifest=_check_antigravity_manifest,
    check_repo=_check_antigravity_repo,
    report_cells=_antigravity_report_cells,
    command_prefix=COMMAND_PREFIX,
    policy_preamble=POLICY_PREAMBLE,
)
