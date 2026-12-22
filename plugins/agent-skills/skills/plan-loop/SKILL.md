---
name: plan-loop
description: Runs a written implementation plan task by task inside Superpowers subagent-driven-development with this plugin's agents - implementer per task, skeptical-reviewer after each task commit, at most two review rounds, verdicts and rulings kept in the ledger, and narrow closing reviews in place of one whole-branch review. Use when about to execute a plan with `### Task N` headings in the current session, or when subagent-driven-development is loaded; load it before the first dispatch, because its lines replace parts of that skill (model choice, reviewer, round cap, final review).
---

# Plan loop

Run a committed plan sequentially by default with `agent-skills:implementer`, `agent-skills:skeptical-reviewer` and `agent-skills:operator`, so the main conversation decides and verifies while cheaper workers write and review.

## Before the first task

- The plan lives in a file; keep its `### Task N` headings in English, because the skill's `task-brief` script matches them.
- Tick each task in the file after its check passes and before the next task starts or, for parallel tasks, before the next integration, so a resumed session sees what is done.
- Before task 1, list each input the request named (files, sources, counts) next to the task that handles it; a missing one goes back to the plan. Dispatch `agent-skills:pre-mortem` with that list and the original request, and ask which input has no task, because a plan that drops an input passes reviews that only see the plan.

## Plan loop

Superpowers `subagent-driven-development` supplies the loop (the order and ledger); this plugin's agents fill both its subagent roles, and where the skill's text differs from these lines, the lines apply. Default to one task at a time. Parallel implementation is allowed only for independent tasks with disjoint paths and checks, each in a separate worktree. Verify that each worker can read its brief and shared decisions before dispatch, using absolute paths for external files. Review each task individually, then integrate sequentially, running its checks and updating the ledger before the next integration (ADR 0065).

- **Implementer**: `agent-skills:implementer`, dispatched with no model parameter: the agent file fixes its model, replacing the skill's rule to name a model at every dispatch. Its brief points to the task brief file, adds only what the offload policy's brief rule asks for, and says: follow the task's test-then-code steps, commit this task locally, and write the full report (commands run, failing and passing output) to the report path, a deliverable that may be long, while the reply stays short.
- **Its result**: `DONE` with a non-empty "Open questions / risks" line is done with concerns; a stop for missing input needs context; `BLOCKED` names what is ruled out: settle it or re-brief. A run cut at its turn limit has no report: resume it once to leave the work safe and report, then split what is left.
- **Task reviewer**: `agent-skills:skeptical-reviewer`, also with no model parameter, which replaces the skill's mid-tier floor for reviewers, after each task's commit. Its brief names the task's commit range and the task brief file, not their text, and asks what is missing, extra or misunderstood against it.
- **Verdicts are yours** (spec, quality, and rulings on refutations, ambiguity and scope): a confirmed missing, extra or misunderstood item fails the spec check. Send medium or high findings with their evidence straight to the fix worker; defer low ones (ask the reviewer for its `Left out` low lines when you keep a ledger); reject a finding only once verified wrong, recorded in the ledger as a ruling. Resolve findings that need a decision before further fixes.
- **Fixes**: a fresh `agent-skills:implementer` per round, briefed with the material findings, their evidence, the owned scope and the checks. It checks the cited evidence against the current code before editing, fixes the confirmed findings, cites current evidence for refuted or stale ones, and reports the check result. Rounds follow § Reviews and proof of done, replacing the skill's five-round cap; a finding still open after round 2 goes to the skill's breaker: park it with a ruling, or rule on the smallest change that unblocks the later tasks.
- **End**: after the last task, at most three narrow `agent-skills:skeptical-reviewer` reviews in parallel replace the skill's whole-branch reviewer, for what no task review could see: interfaces between tasks, docs against code, and the ledger's deferred and parked lines, which they receive.

## Reviews and proof of done

Review brief: what changed as paths, a staged diff or a commit range; the intent in one line; rules that are not in `CLAUDE.md` or `AGENTS.md`; what is already verified; the round number and the findings already rejected.

**Rounds**: round 1 reviews the change (in the plan loop, right after the task commit); round 2 reviews the fixes only when they reach beyond the findings (a file or behavior no finding named). There is no round 3, whatever the offload rules say about re-running: confirm the last fixes from their report, the checks run with their output cut and your own reading.

An `agent-skills:operator` PASS is evidence when its report names the command and the result; read its `Not run:` line. Before a commit you make yourself, a push or a pull request, rerun yourself the single command that proves the acceptance criterion (the task's named test, or the build) and keep only its summary line.
