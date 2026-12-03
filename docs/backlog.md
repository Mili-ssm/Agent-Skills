# Backlog: open work by area and priority

Updated: 2026-12-04 · Expires: 2026-12-18

**Expiry rule (owner, 2026-11-25):** every edit sets `Updated` to the edit date and `Expires` to 14 days later, so the list cannot sit unmaintained. Past `Expires`, the list is stale: re-check it against its sources before acting on it, then refresh it or delete it.

This file is an index, not a home: the detail, evidence and checks of each item live in its source, and an item closes there first. Priorities: high · medium · low, copied from the source. Effort: S · M · L; the review gives none for D, S and B9–B12, so theirs are estimates.

| Source | Holds |
|---|---|
| [Project review 2026-11-24](studies/2026-11-24-project-review.md) | IDs A, Q, D, P, B, S; recommended sequence; owner decisions |
| [Project review follow-up 2026-11-27](superpowers/plans/2026-11-27-project-review-followup.md) | Import recovery and concurrency, search measurements, plan progress, B2, Q6/A8, documentation checks, Codex parity and capture follow-ups |
| [Memory plugin plan](superpowers/plans/2026-11-17-memory-plugin.md) § Current state | Memory stages, owner order, small items, ideas to investigate |
| [Memory refactor plan](superpowers/plans/2026-11-23-memory-refactor.md) | Refactor tasks |
| [Memory seamless plan](superpowers/plans/2026-11-17-memory-seamless.md) | Seamless stage 3 sibling updates ([remainder plan](superpowers/plans/done/2026-11-28-memory-seamless-stage-3-siblings.md), closed 2026-12-02 without building), automatic web contrast and the later stages; stages 4 and 5 are done (plans in `done/`) |
| [Usage follow-ups plan](superpowers/plans/2026-11-18-usage-followups.md) | Item 3g (set aside); item 6, the memory kill read, done 2026-12-02 |
| Local, unpublished usage study `.local/studies/2026-11-23-weekly-usage.md` | IDs G7–G19 with their cost figures |
| [Main-context token reduction plan](superpowers/plans/2026-11-27-main-context-token-reduction.md) | Call economy and delegation thresholds, report budget, brief by reference, `skeptical-reviewer` cadence and format, Codex spawn mode, a workflow pilot; owner decisions D1 and D2; its figures in dollars are in the local study `.local/studies/2026-11-27-main-context-token-reduction.md` |
| [Parity plan: Copilot and Antigravity](superpowers/plans/2026-11-28-google-copilot-parity.md) | Stages 1–8 for `agent-skills` and `memory` on Copilot CLI and Antigravity CLI; owner rulings on D1, D2, D4, D5 and D6 (D1 amended 2026-12-01: Antigravity IDE and CLI), with D3 open; stage 3 done 2026-12-01 ([plan](superpowers/plans/done/2026-12-01-port-package.md)), stage 4 merged 2026-12-01 (#281, agent-skills 1.7.0); evidence in the [parity audit](studies/2026-11-28-google-copilot-parity-audit.md) |

Item 4d is closed: the offload tables load from session start hooks (ADR 0032). Plans whose `Status` line says done have no open work, even with unticked boxes; they live in `superpowers/plans/done/`. Review IDs left out are closed: D3, D4, D5, D8 and S1–S4, S6 are applied (#181, #182); B3 and B4 are done (92d3b8a, 2026-11-26); P1 and B1 are done (2026-11-26; merged in #218 on 2026-11-27; ADR 0017 Measurement 2026-11-26); B1's remainder is B1b below. B2, P2, B6 and B7 are done (2026-12-01, [plan](superpowers/plans/done/2026-12-01-agent-skills-prompt-fixes.md); ADR 0018 Measurement 2026-12-01). A12 is deferred until its files are touched; A13 is accepted (ADR 0011). Q1, Q2, Q3, A9, A10 and B9–B12 are done (ADR 0029); Q4 is done (#193: suite 287 s → about 30 s); D1 is done (owner chose a `validate.py` check, 2026-11-25). A1 is done (#199: store resolution in `engine/config.py`, owner rulings 2026-11-26). A2, A3, A5, A6, A7 and A14 are done (PRs #198–#217; plans in `superpowers/plans/done/`, ADR 0034, 0035). D2 and D7 are done (2026-11-27); S7 is done (2026-11-27); the Claude-only wording of the generated Codex files is done by `CODEX_REWRITES`. Seamless stages 4 and 5 are done (2026-11-28, memory 0.22.0, PRs #253, #255; plans in `superpowers/plans/done/`), including the input-size check of `mem-integrate`. Test practices are done (2026-11-29: reorganization merged in #262; ADR 0040–0042; [plan](superpowers/plans/done/2026-11-28-test-practices.md)). The `plan-progress` fence and summary fixes are done (#263, released in `plan-progress` 0.1.2 with #266, 2026-11-29). P4 is done: the policy names the cap; its closing line stays, so the rule keeps three homes (ADR 0017 Measurement 2026-11-26). Owner rulings 2026-11-25: G12 replaced (workers wait with `Monitor`, ADR 0025 Review), G9 set to 600k in the owner's settings, review decision 6 recorded as N12, G7 kept as is, issue #124 closed, `pre-mortem` to Opus medium (ADR 0018 Review), no model trials now (G13, G14 stay), G10, G11, G15, G16, G18 and G19 declined, 3g: reinstall the global `playwright` package (needs `sudo`, owner).

## Next, in order

1. Set aside (owner, 2026-11-26): the `ui-verifier` eval case (3g) ran 0/2 because no browser launches in the eval sandbox (ADR 0017 Measurement 2026-11-26).
2. Memory refactor: merged to dev through #217 on 2026-11-26 (A1–A3, A5–A7, A14, `bin/` through `uv` in #216, ADR 0035); left: A4's remaining session orchestration and sheet duplication, the low items below (A8 done 2026-12-01, tool-fold 0.2.0).
3. Memory effect measurement ([plan](superpowers/plans/2026-11-26-memory-effect-measurement.md)): the pilot showed no headroom; the owner asked on 2026-11-27 for a scenario the model fails without the lesson (its task 8). First paid replay: failures repeat in 3 of 3 points, the lesson ahead in 2 of 3. Offline preparation added six points with valid wire captures. Judge controls run 2026-12-02 under the owner's cap (0.068 of 5 USD): the points located cannot reach a verdict; whether to look for failures in unused sessions awaits the owner. Memory seamless: the reduced stage 3 (attachment path) was built on 2026-11-27, stages 4 (splitting) and 5 (both steps inside `mem-auto`) on 2026-11-28, released in memory 0.22.0; left: sibling updates and web contrast, see [Plugin memory](#plugin-memory) ([seamless plan](superpowers/plans/2026-11-17-memory-seamless.md)).
4. Memory kill read: passed 2026-12-02, with gaps recorded (ADR 0023 Review 2026-12-02).
5. Main-context token reduction ([plan](superpowers/plans/2026-11-27-main-context-token-reduction.md), ADR 0039): released 2026-11-27 as agent-skills 1.5.0 and memory 0.21.0 (#244–#246), including the Codex fix (`fork_turns: "none"`); the owner's pasted tables are refreshed. Left: the after-read on or after 2026-12-04, five working days after the release (stage 7), which also checks Codex role children for a first request under 40k input tokens; the `plan-task` workflow dry run and pilot (stage 8).
6. Subagent memory-use analysis, one week after memory 0.29.0 is installed (about 2026-12-10): which subagents read the memory and whether a hit gave them information they lacked and used ([plan](superpowers/plans/done/2026-12-03-memory-move-and-release-fixes.md) task 8, ADR 0054; baseline 2026-12-03: 27% of runs read, implementer 5%).
7. Memory move follow-ups, deferred past memory 0.29.0 ([plan](superpowers/plans/done/2026-12-03-memory-move-and-release-fixes.md) § Deferred, ADR 0053): one memory into several children at once (`--to` repeated, `--keep` with a working "refines" link, after curation loads parents and children); curation proposing promotion when the same lesson sits in 2 or more children; a global-to-project move.

Done 2026-11-25 (branch `feat/repo-tooling`, ADR 0029): Q1, Q2, Q3, A9, A10, B9–B12; the Codex mapping now derives from `shared/models.toml`.

## General (repository)

| Pri | ID | Task | Effort | State |
|---|---|---|---|---|
| low | D7 | Finished plans still without a `Status` line | S | Done 2026-11-27: the release 1.3.0/0.16.0 plan got its line; `2026-11-25-usage-ledger-mod` is untracked again (local by the owner's choice, c109e98; 179eaf4 re-added it) |
| low | D9 | Misc. doc fixes: left the R1–R5 ID clash (`superpowers-seams.md` vs `requirements.md`); the `tool-fold/README.md` rewrite is done (tool-fold 0.2.0) | S | Partly done (anchor and platform-parity status fixed 2026-11-26; requirements date was right; orphan spec linked from the design 2026-11-29) |
| low | — | Tooling follow-ups from the `feat/repo-tooling` reviews: marker splice and catalog tables from `port.py` into `promptkit`; `AGENT_EFFORTS` vs the catalog's efforts; one derivation in `port.py`; parked edge cases (two stray quotes hide 'we'; a multi-line fragment split by a block counts as unmarked; the Claude-only Explore line kept outside commands); PR #186 pre-merge review: the pre-push hook checks the working tree, not the pushed refs; a catalog override may target `xhigh` on a non-top model; `check-runner` keeps an unmarked near-copy of `bash-leaves-files-unchanged`; no negative test for `check_memory_offload`; no check keeps the memory `-with-policy` eval's embedded table equal to `plugins/memory/user-config/offload-policy.md` | M | Deferred (ADR 0029) |
| low | — | pre-commit follow-ups (ADR 0031): nothing runs `pre-commit validate-config` before a commit | S | Deferred |
| medium | — | Claude directory ([ADR 0045](adr/0045-plugins-are-listed-in-the-claude-directory-from-main.md)): metadata, `PRIVACY.md` and icons prepared 2026-12-02. Released 2026-12-02. Left: the owner submits (proposed order: `plan-progress` and `agent-skills`, then `tool-fold`, `memory` last). Codex directory later (owner, 2026-12-02) | S | Open |
| medium | — | Parity on Copilot and Antigravity ([plan](superpowers/plans/2026-11-28-google-copilot-parity.md)): audit done 2026-11-28; stage 3 (generator split into `scripts/portkit/`) merged 2026-12-01 (#280) | L | In progress. Stage 4 (Antigravity port of `agent-skills`, ADR 0044 accepted) merged 2026-12-01 (#281) and released in agent-skills 1.7.0; next: stage 5. Owner, 2026-12-01: stage 3 before stage 4 (D4); Google targets the Antigravity IDE and CLI (D1 amended). Owner, 2026-11-28: `agent-skills` on both tools first (stages 1–4), `memory` decided after; Copilot probes in VS Code, no Antigravity access |

### Usage and cost (local study)

| Pri | ID | Task | State |
|---|---|---|---|
| medium | G13 | Trial: `implementer` fix rounds on Haiku | Deferred (owner, 2026-11-25) |
| medium | G14 | Trial: `pre-mortem` on Sonnet at high effort against Opus (now Opus medium) | Deferred (owner, 2026-11-25) |

## Plugin `agent-skills`

| Pri | ID | Task | Check |
|---|---|---|---|
| medium | — | `offload-skeptical-reviewer-with-policy` dispatched the reviewer in 1/6 runs on `main` and 4/6 on the 1.6.0 branch (record 2/2 at two runs): the main writes a 60-line module and answers without a review | ADR 0040 Measurement 2026-11-28; rerun at 6 runs after a change to the review rule |
| high | B1b | Remainder of B1: the `skeptical-reviewer` description and README row still name change review only | Eval protocol; a try was reverted 2026-12-01 (`-with-policy` 3/6 against 5/6 on `main`, ADR 0017 Measurement 2026-12-01): the case is noisy, so rerun both sides at 6 more than once before ruling |
| medium | P3 | Order of `mem search`, `web-research` and the offload row for "research X" | One trace |
| medium | P5 | `routing.md` restates descriptions; Plan loop loads every turn. 2026-12-01: text compressed (−6%), `plan-loop` skill added as a copy (ADR 0019 Review 2026-12-01) | Trace or eval: does `plan-loop` load on its own when a plan runs? Yes → cut § Plan loop from `routing.md`; no → drop the skill |
| low | B5 | Owner ruling 2026-11-25: the offload policy allows one quick single-page fact inline, matching `web-research` | Decided; change `user-config/offload-policy.md` on its own branch and measure every `offload-*-with-policy` case before merging |
| low | B8 | Re-date model facts in `prompt-engineering` | `web-research` |
| low | P8 | `Explore` says "Use proactively" outside `WORKERS` (a description change in a public path); the other P8 items were closed 2026-12-01 | Eval protocol |
| low | 3g | Browser driver for the `ui-verifier` eval case: reinstall the global `playwright` npm package | Installed 2026-11-25 (`playwright` 1.65.1, Chromium launches); the case ran 0/2 on 2026-11-26: Playwright finds no Chromium in the eval sandbox and system Chrome exits on the read-only `$HOME`; set aside by the owner |
| low | — | Prompt review 2026-11-26, left open ([plan](superpowers/plans/done/2026-11-26-prompt-review-fixes.md)): `hooks/subagent-start.sh` wording; the about 25 low findings were listed only in that session's report and cannot be recovered (the 2026-11-24 review's low rows were applied instead, 2026-12-01) | A count of `mem search` calls by a trivial subagent for the hook text |

## Plugin `memory`

[Shared CLI](superpowers/specs/2026-11-29-shared-memory-cli.md): ADR 0043 publishes the engine as [`memory-cli`](https://pypi.org/project/memory-cli/) (0.6.0 on PyPI; 0.7.0 pending). [Plan](superpowers/plans/done/2026-11-29-memory-cli-repository.md): tasks 1–6 done 2026-11-30 (adapters in PR #267, engine removal stacked on it; owner: no transition, the owner is the only user); `memory-cli` start-up work: session-index p50 264 to 198 ms, search 303 to 255 ms (release 0.2.1). Released 2026-11-30: `memory` 0.24.0 (requires `memory-cli`), `memory-cli` 0.2.1. Follow-ups all done 2026-11-30: [follow-ups plan](superpowers/plans/done/2026-11-30-memory-cli-followups.md).

**Performance triggers (owner, 2026-11-30).** Prefer flexibility, maintainability, security and correctness while performance is good; reconsider only on these signals, with measurements:

| Option | Reconsider when |
|---|---|
| Lazy imports, parse cache or on-disk index, `--compile-bytecode` | First round done in memory-cli 0.2.1 (hook log read on 2026-12-02, starts since 2026-11-30: p50 121 ms, p95 210 ms, 61 starts); again whenever the session-start p95 exceeds 400 ms on the real store |
| Cython or mypyc for one hot module | A measured command stays slow after caching and its profile points at a pure-Python loop |
| JIT (PyPy, CPython JIT, Numba) | Only for a long-lived, compute-heavy process (e.g. a resident search server); none exists |
| Rust for the hot path (parsing, search, index, check) behind the same CLI | A hook stays over its budget after the Python levers and a cache, or the record schema goes a month without a new field, or a Python-free install is required (native Windows, single binary); see the [Rust study](studies/2026-11-23-memory-rust-port.md) |

Owner order: refactor → effect measurement (2026-11-26) → seamless stage 3 (done in the reduced scope, with stages 4 and 5) → kill read → Codex port (core released in 0.17.0 on 2026-11-27, ADR 0036, [plan](superpowers/plans/2026-11-27-memory-codex-port.md); left: an extension session after trusting the hooks; background passes choose a runner: settle and corroborate on Codex, experimental built 2026-11-27 (ADR 0037 Review, [plan](superpowers/plans/done/2026-11-27-memory-runner.md)); released in 0.18.0; parity (capture, options, agents, corroborate fix) built 2026-11-27 (ADR 0038, [plan](superpowers/plans/2026-11-27-memory-codex-parity.md)), released in 0.19.0; then the owner's VS Code check), stage 7 remote, stage 9, stage 8.

| Pri | ID | Task | State |
|---|---|---|---|
| low | — | [Session-start density study](studies/2026-11-29-session-memory-density.md): a generated startup view from lessons under a token budget; exploratory draft (2026-11-29), measured label and digest renders, proposed generator fails its deployment gate | Not started: owner decides whether its open experiments (budgets at 75% and 50%, Claude and Codex equivalence, lookup after a shorter index) are worth running |
| high | — | Codex capture exclusion, role discovery and decoder contract | Done: released in memory 0.19.0–0.20.0 (`mem-capture exclude`, `mem diagnostics`). [Next-session work and acceptance cases](superpowers/plans/2026-11-27-project-review-followup.md#codex-parity-and-next-session-work), with implementation and trial results recorded there. VS Code lifecycle validation moved to the log check below |
| medium | — | Check Codex logs for VS Code `SessionEnd` and the next-start sweep | Backlog by owner decision, 2026-11-27. Release assumes normal delivery. Confirm on the extension and record the observed host and trigger. |
| medium | — | Investigate automatic `memory-status-checker` dispatch in Codex | 2026-11-27: one execution after an explicit request and none in the reviewed planning conversation. Its tool list exposed the role, but the startup offload rule was not observed in that trace. Compare VS Code startup policy delivery and role dispatch on a fresh session, then ask what is pending without naming the role. Record whether the policy arrived before planning and whether the role ran. |
| high | — | Recover interrupted text overwrites during import | Done: released in memory 0.20.0 (`mem import-recover`); evidence in the [review follow-up](superpowers/plans/2026-11-27-project-review-followup.md#import-recovery-before-further-import-changes), including a low-priority concurrency question |
| low | — | Measure cost of the deep-search hint on sparse queries | Done 2026-11-28, released in memory 0.22.0. Full-corpus reuse and paired fixture results in the [review follow-up](superpowers/plans/2026-11-27-project-review-followup.md#performance-measurements-and-module-boundaries) |
| low | — | Refactor A1 deferred findings (split reviews of `mem-synthesize` (with A4) and `run_trials.py`; low notes; [plan](superpowers/plans/done/2026-11-26-memory-config.md) § Deferred findings) | Open |
| high | A4 | Refactor: `mem-corroborate` logic into the engine (the engine is the memory-cli repository since ADR 0043, so the open part is to be done there) | In progress: `mem-corroborate` split and clean (PR #200) ([plan](superpowers/plans/done/2026-11-26-memory-corroborate-split.md)); `mem-synthesize` into `engine/synthesize/` done on its branch ([plan](superpowers/plans/done/2026-11-26-memory-synthesize-split.md)); `bin/` through `uv` done (#216, ADR 0035); result finalization and sheet cell formatting shared locally; shell/session orchestration and the remaining sheet duplication are open |
| low | — | Refactor A7 deferred findings (untested TLS branch, `plan_commands` non-string `quote`, naming nits; [plan](superpowers/plans/done/2026-11-26-memory-import-direction.md) § Deferred findings) | Open |
| low | — | Refactor: move the 56 importers of the `memories/records` facade to the defining modules (optional) | Not started |
| low | — | Refactor: measure `find_claude` in the session-end hook | Not started |
| low | — | Split `bin/mem-capture` (1,265 lines after its lint refactor) into engine modules | Not started |
| low | A11 | Refactor: parked signal code; unblocked by the kill read (2026-12-02) | Not started |
| high | Stage 4 | Kill read into ADR 0023 `## Review` | Done 2026-12-02: passed, with gaps recorded |
| medium | — | `mem show` of a memory logs no handle, so the share of searches followed by `show` (M3) undercounts; engine work in `memory-cli` (`read.py` `_show_memory_handle`) | Fix released in memory-cli 0.3.0 (#8, 2026-12-02), installed the same day; the script counts memories since 2026-12-02. Then read the M3 row again over new entries only: old ones have no handle (ADR 0023 Review 2026-12-02) |
| medium | Q5 | Remove `sleep` negatives and wall-clock asserts: lock waits done in #193; left: `test_auto_curation` negative windows (1.5–2 s) are only 1.1–1.5× its hook latency under load (1.31 s; `test_settle_run` has about 3×), a synchronous "decided not to start" record in `mem-auto` would give a real signal ([plan](superpowers/plans/done/2026-11-25-faster-tests.md)) | Partly done |
| medium | Q7 | One mutation run on `records.py` and `check.py` | Open |
| low | Q8, Q9 | Split large test files; small test gaps | Open (Q8: `test_mem_corroborate.py` done with A4 (PR #200); other large files open; the Q9 same-second fill test fixed in the [fixes plan](superpowers/plans/done/2026-11-26-memory-fixes.md)) |
| medium | P6 | `subagent-start.sh` skips `memory-synthesizer` | Skip done (f2a3232); left: which Haiku workers get the memory text, decided from 3 traces |
| medium | P7 | One home for curation rules (agent or skill) | Open |
| medium | D6 | Split `plugins/memory/README.md` | Done: overview plus nine pages under `plugins/memory/docs/` |
| low | S5 | Capture-born rules load without owner triage | Open |
| low | — | Two hardening notes on note writes | Decide when touched |
| medium | Seamless 3 | Sibling updates (links, evidence lines, contradiction pairs) and automatic web contrast | Attachment path built 2026-11-27 (reduced scope) and joined `mem-auto` in 0.22.0 together with splitting; seeded trial placed 8 of 17 expected appends, all backed; held-out copy placed none ([plan](superpowers/plans/done/2026-11-27-memory-integrate-check-append.md)). Sibling updates: closed 2026-12-02, the demand check over 359 pairs of one part verified 0 contradictions (limits in the plan) ([remainder plan](superpowers/plans/done/2026-11-28-memory-seamless-stage-3-siblings.md)); web contrast awaits an owner decision ([stage 5 § Input refusal](superpowers/plans/done/2026-11-28-memory-seamless-stage-5.md#input-refusal)) |
| low | Seamless 3 | One home for what `mem-integrate` and `mem-settle` share (session builder, budget, constants) and for the join logic now in `commands/integrate.py` | Open; when either runner is next touched |
| low | Stages 7, 8, 9, 10 | Remote: the opt-in push is released (memory-cli 0.4.0, memory 0.26.0, [ADR 0048](adr/0048-memory-cli-pushes-a-store-history-only-when-listed.md)); two-way sync released (memory-cli 0.6.0, memory 0.28.0, ADR 0050), see the row below; Rust decision; capture experiment; project syntheses results | Open |
| high | — | Two-way sync of a listed store (fetch, record-level merge, push; guards against committing a half-done merge): a two-clone experiment on 2026-12-03 showed a push rejected forever and conflict markers pushed; engine work in `memory-cli` ([plan](superpowers/plans/done/2026-12-03-memory-store-two-way-sync.md)) | Done 2026-12-03: memory-cli 0.6.0 and memory 0.28.0 (ADR 0050); left: the plan's deferred findings (low) and the first week of real use (ADR 0050 § Revisit if) |
| medium | — | Memory expiry: renewal on observe and confirm, configurable lifetimes, softer end (owner request 2026-12-03; [plan](superpowers/plans/done/2026-12-03-memory-expiry.md)) | Done 2026-12-03: memory-cli 0.7.0 and memory 0.29.0 (ADR 0051) |
| low | — | Reminders or alerts tied to memory dates: considered 2026-12-03, not pursued (owner: ordinary memories already recalled pending log reviews) | Reopen if a pending item is missed |
| low | — | Heat ranking by evidence recency and frequency, and renewal intervals that grow with observations (follow-up of the expiry plan, [§ To explore](superpowers/plans/done/2026-12-03-memory-expiry.md#to-explore-not-blocking)) | Open; only after a paired measurement supports it (ADR 0051 § Revisit if) |
| medium | — | Project memories kept in the store, found by git remote (owner idea 2026-12-03; [plan](superpowers/plans/done/2026-12-03-memory-project-in-store.md)) | Done 2026-12-03: memory-cli 0.7.0 and memory 0.29.0 (ADR 0052) |
| low | — | Memory inside a dev container without touching the team's files (owner request 2026-12-03; [plan](superpowers/plans/2026-12-03-memory-dev-containers.md)) | Deferred by the owner 2026-12-03; revisit when the owner asks |
| low | C52, C49 | Automatic short-form path; usefulness of a loaded lesson | No plan yet |
| low | — | Auto short forms: one run from the installed copy | Check pending |
| medium | — | Memory workspaces: load the memories of parent and child folders (monorepos, nested repositories); owner request 2026-12-02 ([design](superpowers/specs/2026-12-02-memory-workspaces-design.md)) | Decided 2026-12-02: parents by position, children by declaration. Stage 1 released 2026-12-02 (memory-cli 0.3.0, memory 0.25.0); stages 1b, 2 and 3 not built. ADR 0047 accepted 2026-12-02; [stage 1 plan](superpowers/plans/done/2026-12-02-memory-parents-stage-1.md) written (parents in search and show only), pre-mortem applied, tasks 1–7 done 2026-12-02; next: the count of searches with parents (ADR 0047 § Revisit if) and the start-text ruling before stage 1b (amends D1, D10, D24); engine work in `memory-cli`; priority proposed, not ruled |
| medium | — | `mem trust`: let the lessons of a chosen synced repository load (owner suggestion 2026-12-02; [design § Trusting a repository](superpowers/specs/2026-12-02-memory-workspaces-design.md#trusting-a-repository-owner-decision-2026-12-02)) | Shape decided 2026-12-02 (path plus `origin` URL, parent folders only, no commit pin); not built, comes with memory parents stage 1b |
| low | — | Readable views of the memory for a person (owner idea, 2026-11-29): `mem view` writes one Markdown file per kind from the flat files, an HTML page with filters later; `mem memories --pretty` and `--names` (0.23.0) cover the terminal. Needs `topic:` on the records first | Not planned; owner decides |
| low | — | Small items and owner ideas to investigate (memory plan § Current state) | Not planned yet; manual lessons are scheduled by the owner for a later development |

## Mod `tool-fold`

| Pri | ID | Task |
|---|---|---|
| medium | Q6 | Done, released in tool-fold 0.1.2 (2026-11-28): concurrent commands share a description request and retry. [Mod test evidence](superpowers/plans/2026-11-27-project-review-followup.md#performance-measurements-and-module-boundaries) |
| medium | A8 | Done 2026-12-01, released in tool-fold 0.2.0: `agents.tsx` split into `format.ts`, `runs.ts`, `agent-progress.ts`, `cards.tsx`, `command-descriptions.ts` ([plan](superpowers/plans/2026-12-01-tool-fold-handback-and-split.md)) |
| medium | — | Mod API drift (`$.model.complete` may answer with no `text`; 151 type warnings): done 2026-12-01, released in tool-fold 0.2.0 ([plan § Follow-ups](superpowers/plans/2026-12-01-tool-fold-handback-and-split.md#follow-ups)) |
| medium | — | Owner request 2026-12-01. Done, released in tool-fold 0.3.0 (2026-12-01, #277): one row per finished subagent; pending: its live check in VS Code. Also done: sibling-plan pruning tested; import cycles accepted; per-tick slowdown measured, negligible in production ([plan](superpowers/plans/2026-12-01-tool-fold-one-row-and-debt.md)) |
| low | Q8, D9 | Done 2026-12-01, released in tool-fold 0.2.0: `plan.test.tsx` and `waiting.test.tsx` split into 7 files by behavior; README restructured ([plan](superpowers/plans/2026-12-01-tool-fold-handback-and-split.md)) |
| medium | — | Language (owner request 2026-12-02; [ADR 0046](adr/0046-tool-fold-labels-are-english-and-phrases-follow-the-user.md)): released in tool-fold 0.4.0 (2026-12-02) (English labels, Haiku phrases follow `language` or the latest prompt); live check done 2026-12-02 (owner, VS Code); stored-data review done 2026-12-02: nothing to migrate | L | Open |

## Mod `plan-progress`

| Pri | ID | Task |
|---|---|---|
| low | Q9 | Separate fixtures per input format; see the 2026-11-27 follow-up for Markdown coverage |
