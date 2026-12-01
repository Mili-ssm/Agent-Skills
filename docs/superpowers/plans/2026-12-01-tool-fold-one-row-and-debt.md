# tool-fold: one row per finished subagent, and the 0.2.0 follow-ups

**Status** — In progress, started 2026-12-01 on `feat/tool-fold-one-row-and-debt` (branched from `docs/cleanup-2026-12-01`, PR #275). Owner request 2026-12-01: "one line instead of two" and the tool-fold technical debt.

**Why** — A background subagent that hands back ends as two dim rows off the terminal: `▸ ↩ <agent> · reported back` (the hand-back) and `✓ "<description>" · completed · 278s` (its task notification). The follow-ups come from [the 0.2.0 plan § Follow-ups](2026-12-01-tool-fold-handback-and-split.md#follow-ups).

**Facts the design rests on** (checked 2026-12-01 on engine 2.1.333; types: the `plugin-authoring` skill's `types/claude-code.d.ts`):

| Fact | Source |
|---|---|
| A render hook sees `UserMessage.props.from` with `name` only (agent type or name), no agent id | `type UserMessageFrom` |
| A notification row's `props.task.id` is the subagent's `agentId`; `status` and `durationMs` are typed | `type UserMessageTask` |
| The hand-back reaches `prompt.submit` with `origin.kind` `peer`; its text starts `Another Claude session sent a message:\n<agent-message from="<agentId>">` and then `[Subagent hand-back] … The report follows:` | this session's transcript (stored `origin` also has `from`, `handback: true`, `handbackReportText`, but the typed `PromptOrigin` for `peer` exposes only `kind`) |
| The notification reaches `prompt.submit` with `origin.kind` `task-notification`; `onNotification` already parses `<task-id>` and `<status>` from its text | `hooks/waiting.tsx`, `docs/mods-surfaces.md` |
| A render hook may not write state; a read while drawing subscribes, so a later write redraws | `docs/mods-surfaces.md` |
| The notification's `prompt.submit` text carries `<summary>Agent "<description>" finished</summary>` and `<usage>…<duration_ms>N</duration_ms>` | this session's notifications, 2026-12-01 |
| The stored hand-back text wraps the report in `<agent-message …>` and indents every report line by two spaces; the render's `props.text` has the framing paragraph but no wrapper (the 0.2.0 `handBackBody` matched it live) | transcript; 0.2.0 live check |
| Whether a row drawn as an empty `Box` still shows VS Code's "From the tool-fold plugin" frame | **unknown**: task 0 |

## Tasks

Pre-mortem 2026-12-01 applied (amendments A–G, folded into tasks 0–3).

- [ ] **0. Spike: an empty row on VS Code.** Dev mod `row-spike` (session dev-mods folder, not in the repo) draws a person's prompt containing `SPIKE-HIDE` as an empty `Box`. Owner sends one in VS Code and reports whether a frame stays. Kill: a frame stays and no element draws nothing → re-plan task 1 (merge into the notification row and dim the hand-back, no hiding).
- [ ] **1. One row per finished subagent.** In `prompt.submit` (not render): a `peer` hand-back records `report key → agentId`; a `task-notification` records `agentId → { status, durationMs, description }` from its text, falling back to the stored `AgentRun`. Report key: one normalizer shared by both sides (drop the `<agent-message>` wrapper, take the text after `The report follows:`, collapse every whitespace run, trim, hash); fixtures copy the real texts verbatim (stored form and render form, from the facts above). Records: `memberOf` families per key, written `{ lasts: 'transcript' }`, hashes only, no report bodies. Hide the notification row only under the same predicate the hand-back row merges on (key maps to exactly one agentId and the notification is recorded); the terminal keeps today's lines. One `/agents-debug` line lists recorded keys and their match state. Render: the hand-back row finds its agent by report key and, once the notification is recorded, draws one line `▸ ↩ <name> · <description> · <duration>` (`✗`/`■` and the status word when not completed, duration through `format.ts`); the notification row of an agent whose hand-back was recorded draws nothing. Unmatched or ambiguous (no id, two agents with the same report key): keep both rows as today. Terminal unchanged. Check: `fold.test.tsx` cases for matched (one row, then the redraw when the notification lands after the hand-back), notification first, unmatched, key mismatch (both rows stay), ambiguous key (both rows stay), failed status, terminal unchanged (`isExpanded: false` notification still draws), records surviving a resume; `claude plugin test plugins/tool-fold`; `claude plugin validate plugins/tool-fold` 0 type warnings.
- [ ] **2. Test sibling-plan pruning (600 s).** The reported obstacle (the kit's clock stalls while a model call is pending) was refuted 2026-12-01: the clock advances; the cost is ~8 s of real time for an 11 min advance, which task 4 measures. Check: a test in `siblings.test.tsx` that fails when `PRUNE_AFTER_MS` pruning is removed (mutation-check it once).
- [x] **3. Import cycles: accepted, not broken (owner, 2026-12-01).** The three runtime cycles (`agents↔waiting`, `cycle↔waiting`, `agents→cycle→waiting→agents`) only reference functions called inside hooks, never at module load, so they cannot misorder initialization. The tried fix (fb71780a, a `links.ts` registry of closures set in `session.start`) was reverted: it could drop ticks and dock retitles silently (unlinked before `session.start`, or if `next(e)` rejected) and kept state across partial reloads. Revisit if a module starts using another at load time, or the engine reports a cycle.
- [ ] **4. Per-tick slowdown: run the next experiment** written in the 0.2.0 plan (time the synchronous part of `checkPlan` and `reestimateAgents` before their first `await`, then stub `checkPlan`). Measurement only; fix only if one change explains most of the 390 → 582 ms. Check: before/after numbers recorded in this plan with variance.
- [ ] **5. Docs, review, live check.** CHANGELOG `[Unreleased]`, README notice bullet, `docs/mods-surfaces.md` (the empty-row finding), backlog rows, the 0.2.0 plan's follow-ups ticked or moved here. Review per the plan loop. Live check in VS Code by the owner: one row per finished background subagent, no empty frame left behind. Release only when the owner asks.

## Not in scope

Folding foreground subagents (they end as a tool result, no notification); similarity ideas (n-grams, embeddings) and sibling-plan options (b)/(c) from the README.
