# Seamless stage 5 · Bounded curation in mem-auto

**Status (2026-11-28):** done. Integration and one verified split per run join `mem-auto`, each after its paid trial passed (§ Unattended trial). Released in Memory 0.22.0. Automatic web contrast stays out pending its owner decision.

**Goal:** Integrate and split syntheses during the existing curation run, within its budget and with failures visible at session start. Keep the independent settle trigger. The scope of automatic web contrast requires its own owner decision.

- [x] **Factor duplicate integration check input.** Keep the original ordered rows, claims and text. Verify reconstructed inputs, serialized payload and fake-run decisions. The check model reads a shared part once per target.
- [x] **Qualify the smaller input.** Compare the paired stages against the existing seeded and held-out cases. Record actual reported tokens, costs, decisions and any run that exceeds usable input. Include large single-part and low-duplication cases, then set a fail-closed input policy before unattended use.
- [x] **Budget and failure handling.** Specify the remaining-budget contract between `mem-auto` and each measured step. Verify that a budget refusal or failed step is visible and keeps retryable work eligible. Preserve current curator and synthesis behavior.
- [x] **Trial unattended integration and splitting.** *Done with retry-only `mem-auto` runs (the curator phase, unchanged, needs the installed plugin and was not run in isolation); see § Unattended trial.* Exercise one full curation run on a store copy, including resumed work after interruption, state reporting, byte-exact undo and budget exhaustion. Enable a step only after its trial passes. Stage 4's successful split trial exercised the CLI and its input, so automated proposal and scheduling still need verification.

## Check input sizing baseline

Synthetic 32 distinct notes and eight 1,024-character parts, using the integration runner's JSON formatting. Current input 39,118 bytes. Shared part text 15,083 bytes (61.4% smaller). Reconstructed rows were identical. Across three other synthetic shapes, reductions ranged from 61.5% to 96.7%. These are serialized bytes. Model token use, behavior and single-large-part limits require their own trial.

The same offline comparison on the existing local-store copy used four loose notes, eight parts and 32 forced append rows. Serialized input dropped from 225,350 to 69,846 bytes (69.0% smaller). The largest individual part was 8,287 bytes. These rows deliberately repeat notes across targets and serve as a sizing stress, with no model decision or application.

## Paired seeded trial, 2026-11-28

One run per format on the same 33-note seed. Haiku performed placement and checking. Sonnet independently audited every appended sentence. The owner authorized USD 1.20 total. Each runner and audit used a USD 0.30 cap.

| Check format | Integrated notes | Expected appends placed | Wrong attachments | Unsupported sentences | Runner + audit USD |
|---|---:|---:|---:|---:|---:|
| Repeated part text at `c46d879` | 17 | 9 / 17 | 0 | 0 | 0.0369 |
| Shared part text on `acc5eb4` | 23 | 15 / 17 | 0 | 0 | 0.0341 |

Both verdicts passed. Undo restored each seeded store byte for byte. Total reported spend was USD 0.0710. One run per format establishes that the new schema works on this seed. Separate outcomes are needed for held-out inputs and large unique sections. The harness preserved costs and decisions, and did not retain the integration sessions' input-token counts.

## Input refusal

The integration runner rejects place and check JSON above 131,072 UTF-8 bytes before creating the input file or starting Claude. The runner records the refused phase and size, and leaves affected notes eligible. The bound is an operational limit on data passed to a session. Tests cover the inclusive boundary, multibyte text, refusal in both phases and retry.

## Implementation boundaries for unattended runs

**Lock and spend.** The auto runner already holds the same store lock as manual integration. Extract a locked integration entry that returns its existing run record and retain locking in the manual CLI wrapper. Account actual spend and stop before the next step when spend is unknown, a step fails or the remaining budget reaches zero. An over-budget answer never reaches the mutation step.

**Retry.** Persist a small phase retry marker separately from the last successful count window. A failed integration or split stays eligible on the next automatic trigger even if no new records arrived. Retain the integration note digest/done rules and a visible failure until acknowledgement. Test resuming without rerunning work already committed.

**Split.** Preview a single unambiguous candidate in a private run directory using the current split proposal schema. A tool-free Claude editor proposes the two bodies from bounded copied input. A separate checker approves or abstains. Python revalidates the content, references, figures and snapshot through the existing split command before apply. Use the returned group to show the undo route. Refused, oversized and interrupted candidates remain visible. Never bypass transaction recovery.

**Activation and release.** Use fake subprocess fixtures for crash, retry, budget and exact store outcomes first, then the corresponding isolated Claude trials. Keep web contrast out of this release scope pending its separate decision. Release Memory as a minor version once enabled steps pass their own trials. Update installed marketplace copies in both hosts and verify the installed manifests and launcher.

## Remaining implementation plan

### Task 1: Bound spend before mutation

- [x] Extend the runner outcome to distinguish unknown spend from a reported zero. Test missing, non-finite, negative, exact and over-budget cost through the integration job. The current Claude result parser is the source of actual spend.
- [x] Refuse to apply integration rows from an unknown or over-budget answer. Stop unattended phases at their first failure. Keep existing manual and independent settle entry points.
- [x] Run the integration, headless and automatic curation suites.

### Task 2: Resume and reconcile automatic work

- [x] **2a · Journaled integration groups.** `mem synthesis integrate --group G --expect-notes FILE --recover`; committed groups cannot be reused (9aa2368, legacy-log fix ff55c07).
- [x] **2b · Locked integration entry with a durable intent.** `entry/integrate.py` exposes a run that assumes the caller holds the run lock; the manual `cmd_run` keeps acquiring it. Before each apply, the run reserves a group and writes an intent (group, synthesis, note digests); at start, and after a failed apply, it reconciles the intent with the curation log and a pending journal before asking for candidates. Check: fake-session tests for exit before apply, exit after commit before the done mark, a pending journal and a failed recovery.
- [x] **2c · Integration joins `mem-auto` with a retry marker.** `run_steps` runs integration after synthesis with the remaining budget; a failed or budget-skipped phase persists a retry marker that triggers the next run below the threshold and runs only the marked phases, without moving the count window; failures reach the session-start line. Check: fake-subprocess tests for retry, no rerun of paid phases, unknown spend, budget exhaustion and one real-process kill followed by a rerun.

### Task 3: Propose and verify a split

- [x] **3a · Unattended split runner.** `mem synthesis split --apply FILE --group G` accepts a reserved group. A runner takes one unambiguous stage-4 candidate, asks a tool-free editor session for the proposal, previews it, asks a separate checker session (the rehearsed brief) to approve the exact digest, writes the intent, applies with the reserved group and reports the undo route. Check: fake-session tests for a valid proposal, an editorial error, a stale snapshot, an ambiguous candidate, unknown spend and interruption.
- [x] **3b · Split joins `mem-auto`.** A phase after integration under the same budget, failure and retry rules. Check: fake-subprocess tests, then the synthetic and copied-store Claude trials below.
- [x] **3c · Paid trials, then enable.** Isolated Claude CLI runs (hooks and plugins off, disposable stores, owner cap USD 2 in total for stage 5 trials): one unattended `mem-auto` run on a store copy with a seeded split candidate and integration candidates, an interruption and resume, undo byte-exact, and budget exhaustion. Record costs and outcomes here; enable each step only when its trial passes.

### Task 4: Release and verify installed copies

- [x] Run engine, manifest, release and port checks. Review the actual diff before merge and tagging. Update the marketplaces in Claude and Codex, refresh installed roles and verify versions and the CLI entry points. Record any hook trust or live host checks that require manual action.

## Release qualification

- Native integration check probe, one isolated Claude Haiku run: 15/17 correct appends, 8/8 correct unit rows, zero wrong rows accepted, reported USD 0.007. No model hooks or live-store writes.
- Large unique part: the corrected fixture carried 116,587 bytes of part text and 117,402 bytes of JSON. The check returned both expected rows and rejected the duplicate and contradiction. Reported usage included 42,166 cache-creation and 63,223 cache-read input tokens, 6 other input tokens and 773 output tokens, across the session. Its predecessor used an inconsistent fixture and produced an unusable answer. Two calls total USD 0.02474602. The part used repetitive synthetic filler. This is one successful large-input observation.
- Held-out copy: four notes, placement answered none, no check or apply ran. Reported USD 0.00918127. A separate synthetic check with eight distinct targets accepted four expected rows and rejected four contradictions (USD 0.00423728).
- Split checker rehearsal: initial synthetic control exposed one false approval of a contradiction. The stronger brief checked contradictions across both proposed bodies and required every claim to be supported. On two reruns, it approved the valid split and abstained on all four adversarial controls, including the original false approval. The second run reused cached context. Rehearsal spend USD 0.01219850. The unattended split path still needs its own trial.

## Unattended trial, 2026-11-28

`plugins/memory/evals/auto/run_trial.py` runs the real `mem-auto run` path with the Claude CLI (Claude Code 2.1.332) on disposable seeded stores under `target/`, hooks off. The curator needs the installed plugin, so runs are retry-only: the status names the phase under test and the threshold is out of reach. The offline `--self-check` (fake `claude`) passes every scenario and runs in the test suite.

| Run | Scenario | Verdict | USD | Note |
|---|---|---|---:|---|
| 1 | integrate | pass | 0.0128 | 1 group, 0 wrong attachments, undo byte-exact |
| 1 | budget (0.002) | pass | 0.0036 | nothing applied, failure visible, `integrate` and `split` marked |
| 1 | split | fail | 0.0866 | the split seed's part held only specific text; the editor, adding nothing, left the parent without sources and the preview refused it (engine fix: a refused proposal is declined for its snapshot) |
| 1 | interrupt | not reached | 0.0141 | same seed |
| 2 | split; interrupt | abstained; not reached (the checker abstained there too) | 0.0972 | realistic seed (one generic sentence stays, five specific move); the proposal kept every sentence verbatim, but the editor's pointer sentence was an addition the checker rightly refused (fix: the editor writes none; code adds `See also`) |
| 3 | split | pass | 0.0800 | 1 group, moved notes point at the child, `mem check` no worse, undo byte-exact |
| 3 | interrupt | pass | 0.0130 | SIGKILL after the intent, rerun: no intent left, exactly one group |
| 4 | split | pass | 0.0129 | as run 3 (cached context) |

Spend in this session USD 0.32; with the earlier qualification runs, about USD 0.38 of the owner's USD 2 cap. Split was enabled (`SPLIT_ENABLED = True`) after runs 3 and 4. Synthetic seeds only; the first real-store splits run under the existing kill criteria (a lost reference or figure, or a note pointing at the wrong synthesis, turns it off).

Deferred lows: a synthesis session with a result but no reported cost counts as 0 (`synthesize/*` rows carry no `cost_known`); `declined.json` is never pruned.

Release and installs, 2026-11-28: PR #255 and release PR #256 merged, tags `memory-v0.22.0` and `tool-fold-v0.1.2` on the merge commit, `dev` fast-forwarded. Claude (`claude plugin update`) and Codex (`codex plugin marketplace upgrade mili-ssm`) caches hold memory 0.22.0 and both pass `mem-auto --self-check`; tool-fold 0.1.2 in Claude. No agent or `hooks/codex.json` change since 0.21.1, so no Codex role copy or hook re-trust was needed. Limit: no full curation run (curator phase included) was exercised in isolation; the first real automatic runs are the check.
