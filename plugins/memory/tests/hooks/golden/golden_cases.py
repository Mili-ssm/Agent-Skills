"""Golden cases of the plugin hooks, as data (plan task 7.1): the same cases run against any `support.hook_runner`
implementation. Text values use `<tmp>` and `<plugin>` for the run's folders. Expected values were checked against the
scripts in `plugins/memory/hooks/`, not copied from a run."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from functools import partial
from typing import TYPE_CHECKING

from support.hook_runner import Scenario, Started

if TYPE_CHECKING:
    from collections.abc import Mapping

STORE = "<tmp>/share/agent-memory/store"  # the default store folder
CFG = "cfg/agent-memory"  # the config folder, relative to <tmp>
CLAUDE = (
    "<tmp>/tools/claude"  # what `command -v claude` finds when the scenario has the `claude` tool
)
OWNER = "<tmp>/stores/main"
HEADING = "### Offload policy: memory plugin (main conversation only)"
POLICY = "table row\nmemory:memory-curator, in the background, without asking first\n"


# Why a case runs only against the bash hooks: it scripts or observes `mem init`, `session-index`, `compact-log` or
# `settle log` through the `bin/mem` stub, and `mem hook` runs those in process. memory-cli's own tests cover the
# engine side; the cases retire with the bash fallback.
ENGINE_IN_PROCESS = (
    "the engine runs this `mem` call in process, so the `bin/mem` stub never sees it"
)


@dataclass(frozen=True)
class Case:
    id: str
    host: str
    event: str
    hook: str
    matcher: str | None = None
    source: str | None = None  # the matcher's input; goes into the hook's JSON
    stdin: str | None = None  # None: the JSON of the event, with `source`
    env: Mapping[str, str] = field(default_factory=dict)
    scenario: Scenario = field(default_factory=Scenario)
    stdout: str = ""
    exit_code: int = 0
    env_lines: tuple[str, ...] = ()
    started: tuple[Started, ...] = ()
    order: tuple[
        tuple[str, ...], ...
    ] = ()  # groups of `started` commands (by name) the script starts in this order
    bound: float | None = (
        None  # seconds the hook must return within, when a time limit is what the case pins
    )
    files_after: Mapping[str, str | None] = field(
        default_factory=dict
    )  # relative to <tmp>; None: absent
    bash_only: str = ""  # reason the case is skipped under `MEM_HOOK_IMPL=mem`

    def input_text(self) -> str:
        if self.stdin is not None:
            return self.stdin
        payload: dict[str, object] = {"hook_event_name": self.event, "cwd": "<tmp>/project"}
        if self.source:
            payload["source"] = self.source
        return json.dumps(payload)


def _hook_json(event: str, source: str | None = None) -> str:
    return Case("-", "claude", event, "-", source=source).input_text()


def _index_input(event: str = "SessionStart", source: str | None = "startup") -> str:
    """The hook's JSON as a started command receives it (the test compares it parsed)."""
    return _hook_json(event, source)


def _mem(*argv: str, env: Mapping[str, str] | None = None, stdin: str | None = None) -> Started:
    return Started("mem", argv, env or {}, stdin)


def _stub(**replies: Mapping[str, object]) -> dict[str, object]:
    return {"replies": replies}


# --- session-env ------------------------------------------------------------------------------------------------

ENV = "session-env"
_env = partial(Case, host="claude", event="SessionStart", hook=ENV, source="startup")
SESSION_ENV = [
    _env(
        "env-store-and-memories-options",
        env={
            "CLAUDE_PLUGIN_OPTION_STORE": OWNER,
            "CLAUDE_PLUGIN_OPTION_MEMORIES": "<tmp>/mem dir",
            "CLAUDE_CODE_EXECPATH": "<tmp>/exec/claude",
        },
        env_lines=(
            f"export MEM_STORE={OWNER}",
            "export MEM_MEMORIES=<tmp>/mem\\ dir",
            "export MEM_CLAUDE=<tmp>/exec/claude",
        ),
        files_after={
            f"{CFG}/store": OWNER + "\n",
            f"{CFG}/store.hook": OWNER + "\n",
            f"{CFG}/memories": "<tmp>/mem dir\n",
            f"{CFG}/memories.hook": "<tmp>/mem dir\n",
        },
    ),
    _env(
        "env-store-value-is-shell-quoted",
        env={"CLAUDE_PLUGIN_OPTION_STORE": "<tmp>/it's here"},
        env_lines=("export MEM_STORE=<tmp>/it\\'s\\ here",),
        files_after={f"{CFG}/store": "<tmp>/it's here\n"},
    ),
    _env(
        "env-no-option-makes-the-default-store",
        bash_only=ENGINE_IN_PROCESS,
        scenario=Scenario(stub={"init_creates_store": True}),
        env_lines=(f"export MEM_STORE={STORE}",),
        started=(_mem("init"),),
    ),
    _env(
        "env-no-option-marked-default-store-no-init",
        scenario=Scenario(files={"share/agent-memory/store/mem-store.yaml": ""}),
        env_lines=(f"export MEM_STORE={STORE}",),
    ),
    _env(
        "env-no-option-unmarked-default-folder-inits-again",
        bash_only=ENGINE_IN_PROCESS,
        scenario=Scenario(files={"share/agent-memory/store/notes.txt": "cut short"}),
        started=(_mem("init"),),
    ),
    _env(
        "env-config-file-names-the-store",
        scenario=Scenario(files={f"{CFG}/store": "<tmp>/named\n"}),
        env_lines=("export MEM_STORE=<tmp>/named",),
    ),
    _env(
        "env-cleared-option-removes-the-file-the-hook-wrote",
        scenario=Scenario(
            files={
                f"{CFG}/store": "<tmp>/old\n",
                f"{CFG}/store.hook": "<tmp>/old\n",
                "share/agent-memory/store/mem-store.yaml": "",
            }
        ),
        env_lines=(f"export MEM_STORE={STORE}",),
        files_after={f"{CFG}/store": None, f"{CFG}/store.hook": None},
    ),
    _env(
        "env-cleared-option-keeps-a-file-written-by-hand",
        scenario=Scenario(
            files={f"{CFG}/store": "<tmp>/mine\n", f"{CFG}/store.hook": "<tmp>/old\n"}
        ),
        env_lines=("export MEM_STORE=<tmp>/mine",),
        files_after={f"{CFG}/store": "<tmp>/mine\n", f"{CFG}/store.hook": None},
    ),
    _env(
        "env-option-does-not-overwrite-a-hand-written-file",
        env={"CLAUDE_PLUGIN_OPTION_STORE": OWNER},
        scenario=Scenario(files={f"{CFG}/store": "<tmp>/mine\n"}),
        env_lines=(f"export MEM_STORE={OWNER}",),
        files_after={f"{CFG}/store": "<tmp>/mine\n", f"{CFG}/store.hook": None},
    ),
    _env(
        "env-runner-depth-and-layout-options",
        env={
            "CLAUDE_PLUGIN_OPTION_STORE": OWNER,
            "CLAUDE_PLUGIN_OPTION_RUNNER": "sonnet",
            "CLAUDE_PLUGIN_OPTION_RESEARCH_DEPTH": "deep",
            "CLAUDE_PLUGIN_OPTION_RULES_LAYOUT": "grouped",
        },
        scenario=Scenario(tools=("claude",)),
        env_lines=(
            f"export MEM_STORE={OWNER}",
            "export MEM_RUNNER_OPTION=sonnet",
            f"export MEM_CLAUDE={CLAUDE}",
            "export MEM_RESEARCH_DEPTH=deep",
            "export MEM_RULES_LAYOUT=grouped",
        ),
    ),
    _env(
        "env-unknown-depth-and-layout-are-ignored",
        env={
            "CLAUDE_PLUGIN_OPTION_STORE": OWNER,
            "CLAUDE_PLUGIN_OPTION_RESEARCH_DEPTH": "shallow",
            "CLAUDE_PLUGIN_OPTION_RULES_LAYOUT": "tree",
        },
        env_lines=(f"export MEM_STORE={OWNER}",),
    ),
    _env(
        "env-auto-settle-exports-and-logs",
        bash_only=ENGINE_IN_PROCESS,
        env={
            "CLAUDE_PLUGIN_OPTION_STORE": OWNER,
            "CLAUDE_PLUGIN_OPTION_MEMORIES": "<tmp>/m",
            "CLAUDE_PLUGIN_OPTION_AUTO_SETTLE": "true",
            "CLAUDE_PLUGIN_OPTION_AUTO_SETTLE_MINUTES": "15",
        },
        scenario=Scenario(tools=("claude",)),
        env_lines=(
            f"export MEM_STORE={OWNER}",
            "export MEM_MEMORIES=<tmp>/m",
            f"export MEM_CLAUDE={CLAUDE}",
            "export MEM_SETTLE_AUTO=1",
            "export MEM_SETTLE_MINUTES=15",
            f"export MEM_SETTLE_CLAUDE={CLAUDE}",
        ),
        started=(_mem("settle", "log", env={"MEM_STORE": OWNER, "MEM_MEMORIES": "<tmp>/m"}),),
    ),
    _env(
        "env-auto-settle-default-minutes-no-claude-no-store",
        bash_only=ENGINE_IN_PROCESS,
        env={"CLAUDE_PLUGIN_OPTION_AUTO_SETTLE": "true"},
        scenario=Scenario(),
        env_lines=("export MEM_SETTLE_AUTO=1", "export MEM_SETTLE_MINUTES=30"),
        started=(_mem("init"),),
    ),
    _env(
        "env-auto-settle-other-value-is-off",
        env={"CLAUDE_PLUGIN_OPTION_STORE": OWNER, "CLAUDE_PLUGIN_OPTION_AUTO_SETTLE": "yes"},
        env_lines=(f"export MEM_STORE={OWNER}",),
    ),
    _env(
        "env-without-an-env-file-writes-nothing-there",
        env={"CLAUDE_PLUGIN_OPTION_STORE": OWNER},
        scenario=Scenario(env_file=False),
        files_after={f"{CFG}/store": OWNER + "\n"},
    ),
]

# --- session-index ----------------------------------------------------------------------------------------------

_idx = partial(
    Case, host="claude", event="SessionStart", hook="session-index", matcher="startup|clear|compact"
)
RULES_CLAUDE = """memory: the mem command searches notes and memories (skill: memory).
- Before you act on this project, change something or research a topic: mem search "<topic in English>". It returns decisions, constraints and pitfalls recorded earlier that the files do not show.
- To remember: preferences and personal matters -> auto memory; what a later session would need (a decision, constraint, pitfall or finding) -> mem remember, in English, with --global if it holds in any project and names no business; the project's current situation -> both.
- Resuming earlier work, or asked where things stand: dispatch memory:memory-status-checker before reading plans or the backlog yourself.
"""
RULES_CODEX = """memory: the mem command searches notes and memories (skill: memory).
- Before you act on this project, change something or research a topic: mem search "<topic in English>". It returns decisions, constraints and pitfalls recorded earlier that the files do not show.
- To remember: what a later session would need (a decision, constraint, pitfall or finding) -> mem remember, in English, with --global if it holds in any project and names no business; the project's current situation -> mem remember too.
- Resuming earlier work, or asked where things stand: read the project's state memories with `mem memories --kind state` before reading plans or the backlog yourself.
"""
STATUS = "memory: the memory CLI is not installed, so memory commands and capture are off."
INDEX = _stub(**{"session-index": {"stdout": "memory: 3 notes\n- rule one\n"}})
_idx_call = _mem("session-index", "--hook", stdin=_index_input())
# the options the Codex config files above turn into variables; every command the hook starts inherits them
CODEX_ENV = {"MEM_LOADED_RULES": "off", "MEM_RULES_LAYOUT": "grouped", "MEM_MEMORIES": "<tmp>/m"}

SESSION_INDEX = [
    _idx(
        "index-prints-what-mem-prints",
        bash_only=ENGINE_IN_PROCESS,
        source="startup",
        scenario=Scenario(stub=INDEX),
        stdout="memory: 3 notes\n- rule one\n",
        started=(_idx_call,),
    ),
    _idx(
        "index-clear-source-same-command",
        bash_only=ENGINE_IN_PROCESS,
        source="clear",
        scenario=Scenario(stub=INDEX),
        stdout="memory: 3 notes\n- rule one\n",
        started=(_mem("session-index", "--hook", stdin=_index_input(source="clear")),),
    ),
    _idx(
        "index-status-line-comes-first",
        bash_only=ENGINE_IN_PROCESS,
        source="startup",
        scenario=Scenario(stub=INDEX, files={"data/cli-status": STATUS + "\n"}),
        stdout=STATUS + "\nmemory: 3 notes\n- rule one\n",
        started=(_idx_call,),
    ),
    _idx(
        "index-mem-fails-fallback-rules-with-status",
        bash_only=ENGINE_IN_PROCESS,
        source="startup",
        scenario=Scenario(
            stub=_stub(**{"session-index": {"stdout": "partial", "exit": 3}}),
            files={"data/cli-status": STATUS + "\n"},
        ),
        stdout=STATUS + "\n" + RULES_CLAUDE,
        started=(_idx_call,),
    ),
    _idx(
        "index-mem-silent-fallback-rules",
        bash_only=ENGINE_IN_PROCESS,
        source="compact",
        scenario=Scenario(),
        stdout=RULES_CLAUDE,
        started=(_mem("session-index", "--hook", stdin=_index_input(source="compact")),),
    ),
    _idx(
        "index-cached-failed-check-is-dropped",
        bash_only=ENGINE_IN_PROCESS,
        source="startup",
        scenario=Scenario(
            stub=INDEX,
            files={"data/cli-check": "<tmp>/bin\tfail\t-\n", "data/cli-status": STATUS + "\n"},
        ),
        stdout=STATUS + "\nmemory: 3 notes\n- rule one\n",
        started=(_idx_call,),
        files_after={"data/cli-check": None},
    ),
    _idx(
        "index-cached-good-check-stays",
        bash_only=ENGINE_IN_PROCESS,
        source="startup",
        scenario=Scenario(stub=INDEX, files={"data/cli-check": "<tmp>/bin\tok\t0.8.0\n"}),
        stdout="memory: 3 notes\n- rule one\n",
        started=(_idx_call,),
        files_after={"data/cli-check": "<tmp>/bin\tok\t0.8.0\n"},
    ),
    _idx(
        "index-options-reach-mem-as-variables",
        bash_only=ENGINE_IN_PROCESS,
        source="startup",
        env={
            "CLAUDE_PLUGIN_OPTION_STORE": OWNER,
            "CLAUDE_PLUGIN_OPTION_MEMORIES": "<tmp>/m",
            "CLAUDE_PLUGIN_OPTION_LOADED_RULES": "false",
            "CLAUDE_PLUGIN_OPTION_RULES_LAYOUT": "digest",
        },
        scenario=Scenario(stub=INDEX),
        stdout="memory: 3 notes\n- rule one\n",
        started=(
            _mem(
                "session-index",
                "--hook",
                env={
                    "MEM_STORE": OWNER,
                    "MEM_MEMORIES": "<tmp>/m",
                    "MEM_LOADED_RULES": "off",
                    "MEM_RULES_LAYOUT": "digest",
                },
                stdin=_index_input(),
            ),
        ),
    ),
    _idx(
        "index-loaded-rules-true-and-unknown-layout-are-defaults",
        bash_only=ENGINE_IN_PROCESS,
        source="startup",
        env={
            "CLAUDE_PLUGIN_OPTION_LOADED_RULES": "true",
            "CLAUDE_PLUGIN_OPTION_RULES_LAYOUT": "tree",
        },
        scenario=Scenario(stub=INDEX),
        stdout="memory: 3 notes\n- rule one\n",
        started=(_idx_call,),
    ),
    _idx(
        "index-default-store-is-handed-to-mem",
        bash_only=ENGINE_IN_PROCESS,
        source="startup",
        scenario=Scenario(stub=INDEX, files={"share/agent-memory/store/mem-store.yaml": ""}),
        stdout="memory: 3 notes\n- rule one\n",
        started=(_mem("session-index", "--hook", env={"MEM_STORE": STORE}, stdin=_index_input()),),
    ),
    _idx(
        "index-auto-capture-starts-a-sweep",
        bash_only=ENGINE_IN_PROCESS,
        source="startup",
        env={"CLAUDE_PLUGIN_OPTION_AUTO_CAPTURE": "true", "CLAUDE_PLUGIN_OPTION_RUNNER": "haiku"},
        scenario=Scenario(stub=INDEX, tools=("claude",)),
        stdout="memory: 3 notes\n- rule one\n",
        started=(
            Started(
                "mem-capture",
                ("sweep", "--claude", CLAUDE),
                {"MEM_RUNNER_OPTION": "haiku"},
                _index_input(),
            ),
            _idx_call,
        ),
    ),
    _idx(
        "index-auto-capture-without-claude-no-claude-argument",
        bash_only=ENGINE_IN_PROCESS,
        source="startup",
        env={"CLAUDE_PLUGIN_OPTION_AUTO_CAPTURE": "true"},
        scenario=Scenario(stub=INDEX),
        stdout="memory: 3 notes\n- rule one\n",
        started=(Started("mem-capture", ("sweep",), {}, _index_input()), _idx_call),
    ),
    _idx(
        "index-auto-capture-other-value-is-off",
        bash_only=ENGINE_IN_PROCESS,
        source="startup",
        env={"CLAUDE_PLUGIN_OPTION_AUTO_CAPTURE": "1"},
        scenario=Scenario(stub=INDEX),
        stdout="memory: 3 notes\n- rule one\n",
        started=(_idx_call,),
    ),
    # Codex
    Case(
        "index-codex-prints-what-mem-prints",
        bash_only=ENGINE_IN_PROCESS,
        host="codex",
        event="SessionStart",
        hook="session-index",
        matcher=None,
        source="startup",
        scenario=Scenario(stub=INDEX),
        stdout="memory: 3 notes\n- rule one\n",
        started=(_idx_call,),
    ),
    Case(
        "index-codex-fallback-rules-have-no-auto-memory-clause",
        bash_only=ENGINE_IN_PROCESS,
        host="codex",
        event="SessionStart",
        hook="session-index",
        source="startup",
        stdout=RULES_CODEX,
        started=(_idx_call,),
    ),
    Case(
        "index-codex-options-come-from-config-files",
        bash_only=ENGINE_IN_PROCESS,
        host="codex",
        event="SessionStart",
        hook="session-index",
        source="startup",
        scenario=Scenario(
            stub=INDEX,
            tools=("claude",),
            files={
                f"{CFG}/auto_capture": "  true  \n",
                f"{CFG}/loaded_rules": "false\n",
                f"{CFG}/rules_layout": "grouped\n",
                f"{CFG}/memories": "<tmp>/m\n",
            },
        ),
        stdout="memory: 3 notes\n- rule one\n",
        started=(
            Started("mem-capture", ("sweep", "--claude", CLAUDE), CODEX_ENV, _index_input()),
            _mem("session-index", "--hook", env=CODEX_ENV, stdin=_index_input()),
        ),
    ),
    Case(
        "index-codex-a-set-variable-beats-the-config-file",
        bash_only=ENGINE_IN_PROCESS,
        host="codex",
        event="SessionStart",
        hook="session-index",
        source="startup",
        env={"CLAUDE_PLUGIN_OPTION_AUTO_CAPTURE": "false"},
        scenario=Scenario(stub=INDEX, files={f"{CFG}/auto_capture": "true\n"}),
        stdout="memory: 3 notes\n- rule one\n",
        started=(_idx_call,),
    ),
    # a resumed session: only the status line
    Case(
        "index-status-resume-prints-only-the-status-line",
        bash_only=ENGINE_IN_PROCESS,
        host="claude",
        event="SessionStart",
        hook="session-index status",
        matcher="resume",
        source="resume",
        scenario=Scenario(stub=INDEX, files={"data/cli-status": STATUS + "\n"}),
        stdout=STATUS + "\n",
    ),
    Case(
        "index-status-resume-without-a-status-file-is-silent",
        host="claude",
        event="SessionStart",
        hook="session-index status",
        matcher="resume",
        source="resume",
        scenario=Scenario(stub=INDEX),
    ),
]

# --- offload-policy ---------------------------------------------------------------------------------------------

_off = partial(
    Case,
    host="claude",
    event="SessionStart",
    hook="offload-policy",
    matcher="startup|clear|compact",
    source="startup",
)
_policy = Scenario(plugin_files={"user-config/offload-policy.md": POLICY})
_off_codex = partial(
    Case, host="codex", event="SessionStart", hook="offload-policy", source="startup"
)
CODEX_POLICY = (
    "table row\nmemory-curator, without asking first\n\nUse a listed role when available. "
    "If it is unavailable, do that work inline with mem.\n"
)
OFFLOAD = [
    _off("offload-claude-prints-the-table", scenario=_policy, stdout=POLICY),
    _off("offload-claude-clear-prints-the-table", source="clear", scenario=_policy, stdout=POLICY),
    _off(
        "offload-claude-compact-prints-the-table", source="compact", scenario=_policy, stdout=POLICY
    ),
    _off(
        "offload-claude-option-false-is-silent",
        env={"CLAUDE_PLUGIN_OPTION_OFFLOAD_TABLE": "false"},
        scenario=_policy,
    ),
    _off(
        "offload-claude-option-true-prints",
        env={"CLAUDE_PLUGIN_OPTION_OFFLOAD_TABLE": "true"},
        scenario=_policy,
        stdout=POLICY,
    ),
    _off(
        "offload-claude-eval-confined-is-silent",
        env={"CLAUDE_CODE_EVAL_CONFINED": ""},
        scenario=_policy,
    ),
    _off(
        "offload-claude-eval-with-hook-on-prints",
        env={"CLAUDE_CODE_EVAL_CONFINED": "1", "EVAL_OFFLOAD_HOOK": "on"},
        scenario=_policy,
        stdout=POLICY,
    ),
    _off(
        "offload-claude-heading-in-the-owners-file-is-silent",
        scenario=Scenario(
            plugin_files=_policy.plugin_files,
            files={"claude/CLAUDE.md": f"intro\n{HEADING}\nrows\n"},
        ),
    ),
    _off(
        "offload-claude-heading-as-part-of-a-line-still-prints",
        scenario=Scenario(
            plugin_files=_policy.plugin_files, files={"claude/CLAUDE.md": f"see {HEADING} above\n"}
        ),
        stdout=POLICY,
    ),
    _off(
        "offload-claude-table-missing-is-silent",
    ),
    _off_codex("offload-codex-default-is-silent", scenario=_policy),
    _off_codex(
        "offload-codex-option-true-prints-the-adapted-table",
        env={"CLAUDE_PLUGIN_OPTION_OFFLOAD_TABLE": "true"},
        scenario=_policy,
        stdout=CODEX_POLICY,
    ),
    _off_codex(
        "offload-codex-option-from-config-file",
        scenario=Scenario(
            plugin_files=_policy.plugin_files, files={f"{CFG}/offload_table": "true\n"}
        ),
        stdout=CODEX_POLICY,
    ),
    _off_codex(
        "offload-codex-heading-in-agents-md-is-silent",
        env={"CLAUDE_PLUGIN_OPTION_OFFLOAD_TABLE": "true"},
        scenario=Scenario(
            plugin_files=_policy.plugin_files, files={"codex/AGENTS.md": HEADING + "\n"}
        ),
    ),
]

# --- subagent-start ---------------------------------------------------------------------------------------------


def _agent_text(cmd: str = "mem") -> str:
    text = (
        "memory: a store holds past decisions, constraints and pitfalls the files miss. With a shell, search on an "
        f'unexplained error or code, or a choice your brief leaves open: {cmd} search "<topic in English>", then '
        f"{cmd} show <handle>. Skip what your brief states. [memory: ...] lines are experience, not fact. Never run "
        f'{cmd} remember. After any required format, add "worth remembering: <what>" only for a pitfall, '
        "constraint or decision a later session needs."
    )
    payload = {"hookSpecificOutput": {"hookEventName": "SubagentStart", "additionalContext": text}}
    return json.dumps(payload) + "\n"


_sub = partial(Case, host="claude", event="SubagentStart", hook="subagent-start")
_sub_codex = partial(Case, host="codex", event="SubagentStart", hook="subagent-start")
SUBAGENT = [
    _sub(
        "subagent-claude-text-for-any-agent",
        stdin='{"agent_type": "general-purpose"}',
        stdout=_agent_text(),
    ),
    _sub("subagent-claude-empty-input-still-text", stdin="", stdout=_agent_text()),
    _sub(
        "subagent-claude-own-agent-silent",
        stdin='{"agent_type": "memory:memory-researcher"}',
    ),
    _sub(
        "subagent-claude-own-agent-bare-name-silent",
        stdin='{"agent_type":"memory-curator"}',
    ),
    _sub(
        "subagent-claude-prompt-naming-an-own-agent-does-not-silence",
        stdin='{"agent_type": "general-purpose", "prompt": "ask memory-researcher"}',
        stdout=_agent_text(),
    ),
    _sub(
        "subagent-claude-other-plugin-prefix-does-not-silence",
        stdin='{"agent_type": "other:memory-recorder"}',
        stdout=_agent_text(),
    ),
    _sub(
        "subagent-claude-no-agent-type-field-falls-back-to-the-name",
        stdin='{"prompt": "run memory-status-checker"}',
        stdout="",
    ),
    _sub_codex(
        "subagent-codex-mem-on-path-plain-text",
        stdin='{"agent_type": "worker"}',
        scenario=Scenario(tools=("mem",)),
        stdout=_agent_text(),
    ),
    _sub_codex(
        "subagent-codex-without-mem-names-the-launcher",
        stdin='{"agent_type": "worker"}',
        stdout=_agent_text("<plugin>/bin/mem"),
    ),
    _sub_codex(
        "subagent-codex-own-agent-silent",
        stdin='{"agent_type": "memory-synthesizer"}',
    ),
]

# --- pre-compact ------------------------------------------------------------------------------------------------

HANDOFF = """End the summary with this block, one line per field, so the next context resumes from it:
HANDOFF
task: <the task in progress, in one sentence>
state: <what is done>
next: <the next step>
verified: <what a check or the owner confirmed>
unverified: <what is claimed but not checked>
plan: <path of the active plan file, or "no plan">
Before the block, list every decision, constraint, pitfall or finding of this session that was not yet recorded with mem remember, one per line, each line starting with "not yet recorded:", so that the next context can record them.
"""
_pre = partial(Case, host="claude", event="PreCompact", hook="pre-compact")
_pre_codex = partial(Case, host="codex", event="PreCompact", hook="pre-compact")
PRE_COMPACT = [
    _pre("precompact-claude-prints-the-handoff-instruction", stdout=HANDOFF),
    _pre(
        "precompact-claude-auto-capture-starts-capture",
        env={"CLAUDE_PLUGIN_OPTION_AUTO_CAPTURE": "true", "CLAUDE_PLUGIN_OPTION_RUNNER": "haiku"},
        scenario=Scenario(tools=("claude",)),
        stdout=HANDOFF,
        started=(
            Started(
                "mem-capture",
                ("auto", "--trigger", "pre-compact", "--claude", CLAUDE),
                {"MEM_RUNNER_OPTION": "haiku"},
                _index_input("PreCompact", None),
            ),
        ),
    ),
    _pre(
        "precompact-claude-auto-capture-without-claude",
        env={"CLAUDE_PLUGIN_OPTION_AUTO_CAPTURE": "true"},
        stdout=HANDOFF,
        started=(
            Started(
                "mem-capture",
                ("auto", "--trigger", "pre-compact"),
                {},
                _index_input("PreCompact", None),
            ),
        ),
    ),
    _pre(
        "precompact-claude-auto-capture-other-value-is-off",
        env={"CLAUDE_PLUGIN_OPTION_AUTO_CAPTURE": "false"},
        stdout=HANDOFF,
    ),
    _pre_codex(
        "precompact-codex-prints-nothing",
    ),
    _pre_codex(
        "precompact-codex-auto-capture-from-config-file",
        scenario=Scenario(tools=("claude",), files={f"{CFG}/auto_capture": "true\n"}),
        started=(
            Started(
                "mem-capture",
                ("auto", "--trigger", "pre-compact", "--claude", CLAUDE),
                {},
                _index_input("PreCompact", None),
            ),
        ),
    ),
]

# --- post-compact -----------------------------------------------------------------------------------------------

_post = partial(Case, host="claude", event="PostCompact", hook="post-compact")
_post_input = _hook_json("PostCompact")
POST_COMPACT = [
    _post(
        "postcompact-prints-what-compact-log-prints",
        bash_only=ENGINE_IN_PROCESS,
        scenario=Scenario(stub=_stub(**{"compact-log": {"stdout": "handoff: missing next\n"}})),
        stdout="handoff: missing next\n",
        started=(_mem("compact-log", "--hook", stdin=_post_input),),
    ),
    _post(
        "postcompact-mem-failure-keeps-exit-0",
        bash_only=ENGINE_IN_PROCESS,
        scenario=Scenario(stub=_stub(**{"compact-log": {"stdout": "oops", "exit": 2}})),
        stdout="oops",
        started=(_mem("compact-log", "--hook", stdin=_post_input),),
    ),
    _post(
        "postcompact-store-and-memories-options-reach-mem",
        bash_only=ENGINE_IN_PROCESS,
        env={"CLAUDE_PLUGIN_OPTION_STORE": OWNER, "CLAUDE_PLUGIN_OPTION_MEMORIES": "<tmp>/m"},
        started=(
            _mem(
                "compact-log",
                "--hook",
                env={"MEM_STORE": OWNER, "MEM_MEMORIES": "<tmp>/m"},
                stdin=_post_input,
            ),
        ),
    ),
    _post(
        "postcompact-config-store-beats-the-default-store",
        bash_only=ENGINE_IN_PROCESS,
        scenario=Scenario(
            files={f"{CFG}/store": "<tmp>/named\n", "share/agent-memory/store/mem-store.yaml": ""}
        ),
        started=(
            _mem("compact-log", "--hook", env={"MEM_STORE": "<tmp>/named"}, stdin=_post_input),
        ),
    ),
    _post(
        "postcompact-marked-default-store",
        bash_only=ENGINE_IN_PROCESS,
        scenario=Scenario(files={"share/agent-memory/store/mem-store.yaml": ""}),
        started=(_mem("compact-log", "--hook", env={"MEM_STORE": STORE}, stdin=_post_input),),
    ),
    _post(
        "postcompact-no-store-configured",
        bash_only=ENGINE_IN_PROCESS,
        started=(_mem("compact-log", "--hook", stdin=_post_input),),
    ),
]

# --- session-end ------------------------------------------------------------------------------------------------

_end = partial(Case, host="claude", event="SessionEnd", hook="session-end")
_end_codex = partial(Case, host="codex", event="SessionEnd", hook="session-end")
_end_input = _index_input("SessionEnd", None)


_COMMIT_FIRST = (
    ("mem",),
    ("mem-auto", "mem-settle"),
)  # the wrapper commits, then starts the two runs together


def _commit(env: Mapping[str, str] | None = None) -> Started:
    return _mem("history", "commit", "--hook", "--detached", env=env, stdin="")


SESSION_END = [
    _end("end-no-store-commits-without-a-store-variable", started=(_commit(),)),
    _end(
        "end-store-option-reaches-the-commit",
        env={"CLAUDE_PLUGIN_OPTION_STORE": OWNER, "CLAUDE_PLUGIN_OPTION_MEMORIES": "<tmp>/m"},
        started=(_commit({"MEM_STORE": OWNER, "MEM_MEMORIES": "<tmp>/m"}),),
    ),
    _end(
        "end-marked-default-store",
        scenario=Scenario(files={"share/agent-memory/store/mem-store.yaml": ""}),
        started=(_commit({"MEM_STORE": STORE}),),
    ),
    _end(
        "end-auto-curation-and-settle-run-after-the-commit",
        env={
            "CLAUDE_PLUGIN_OPTION_STORE": OWNER,
            "CLAUDE_PLUGIN_OPTION_AUTO_CURATION": "true",
            "CLAUDE_PLUGIN_OPTION_AUTO_SETTLE": "true",
            "CLAUDE_PLUGIN_OPTION_RUNNER": "haiku",
        },
        scenario=Scenario(tools=("claude",)),
        started=(
            _commit({"MEM_STORE": OWNER, "MEM_RUNNER_OPTION": "haiku"}),
            Started(
                "mem-auto",
                ("run", "--store", OWNER, "--claude", CLAUDE),
                {"MEM_STORE": OWNER, "MEM_RUNNER_OPTION": "haiku"},
                "",
            ),
            Started(
                "mem-settle",
                ("run", "--store", OWNER, "--minutes", "0", "--claude", CLAUDE),
                {"MEM_STORE": OWNER, "MEM_RUNNER_OPTION": "haiku"},
                "",
            ),
        ),
        order=_COMMIT_FIRST,
    ),
    _end(
        "end-auto-curation-without-claude-has-no-claude-argument",
        env={"CLAUDE_PLUGIN_OPTION_STORE": OWNER, "CLAUDE_PLUGIN_OPTION_AUTO_CURATION": "true"},
        started=(
            _commit({"MEM_STORE": OWNER}),
            Started("mem-auto", ("run", "--store", OWNER), {"MEM_STORE": OWNER}, ""),
        ),
        order=_COMMIT_FIRST,
    ),
    _end(
        "end-auto-runs-need-a-store",
        env={
            "CLAUDE_PLUGIN_OPTION_AUTO_CURATION": "true",
            "CLAUDE_PLUGIN_OPTION_AUTO_SETTLE": "true",
        },
        started=(_commit(),),
    ),
    _end(
        "end-auto-options-other-value-is-off",
        env={"CLAUDE_PLUGIN_OPTION_STORE": OWNER, "CLAUDE_PLUGIN_OPTION_AUTO_CURATION": "yes"},
        started=(_commit({"MEM_STORE": OWNER}),),
    ),
    _end(
        "end-auto-capture-starts-capture-with-the-input",
        env={"CLAUDE_PLUGIN_OPTION_AUTO_CAPTURE": "true"},
        scenario=Scenario(tools=("claude",)),
        started=(
            Started(
                "mem-capture",
                ("auto", "--trigger", "session-end", "--claude", CLAUDE),
                {},
                _end_input,
            ),
            _commit(),
        ),
    ),
    _end(
        "end-auto-capture-without-claude",
        env={"CLAUDE_PLUGIN_OPTION_AUTO_CAPTURE": "true", "CLAUDE_PLUGIN_OPTION_RUNNER": "haiku"},
        started=(
            Started(
                "mem-capture",
                ("auto", "--trigger", "session-end"),
                {"MEM_RUNNER_OPTION": "haiku"},
                _end_input,
            ),
            _commit({"MEM_RUNNER_OPTION": "haiku"}),
        ),
    ),
    _end_codex(
        "end-codex-options-from-config-files",
        scenario=Scenario(
            tools=("claude",),
            files={
                f"{CFG}/store": "<tmp>/named\n",
                f"{CFG}/auto_curation": "true\n",
                f"{CFG}/auto_capture": "true\n",
            },
        ),
        started=(
            Started(
                "mem-capture",
                ("auto", "--trigger", "session-end", "--claude", CLAUDE),
                {"MEM_STORE": "<tmp>/named"},
                _end_input,
            ),
            _commit({"MEM_STORE": "<tmp>/named"}),
            Started(
                "mem-auto",
                ("run", "--store", "<tmp>/named", "--claude", CLAUDE),
                {"MEM_STORE": "<tmp>/named"},
                "",
            ),
        ),
        order=_COMMIT_FIRST,
    ),
    _end_codex("end-codex-no-options-commits", started=(_commit(),)),
]

# --- session-start-sync -----------------------------------------------------------------------------------------

_sync = partial(
    Case,
    host="claude",
    event="SessionStart",
    hook="session-start-sync",
    matcher="startup",
    source="startup",
)


def _sync_call(env: Mapping[str, str]) -> Started:
    return _mem("history", "commit", "--hook", "--detached", "--point", "start", env=env, stdin="")


SESSION_START_SYNC = [
    _sync(
        "sync-store-option-starts-the-detached-commit",
        env={"CLAUDE_PLUGIN_OPTION_STORE": OWNER},
        started=(_sync_call({"MEM_STORE": OWNER}),),
    ),
    _sync(
        "sync-marked-default-store-counts-as-configured",
        scenario=Scenario(files={"share/agent-memory/store/mem-store.yaml": ""}),
        started=(_sync_call({"MEM_STORE": STORE}),),
    ),
    _sync(
        "sync-config-file-store",
        scenario=Scenario(files={f"{CFG}/store": "<tmp>/named\n"}),
        started=(_sync_call({"MEM_STORE": "<tmp>/named"}),),
    ),
    _sync(
        "sync-no-store-starts-nothing",
    ),
    _sync(
        "sync-sandbox-starts-nothing",
        env={"CLAUDE_PLUGIN_OPTION_STORE": OWNER, "MEM_SANDBOX": "1"},
    ),
    _sync(
        "sync-memories-option-is-handed-on",
        env={"CLAUDE_PLUGIN_OPTION_STORE": OWNER, "CLAUDE_PLUGIN_OPTION_MEMORIES": "<tmp>/m"},
        started=(_sync_call({"MEM_STORE": OWNER, "MEM_MEMORIES": "<tmp>/m"}),),
    ),
]

# --- time limits ------------------------------------------------------------------------------------------------
# A stub that hangs (`delay`, bounded) or an input left open: the hook still returns within its own limit, and what
# it printed is what it prints when the command gives no answer.

HANG = 8  # seconds a hanging stub sleeps: longer than any limit below, short enough to end with the test
_open = Scenario(stdin_open=True)
TIME_LIMITS = [
    _env(
        "limit-session-env-init-hangs-for-3-s",
        bash_only=ENGINE_IN_PROCESS,
        scenario=Scenario(stub={"delay": {"init": HANG}}),
        started=(_mem("init"),),
        bound=3,
    ),
    _idx(
        "limit-session-index-hangs-for-4-s",
        bash_only=ENGINE_IN_PROCESS,
        source="startup",
        scenario=Scenario(stub={"delay": {"session-index": HANG}}),
        stdout=RULES_CLAUDE,
        started=(_idx_call,),
        bound=4,
    ),
    _post(
        "limit-compact-log-hangs-for-4-s",
        bash_only=ENGINE_IN_PROCESS,
        scenario=Scenario(stub={"delay": {"compact-log": HANG}}),
        started=(_mem("compact-log", "--hook", stdin=_post_input),),
        bound=4,
    ),
    _pre(
        "limit-pre-compact-input-left-open-for-2-s",
        env={"CLAUDE_PLUGIN_OPTION_AUTO_CAPTURE": "true"},
        scenario=Scenario(stdin_open=True),
        stdout=HANDOFF,
        started=(Started("mem-capture", ("auto", "--trigger", "pre-compact"), {}, ""),),
        bound=2,
    ),
    _sub(
        "limit-subagent-start-input-left-open-for-2-s",
        stdin="",
        scenario=_open,
        stdout=_agent_text(),
        bound=2,
    ),
]

CASES = [
    *SESSION_ENV,
    *SESSION_INDEX,
    *OFFLOAD,
    *SUBAGENT,
    *PRE_COMPACT,
    *POST_COMPACT,
    *SESSION_END,
    *SESSION_START_SYNC,
    *TIME_LIMITS,
]
