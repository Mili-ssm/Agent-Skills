# 0065 Independent plan tasks may run in parallel

Status: accepted · Date: 2026-12-13 · Amends [0019](0019-superpowers-supplies-the-plan-loop-and-this-plugin-the-agents.md)

## Context

ADR 0019 makes plan implementation sequential to preserve order, review and the ledger. Independent tasks can otherwise wait for each other. Whether parallel implementation improves delivery time or quality is unmeasured; separate worktrees and integration checks have a cost.

## Decision

The owner approved this exception on 2026-12-13. Keep sequential execution as the default. Parallel implementation is permitted only for independent tasks with disjoint paths and checks, each in a separate worktree. Review each task individually. Integrate tasks sequentially, running each task's checks and updating the ledger before the next integration. Keep the existing task lifecycle, verdicts and closing reviews.

## Alternatives

| Option | Rejected because |
|---|---|
| Always sequential | Independent tasks cannot make progress concurrently |
| Parallel in one worktree or with shared paths or checks | Concurrent edits and checks can obscure ownership and evidence |

## Consequences

Worktree setup and sequential integration add coordination; task reviews and checks remain attributable. The policy change is unmeasured. The cheapest check is a controlled plan run with independent tasks, inspecting dispatch, worktrees, individual reviews, integration checks and ledger order; no model run was performed for this decision.

## Revisit if

A plan trace shows collisions, missing reviews or stale ledger state, or measured coordination costs exceed the time saved. Roll back to sequential implementation by removing the parallel exception from routing and the plan-loop skill.
