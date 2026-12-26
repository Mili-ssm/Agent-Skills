# 0024 Agents may use optional search tools of the machine: fff and ast-grep

Status: superseded by 0067 · Date: 2026-11-18

## Context

The owner installed two search tools on their machine and asked (2026-11-18) that the agents use them: the `fff` MCP server (`fff-mcp` 0.11.0; no command-line binary exists) and the `ast-grep` command (0.51.0). Every agent declares a `tools` allowlist, so none could call an MCP tool, and no prompt named `ast-grep`. The plugin is public: a machine that installs it may have neither tool.

Evidence gathered that day:

| Question | Result | Kind |
|---|---|---|
| Does `mcp__fff__*` in `tools` work in a plugin agent, without `ToolSearch`? | Yes: a throwaway plugin agent (Haiku) called `find_files` | observed, one run, current Claude Code |
| Does an agent launch when a listed MCP server is absent? | Yes: `tools: Read, Grep, mcp__nosuchserver__*` launched with Read and Grep | observed, one run |
| Do the three tool names work beside an absent one? | Yes: the three `fff` names plus `mcp__nosuchserver__grep` launched and called `find_files` | observed, one run |
| Older Claude Code versions | Issues report the wildcard unrecognized (anthropics/claude-code #17928, #53865) and a valid MCP entry lost beside an unresolvable one (#75267); all closed, fix unverified | reported |
| Does `fff` tolerate typos? | Its README says a query with no match retries as fuzzy | author claim |
| User experience with agents | One independent report (dmtrKovalenko/fff #325): good for identifiers, native Grep still needed for exclusions and context lines; closed bugs in exclusions and `multi_grep` constraints | reported, one user |

## Decision

1. `skeptical-reviewer`, `summarizer`, `check-runner` and `fact-checker` add the three `fff` tools by name to `tools` (not `mcp__fff__*`, so a tool the server adds later is not granted to a read-only agent) and one rule: use the `fff` tools when they are in the tool list, keep Grep for exclusions, context lines and regex, and confirm with Grep before reporting that something does not exist.
2. `architect`, `security-reviewer`, `implementer` and `fixer` get one rule: `ast-grep run` for a search by code structure when `command -v ast-grep` finds it, never the alias `sg` (on Fedora that is a `shadow-utils` command), and an empty result is confirmed with Grep.
3. Both rules are conditional on the tool being present, so the prompts stay true on a machine without it.
4. `scripts/port.py` maps the three tools to nothing: Copilot gets no alias and the Codex tools rule leaves it out, because those ports cannot reach a Claude user's MCP server. The rule text is ported unchanged; its condition makes it inert there.

Unmeasured (N6 allows it for prompt changes outside a `description` and the offload policy): no eval suite covers these agent bodies for search behavior.

## Alternatives

| Option | Why not |
|---|---|
| Guidance only in the owner's `~/.claude/CLAUDE.md` | 16 of 21 agents set `omitClaudeMd: true`; applied there for the main conversation only |
| `fff` for every Haiku agent | `researcher` has no Grep or Glob and searches the web; the three Haiku memory agents work through `mem` |
| The `ast-grep` MCP server in agents | The command through Bash does the same without a second optional server in `tools` |
| Drop `tools` so agents inherit every MCP tool | Removes the allowlist that keeps read-only agents read-only (ADR 0010) |

## Consequences

- Four agents carry three more tool schemas when `fff` is connected; eight prompts grow by one line.
- On a machine without the tools nothing changes, as observed for a missing server on the current Claude Code; older versions may behave as the issues above report.
- `port.py` accepts a tool that ports to nothing, so a later optional MCP tool needs one entry in each map.

## Revisit if

- A trace shows one of these agents reporting "not found" from an empty `fff` or `ast-grep` result without the Grep confirmation, or spending more tool rounds than before on searches: revert that agent's line (kill criterion).
- A user reports an agent that fails to launch or loses tools because of the `fff` entries: remove them from `tools`.
- `fff` ships a command-line binary: prefer it through Bash and drop the MCP entry.

## Review 2026-11-27

Trace check against the kill criterion's first part, over every subagent transcript on the owner's machine on 2026-11-27 (`~/.claude/projects/*/*/subagents/*.jsonl`, 3,864 files; tool calls deduplicated by `tool_use` id; an `fff` result counts as empty when its first 300 characters say no match; a one-off script, not kept):

| Measure | Result |
|---|---|
| Runs that called an `fff` tool | 104 (`skeptical-reviewer` 93, `check-runner` 5, `summarizer` 3, `fact-checker` 1, probes 2), about 250 calls |
| `fff` results with no match | 21 truly empty; each of the 21 followed within its next three calls by `grep` or `rg` through Bash (2 more flagged were auto-broadened results with matches) |

By that proxy (a grep after each empty result; the agents' final report text was not read), the first part of the kill criterion did not fire; the second (more tool rounds than before) was not measured. On the owner's request, `fff` extends to four more agents that search a repository: `architect`, `security-reviewer`, `consistency-auditor`, `doc-curator` (the three tools by name in `tools`, plus the `fff-tools` fragment) and `user-agents/Explore.md` (the same rule as plain text, since fragments do not render there; the fragment's `verbatim-in:` line makes `validate.py` fail when the two drift). The same kill criteria apply to each. Unmeasured for the new agents: read one trace of each after use.

## Review 2026-12-17

Trace check over every transcript modified in the seven days before 2026-12-17 (`~/.claude/projects/**/*.jsonl`, main and subagent; 25,521 tool calls deduplicated by `tool_use` id; a one-off script, not kept), then live probes:

| Measure | Result |
|---|---|
| Search calls | `fff` 127 (`skeptical-reviewer` 106, `Explore` 11, `architect` 1, `summarizer` 1, main conversation 8 of its 3,203 searches) plus 2 calls to invented names (`mem___fff__grep`); Bash `grep`/`rg`/`find` 12,095; `ast-grep` CLI 1 run (`architect`) |
| `fff` results with no match | 23; 19 were followed within three calls by a Bash grep on the same term, and each of those 19 grep runs found it (false negatives); the other 4 had no such grep and were not traced further |
| `fff` calls followed by a grep on the same term | about 60 % (77) |
| Cause (probe) | `fff-mcp` indexes only the directory it starts in and skips git-ignored paths; the runs searched worktrees under `~/.cache` and a git-ignored nested clone. Inside its root its results were correct and about half the size of a grep's (median 856 against 1,579 characters) |
| `ast-grep` probe on a Rust tree | `unwrap()` outside test code: 48 matches against 461 lines from a regex; a pattern with the wrong generic arity (`Result<$$$T>`) matched 0 of 779 functions, so the existing "matches nothing proves nothing" line holds |

The first kill criterion did not fire for the 19 traced cases, each of which reached a grep before any report; the 4 untraced ones are unknown. The measured cost was wasted rounds, and the second part of that criterion (more tool rounds on searches) is met. Outcome: ADR 0067 removes both tools from the agents.
