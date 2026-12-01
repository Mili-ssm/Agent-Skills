# Agent-skills prompt fixes (2026-12-01)

Status: in progress · Branch: `fix/agent-skills-prompt-fixes` · Base: `dev`

Source: backlog § Plugin `agent-skills` (B1b, B2, P2) and the low rows B6–B12 and P8 of the [project review](../../studies/2026-11-24-project-review.md). Owner, 2026-12-01: fix B2, P2, B1b and the low prompt findings in one batch; `ruff.toml` `fix = true` stays out. The ~25 low findings of the 2026-11-26 prompt review were listed only in that session's report and are not recoverable; the low rows of the 2026-11-24 review stand in for them.

## Tasks

- [ ] 1 B2 (edit committed bd3a593c; trace pending): `doc-curator` enters `apply` only on `Mode: apply`, not on "update" or "fix" in a goal. Body change, unmeasured. Check: one trace, audit mode with "which sections need a fix?" changes no file.
- [ ] 2 P2 (committed 67643d0c; at 2 runs `pre-mortem` 1/2, `neg-*` 10/10 silent; 6-run rerun on both sides pending): `pre-mortem` description no longer opens with another agent's name. Own commit. Check: Eval protocol (`trigger/pre-mortem`, every `neg-*`).
- [ ] 3 B1b (committed; offload cases pending): `skeptical-reviewer` description and README row name the process review. Own commit. Check: Eval protocol (`offload/skeptical-reviewer*`, every `neg-*`), result recorded in an ADR review section.
- [x] 4 Low findings still open after triage (B6–B12, P8): one-line body edits only, no description. Check: `validate.py`. Done: B6 (data rule in `doc-curator`, `qa-engineer`, `performance-analyst`, `skeptical-reviewer`) and B7 (read-only Bash rule scoped to the read-only modes of the three editing agents; the shared fragment says Edit is blocked, which is false for them). Triage 2026-12-01: B9, B10, B12 already fixed (B9 citations are public links); P8a and P8c not worth an edit (one example block each; `commands/offload.md` adds brief fields, not a copy); P8b (`Explore` says "Use proactively") is a description change, left out.
- [ ] 5 Changelog, backlog, `port.py`, `validate.py`, `claude plugin validate .`, review.
