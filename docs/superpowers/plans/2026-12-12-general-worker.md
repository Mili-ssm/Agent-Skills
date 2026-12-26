# General worker pilot

Status: in progress · Decision: [ADR 0063](../../adr/0063-general-worker.md)

Goal: keep intermediate tool output outside the coordinator on bounded tasks without a specialist. Preserve the existing inline thresholds, specialists and built-in Codex worker. Use Sonnet medium and existing equivalents. Stage 4 uses a reversible local pilot. The owner authorized publication on 2026-12-13 (Agent-Skills 1.15.0 and Memory 0.34.0). The Codex hook stays opt-in. No new telemetry or automatic model changes.

Owner decisions, 2026-12-12: the name stays `general-worker`; no agent is retired into `general-worker`; stage 2 below tried to merge `check-runner` and `summarizer` and was reverted.

## Tasks

- [x] Define a bounded handoff and worker with trusted, explicitly requested skill access on every host. Check Claude and generated permissions, paths and models.
- [x] Route only unmatched tool-heavy tasks, including manual offload. Check the catalog, negative graders, generated files and specialist precedence.
- [x] Apply the two `prompt-engineer` findings (assigned skill against untrusted content; account check only when an account is involved) and the rules from recorded failures. Check: `python3 scripts/validate.py`.
- [x] Write ADR 0063 with the decision, kill criteria and the 50-dispatch review.
- [x] Measure with Claude (Sonnet main): `offload-general-worker-chain` at 6 runs, `offload-general-worker-boundary` and `neg-*` at 2. Record the table in ADR 0063 `## Measurement 2026-12-12`. Raw results: `~/.cache/agent-skills-evals/2026-12-12-general-worker/`.
- [x] Review the diff (`skeptical-reviewer`, one round, fixes confined to its findings), run the project checks and commit.
- [x] Merged in #369 and released in #370 (agent-skills 1.14.0).

## Stage 2: merging check-runner and summarizer (measured, reverted)

The owner asked for one read-only Haiku worker in place of `check-runner` and `summarizer`. It was built, reviewed and measured on 2026-12-13, then reverted (owner, 2026-12-13): with the pasted offload table no single name matched the two separate agents on both rows. Decision and numbers: [ADR 0064](../../adr/0064-offload-workers-keep-task-names.md). The merged prompt and its eval probe stay on the local branch `experiment/check-reader-merge`.

- [x] Build, review and measure the merge.
- [x] Revert it; record the finding in ADR 0064.

## After the merge

- [x] Refresh the owner's pasted routing table (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md` from its template) after the release.
- [ ] After about 50 real dispatches, run the review in ADR 0063 § Revisit if and decide what to unify.

Keep an untrusted tool response outside the authority boundary. Stop the pilot on unauthorized actions, repeat submissions or a material specialist regression. Follow ADR 0063 Review 2026-12-13 for rollback.

## Stage 3 — cross-host parity, 2026-12-13

- [x] Align handoff, skill resolution, capability limits and reporting. Check generated roles and host contract tests.
- [x] Strengthen trace grading and exercise specialist routing with the fallback present. Run Claude-only cases and compare failures to the release.
- [x] Document results, rollback and the real-use gate. Check the diff, validators and independent reviews.

## Stage 4 — executor-owned skills and session cost, 2026-12-13

- [x] Share assigned knowledge rules with implementer. Check generated contracts and Claude child attribution, including blocked reads.
- [x] Choose the executor before loading skills. Reassess growing work, preserve specialist priority and hand off evidence, checks and waits. Verify routing and specialist probes.
- [x] Measure existing startup and coordinator costs without recording content. Document Claude results and the matched Codex pilot gate. Verify host instructions and full checks.

## Stage 5 — report completeness and tool output, 2026-12-13

- [x] Adapt reports to the decision and filter intermediate reads. Verified 14 unchanged numeric caps plus Explore, role exceptions and generated copies. Reviewed the diff and ran the affected suites (470 + 100 passed). Prompt behavior remains unmeasured. Claude’s separate retry instruction is unchanged.
- [x] Probe Codex SubagentStop in isolation. Codex CLI 0.177.3 with a temporary plugin and scripted loopback Responses server: block the first child stop with a revision reason, allow the second. Both the wait result and parent notification contained only the revised answer. The first answer and reason appeared in the child continuation. This checks delivery for one scripted child, not model compliance, concurrent retries or the editor.
- [x] Probe Antigravity CLI Stop and PostToolUse in isolation. [Nine synthetic cases](#antigravity-synthetic-results) passed on 2026-12-13. Google documents equal IDs for the root and a shared root ID for descendants. Native 1.5.22 dispatch, child identity and delivery order remain unverified.
- [ ] Compare completeness, follow-ups, total usage and latency at the existing real-use gate before tuning. Keep limits and models unchanged. Stage 6 supersedes the earlier local installation hold. Exclude Claude runs at the owner's request.

### Antigravity synthetic results

The initial temporary harness checked JSON responses (exit 0). Run `python3 scripts/probe_antigravity_hooks.py` for reconstructed offline cases and additional guards. The fixture and threshold are synthetic. For field definitions see [Google's hook reference](https://antigravity.google/docs/hooks/).

| Event | Input varied from the successful case | Observed |
|---|---|---|
| Stop | Idle child, first stop | Continue |
| Stop | Active continuation | No retry |
| Stop | Root conversation | No retry |
| Stop | Unknown context | No retry |
| Stop | Failure | No retry |
| PostToolUse | Designated large fixture | Replace result |
| PostToolUse | Failure | Unchanged |
| PostToolUse | Different path | Unchanged |
| PostToolUse | Small result | Unchanged |

## Stage 6 — offline checks and local rollout, 2026-12-13

- [x] Prepare [offline pilot aggregation](../../studies/scripts/codex_pilot.py). Synthetic checks cover explicit file selection, cumulative totals, mixed models and separate counts for spawn attempts and child sessions. Real samples remain deferred.

- [x] Add an opt-in Codex report hook outside the default port. Check bounds, role identity, exemptions, failure paths and single retry.
- [x] Keep a reproducible native Codex loopback probe and an Antigravity contract check. No real model calls or inference from usage samples.
- [x] Reconcile [interaction follow-ups](2026-12-09-interaction-review-followups.md) and research routing. Regenerate and validate policies, preserve the owner's permission boundaries.
- [x] Refresh the Codex Agent-Skills cache, roles and assembled instructions. `python3 scripts/check_codex_install.py` passed. The [optional hook](../../../README.md#optional-codex-report-cap) passed the isolated CLI probe and 36 direct installed-command checks.
- [x] Verify local trust. Codex `hooks/list` changed from untrusted to enabled and trusted for the user SubagentStop entry on 2026-12-13. Live delivery remains part of the deferred stage 5 check.
