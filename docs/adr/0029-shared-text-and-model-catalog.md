# 0029 Shared prompt text from fragments, Codex mapping from a model catalog, a tested commit gate

Status: accepted · Date: 2026-11-25 · Amends 0015 · Amended by 0031 · Amended by 0044

## Context

The owner wants one source of truth wherever possible, a marketplace that is clean, correct and extensible, and general tools that other plugins can reuse (2026-11-25). The project review of 2026-11-24 (B9–B12) found instruction lines copied 4 to 17 times across agents, with wording drift and no check. `scripts/port.py` held a hand-written 20-cell Claude → Codex table, edited cell by cell on each model change.

| Fact | Source |
|---|---|
| Installed plugins read the committed files; no tool runs a plugin step at install | `docs/platform-parity.md` (hook events) |
| A `SessionStart` render would apply only from the next session and write into a cache that updates replace | Claude Code loads agents and skills at session start |
| `user-config/*.md` is copied raw into eval cases, users' `~/.claude/CLAUDE.md` and the README prompt block | `scripts/cloud-setup.sh`, `port.py prompts()`, `evals/offload/*-with-policy` |
| Costs are compared only within a vendor (different plan budgets) | owner, 2026-11-19 |

ADR 0028 is reserved for the memory plugin split ([refactor plan](../superpowers/plans/2026-11-23-memory-refactor.md)).

## Decision

1. **Marked blocks, rendered at build time.** A shared text lives once in `shared/fragments/<id>.md`; plugin files carry `<!-- shared:<id> -->` blocks that `scripts/promptkit/fragments.py` fills and `--check` (run by `validate.py`) verifies, including copies outside blocks. Ports strip the markers. No markers in `user-config/`; text living there is guarded with `verbatim-in:`. Rules: [`shared/fragments/README.md`](../../shared/fragments/README.md).
2. **Model catalog.** `shared/models.toml` gives each vendor model a `level` on a scale shared across vendors (owner judgment) and a `cost` relative to the vendor's cheapest model (never compared across vendors). `scripts/promptkit/models.py` derives each Claude (model, effort) pair's Codex pair: the allowed pair with the smallest grade (level + 0.25 per effort step) that matches or beats it, ties to the cheaper; owner rulings that differ are pins (`[[overrides]]`). `port.py` builds `CODEX_PAIRS` and `COPILOT_MODELS` from it and generates the table in `docs/ports.md`.
3. **Effort policy (owner, 2026-11-25):** never `max`; `xhigh` only on a vendor's top model, because the next model at `low` beats the previous model at `xhigh`. `load_catalog` rejects levels that break it.
4. **Description person rule (main session, 2026-11-25, owner informed):** a short quoted user phrase is not the description speaking (requirement N2 states the bounds).
5. **Commit gate (owner, 2026-11-24, review Q3):** tests for `validate.py` and `port.py` under `scripts/tests/`, and an opt-in local `pre-push` hook (`git config core.hooksPath scripts/hooks`); still no CI, so the non-goal in `docs/requirements.md` narrows to CI and mandatory hooks.
6. `promptkit` takes paths as arguments and imports neither `port` nor `validate`, so any plugin can reuse it.

## Alternatives

| Option | Why not |
|---|---|
| Template sources (`*.md.tmpl`) generated at build time | Every agent would exist twice (source and output), and outputs invite hand edits; ports already give a clean install per vendor |
| Templates rendered at install (owner's proposal) | No tool runs a plugin step at install; a `SessionStart` render arrives one session late and needs Python and a hook on users' machines |
| Regenerate in CI when a release is tagged | Between releases `dev` would hold stale outputs, and the release would contain an unreviewed commit; the owner ruled out CI (2026-11-24) |
| A drift check only (the review's proposal) | Copies would remain; every edit still touches N files |
| Keep the hand table, add cost columns | Each new model means re-deriving 20 cells by hand; the effort policy would live in prose |

## Consequences

- Editing a shared line means editing its fragment and running `python3 -m promptkit.fragments` from `scripts/`; a hand edit inside a block fails `validate.py`.
- Markers cost a few tokens per block in each Claude agent's prompt (HTML comments); ports carry none.
- A new model is one catalog entry plus its level; the literal `AGENT_PAIRS` in `scripts/tests/test_models.py` fails if an agent's Codex pair moves, so a remap is deliberate.
- With the owner's acceptance (2026-11-25), only the four unused `max` cells changed (Fable keeps its 1:1 mapping to astra by effort up to `xhigh`, owner 2026-11-19); no agent's Codex model or effort changed.
- The read-only shell fragment takes the allowed side effects as a parameter (owner, 2026-11-25): `skeptical-reviewer`, `fact-checker` and `prompt-engineer` allow temp dirs only, because builds and test runs belong to `check-runner`; the other read-only agents keep "build caches and temp dirs". Wording unified, meaning unchanged except `prompt-engineer`, which gained "temp dirs are fine"; unmeasured, kill criterion: a trace where it writes into the repository.

## Revisit if

- A tool adds an install-time hook or variable substitution in agent and skill bodies (install-time templates become possible).
- An agent needs a body that differs per vendor beyond model and tool names (full templates would pay off).
- A third vendor is ported, or a vendor publishes a capability benchmark that contradicts the levels.

## Review 2026-11-25

Extended by ADR 0031: pre-commit installs the commit and push hooks; `git config core.hooksPath scripts/hooks` stays the push-only fallback.

## Review 2026-12-01

This review answers the revisit trigger "a third vendor is ported": the generator was prepared for it before Antigravity lands. `scripts/port.py` stays the command and its code lives in `scripts/portkit/`, with the catalog-derived `CODEX_PAIRS` and `COPILOT_MODELS` inside the Codex and Copilot modules; a third vendor is mainly one module plus one `TARGETS` line. Layout, the `Target` record, the `roles_dir` guard, the output changes and the remaining stage-4 edits: [ADR 0015 Review 2026-12-01](0015-ports-for-copilot-and-codex.md). The Decision stands.

## Review 2026-12-21

Claude Code 2.1.354 resolves `opus` to Opus 5.6 and `sonnet` to Sonnet 5.6 (observed with `claude -p --model <alias>`). Owner ruling the same day: every equivalence that referred to Opus 5.5 or Sonnet 5.5 refers to 5.6.

- The catalog gains `release` per Claude model, and the generated tables name it (``Opus 5.6 (`opus`)``). Codex and Antigravity targets, levels, costs and agent efforts stay: prices did not change, and Anthropic publishes no capability score of 5.6 against 5.5 that would move a level. It does report that Sonnet 5.6 costs about 10% more per task at default levels in Claude Code and often beats 5.5 even at `low`.
- The `copilot` ids stay at 5.5, because they are the ids Copilot runs, not references, and GitHub lists no 5.6 (`docs/ports.md` § Models).

Check after the model change (ADR 0007 "Revisit if"), same plugin text, 2.1.354. A sample, not the whole suite:

| Case | Main model | Result | Reference |
|---|---|---|---|
| `neg-*` (5 cases) | Sonnet 5.6 | 10/10 silent | 10/10 |
| `web-research`, `prompt-engineering`, `refactoring`, `security-principles`, `change-impact` | Sonnet 5.6 | 2/2 each | — |
| `offload-skeptical-reviewer-with-policy`, `offload-check-runner-with-policy` | Sonnet 5.6 | 2/2 each | — |
| `offload-implementer-with-policy` | Opus 5.6 | 0/2 | 0/2 to 0/6 in earlier records (floor, ADR 0017, 0040, 0060) |
| `pre-mortem` | Sonnet 5.6 | **0/2, then 0/6** | Sonnet 5.5 the same day: 5/6 |
| `pre-mortem` | Opus 5.6 | 6/6 | — |

A Sonnet 5.6 main conversation does not dispatch `pre-mortem` from its description alone; the routing row and `/agent-skills:premortem` remain the routes. The runs set no effort, so a lower default on 5.6 is a possible cause, not a tested one. No description changed here; the follow-up is in `docs/backlog.md` (General).

The same day `gpt-6.3-astra` replaced `gpt-6.2-astra` in the catalog: it is the newest listed Astra and costs the same credits per token (200 input, 10 cached input, 1,000 output per 1M). Its level stays 4.25: the ruling that Fable maps 1:1 by effort to Astra (owner, 2026-11-19) carries over to the newest Astra. No agent cell uses Astra, so no agent changed.
