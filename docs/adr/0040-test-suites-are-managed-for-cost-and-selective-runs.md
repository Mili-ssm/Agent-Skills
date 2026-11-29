# 0040 Test suites are managed for cost and selective runs

Status: accepted · Date: 2026-11-28 · Amended by 0041

## Context

- The owner asked on 2026-11-28 that tests be designed, organized and run per current practice, mirroring the file-organization change (ADR 0034): avoid unnecessary tests, never forget doubles, run only the tests an edit affects.
- [Study 2026-11-28](../studies/2026-11-28-test-practices.md): the suites are correct and green, but managed below practice: no pytest configuration, no tiers or selective runs, a full engine run of 73 s on every check, tests sharing the user's uv cache, private names patched, some suites outside `pre-push`; duplication is low.
- The owner's `~/.claude/CLAUDE.md` and Codex `AGENTS.md` gained a **Testing** principle the same day; the `qa-principles` skill gained `references/suite-management.md`; at the owner's request `implementer`, `fixer`, `skeptical-reviewer` and `architect`, which do not load that skill, gained the rules that apply to their role (unmeasured prompt changes, see Revisit if).

## Decision

Every Python suite in this repository follows these conventions; existing suites converge through the [plan](../superpowers/plans/2026-11-28-test-practices.md), pilot first:

| Area | Convention |
|---|---|
| What to test | Behavior and contracts through the public entry (function or CLI); no tests of trivial code, stdlib or private names; each behavior in one place, variants by `parametrize`; exact message text only where the text is the contract |
| Isolation | Fast tests touch no network, real process, model, real clock or user cache; caches point at a per-session temp dir; doubles replace functions with `autospec=True` or come through a seam; boundary fakes (`fake-claude`, `codex_fake.py`) stay |
| Tiers | Marker `slow` for tests that spawn an interpreter or take ≥1 s; each command keeps one real end-to-end path |
| Configuration | One pytest configuration per suite with `strict = true`, `testpaths`, `-ra`, registered markers |
| Runs | Edit loop: affected tests, fast tier (path map from source package to test folder; `pytest-testmon` only if the pilot shows it sees subprocess code under xdist); `pre-push`: every suite, mods by changed path |
| Layout | Test folders mirror source packages; shared helpers in a support module, never imported from another test file |
| Pruning | Merge or delete only with per-file counts before and after and a name-by-name audit; mutation runs on high-risk modules decide doubtful deletions |

## Alternatives

- **Keep the suites, add only configuration**: cheapest, but leaves the 73 s full run on every edit and the uv-cache flakes.
- **Adopt `pytest-testmon` everywhere now**: its subprocess and xdist behavior is unverified (study), and 20 engine test files launch the code as a subprocess, so it could miss affected tests.
- **Rewrite the suites**: high risk of deleting coverage (memory `m:when-an-agent-deletes-legacy-code-under-a`).

## Consequences

- An edit's check drops from the full suite to its package's fast tier; the full suite still gates every push.
- Moving tests touches many files once; cross-imports between test files must go first.
- Conventions apply to new tests at once; old tests converge package by package.

## Revisit if

- The pilot's fast tier for one package does not run in under 10 s, or misses a regression the full suite catches.
- `pytest-testmon` proves reliable with subprocess coverage and xdist: then it replaces the path map.
- Kill criteria for the agent prompt changes (offload cases measured below): an `offload-*` case of `implementer`, `fixer` or `skeptical-reviewer` drops 2 or more of 6 against its record; or a trace shows `implementer` skipping the brief's final checks because it ran only the touched area; or `skeptical-reviewer` reports test findings on a change that touched no tests; or an `architect` assessment ranks a test-suite finding above a structural one the owner rates more important. Revert that agent's lines.

## Measurement 2026-11-28

Eval protocol for the agent body changes: Sonnet main model, `--scaffold --allow-tools Bash Edit Write`, `claude plugin eval` 2.1.332, branch `feat/test-practices` against `main` at `bfe81053` (only the four agent files differ). Records: ADR 0039 Measurement 2026-11-27. Spend: 4.26 USD.

| Case | Branch, 2 runs | Branch, 6 runs | `main`, 6 runs | Record |
|---|---|---|---|---|
| `offload-implementer-with-policy` | 0/2 | — | — | 0/2 (floor: the main never delegates the task) |
| `offload-implementer-with-hook` | 0/2 | — | — | 0/2 (floor) |
| `offload-skeptical-reviewer-quality` | 2/2 | — | — | 2/2 |
| `offload-skeptical-reviewer-with-policy` | 0/2 | 4/6 | 1/6 | 2/2 |
| `offload-skeptical-reviewer-with-hook` | 0/2 | 5/6 | 5/6 | 2/2 |

- No case drops 2 or more of 6 against `main`, so the changes stay. Every failure is the `delegated` grader: the main wrote the module and answered without dispatching the reviewer; the reviewer's body is not in the main's context, so the changed lines cannot cause it.
- `main` at 1/6 on `-with-policy` shows the 2/2 record was optimistic at two runs: a pre-existing weakness of the review rule, not of this change.

## Review 2026-11-29

Tasks 1–22 of the [reorganization plan](../superpowers/plans/2026-11-28-test-reorganization.md) landed on `feat/test-reorg`; Task 23 (pruning) awaits the owner. Figures: engine suite, `-n auto`, loaded machine (load 2–5).

| Measure | Before (study, 2026-11-28) | After (2026-11-29) |
|---|---|---|
| Full suite | 3,692 collected, 73 s idle | 3,488 collected (3,482 passed, 6 skipped), 47–51 s (46.6–50.8 s measured) |
| Fast tier (`-m "not slow"`) | none | 3,009 collected (3,004 passed, 5 skipped), 11.7–12.4 s; passes with `UV_OFFLINE=1` |
| `slow` tests | not marked | 479 |
| uv cache | the user's real cache, shared | one temp dir per pytest session, removed at its end |
| Push gate | scripts suite only | every suite, the full engine suite included (`scripts/hooks/pre-push`) |

- **Collected count**: 204 fewer tests: 228 ids of `test_mem_moved.py` left with the names it tested (ADR 0042), and later tasks added about 24; no other test was removed (pruning is Task 23).
- **Per-session uv cache**: cold-cache full runs 47.8 and 47.2 s against 50.8 and 46.6 s with the real cache, so the cost is below measurement noise (the decision rule allowed 20 s). Two full runs at once from two worktrees both passed (75–79 s under load). The first measurement failed 37 "fast" tests offline because they launched `bin/mem`; they now run the entry in process, so the fast tier needs no uv.
- **Ruling on `slow` (controller, Task 15; pending owner confirmation; the one home of this reading)**: the Decision says `slow` marks tests that "spawn an interpreter". Read literally, every test with a fake model process would be `slow` (about 40 corroborate tests alone). The suites apply this reading instead: `slow` = spawns the engine, or a plugin shell hook that reaches the engine, or takes 1 s or more; a boundary fake process alone (`fake-claude`, the codex fake), or a shell hook that exits before reaching the engine, is not slow. The `pytest.ini` marker text stays as is until the owner confirms. Cost if the owner rejects it: those tests get a mark and the fast tier shrinks.
- **Codex fake**: `codex_fake.py` now lives at `tests/support/fakes/codex.py`, beside the shared claude fake (ADR 0041).
