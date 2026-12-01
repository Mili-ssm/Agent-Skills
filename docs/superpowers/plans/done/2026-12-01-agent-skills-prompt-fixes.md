# Agent-skills prompt fixes (2026-12-01)

Status: done (2026-12-01), merged in #279, released in agent-skills 1.7.0 · Branch: `fix/agent-skills-prompt-fixes` · Base: `dev`

Source: backlog § Plugin `agent-skills` (B1b, B2, P2) and the low rows B6–B12 and P8 of the [project review](../../../studies/2026-11-24-project-review.md). Owner, 2026-12-01: fix B2, P2, B1b and the low prompt findings in one batch; `ruff.toml` `fix = true` stays out. The ~25 low findings of the 2026-11-26 prompt review were listed only in that session's report and are not recoverable; the low rows of the 2026-11-24 review stand in for them.

## Tasks

- [x] 1 B2 (bd3a593c; traced 2026-12-01 with `claude -p --plugin-dir` on the worktree: audit with "Fix the stale ones" wrote nothing, apply edited only README.md): `doc-curator` enters `apply` only on `Mode: apply`, not on "update" or "fix" in a goal. Body change, unmeasured. Check: one trace, audit mode with "which sections need a fix?" changes no file.
- [x] 2 P2 (67643d0c; kept: 2/6 against 1/6 on `main`, `neg-*` 10/10 silent; ADR 0018 Measurement 2026-12-01): `pre-mortem` description no longer opens with another agent's name. Own commit. Check: Eval protocol (`trigger/pre-mortem`, every `neg-*`).
- [x] 3 B1b (reverted: `-with-policy` 3/6 against 5/6 on `main`; ADR 0017 Measurement 2026-12-01; stays open in the backlog): `skeptical-reviewer` description and README row name the process review. Own commit. Check: Eval protocol (`offload/skeptical-reviewer*`, every `neg-*`), result recorded in an ADR review section.
- [x] 4 Low findings still open after triage (B6–B12, P8): one-line body edits only, no description. Check: `validate.py`. Done: B6 (data rule in `doc-curator`, `qa-engineer`, `performance-analyst`, `skeptical-reviewer`) and B7 (read-only Bash rule scoped to the read-only modes of the three editing agents; the shared fragment says Edit is blocked, which is false for them). Triage 2026-12-01: B9, B10, B12 already fixed (B9 citations are public links); P8a and P8c not worth an edit (one example block each; `commands/offload.md` adds brief fields, not a copy); P8b (`Explore` says "Use proactively") is a description change, left out; B8 (re-date model facts) needs `web-research`, left out.
- [x] 5 Changelog, backlog, `port.py`, `validate.py`, `claude plugin validate .`, review (round 1: 6 medium, 3 low; 4 accepted and fixed in bf4bf1a3, 1 rejected: a body line cannot move a dispatch decision, which the main model takes from the description; 1 already recorded as noise in ADR 0017).
