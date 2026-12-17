# 0067 Agents name no optional search tool: the brief does

Status: accepted · Date: 2026-12-17 · Supersedes 0024

## Context

ADR 0024 let eight agents list the `fff` MCP tools and four carry an `ast-grep` line. Its Review 2026-12-17 measured a week of use: `fff` made about 1 % of searches, 19 of its 23 empty results were false negatives because the server indexes only the folder the session started in while the agents worked in other worktrees, and about 60 % of its calls were followed by a grep on the same term. `ast-grep` ran once. An agent cannot tell from its prompt which folder a machine-level tool covers; the main conversation can.

## Decision

- No agent or skill prompt names `fff`, `ast-grep` or another optional tool of the machine, and no agent lists an MCP search tool in `tools`. The `fff-tools` fragment is deleted; `user-agents/Explore.md` drops its copy.
- The owner's instructions describe the machine's tools, and the main conversation names the fitting ones in a brief (owner, 2026-12-17).
- `operator`, `implementer` and `general-worker` keep inheriting MCP servers (ADR 0066). Agents with a fixed `tools` list stay fixed: read-only agents do not gain every MCP server to regain one.
- The ports keep their filter for `mcp__fff__` names, so an agent file that lists one still ports.

## Alternatives

- Keep the tools with a scope warning in the fragment (drafted the same day): the agent still cannot check the indexed folder, and the warning costs every run of eight agents.
- Remove the prompt text and keep the `tools` entries: the tool stays visible without its "confirm with Grep" rule.
- Switch the read-only agents to `disallowedTools` so they inherit `fff`: grants them every MCP server, including ones that write.

## Consequences

- Six agents (five read-only ones and `doc-curator`) and the `Explore` override search with Grep and Bash only; false `0 matches` from `fff` end for them.
- Tool guidance lives in one place per machine and reaches a subagent only when a brief carries it; a brief that omits it loses the tool.
- Unmeasured prompt change (bodies only; no description changed).

## Revisit if

- A trace check after two weeks shows a searching agent spending more tool rounds than before the change, or briefs that never name a tool the task needed: restore a tool line for that agent (kill criterion).
- `fff` gains a per-call root, or an agent can read the indexed folder: reconsider listing it.
