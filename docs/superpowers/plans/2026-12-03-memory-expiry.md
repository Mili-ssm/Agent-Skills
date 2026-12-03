# Memory expiry: configurable lifetimes, renewal, stages

Status: in progress (re-reviewed 2026-12-03 against memory-cli 0.6.0; owner rulings, research and pre-mortem of 2026-12-03 below) · Engine work in the `memory-cli` repository (`packages/memory-cli`, its own git repository)

> **For agentic workers:** REQUIRED SUB-SKILL: `agent-skills:plan-loop` over superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a memory's end date follows evidence and the owner's own settings: every lifetime is configurable, seeing or confirming a memory renews it, a date set by hand is kept, and an expired memory passes through stages (cold, then forgotten) without a decision per record and without a write, while nothing is ever deleted automatically.

**Architecture:** one pure module (`memories/lifetimes.py`) holds the built-in day counts and merges three settings files into a `Lifetimes` value; the command layer loads it once and passes it down, and every function that takes it defaults to the built-in values, so untouched callers behave as today. Dates are computed only when a date is written; the stage of a memory (live, cold, forgotten) is computed when it is read, from its stored date and the settings, and never stored.

**Tech stack:** Python 3.12+, PyYAML (already a dependency), pytest. No new dependency.

**Spec:** this file, § Design. Owner rulings are marked "(owner)".

## Design

### Owner rulings (2026-12-03)

| # | Ruling |
|---|---|
| R1 | Lifetimes live in the store's `mem-store.yaml` (synced), with an optional per-machine user file that overrides it |
| R2 | A project may carry its own lifetimes in its `.memory/` folder. They apply to that project's memories only: a global memory always uses the store and user settings, whatever project it was written from |
| R3 | A setting only decides the date written when a date is set. Changing a setting never recalculates a stored date; a stored date holds until something updates it (a renewal or a manual date), and that update uses the manual value or the settings in force where it happens |
| R4 | Forgetting and deleting are different acts. Forgetting (`status: forgotten`, restorable) may be automatic. Deleting is only ever the owner's act or an explicit curation decision (a forgotten memory judged useless or harmful): no automatic path deletes |
| R6 | Stages between live and forgotten are wanted (a "cold" stage in which a memory is no longer prioritized until it is used or updated again); their design is left to the plan, balancing simplicity against power |
| R5 | Factory defaults stay as today: only `finding` (90) and `state` (30) get a date. Any kind can be given one in the settings, and whoever writes a memory (owner or agent) can set a date on it |

### How expiry works today (verified 2026-12-03, memory-cli 0.6.0)

| Fact | Where |
|---|---|
| A memory written in a session (`origin` None), or with origin `web` or `pipeline`, gets `today + 90` (finding) or `today + 30` (state); other kinds no date | `memories/write.py` `_DEFAULT_DAYS`, `_standing_fields` |
| A transcript memory ignores the kind: unconfirmed, it ends 30 days after its last sighting; established, it has no date | `memories/sightings.py` `standing_changes`, `memories/model.py` `UNCONFIRMED_DAYS` |
| An unconfirmed transcript memory stays readable to capture and corroboration for 60 days after its date | `LAPSED_DAYS`, defined twice: `corroborate/decide.py`, `entry/capture.py` |
| Manual date: `mem remember --valid-until` (refused for an unconfirmed transcript record), `mem confirm --until`, `mem observe --until` | `mem.py`, `commands/memory.py` |
| `observe` raises `observed` and `last_observed` and leaves `valid_until` alone | `memories/write.py` `observe` |
| Past its date a memory is not live: left out of search and session start; `mem search --all-memories` and `mem memories --dead` show it | `memories/model.py` `is_live`, `commands/read.py`, `commands/memory.py` |
| Nothing forgets or deletes it: it waits in `mem curate` ("expired"); `mem curate apply --safe` runs only `merge` and `attach` | `commands/curate.py` |
| `mem forget` sets `status: forgotten` and a `forgotten` date and logs the prior text; `mem restore` puts the logged text back byte for byte | `commands/memory.py` `_text_change`, `memories/journal.py` `restore` |
| No field tells a manual date from a default one | `memories/write.py` |
| `mem-store.yaml` holds `format: 1` and is never parsed; per-user settings are line files under `~/.config/agent-memory/` | `core/config.py` |
| The merge driver keeps the later `valid_until` when both sides changed it, a cleared one wins, and drops it for an established record | `memories/merge3.py` |
| `mem stats` leaves unconfirmed global memories out of both its counts: that is the gap between its "live" number and a count of `status: active` files (real store 2026-12-03: 507 global files, 330 counted, 320 live) | `commands/read.py` `_stats_memory_line` |

### Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | Settings shape, the same in three files: a top-level `lifetimes:` mapping. Keys: the seven kinds, `unconfirmed`, `lapsed`, `forget_after`. Values: a whole number of days from 1 to 36500, or `none`. `none` is allowed for a kind (no date) and for `forget_after` (never forget automatically); `unconfirmed` and `lapsed` need a number | One loader, one shape; R1, R2 |
| D2 | Files and precedence, per key, highest first. Project memory: `<project>/.memory/mem-project.yaml`, user `~/.config/agent-memory/settings.yaml`, store `mem-store.yaml`, built-in. Global memory: user, store, built-in. Built-in: `finding: 90`, `state: 30`, `unconfirmed: 30`, `lapsed: 60`, `forget_after: 60`, other kinds `none` | R1, R2, R5; the more specific file wins |
| D3 | An unreadable file, a wrong shape, an unknown key or a value that is not a whole number in range or `none` (a bool, a float, a string, a null) never stops a command: that entry is skipped, the next file down decides, and the problem is listed by `mem lifetimes` and once on stderr by a command that writes a date | A settings typo must not block memory writes |
| D4 | `mem lifetimes` prints the effective table for the current project and for global memories, with the file each value comes from, and the problems of D3 | The owner tunes settings and needs to see what is in force |
| D5 | Manual dates: `--until <date>` on `remember` (new spelling; `--valid-until` stays), `observe`, `confirm`; `--for <N>d`, `--for none`, `--for default` on the same three. `--until` and `--for` together are refused | R5; relative dates |
| D6 | A date or a "no date" set by hand is marked `valid_until_set: manual` in the front matter. `--for default` computes the date from the settings and removes the mark. A date from the settings has no mark | Without a mark a renewal would overwrite a date chosen on purpose (R3) |
| D7 | Renewal: `observe`, a new sighting and `confirm` set `valid_until = max(current, today + lifetime of the kind)` when the record has no manual mark and the kind has a lifetime. An unmarked record without a date gains one when its kind now has a lifetime. A transcript record keeps its standing rule (`standing_changes`) unchanged, with `unconfirmed` read from the settings | Defect: a finding seen on day 80 ended on day 90; R3 |
| D8 | A manual mark is never overwritten by an automatic rule, on write or on merge. Merge driver: a side that carries the mark wins over a side that does not (its date or its "no date", with the mark); both marked: the existing `valid_until` rule (cleared wins, else later), marked; neither marked: the existing rule. An established transcript record keeps a marked date and loses an unmarked one, in `standing_changes` and in the driver alike | Pre-mortem 2026-12-03: the first rule froze the wrong date and erased `--for none` |
| D9 | Stages, computed at read time by one function from `status`, `valid_until`, today and the settings; nothing is written when a memory changes stage. **live**: `active`, no date or date not past. **cold**: `active`, date past by at most `forget_after` days. **forgotten**: `active` with the date past by more than `forget_after` days, or `status: forgotten`. `forget_after: none` means cold never ends | R6. Research 2026-12-03: the systems read (Letta, Zep, Generative Agents, MemoryBank, Copilot) store dates or timestamps and compute the rest; no measured comparison of tiers against one date was found; one preprint measured that dropping a needed fact costs more than keeping a stale one. Pre-mortem 2026-12-03: a written automatic forget conflicts between machines (`forgotten` date and body heading differ by day, the sync stops at `diverged`), is forgotten again after `mem restore`, and cannot be restored from another machine or after 30 days (`.curation-log` is per machine and trimmed) |
| D10 | What each stage does. Session start: live only (as today). `mem search`: live matches first, then cold matches marked `cold, ended <date>`, inside the same limit; forgotten matches are hidden; those forgotten by date (status still `active`) are counted in one line `N forgotten memories match: add --all-memories`, while a memory forgotten by an explicit act stays silent as before. Capture and corroboration keep their own `lapsed` window. `mem memories --dead` names the stage | A cold memory is still found when asked for, never pushed into context unasked |
| D11 | Leaving cold or forgotten is a renewal: `mem observe`, `mem confirm` or a new sighting (D7), or a manual date. A manual-marked record needs `--for` or `--until`; the commands say so when they change nothing. `mem forget` stays the explicit, written act; `mem restore` undoes it as today | No new recovery command; an expired stage is only a date |
| D12 | `mem curate` no longer lists expired memories one by one and they no longer count toward "Curation due": one summary line gives the cold and forgotten counts and how to list them. The curator may still forget one explicitly. Amends ADR 0023 only in that an expired memory needs no decision | The queue was a decision per record |
| D13 | No delete command in this plan. Nothing in the engine deletes a memory today, which already meets R4; a delete command, when the owner asks for one, is an explicit act, never part of `--safe` | Simplicity; a delete also meets the sync's modify-against-delete case, which needs its own design |

### Not in this plan

| Item | Why |
|---|---|
| Use record (search hits, loads) and decay by use | A usage log exists (`commands/common.py` `_usage_log`) but does not name memories; needs a measurement first (§ To explore 1) |
| A default lifetime for established transcript memories | Their standing rule removes the date; changing it is a separate decision |
| Delete command | D13 |
| A continuous decay score in ranking | No measured support found; needs a paired measurement on this store first |

## Global Constraints

- Repository: `packages/memory-cli`, branch `feat/expiry` from `main`. Commits follow Conventional Commits, no attribution lines.
- Behavior with no settings file is unchanged: every existing test passes without edits except tests of the constants' location.
- Unit tests touch no clock, network or process: `today` and the environment mapping are passed in; files go under `tmp_path`.
- Every touched Python file passes Ruff and basedpyright with no finding.
- `memory_cli/mem.py` is at its line ceiling (1157, `tests/architecture`): new parser code goes in a `parser_add_*` function of a `commands/` module, as `commands/admin.py` `parser_add_history` does.
- `yaml.safe_load` only. A settings file is read at most once per command.
- Rollout: a 0.6.0 machine merges `valid_until_set` as an unknown scalar and renews nothing; upgrade every machine before relying on marks. Say so in the changelog.
- User-facing words: "cold" and "forgotten" for the stages; "lifetime" for a day count, "end date" or `valid_until` for the date, "forgotten" for the status; never "deleted" or "retired" for a forgotten memory.
- Checks: affected tests while editing; `uv run pytest -q -n auto` before the last commit of a task.

## Review Focus

1. A project's `mem-project.yaml` comes from a cloned repository (untrusted): a huge number, a negative, a bool (`finding: yes`), a float, a string, a null, a nested mapping, a non-mapping document, an alias bomb or a file over 4 KiB is skipped and reported, never a crash, a stall or a 1-day lifetime (Task 1).
2. A manual-marked record with a date already past, then observed: keeps its date and stage, and the command says a manual date needs `--for` or `--until` (Task 4).
3. One machine sets a manual date while the other observes and renews: the merged record has the manual date and the mark; `--for none` on one side survives a renewal on the other (Task 3).
4. `forget_after` below `lapsed`: `mem lifetimes` reports it; capture and corroboration still read a lapsed record that search calls forgotten (Tasks 1, 5).
5. A settings change between write and renewal: the stored date does not move until the renewal; the stage does change at once, because it is computed (Tasks 4, 5).

---

### Task 1: Lifetimes settings module

**Files:**
- Create: `memory_cli/memories/lifetimes.py`
- Test: `tests/memories/test_lifetimes.py`

**Interfaces:**
- Produces:
  - `BUILTIN: Mapping[str, int | None]` (D2 values, every key present)
  - `KEYS: tuple[str, ...]` = the seven `model.KINDS` plus `"unconfirmed"`, `"lapsed"`, `"forget_after"`
  - `@dataclass(frozen=True) class Lifetimes: days: Mapping[str, int | None]; sources: Mapping[str, str]; problems: tuple[str, ...]` with `of(key: str) -> int | None`, `end(key: str, today: date) -> date | None` (`today + days`, None for `none`), and `Lifetimes.builtin() -> Lifetimes`
  - `parse(text: str, name: str) -> tuple[dict[str, int | None], list[str]]` (valid entries, problems naming `name`)
  - `merged(layers: Sequence[tuple[str, str | None]]) -> Lifetimes` (`(name, text or None)` highest precedence first; built-in below)
  - `settings_paths(env: Mapping[str, str], store: Path | None, project: Path | None, scope: str) -> list[tuple[str, Path]]` (D2 order; the project file only for `scope == "project"`)
  - `load(env, store, project, scope) -> Lifetimes` (reads the paths, cap 4 KiB per file, an unreadable or oversized file is a problem)
- `model.UNCONFIRMED_DAYS` stays as the name other modules import, set from `BUILTIN` or the reverse, one definition; `LAPSED_DAYS` gets one definition here and both old modules import it.

- [x] **Step 1: failing tests**: built-in table equals D2; `parse` accepts `lifetimes: {finding: 30, lesson: none}`; skips and reports `finding: 0`, `finding: -3`, `finding: 40000`, `finding: [1]`, `colour: 3`, `unconfirmed: none`, `finding: yes`, `finding: 1.5`, `finding: "30"`, `finding:` (null), a document that is a list, invalid YAML; `merged` takes each key from the highest layer that has it and records its source name; `settings_paths` leaves the project file out for scope `global`; `load` reports a file over 4 KiB; `forget_after` below `lapsed` adds a problem (Review Focus 4).
- [x] **Step 2:** run them, expect failures on the missing module.
- [x] **Step 3:** implement; pure except `load`.
- [x] **Step 4:** tests pass; import-graph test passes (`memories/lifetimes.py` imports only `model` and `core.config`).
- [x] **Step 5:** commit `feat(lifetimes): settings for memory lifetimes in store, user and project files`.

### Task 2: Written dates and standing read the settings; `mem lifetimes`

**Files:**
- Modify: `memory_cli/memories/write.py` (`_standing_fields`, `write_memory`, `WriteOptions`), `memories/sightings.py` (`standing_changes`), `entry/capture.py`, `corroborate/decide.py`, `commands/memory.py` (remember path, the refusal message), `commands/common.py` (one helper that loads `Lifetimes` for a scope)
- Create: parser and command for `mem lifetimes` in a `commands/` module (see Global Constraints)
- Test: `tests/memories/test_write.py` (or the existing file for `write_memory`), `tests/commands/` for `mem lifetimes`

**Interfaces:**
- Consumes: Task 1.
- Produces: `write_memory(..., lifetimes: Lifetimes = ...)` through `WriteOptions`; `standing_changes(before, after, today, lifetimes: Lifetimes | None = None)`; `common.lifetimes_for(args, scope: str, project: Path | None = None) -> Lifetimes` (`project` names the project folder when it is not the current one; loads once per command, scope and project, prints the problems once on stderr when the command writes a date).

- [x] **Step 1: failing tests**: with store text `lifetimes: {finding: 30}` a new finding ends `today + 30`; `lesson: 365` gives a lesson a date; `finding: none` writes none; a project file overrides the store for a project memory and not for a global one (R2); an unconfirmed transcript memory uses `unconfirmed`; capture and corroboration use `lapsed`; with no file every date equals today's behavior; `mem lifetimes` prints each key, its value and its source, then the problems, exit 0.
- [x] **Step 2:** run, expect failures.
- [x] **Step 3:** implement; the merge driver keeps calling `standing_changes` without settings (it only asks whether the date is dropped).
- [x] **Step 4:** affected tests, then the whole suite.
- [x] **Step 5:** commit `feat(lifetimes): new memories and standing dates use the settings; mem lifetimes`.

### Task 3: Manual dates and the manual mark

**Files:**
- Modify: `memory_cli/memories/model.py` (`Memory.valid_until_set: str | None`), `memories/parse.py`, `memories/write.py` (`_RENDER_ORDER`, `update`), `memories/merge3.py`, `commands/memory.py` (remember, observe, confirm), the parsers of those three commands
- Test: the tests beside each (`tests/memories/test_merge3.py`, command tests)

**Interfaces:**
- Produces: `commands/memory.py` `_end_choice(args, kind: str, today, lifetimes) -> tuple[bool, date | None, str | None]` (whether an end was chosen, the date, the mark `"manual"` or None); front matter key `valid_until_set` with the single value `manual`, written right after `valid_until`.

- [x] **Step 0:** move the parsers of `remember`, `observe` and `confirm` from `mem.py` into a `parser_add_*` function of `commands/memory.py`, behavior unchanged, and lower `CEILING` in `tests/architecture/test_mem_line_ceiling.py` to the new line count; commit `refactor: memory command parsers move out of mem.py`.
- [x] **Step 1: failing tests**: `--for 45d` writes `today + 45` and the mark; `--for none` writes no date and the mark; `--for default` writes the settings' date and no mark; `--until 2027-01-01` writes the date and the mark on all three commands; `--until` with `--for` exits 2; `--for 0d`, `--for 3w`, `--for -1d` exit 2 with a message naming the accepted forms; the existing refusal for an unconfirmed transcript record covers `--for` and `--until` too; a record with an unknown `valid_until_set` value is reported by the parser as other bad fields are. Merge (D8): one side sets a manual date, the other observes or renews: the manual date and the mark; one side `--for none`, the other renews: no date, marked; both marked: cleared wins, else later, marked; one side `--for default` (mark removed), the other untouched: no mark; an established transcript record keeps a marked date and loses an unmarked one, in `standing_changes` too.
- [x] **Step 2:** run, expect failures.
- [x] **Step 3:** implement.
- [x] **Step 4:** affected tests, whole suite.
- [x] **Step 5:** commit `feat(expiry): relative and marked manual end dates`.

### Task 4: Renewal on observe, sighting and confirm

**Files:**
- Modify: `memory_cli/memories/write.py` (`observe`, `add_sighting`), `commands/memory.py` (confirm paths that count an observation)
- Test: beside them

**Interfaces:**
- Consumes: Tasks 1–3.
- Carried over from Task 2 (its report): the confirm paths (`_confirm_owner`, `_confirm_observe`, the merge-pair `standing_changes`) and the real capture and corroboration runs (`entry/capture.py`, `corroborate/run.py`) still use the built-in table: load the settings there, so `unconfirmed` and `lapsed` reach every run.
- Produces: `write.renewed(memory: Memory, today: date, lifetimes: Lifetimes) -> dict` (the `valid_until` change of D7, empty when nothing changes); `observe(memory, today, lifetimes: Lifetimes | None = None)`; `add_sighting(..., lifetimes=...)` through its options.

- [x] **Step 1: failing tests**: a finding written on day 0 and observed on day 80 ends on day 170; observed on day 10 keeps day 100 (`max`); a manual-marked record keeps its date and its "no date" (Review Focus 2); a lesson with no date and `lesson: 365` in the settings gains `today + 365` when observed, and none with the built-in table; a settings change after the write does not move the date until the observation (Review Focus 5); an already counted source that changes nothing renews nothing; a transcript record follows `standing_changes` only; `confirm --until` still wins over renewal in the same call.
- [x] **Step 2:** run, expect failures.
- [x] **Step 3:** implement.
- [x] **Step 4:** affected tests, whole suite.
- [x] **Step 5:** commit `feat(expiry): observing or confirming a memory renews its end date`.

### Task 5: Stages in search and listings

**Files:**
- Create: `memory_cli/memories/stages.py`
- Modify: `memory_cli/memories/matching.py` (`match_memories`), `commands/read.py` (search hits and the hidden line), `commands/memory.py` (`mem memories --dead`), `commands/common.py` (the "expired" label)
- Test: `tests/memories/test_stages.py`, the search and listing command tests

**Interfaces:**
- Consumes: Task 1.
- Produces: `stages.stage(memory: Memory, today: date, lifetimes: Lifetimes) -> Literal["live", "cold", "forgotten"] | None` (None for an unreadable, refuted or superseded record); `match_memories(..., lifetimes: Lifetimes | None = None)` returning live then cold matches unless `include_dead`.

- [x] **Step 1: failing tests**: `stage` on each row of D9, with the day of the date, the day after, day `forget_after` and the day after it, `forget_after: none`, and `status: forgotten`; search prints a cold match after the live ones as `cold, ended <date>` inside the same limit; a forgotten match is hidden and adds `1 forgotten memories match: add --all-memories`, keeping today's exit code for no matches; `--all-memories` prints it and no line; an unconfirmed global record that search hides today stays hidden; session start still loads live only; `mem memories --dead` names the stage; a settings change moves the stage with no file change (Review Focus 5).
- [x] **Step 2:** run, expect failures.
- [x] **Step 3:** implement; `is_live` stays as it is for every other caller.
- [x] **Step 4:** affected tests, whole suite.
- [x] **Step 5:** commit `feat(expiry): cold and forgotten stages, computed when a memory is read`.

### Task 6: Curation summary and recovery messages

**Files:**
- Modify: `memory_cli/commands/curate.py` (the expired kind, the due count, the summary line), `commands/memory.py` (observe and confirm messages), `session/notices.py` if it counts expired items
- Test: curate and command tests

**Interfaces:**
- Consumes: Tasks 4–5.

- [x] **Step 1: failing tests**: `mem curate` prints one line with the cold and forgotten counts and `mem memories --dead`, and no item per expired memory; expired memories alone do not make curation due; `mem observe` on a cold or forgotten unmarked record renews it and prints its new end date; on a manual-marked one it prints that the date is manual and names `--for` and `--until` (Review Focus 2); `mem forget` and `mem restore` behave as before.
- [x] **Step 2:** run, expect failures.
- [x] **Step 3:** implement.
- [x] **Step 4:** affected tests, whole suite.
- [x] **Step 5:** commit `feat(curate): expired memories are a summary, not a queue`.

### Task 7: Engine docs and changelog

**Files:** `packages/memory-cli/README.md`, `CHANGELOG.md`

- [x] **Step 1:** README: a section "Lifetimes and end dates" (settings files with one example each, precedence, `mem lifetimes`, `--for`, the manual mark, renewal, the three stages and how to leave one). CHANGELOG `[Unreleased]`: what changes for a user on upgrade (observations now move dates; an expired memory shows in search as cold for `forget_after` days, then is hidden; nothing is written or deleted by a stage; dates set by hand before this version carry no mark, so a renewal may extend them; upgrade every machine that syncs the store).
- [x] **Step 2:** every command and flag named in the text exists (`mem <cmd> --help`).
- [x] **Step 3:** commit `docs: lifetimes, renewal and stages`.

### Task 8: Agent-Skills docs, ADR and release notes

**Files (Agent-Skills repository, branch `feat/memory-expiry` from `dev`):** new ADR (next free number; `Amends 0023`, and 0023's status line), `plugins/memory/docs/store-and-records.md`, `plugins/memory/docs/curation-and-settling.md`, the `memory` and `memory-curation` skills where they name `--valid-until` or the expired queue, `plugins/memory/CHANGELOG.md`, `plugins/memory/tests/cli-version` after the engine release, `docs/backlog.md`, the stage plan's state table.

- [x] **Step 1:** write them (load `decision-records`, `docs-principles`, `prompt-engineering` first; a skill `description` is not changed, so no eval).
- [x] **Step 2:** `python3 scripts/validate.py`, `claude plugin validate .`, the host suite against the released engine.
- [x] **Step 3:** commit.

Releases (memory-cli minor, then the plugin) follow the recorded release steps and need the owner's go-ahead at the push, the tag and the publication.

## To explore (not blocking)

1. Use-based decay: the store's notes hold power laws of need by recency and frequency and no test of it as a ranking signal; a paired measurement on this store comes first.
2. Evidence anchors: flag a memory that cites a path when `git log` shows the path changed after `last_observed`. Cost and false-positive rate unknown.
3. Validity intervals and supersede pointers with an "as of" query (Graphiti, claimed by its authors).
4. Whether settle's contradiction verdicts should set `valid_until` instead of a status.
5. The [project-in-store plan](2026-12-03-memory-project-in-store.md) proposes a `project.toml`: at its re-review, use `mem-project.yaml` (this plan's file) for project settings.
6. Heat ranking: order by evidence recency and frequency (observations, confirmations, distinct sessions; never retrieval), decisions and constraints exempt, and renewal intervals that grow with observations; needs a paired measurement first (owner discussion 2026-12-03).
