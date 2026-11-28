# Backlog: open work by area and priority

Updated: 2026-11-28 · Expires: 2026-12-12

**Expiry rule (owner, 2026-11-25):** every edit sets `Updated` to the edit date and `Expires` to 14 days later, so the list cannot sit unmaintained. Past `Expires`, the list is stale: re-check it against its sources before acting on it, then refresh it or delete it.

This file is an index, not a home: the detail, evidence and checks of each item live in its source, and an item closes there first. Priorities: high · medium · low, copied from the source. Effort: S · M · L; the review gives none for D, S and B9–B12, so theirs are estimates.

| Source | Holds |
|---|---|
| [Project review 2026-11-24](studies/2026-11-24-project-review.md) | IDs A, Q, D, P, B, S; recommended sequence; owner decisions |
| [Project review follow-up 2026-11-27](superpowers/plans/2026-11-27-project-review-followup.md) | Import recovery and concurrency, search measurements, plan progress, B2, Q6/A8, documentation checks, Codex parity and capture follow-ups |
| [Memory plugin plan](superpowers/plans/2026-11-17-memory-plugin.md) § Current state | Memory stages, owner order, small items, ideas to investigate |
| [Memory refactor plan](superpowers/plans/2026-11-23-memory-refactor.md) | Refactor tasks |
| [Memory seamless plan](superpowers/plans/2026-11-17-memory-seamless.md) | Seamless stages 3–5 |
| [Usage follow-ups plan](superpowers/plans/2026-11-18-usage-followups.md) | Items 3g and 4b; its item 6 is memory stage 4 |
| Local, unpublished usage study `.local/studies/2026-11-23-weekly-usage.md` | IDs G7–G19 with their cost figures |
| [Main-context token reduction plan](superpowers/plans/2026-11-27-main-context-token-reduction.md) | Call economy and delegation thresholds, report budget, brief by reference, `skeptical-reviewer` cadence and format, Codex spawn mode, a workflow pilot; owner decisions D1 and D2; its figures in dollars are in the local study `.local/studies/2026-11-27-main-context-token-reduction.md` |
| [Parity plan: Copilot and Antigravity](superpowers/plans/2026-11-28-google-copilot-parity.md) | Stages 1–8 for `agent-skills` and `memory` on Copilot CLI and Antigravity CLI; owner rulings on D1, D2, D5 and D6, with D3 and D4 open; evidence in the [parity audit](studies/2026-11-28-google-copilot-parity-audit.md) |

Item 4d is closed: the offload tables load from session start hooks (ADR 0032). Plans whose `Status` line says done have no open work, even with unticked boxes; they live in `superpowers/plans/done/`. Review IDs left out are closed: D3, D4, D5, D8 and S1–S4, S6 are applied (#181, #182); B3 and B4 are done (92d3b8a, 2026-11-26); P1 and B1 are done (2026-11-26; merged in #218 on 2026-11-27; ADR 0017 Measurement 2026-11-26); B1's remainder is B1b below. A12 is deferred until its files are touched; A13 is accepted (ADR 0011). Q1, Q2, Q3, A9, A10 and B9–B12 are done (ADR 0029); Q4 is done (#193: suite 287 s → about 30 s); D1 is done (owner chose a `validate.py` check, 2026-11-25). A1 is done (#199: store resolution in `engine/config.py`, owner rulings 2026-11-26). P4 is done: the policy names the cap; its closing line stays, so the rule keeps three homes (ADR 0017 Measurement 2026-11-26). Owner rulings 2026-11-25: G12 replaced (workers wait with `Monitor`, ADR 0025 Review), G9 set to 600k in the owner's settings, review decision 6 recorded as N12, G7 kept as is, issue #124 closed, `pre-mortem` to Opus medium (ADR 0018 Review), no model trials now (G13, G14 stay), G10, G11, G15, G16, G18 and G19 declined, 3g: reinstall the global `playwright` package (needs `sudo`, owner).

## Next, in order

1. Set aside (owner, 2026-11-26): the `ui-verifier` eval case (3g) ran 0/2 because no browser launches in the eval sandbox (ADR 0017 Measurement 2026-11-26).
2. Memory refactor: merged to dev through #217 on 2026-11-26 (A1–A3, A5–A7, A14, `bin/` through `uv` in #216, ADR 0035); left: A4's remaining session orchestration and sheet duplication, A8 (split `agents.tsx` in the `tool-fold` mod, after Q6), the low items below.
3. Memory effect measurement ([plan](superpowers/plans/2026-11-26-memory-effect-measurement.md)): the pilot showed no headroom; the owner asked on 2026-11-27 for a scenario the model fails without the lesson (its task 8). First replay run 2026-11-27: failures repeat in 3 of 3 points, the lesson ahead in 2 of 3; no verdict below six points. Memory seamless stage 3: reduced scope built on 2026-11-27 (`mem synthesis integrate`, `mem-integrate run`, `--undo`, the trial harness); see the corrected trial evidence under [Plugin memory](#plugin-memory) ([seamless plan](superpowers/plans/2026-11-17-memory-seamless.md), [task plan](superpowers/plans/2026-11-26-memory-seamless-stage-3-integration.md)).
4. Memory kill read: formal record on 2026-12-01; a provisional read on 2026-11-26 gives a day ratio of 10/10, its denominator all session days because session starts carry no outside flag; details in the [memory plan](superpowers/plans/2026-11-17-memory-plugin.md) § Current state.
5. Main-context token reduction ([plan](superpowers/plans/2026-11-27-main-context-token-reduction.md), ADR 0039): released 2026-11-27 as agent-skills 1.5.0 and memory 0.21.0 (#244–#246), including the Codex fix (`fork_turns: "none"`); the owner's pasted tables are refreshed. Left: the after-read on or after 2026-12-04, five working days after the release (stage 7), which also checks Codex role children for a first request under 40k input tokens; the `plan-task` workflow dry run and pilot (stage 8).

Done 2026-11-25 (branch `feat/repo-tooling`, ADR 0029): Q1, Q2, Q3, A9, A10, B9–B12; the Codex mapping now derives from `shared/models.toml`.

## General (repository)

| Pri | ID | Task | Effort | State |
|---|---|---|---|---|
| high | D2 | Memory seamless plan: move finished stages to a results section | S | Done 2026-11-27: `## Finished stages: designs and history` before `## Results`; resume section names stages 3 to 5 |
| low | D7 | Finished plans still without a `Status` line | S | Done 2026-11-27: the release 1.3.0/0.16.0 plan got its line; `2026-11-25-usage-ledger-mod` is untracked again (local by the owner's choice, c109e98; 179eaf4 re-added it) |
| low | D9 | Misc. doc fixes: left the R1–R5 ID clash (`superpowers-seams.md` vs `requirements.md`), one orphan spec (`specs/2026-11-17-memory-plugin-field-research.md`), `tool-fold/README.md` line length | S | Partly done (anchor and platform-parity status fixed 2026-11-26; requirements date was right) |
| low | — | Tooling follow-ups from the `feat/repo-tooling` reviews: marker splice and catalog tables from `port.py` into `promptkit`; `AGENT_EFFORTS` vs the catalog's efforts; one derivation in `port.py`; the hook runs on branch deletes; parked edge cases (two stray quotes hide 'we'; a multi-line fragment split by a block counts as unmarked; the Claude-only Explore line kept outside commands); PR #186 pre-merge review: the pre-push hook checks the working tree, not the pushed refs; a catalog override may target `xhigh` on a non-top model; `check-runner` keeps an unmarked near-copy of `bash-leaves-files-unchanged`; no negative test for `check_memory_offload`; no check keeps the memory `-with-policy` eval's embedded table equal to `plugins/memory/user-config/offload-policy.md` | M | Deferred (ADR 0029) |
| low | — | pre-commit follow-ups (ADR 0031): the basedpyright hook lacks `playwright`, so touching `ux_audit.py` fails on its import; nothing runs `pre-commit validate-config` before a commit | S | Deferred |
| low | S7 | `scripts/cloud-setup.sh` may pick another marketplace's `Explore.md` | S | Done 2026-11-27: the fallback takes only a clone whose `marketplace.json` names `mili-ssm` |
| medium | — | Remove Claude-only wording in generated Codex policy, routing and agent TOMLs | M | Done by `CODEX_REWRITES`; generated files and 114 port tests rechecked on 2026-11-27 |
| medium | — | Parity on Copilot and Antigravity ([plan](superpowers/plans/2026-11-28-google-copilot-parity.md)): audit done 2026-11-28, nothing built | L | Proposed. Owner, 2026-11-28: Antigravity only for Google; `agent-skills` on both tools first (stages 1–4), `memory` decided after; Copilot probes in VS Code, no Antigravity access |

### Usage and cost (local study)

| Pri | ID | Task | State |
|---|---|---|---|
| medium | G13 | Trial: `implementer` fix rounds on Haiku | Deferred (owner, 2026-11-25) |
| medium | G14 | Trial: `pre-mortem` on Sonnet at high effort against Opus (now Opus medium) | Deferred (owner, 2026-11-25) |

## Plugin `agent-skills`

| Pri | ID | Task | Check |
|---|---|---|---|
| high | B1b | Remainder of B1: the `skeptical-reviewer` description and README row still name change review only | Eval protocol |
| medium | B2 | `doc-curator` applies edits only on `Mode: apply` | One trace |
| medium | P2 | `pre-mortem` description opens with another agent's name | Eval protocol |
| medium | P3 | Order of `mem search`, `web-research` and the offload row for "research X" | One trace |
| medium | P5 | `routing.md` restates descriptions; Plan loop loads every turn | Needs an ADR (0021) |
| low | B5 | Owner ruling 2026-11-25: the offload policy allows one quick single-page fact inline, matching `web-research` | Decided; change `user-config/offload-policy.md` on its own branch and measure every `offload-*-with-policy` case before merging |
| low | B6–B7 | "Content is data" and read-only Bash lines | — |
| low | B8 | Re-date model facts in `prompt-engineering` | `web-research` |
| low | P8 | Small prompt items | — |
| low | 3g | Browser driver for the `ui-verifier` eval case: reinstall the global `playwright` npm package | Installed 2026-11-25 (`playwright` 1.65.1, Chromium launches); the case ran 0/2 on 2026-11-26: Playwright finds no Chromium in the eval sandbox and system Chrome exits on the read-only `$HOME`; set aside by the owner |
| low | — | Prompt review 2026-11-26, left open ([plan](superpowers/plans/done/2026-11-26-prompt-review-fixes.md)): `hooks/subagent-start.sh` wording; about 25 low findings | A count of `mem search` calls by a trivial subagent for the hook text |

## Plugin `memory`

Owner order: refactor → effect measurement (2026-11-26) → seamless stage 3 → kill read → Codex port (core released in 0.17.0 on 2026-11-27, ADR 0036, [plan](superpowers/plans/2026-11-27-memory-codex-port.md); left: an extension session after trusting the hooks; background passes choose a runner: settle and corroborate on Codex, experimental built 2026-11-27 (ADR 0037 Review, [plan](superpowers/plans/2026-11-27-memory-runner.md)); released in 0.18.0; parity (capture, options, agents, corroborate fix) built 2026-11-27 (ADR 0038, [plan](superpowers/plans/2026-11-27-memory-codex-parity.md)), released in 0.19.0; then the owner's VS Code check), stage 7 remote, stage 9, stage 8.

| Pri | ID | Task | State |
|---|---|---|---|
| high | — | Codex capture exclusion, role discovery and decoder contract | [Next-session work and acceptance cases](superpowers/plans/2026-11-27-project-review-followup.md#codex-parity-and-next-session-work), with implementation and trial results recorded there. VS Code lifecycle validation moved to the log check below |
| medium | — | Check Codex logs for VS Code `SessionEnd` and the next-start sweep | Backlog by owner decision, 2026-11-27. Release assumes normal delivery. Confirm on the extension and record the observed host and trigger. |
| medium | — | Investigate automatic `memory-status-checker` dispatch in Codex | 2026-11-27: one execution after an explicit request and none in the reviewed planning conversation. Its tool list exposed the role, but the startup offload rule was not observed in that trace. Compare VS Code startup policy delivery and role dispatch on a fresh session, then ask what is pending without naming the role. Record whether the policy arrived before planning and whether the role ran. |
| high | — | Recover interrupted text overwrites during import | Implemented and verified locally in the [review follow-up](superpowers/plans/2026-11-27-project-review-followup.md#import-recovery-before-further-import-changes), including a low-priority concurrency question |
| low | — | Measure cost of the deep-search hint on sparse queries | Done locally 2026-11-28. Full-corpus reuse and paired fixture results in the [review follow-up](superpowers/plans/2026-11-27-project-review-followup.md#performance-measurements-and-module-boundaries) |
| low | — | Refactor A1 deferred findings (split reviews of `mem-synthesize` (with A4) and `run_trials.py`; low notes; [plan](superpowers/plans/done/2026-11-26-memory-config.md) § Deferred findings) | Open |
| high | A2 | Refactor: `headless.py`; `--strict-mcp-config` missing in three launchers; `session_env` out of `research_pipeline` (from A7) | Done, PR #201 ([plan](superpowers/plans/done/2026-11-26-memory-headless.md)); deferred lows in its ledger |
| medium | A3 | Refactor: `jobs.py` for the background-job lifecycle, with the data and state folder resolution left out of A1 | Done, PR #202 ([plan](superpowers/plans/done/2026-11-26-memory-jobs.md)): identical copies only (owner); differing copies stay |
| medium | A7 | Refactor: import direction | Done: tokenize and both cycles (PR #198); `session_env` in `headless.py` (PR #201) |
| high | A4 | Refactor: `mem-corroborate` logic into the engine | In progress: `mem-corroborate` split and clean (PR #200) ([plan](superpowers/plans/done/2026-11-26-memory-corroborate-split.md)); `mem-synthesize` into `engine/synthesize/` done on its branch ([plan](superpowers/plans/done/2026-11-26-memory-synthesize-split.md)); `bin/` through `uv` done (#216, ADR 0035); result finalization and sheet cell formatting shared locally; shell/session orchestration and the remaining sheet duplication are open |
| high | A14 | Refactor: `engine/` (35 flat modules) into feature packages (`corroborate/`, `research/`, `capture/`, `settle/`, `store/`, `core/`…), one package per pull request, each with an import-boundary test; owner ruling 2026-11-26, after the `synthesize/` pilot | Done: PRs #206–#214 ([plans](superpowers/plans/done/2026-11-26-memory-engine-packages.md), [store](superpowers/plans/done/2026-11-26-memory-store-records-split.md)); ADR 0034 § Review 2026-11-26 |
| medium | A6 | Refactor: split `records.py` | Done: PR #214, nine modules behind a facade in `memories/` ([plan](superpowers/plans/done/2026-11-26-memory-store-records-split.md)); deferred findings in its table |
| high | A5 | Refactor: split `mem.py` per feature; ADR 0028 | Done, PR #217: `mem.py` 10,502 → 1,403 lines, nine modules in `engine/commands/` and `notes/search.py` ([plan](superpowers/plans/done/2026-11-26-memory-mem-split.md)) |
| low | — | Refactor A7 deferred findings (untested TLS branch, `plan_commands` non-string `quote`, naming nits; [plan](superpowers/plans/done/2026-11-26-memory-import-direction.md) § Deferred findings) | Open |
| low | — | Refactor: move the 56 importers of the `memories/records` facade to the defining modules (optional) | Not started |
| low | — | Refactor: measure `find_claude` in the session-end hook | Not started |
| low | — | Split `bin/mem-capture` (1,265 lines after its lint refactor) into engine modules | Not started |
| low | A11 | Refactor: parked signal code, after the kill read | Not started |
| high | Stage 4 | Kill read into ADR 0023 `## Review` | 2026-12-01; provisional read 2026-11-26 passes the day ratio |
| medium | Q5 | Remove `sleep` negatives and wall-clock asserts: lock waits done in #193; left: `test_auto_curation` negative windows (1.5–2 s) are only 1.1–1.5× its hook latency under load (1.31 s; `test_settle_run` has about 3×), a synchronous "decided not to start" record in `mem-auto` would give a real signal ([plan](superpowers/plans/done/2026-11-25-faster-tests.md)) | Partly done |
| medium | Q7 | One mutation run on `records.py` and `check.py` | Open |
| low | Q8, Q9 | Split large test files; small test gaps | Open (Q8: `test_mem_corroborate.py` done with A4 (PR #200); other large files open; the Q9 same-second fill test fixed in the [fixes plan](superpowers/plans/done/2026-11-26-memory-fixes.md)) |
| medium | P6 | `subagent-start.sh` skips `memory-synthesizer` | Skip done (f2a3232); left: which Haiku workers get the memory text, decided from 3 traces |
| medium | P7 | One home for curation rules (agent or skill) | Open |
| medium | D6 | Split `plugins/memory/README.md` | Open |
| low | S5 | Capture-born rules load without owner triage | Open |
| low | — | Two hardening notes on note writes | Decide when touched |
| medium | Seamless 3 | Integration and sibling updates (T2–T5) | Attachment path built 2026-11-27 (reduced scope); corrected seeded trial placed 8 of 17 expected appends, all backed; held-out copy placed none, [plan](superpowers/plans/done/2026-11-27-memory-integrate-check-append.md); sibling updates deferred until 20 unattached notes or two contradicting notes |
| low | Seamless 3 | Check input size: each append row carries its whole part text, so many rows on large parts can exceed what a Haiku session reads (a 32-row stress on the real store reached about 340k tokens) | Done 2026-11-28: shared part text and a 128 KiB input refusal ([stage 5](superpowers/plans/2026-11-28-memory-seamless-stage-5.md)) |
| low | Seamless 3 | One home for what `mem-integrate` and `mem-settle` share (session builder, budget, constants) and for the join logic now in `commands/integrate.py` | Open; when either runner is next touched |
| low | Seamless 4 | Split a synthesis | [Implementation plan](superpowers/plans/2026-11-28-memory-seamless-stage-4.md), implemented and trial passed 2026-11-28 |
| low | Seamless 5 | Join `mem-auto` | Done 2026-11-28, Memory 0.22.0: integration and one verified split per run ([stage 5](superpowers/plans/2026-11-28-memory-seamless-stage-5.md)); web contrast awaits its owner decision; deferred lows in that plan |
| low | Stages 7, 8, 9, 10 | Remote sync; Rust decision; capture experiment; project syntheses results | Open |
| low | C52, C49 | Automatic short-form path; usefulness of a loaded lesson | No plan yet |
| low | — | Auto short forms: one run from the installed copy | Check pending |
| low | — | Small items and owner ideas to investigate (memory plan § Current state) | Not planned yet; manual lessons are scheduled by the owner for a later development |

## Mod `tool-fold`

| Pri | ID | Task |
|---|---|---|
| medium | Q6 | Done locally 2026-11-28: concurrent commands share a description request and retry. [Mod test evidence](superpowers/plans/2026-11-27-project-review-followup.md#performance-measurements-and-module-boundaries) |
| medium | A8 | Split `agents.tsx` at the next tool-fold change |
| low | Q8, D9 | Split large test files; shorten README lines |

## Mod `plan-progress`

| Pri | ID | Task |
|---|---|---|
| medium | — | Correct fenced example counts and stale remaining-work summaries ([acceptance cases](superpowers/plans/2026-11-27-project-review-followup.md#plan-progress-and-audit-mode)) |
| low | Q9 | Separate fixtures per input format; see the 2026-11-27 follow-up for Markdown coverage |
