# Test practices: study, lesson, suite reorganization

Status: done · 2026-11-29 (tasks 1–5; reorganization merged to `dev` in #262, on `main` since release #269) · Date: 2026-11-28 · Owner request 2026-11-28

**Goal:** tests that are cheap to maintain, fast and informative to run, and that test only what earns its upkeep. The owner doubts the current suites follow good practice; figures in the [study](../../../studies/2026-11-28-test-practices.md).

**Owner asks:** study current best practices and standards; record a lesson (ideal against current practice) so later sessions avoid the same mistakes; then reorganize the suites: add what is missing, delete what is unnecessary, run only the tests touched code affects, good doubles, good TDD, unit tests, no duplication.

## Tasks

- [x] 1. Study: web research on practices (structure and what not to test; test doubles; fast, selective, informative runs; TDD and test bloat with coding agents). Check: cited findings in the study (3a); notes not written, the study is the record.
- [x] 2. Audit: current suites against the study (size, duration, duplication, doubles, structure, selection). Check: an audit report with measured figures (counts, durations) and file-level evidence.
- [x] 3. Durable rule, mirroring the file-organization change of 2026-11-26 (global lesson `m:organize-source-folders-by-feature-or-component-what`, the Cohesion row in the owner's `~/.claude/CLAUDE.md`, the `architecture-principles` smells reference, ADR 0034, a pilot package):
  - [x] 3a. Study write-up `docs/studies/2026-11-28-test-practices.md`: ideal against current practice, cited.
  - [x] 3b. Global lesson `mem remember --kind lesson --global` (no project data) and a project memory for this repository's gap. Check: `mem show`.
  - [x] 3c. Proposed Testing row for the owner's `~/.claude/CLAUDE.md` Principles table; owner approves the text before the edit.
  - [x] 3d. `qa-principles` skill: add what the study shows missing (agent-skills CHANGELOG line; skill body, so no eval suite; unmeasured: read one `qa-engineer` trace on its next run).
  - [x] 3e. ADR: this repository's test conventions (layout, doubles, tiers and markers, selective runs, what not to test).
- [x] 4. Reorganization plan (`writing-plans`), written 2026-11-28: [test reorganization](2026-11-28-test-reorganization.md), audit in [`docs/studies/2026-11-28-test-audit/`](../../../studies/2026-11-28-test-audit/), ADR 0041 and 0042; pre-mortem applied; confirmed by the owner and executed (tasks 1–23 on `feat/test-reorg`). one pilot package of the memory engine first, then rollout; pre-mortem; owner confirmation before deleting tests. Check: committed plan; deletions gated on per-file test counts before and after plus a name-by-name audit (memory `m:when-an-agent-deletes-legacy-code-under-a`).
- [x] 5. Execute the plan. Check: the plan's own checks; full suite green; timings measured before and after. Done 2026-11-29: tasks 1–23 of the reorganization plan on `feat/test-reorg`, merged to `dev` in #262 the same day.

## Decisions

- Priority (2026-11-28): tasks 1–4 now; seamless stage 3 sibling updates wait for their trigger (0 of 20 notes), so they do not block. Order of task 5 against refactor A4 is set in task 4, from the audit.
- 3c (owner, 2026-11-28): the Testing row speaks of what to test and how tests are managed, not folders or a fixed development pattern; added to `~/.claude/CLAUDE.md` and both `~/.codex/AGENTS*.md`.
- Records: study `docs/studies/2026-11-28-test-practices.md`, global lesson `m:agent-written-test-suites-usually-fall-short-on`, project state `m:as-of-2026-11-28-this-repository-s`, ADR 0040.
- 3f (owner, 2026-11-28): `implementer`, `fixer`, `skeptical-reviewer` and `architect` gained the test rules for their role (they do not load `qa-principles`). Pending before merging to `dev`: the workers' `offload-*` eval cases (`implementer-with-*`, `skeptical-reviewer-*`) per the eval protocol; kill criteria in ADR 0040.
- Lesson visibility: session-start lessons load only lessons captured from transcripts (`engine/memories/rules.py`, `eligible`), so the `mem remember` lesson stays searchable only; the Testing principle in `~/.claude/CLAUDE.md` carries the rule into every session.
