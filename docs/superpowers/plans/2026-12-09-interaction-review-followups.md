# Interaction review follow-ups: autonomy, waits, release, live checks and agent prompts

Status: in progress (group B done 2026-12-09 on `feat/agent-prompt-quality`, measured in ADR 0060 Review 2026-12-09, plus skill bodies from a second review; group A still an open draft: re-review against the code and the latest transcripts before executing) · Date: 2026-12-09 · Source: weekly interaction review of 2026-12-02 → 2026-12-09 (local study `.local/studies/2026-12-09-weekly-interaction-review.md`, IDs A1–A6); the owner chose these two groups on 2026-12-09, and asked the same day for a review of the agent prompt bodies under G9 (ADR 0060), whose findings are group B. The memory findings (M1–M6) and the `implementer` description are outside this plan.

## Goal

The owner stops having to answer go-ahead questions they already answered, to ask whether work is stalled, and to remind Claude to update installed plugins or check a mod live. Done: each task's text is merged to `dev` with its CHANGELOG line, and its after-read (one week of transcripts) shows the owner's matching messages drop.

## Evidence (7-day window, quotes verified in the extract)

| ID | Pattern | Count | Example owner message |
| --- | --- | --- | --- |
| A1 | Turn ends asking for a go-ahead already given (push, merge, next task) | ~20 | "tienes mi permiso explicito para hacer las fusiones" |
| A2 | Silent wait; owner asks for status; 2 turns ended "No response requested." with work pending | ~10 | "te has quedado bloqueado?" |
| A3 | `implementer` waits on CI or background output with `sleep`, which Claude Code blocks | 49 of 341 runs | — |
| A4 | Plan loop runs independent tasks one at a time | 1 explicit ask | "si podemos ir trabajando en mas cosas en paralelo hazlo porfavor" |
| A5 | Installed plugins and CLIs not updated after a release | 3 reminders | "has actualizado los plugins que tenemo instalados?" |
| A6 | Mod broke live after green tests; main drove Playwright itself instead of `ui-verifier` | 3 | "Recuerda siempre usar el playwright…" |

## Tasks

- [ ] **A1 · Standing go-ahead.** `user-config/routing.md` (and its word-for-word copy in `plan-loop/SKILL.md`): inside a task the owner asked for, the next plan task starts unasked; a go-ahead for a step class (push to a feature branch, merge to `dev`) holds for the rest of the session; ask only for scope, irreversible steps or `main`. Open question: the auto-mode classifier blocks some merges until the owner writes permission in the conversation, so the rule must not promise what the harness refuses. Check: `scripts/port.py`, then `validate.py` (copy check); unmeasured (no routing eval, N6): ADR review with a kill criterion.
- [ ] **A2 · Waiting turns say what they wait on.** Routing § Plan loop or the offload closing lines: a turn that ends while CI or workers run names what it waits on, since when, the usual duration and the next check; pending workers resume without a prompt. Check: as A1; if the text lands in `user-config/offload-policy.md`, every `offload-*-with-policy` and `offload-*-with-hook` case (§ Eval protocol).
- [ ] **A3 · `implementer` does not watch CI.** `agents/implementer.md`: CI runs, PR checks and other waits longer than its command timeout are the caller's; the worker reports and stops. Check: its `offload-*` cases (body change, § Eval protocol).
- [ ] **A4 · Parallel plan tasks.** Plan loop: independent tasks with disjoint owned paths may run in parallel (one worktree each). Conflicts with ADR 0019 (Superpowers loop, one task at a time): needs a new ADR before any text changes. Check: one plan run's trace.
- [ ] **A5 · Release ends with installed versions.** README § Develop › Release (and `release-hygiene` if it lists steps): last step updates the installed plugins and CLIs and confirms their versions. Check: docs review.
- [ ] **A6 · Mods are checked live.** CLAUDE.md "After changing a mod" row: a live `claude --plugin-dir` check before done; browser checks go to `ui-verifier`. Check: docs review.

## Group B: agent prompt bodies (review of 2026-12-09)

Four `prompt-engineer` reviews of all 23 bodies (22 plugin agents and `user-agents/Explore.md`) through the G9 lens (which weight dominates each agent, and whether the body serves it); key claims spot-checked against the files. Every change is a body change: unmeasured unless the agent has an `offload-*` case (§ Eval protocol). A tick means applied and, where a case exists, measured; each item's check below became a kill criterion in ADR 0060 Review 2026-12-09. Order by expected effect:

- [x] **B1 · `implementer` tool and wait rules.** Name the tool `Bash` in the rule itself (13% of runs called `bash`; the body says "the shell tool" and names `Bash` only in a parenthetical); move the wait rule to the top of Rules as a positive instruction: foreground with `timeout`, `Monitor` for a backgrounded command, never `sleep`, never wait on CI (it never pushes; report "CI not observed"). Option: a PreToolUse hook denying `sleep` with the `Monitor` hint (14% of runs still slept despite the rule). Same one-line wait rule in `fixer`, `performance-analyst`, `qa-engineer`, which lack `Monitor`. Check: `offload-implementer-*`, then a trace count over 20 runs.
- [x] **B2 · `implementer` self-review and real-entry test.** Step 5: read `git diff` against the acceptance criteria before reporting; one test through the real entry where a change wires a UI, config or entry point; output line `Not exercised by tests:` so the caller can dispatch `ui-verifier` (a mod broke live after 226 green tests); give step 4's existing "targeted runs while iterating" its reason and command forms. Check: replay the mod task; fix rounds per 20 tasks (117 fix rounds for 183 tasks this week).
- [x] **B3 · `skeptical-reviewer` severity anchors and cited sources.** Define `high`/`medium`/`low` by failing condition (today only confidence is defined; 93% of 256 reports carried a medium or high finding); open every path or link the brief cites before reporting a "missing" finding (a rejected finding was answered by the brief's own link). Check: replay the last 10 briefs; the medium/high share falls and accepted findings stay.
- [x] **B4 · Completeness against the source.** `pre-mortem` and `consistency-auditor`: list the enumerable items of the originating request, spec or code (files, endpoints, formats, counts) and map each to the plan or doc; an unmapped item is a risk (a plan dropped one of five CSVs past both a pre-mortem and a review). Check: replay that plan.
- [x] **B5 · Memory agents.** `memory-recorder`: a `Checked:` provenance line (a wrong URL was recorded, later forgotten), search before any retry, a `Stored` column; `memory-status-checker`: within its "never a whole plan" rule, find the plan that matches the current branch and report its done/open task counts by `grep -c`, and add a `Not read:` line (a card skipped plan bodies and the main redid the reading); `memory-curator`: merge only when neither claim differs in a negation, number, version, name, URL or host. Check: the replay case each review named.
- [x] **B6 · Readers read whole.** `summarizer`, `prompt-engineer`, `Explore`: read a file whole below a size threshold instead of grep-anchored ranges; `researcher`: verbatim quote column and a stop for questions a shell command answers. Check: report sizes and a seeded late-line case.
- [x] **B7 · Smaller items.** `architect` scope by mode and a cap that can hold; `security-reviewer` verifies claimed controls in code; safe-revert line (undo own edit, never stash, reset or checkout) in `implementer`, `performance-analyst`, `qa-engineer`; a round checkpoint ("after about N rounds, report what you have"), as the siblings have, for `consistency-auditor` and `performance-analyst`; duplicate caps and contradictions in `Explore`, `researcher`, `check-runner`, `doc-curator`. Check: one trace each.

## Open questions for the owner

- A1: which step classes may a go-ahead cover (feature-branch push, PR, merge to `dev`)?
- A4: is parallel plan execution worth an ADR now, or after the Rust port?
- B1's PreToolUse `sleep` hook: not built; adopt it if `sleep` or lowercase `bash` calls stay at 10% or more over the next 20 `implementer` runs (ADR 0060 Review 2026-12-09).
