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
