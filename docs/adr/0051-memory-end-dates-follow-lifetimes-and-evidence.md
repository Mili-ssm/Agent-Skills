# 0051 A memory's end date follows configurable lifetimes and evidence, and later stages are computed

Status: accepted · Date: 2026-12-03 · Amends 0023

## Context

Owner rulings, 2026-12-03: lifetimes live in the store's `mem-store.yaml` with an optional per-machine override, and a project may carry its own for its memories only; a setting decides only the date written, never recalculating a stored one; forgetting and deleting are different acts and no automatic path deletes; a "cold" stage between live and forgotten is wanted; factory defaults stay (`finding` 90, `state` 30).

Found in the code before the change (memory-cli 0.6.0, plan `docs/superpowers/plans/done/2026-12-03-memory-expiry.md`):

- The two defaults and the transcript windows (30, 60 days) were constants; `observe` left `valid_until` alone, so a finding seen on day 80 still ended on day 90.
- No field told a hand-set date from a default one, so no rule could respect it.
- A past date left a memory in the `mem curate` queue as "expired": one decision per record, counted toward "Curation due" (ADR 0023).
- `mem-store.yaml` was never parsed; the merge driver kept the later date.

Research (2026-12-03): the systems read (Letta, Zep, Generative Agents, MemoryBank, Copilot) store dates or timestamps and compute the rest. No measured comparison of tiers against one date was found. One preprint, unreplicated, measured that dropping a needed fact costs more than keeping a stale one.

Pre-mortem (2026-12-03): a written automatic `forgotten` status conflicts between synced machines (the `forgotten` date and body heading differ by day, and the sync stops at `diverged`), is forgotten again after `mem restore`, and cannot be restored from another machine or after 30 days, because `.curation-log` is per machine and trimmed.

## Decision

A memory's end date is written from configurable lifetimes (project, user, store, built-in, per key), is renewed by `observe`, a new sighting and `confirm`, and is protected when set by hand (`valid_until_set: manual`, kept on write and on merge). The stages after the date, cold and forgotten, are computed when read from the date and `forget_after`, and are never written. Deleting is never automatic. An expired memory is no longer a curation item: `mem curate` prints one summary line, and the curator may still `mem forget` one it judges wrong. This amends ADR 0023 only in that an expired memory needs no decision.

## Alternatives

| Option | Rejected because |
|---|---|
| Written automatic `forgotten` status | The pre-mortem failures above: sync conflict, re-forgetting after restore, no recovery after the log trim |
| Stored stage values | Every settings change or day passing would write files and conflict across machines; a computed stage moves at once with the settings |
| A continuous decay score in ranking | No measured support found; needs a paired measurement on this store first |
| Lifetimes per user only | A synced store and a project's own memories could not carry their own values (R1, R2) |
| A batch retirement in the curation queue | Still a decision per record, only grouped; it writes the same status the pre-mortem rejected |

## Consequences

- Needs the next memory-cli minor release; every machine that syncs the store must upgrade, because an older engine writes dates without the mark.
- Dates set by hand before this change carry no mark, so a renewal may extend them.
- A cold memory is found by search but never loaded unasked; a forgotten one is hidden and counted in one line.
- Unmeasured assumption: 60 days of cold (`forget_after`) is a reasonable default; it is a setting for that reason.

## Revisit if

- A cold memory is acted on as if current.
- A valid memory is found forgotten by date more than once a month.
- A merge conflict appears on `valid_until_set`.
- A paired measurement supports a decay score or a heat ranking.
