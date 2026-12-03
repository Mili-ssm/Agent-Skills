# Memory expiry: renewal, configurable lifetimes, softer end

Status: not started (draft, 2026-12-03) · Owner approved the direction on 2026-12-03 · Engine work in the `memory-cli` repository

**Re-review before executing (owner, 2026-12-03):** this plan is an outline. Before its first task, read it against the code again, expand each stage into `### Task N` steps with `writing-plans`, run `pre-mortem`, and add what the open questions and § To explore have settled by then.

**Goal:** a memory's end date follows evidence and the owner's own settings: seeing or confirming a memory renews it, every lifetime is configurable, and an expired memory leaves without a manual decision per record.

## How expiry works today (read 2026-12-03, memory-cli 0.5.0)

| Fact | Where |
|---|---|
| Default lifetime only for `finding` (90 days) and `state` (30 days); `decision`, `constraint`, `pitfall`, `lesson` get no end date | `memories/write.py` `_DEFAULT_DAYS`, `_standing_fields` |
| An unconfirmed transcript memory ends 30 days after its last sighting; established, it loses the date; a sighting within 60 days after the date revives it | `memories/model.py` `UNCONFIRMED_DAYS`, `sightings.standing_changes`, `LAPSED_DAYS` (`corroborate/decide.py`, and again in `entry/capture.py`: E1 must reach both) |
| `--until` on `remember`, `observe` and `confirm` sets the date by hand | `mem.py`, `commands/memory.py` |
| Past the date a memory is not live: left out of search and of the session start; `mem search --dead` shows it | `memories/model.py` `is_live`, `memories/rules.py` `eligible` |
| Nothing deletes or archives it: it waits in `mem curate` for `forget` or `confirm --until` | `commands/curate.py` |
| `observe` raises `observed` and `last_observed` and leaves `valid_until` alone | `memories/write.py` `observe` |
| Among memories that match a search, more sightings (`observed`) sort first, then `created`; age lowers no rank and nothing is down-ranked as its end date nears; session-start order uses `last_observed` only to break ties | `memories/matching.py` `match_memories`, `memories/rules.py` `_rank` |
| No use is recorded (a search hit, a load, a citation) | not found in code |
| Real store: 497 memory files, 233 with `valid_until`, 60 past it; lessons and pitfalls are 418 of 497 | counted 2026-12-03 |

## Defects this plan answers

1. A finding seen again on day 80 still ends on day 90.
2. The end is a cliff: live one day, invisible the next, with no line saying a match was hidden.
3. The lifetimes are constants in code: the owner cannot tune them (owner request, 2026-12-03).
4. Every expired memory needs a decision by hand, against the goal of least friction.
5. 84% of the records never get a date; only the 90-day "not confirmed" list covers them.
6. Nothing ties a memory to the evidence it cites: a date stands in for "the code changed".

## Proposed decisions (proposed, not ruled)

| # | Proposal | Reason | Alternative |
|---|---|---|---|
| E1 | Lifetimes are configuration: a `lifetimes` table per kind in the store's `mem-store.yaml` (it travels with the store, so both machines agree), overridden by a user config file; the constants stay as defaults. Keys: one per kind, plus `unconfirmed` and `lapsed`; `none` means no end date | Owner request; the store file syncs | User config only: simpler, but two machines can disagree and the merge rule for `valid_until` then has no single truth |
| E2 | A manual date stays possible everywhere (`--until <date>`), and gains a relative form (`--for 45d`, `--for none`); a manual date is marked (`valid_until_by: owner`) so no automatic renewal overwrites it | Owner request; today a later `confirm --until` is the only marker | No marker: an automatic renewal may shorten a date the owner set |
| E3 | `observe`, a new sighting and `confirm` renew: `valid_until = max(current, today + lifetime of the kind)` unless E2 marks it | Defect 1; Copilot resets its 90 days on a vote (field research 2026-11-17, claimed practice) | Renew on retrieval too: needs the use record of E6 and risks keeping wrong memories alive because they match often |
| E4 | Search prints one line when live results hide expired matches (`2 expired matches: add --dead`) | Defect 2, cheap | Down-rank before the date: the design spec leaves it "to be measured before it is adopted" |
| E5 | Amends ADR 0023 (retiring a memory is a curation decision there). Expired and never renewed for a grace period (default 60 days, configurable): status `forgotten` automatically, listed in the curate log, undone with `mem restore` | Defect 4; reversible | Keep the manual queue and only batch it (`mem curate apply --safe` retires them) |
| E6 | Record use: session start loads and search hits append to a per-machine log outside the store; curation reads it ("never loaded in 90 days") | Defects 5 and 6 need a signal other than dates; the store must not get a write per search | Counters in the record: a write and a merge conflict source per read |

## Stages (outcomes; each becomes tasks at re-review)

- [ ] 1. Configurable lifetimes (E1) and relative or absent manual dates (E2). Check: with `lifetimes: {finding: 30}` in a test store a new finding ends in 30 days; `--for none` writes no date; the defaults are unchanged without config.
- [ ] 2. Renewal on observe, sighting and confirm (E3), respecting the owner mark. Check: a finding observed on day 80 ends on day 170; one with `valid_until_by: owner` keeps its date.
- [ ] 3. Hidden-match line in search (E4). Check: a query whose only match is expired prints the line and exits as "no matches" does today.
- [ ] 4. Automatic retirement after the grace period (E5), in the curation pass that already runs. Check: an expired memory past the grace becomes `forgotten`, appears in the curation log, and `mem restore` brings it back.
- [ ] 5. Use log and its curation list (E6). Check: decided at re-review, after § To explore item 1.
- [ ] 6. Docs: `plugins/memory/docs/store-and-records.md`, `curation-and-settling.md`, an ADR for E1–E5, changelogs.

## Open questions for the owner

1. E1: should the lifetimes live in the store (synced) with a user override, or only per user?
2. E5: is automatic `forgotten` after a grace period acceptable, or should retirement stay a decision (batched)?
3. Should lessons and pitfalls get a default lifetime at all (defect 5)? The field-research spec suggested expiry only for findings and states; nothing was decided.

## To explore before or while executing

1. Evidence for use-based decay: the store's notes hold power laws of need by recency and frequency (`knowledge/biology/need-by-recency-and-frequency-of-use-follows-power-laws-in-three-text-streams.md`) and no test of it as a ranking signal. A paired measurement on this store would come first.
2. Evidence anchors (defect 6): a memory that cites a path or symbol could be flagged when `git log` shows that path changed after `last_observed`. Cost and false-positive rate unknown.
3. Validity intervals and supersede pointers with an "as of" query (Graphiti, claimed by its authors; not read in notes).
4. Selective forgetting was the weakest of four competencies in MemoryAgentBench (at most 28% on multi-hop; `knowledge/computing/selective-forgetting-was-the-lowest-scoring-memory-competency-in-one-benchmark.md`): whether contradiction-driven invalidation (settle) should set `valid_until` instead of a status.
5. Interaction with the sync plan: the merge rule for `valid_until` ([two-way sync plan](done/2026-12-03-memory-store-two-way-sync.md) Task 3) must agree with E2 and E3.
6. `mem stats` reports 317 live against 485 files with `status: active`: explain the difference before trusting any expiry count.

## Related candidates, not in this plan

Ranked on 2026-12-03 from the store's notes (evidence mostly claimed by each system's authors): distinct-session counts in ranking; usefulness log (a lesson loaded and the mistake still happened); paired memory against no-memory evaluation ([effect measurement plan](2026-11-26-memory-effect-measurement.md)); hybrid lexical and meaning search (backlog: "matching by meaning"); secret rejection at write time.
