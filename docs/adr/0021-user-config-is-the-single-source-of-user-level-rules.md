# 0021 `user-config/` is the single source of the owner's user-level rules

Status: accepted · Date: 2026-11-15 · Amends 0012 · Amended by 0032

## Context

ADR 0012 keeps one copy of the offload policy, `user-config/offload-policy.md`, which the owner pastes into the user-level `~/.claude/CLAUDE.md` and which the `offload-*-with-policy` evals embed verbatim.

By 2026-11-15 the owner's deployed file had grown apart from it: three review rows (before an outward step, a process review, several narrow reviews), the reviewer brief fields and a round limit existed only there, and the policy's closing line was missing. The evals measured a text that was not the deployed one, and those rules had no history.

## Decision

- The rules for delegation, routing and review live in `user-config/offload-policy.md` and `user-config/routing.md`. The owner's user-level file is those two files verbatim plus personal sections (language, response style, plan habits, research hub).
- The review rows move into `routing.md`, under "Reviews and proof of done". `offload-policy.md` does not change, because the evals embed it.
- A rule that appears first in the owner's file is ported here before it is relied on.

## Alternatives

| Option | Rejected because |
|---|---|
| The owner's file as the source, mirrored here | The evals would keep measuring a text that may not be deployed |
| Keep both and let `validate.py` report the difference | Shows the drift without ending it |
| A third file, `review-policy.md` | `scripts/port.py` reads only the two existing files; a third needs port changes for no gain |

## Consequences

- The owner re-pastes both files after this change; until then the old and new rules coexist.
- The review rows now reach the Copilot and Codex ports and the README prompt block.
- `routing.md` is longer, and it loads in every session.
- The review rows are unmeasured (N6): no eval embeds `routing.md`.

## Revisit if

`scripts/port.py` handles more source files; or a review row is reverted under the kill criteria below.

### Kill criteria

Proposed with this record; the owner has not set them.

| Signal in a trace | Action |
|---|---|
| A push or a pull request with no `skeptical-reviewer` dispatch before it, in 2 traces | Restore that row's wording from the owner's earlier file |
| More than one review with the same focus on the same change | Tighten the row (ADR 0017 Review 2026-11-15) |

## Review 2026-12-01

Three rules move from the owner's personal `~/.claude/CLAUDE.md` into `user-config/routing.md`, so every user of the routing text gets them (owner, 2026-12-01): a route check in the intro (check the session's skill and agent lists; say when a route is missing), § Plans that survive the context (a plan file before work of more than ~3 tasks, ticks after each check, resume from the plan; `### Task N` headings kept in English for the plan loop's `task-brief` script), and § Worker reports and models (reports are evidence, not fact; a worker cannot ask the owner; model by role for subagents with no model of their own). The owner's copies leave the personal sections at the next paste, so the text loads once.

Unmeasured (no eval embeds `routing.md`, N6); cost: about 470 more tokens in every session that loads the routing text. A `prompt-engineer` review before merging narrowed the plan-file trigger, exempted a `check-runner` PASS from re-verification, scoped the model tiers to built-in or general-purpose dispatches, and wrote them as "(Haiku)" so the Codex variant maps them to GPT tiers. Kill criteria: a trace where the main conversation writes a plan file for work of three tasks or fewer, or re-runs a check a worker's PASS already proved, twice → cut that rule; cheapest measure: two eval cases at `--runs 2` on Sonnet (2-task vs 5-task work, count plan files); backlog P5 (routing restates descriptions, loads every turn) now weighs these additions too.

## Review 2026-12-01: compression

`routing.md` rewritten denser with the same rules (11,422 → 10,705 bytes, −6%), at the owner's request to shrink the always-loaded text (owner, 2026-12-01). The round limit, stated in three places, now lives in one **Rounds** paragraph of § Reviews and proof of done; the Plan loop's Fixes line points to it. The specialist row drops the sentence on read-only modes, which the `doc-curator`, `qa-engineer` and `performance-analyst` descriptions already state. The phrases the Codex and Antigravity ports rewrite are kept verbatim.

Evidence weighed: rule count, not wording, is what measurably lowers adherence (IFScale, arXiv 2507.11538); context files raise cost without raising success (arXiv 2602.11988); no source measures denser wording of the same rules, so reasons were kept. Structural cuts (moving § Plan loop out, dropping the memory table's restated column, compressing `offload-policy.md`) were offered and declined for now (owner, 2026-12-01).

Unmeasured (no eval embeds `routing.md`, N6). Kill criteria: a trace where the plan loop runs a third review round, or a fix worker is briefed without the findings' evidence, twice → restore the 1.7.0 wording of that part.
