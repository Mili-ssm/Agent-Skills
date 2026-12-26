# 0011 One marketplace, independent plugins: agent-skills plus opt-in mods

Status: accepted · Date: 2026-10-28 · Amends 0008 · Amended by 0012, 0015, 0016, 0026, 0027

## Context

The owner wants Claude Code mods (plugins whose hooks module changes Claude's own interface: panes, status line) in this repo, installable independently of `agent-skills` so nothing pollutes another install. A repo with `.claude-plugin/marketplace.json` is a marketplace: each entry is a plugin installed on its own. With `agent-skills` at `source: "./"`, its installed copy would carry every mod's folder too (not loaded, but mixed in).

## Decision

- Each plugin lives in `plugins/<name>/` with its own `.claude-plugin/plugin.json`; the root keeps only the marketplace, `docs/`, `scripts/` and `user-agents/`.
- `agent-skills` moves to `plugins/agent-skills/` (skills, agents, commands, evals); `scripts/validate.py` reads it there.
- First mods (historical: see Review 2026-10-30): `agents-pane` (side pane: subagents with type, model, status, duration and a per-model tally) and `status-model` (status line: main model, running subagents, last subagent with model and outcome). Both make offloading to Haiku/Sonnet visible (ADR 0010).
- No `version` in any `plugin.json` (ADR 0006): each commit updates every plugin.
- Mods are opt-in: `cloud-setup.sh` installs them only when `AGENT_SKILLS_MODS` lists them.
- Each mod ships `claude plugin test` tests; `claude plugin validate` and `tsc` gate changes.

## Alternatives

| Option | Rejected because |
|---|---|
| Keep `agent-skills` at the repo root | Its install copy would include the mods' folders |
| Mods in a separate repo | Owner wants one repo; a second marketplace to add and update |
| One mod with pane + status line | The owner may want only one; each stays installable alone |

## Consequences

Install commands are unchanged (`--marketplace Mili-ssm/Agent-Skills`). The mod hooks API is early access and may change between Claude Code releases: a failing hook is skipped, never blocks a session.

## Revisit if

The hooks API changes shape, or a mod needs data another plugin provides (then use `dependencies`).

## Review 2026-10-28

Added `usage-band` (last answer's duration and tokens per model family, subagents included, plus session totals: the measurement ADR 0010's "Revisit if" asks for) and `plan-progress` (pane over the newest plan in `docs/superpowers/plans/`, `docs/plans/` or `plans/`, pinnable with `/plan-progress <path>`). Same rules: own folder, no version, tests, opt-in in cloud.

## Review 2026-10-28 (2)

Redesign for the VS Code extension, the owner's main surface, where `AbovePrompt` is not raised: `agents-pane` draws a live card on each Agent call's transcript row (Codex-style grouped steps, current tool, elapsed) instead of a side pane; `usage-band` logs a dim line under each answer instead of the band; `plan-progress` uses the status line (every surface) plus the band on terminal and desktop, only while a plan exists. `status-model` is removed: the cards show what it showed. Names kept so installs keep working.

Added `tool-fold`: tool calls fold into one pressable line that unfolds the engine's own row; its own plugin so it stays opt-in apart from the agent cards. `agents-pane` also moved its running agents under the main spinner (status line while only background agents run) with a Haiku mission line.

`agents-pane` merged into `tool-fold` (owner's choice): agents join the folded runs with tools and skills, which needs one plugin to own every tool row (two plugins on one row have no guaranteed order, and a plugin takes one hooks module). Running agents stay in view until they end.

## Review 2026-10-30

- Current mods: `usage-band`, `plan-progress`, `tool-fold`. The Decision's `agents-pane` and `status-model` are historical: the reviews above removed `status-model` and merged `agents-pane` into `tool-fold`.
- `usage-band` is now a status line per prompt cycle with a Haiku conclusion (merged into `tool-fold` by ADR 0016); what each surface draws is in [mods-surfaces](../mods-surfaces.md).
- The root also holds `user-config/` (ADR 0012) and the generated `ports/` with the Copilot and Codex catalogs (ADR 0015).
- `claude plugin test`, `claude plugin validate` and `tsc` are manual gates: there is no CI (N5).
- Recorded so the cost is explicit: `usage-band` and `tool-fold` send recent tool-call descriptions to Haiku for one-line summaries and estimates, at most once every 30 s each, in every session that installs them.

## Review 2026-12-11

- Current mods: `plan-progress` and `tool-fold` (`plugins/` also holds `agent-skills` and `memory`, which are not mods). `usage-band`, still named in the previous review, no longer ships: ADR 0016 merged it into `tool-fold` (its band is the main agent's card) and the plugin was retired.
