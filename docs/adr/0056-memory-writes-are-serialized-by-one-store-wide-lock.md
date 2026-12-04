# 0056 Memory writes are serialized by one store-wide lock

Status: accepted · Date: 2026-12-04

## Context

- Measured 2026-12-04: 20 parallel `mem confirm --source sess-N --outcome worked` on one memory left `observed: 16`.
- `add_sighting` and `observe` compute `observed + 1` from a record loaded before the write rereads the file, so a lock inside the write alone leaves the race.
- The session-end hook starts two writers together, and the two-way sync (0050) rewrites memory files.
- Source: [memory review fixes](../superpowers/plans/done/2026-12-04-memory-review-fixes.md) task 1 and amendment A1.

## Decision

| Point | Rule |
|---|---|
| Lock | One `flock` in the state folder, outside the synced store (`core/write_lock.py`), spanning load, apply and write |
| Order | Innermost lock. Only nestings: commit lock then write lock; settle lock then write lock |
| Inside | Nothing that can wait. Local git plumbing of milliseconds and the detached settle start are allowed |
| Wait | 2 s, then exit 6 ("busy"), nothing written |
| Children | The engine's own `mem` child calls retry on 6 |

Evidence (`memory-cli`, `feat/review-2026-12-04`: afb1456, e64fb58, 242b3b7): a deterministic race test (barrier between load and write) fails without the lock; two review rounds.

## Alternatives

| Option | Rejected because |
|---|---|
| A lock per memory file | More locks, ordering questions, no measured need |
| A lock inside `update` | Does not fix the race: the value is computed before |
| Optimistic rewrite and compare | Not weighed further: the lock is simpler and closes the race |

## Consequences

- Exit code 6 is new for callers; 3, 4 and 5 keep their meaning (`corroborate/run.py` reads them). Documented in the engine README, Commands.
- A store on a filesystem without `flock` support is not covered.

## Revisit if

- Exit 6 shows up in the hook or capture logs in normal use: shorten what runs inside, or lengthen the wait.
- A store on a filesystem without `flock` support is needed.
