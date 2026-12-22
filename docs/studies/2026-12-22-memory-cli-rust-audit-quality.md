# memory-cli Rust: quality and technical-debt audit

Checkout `/home/mili/.cache/memcli-audit` at 0fbe5cb9, 2026-12-22. Read-only: nothing was built or run, so every behavior below comes from reading the code. Paths are relative to `rust/`; `core:` = `mem-core/src/`, `mem:` = `mem/src/`, `drv:` = `mem/src/driver/`.

Labels: **evidenced** = seen in the code or counted; **inferred** = a conclusion I did not test. "When" is *now*, *close* (when the port closes) or *no* (not worth it). Effort: S up to a day, M up to a week, L more.

Quality attributes, ranked (assumed from the owner's principles): 1 data safety of the store, 2 maintainability (simplicity, cohesion), 3 testability, 4 cost control of model sessions, 5 performance (another audit).

## 1. Overall picture

| | mem-core | mem |
|---|---|---|
| Production lines (comments included) | 75,713 | 37,065 |
| Unit tests in the same file | 10,428 | 7,401 |
| Test files | 16,938 | 3,136 |
| `#[test]` | 1,224 | 443 |

Good, and worth keeping:
- The top-level modules of the core form a DAG with a test behind it, and OS bindings stay in `platform`.
- The decision modules of `corroborate`, `synthesize` and `research` write no file (0 `fs` writes each).
- Copy-paste is rare: identical function bodies add up to roughly 200 lines in 113,000.
- No `todo!`, 43 lint exceptions, most with a reason.

The debt is not copied text. It is **the same decision written again by each worker**, mostly in the drivers (about 18,000 production lines), plus **the machinery that hands calls to Python**, which reaches into most command modules of the core.

## 2. Findings

| # | Severity | Finding | Principle | Attribute | Gain | Effort | When |
|---|---|---|---|---|---|---|---|
| F1 | major | A failed read counts as "no file" in undo and state files | Fail closed, honest signatures | Data safety, cost | High | S-M | now |
| F2 | major | Each driver writes its own start, status and end | One place per decision | Maintainability | High: est. 1,200-1,800 lines | M-L | now |
| F3 | major | `PyError` with a text name carries control flow (interrupts) | Types over strings | Safety, simplicity | High | M | now |
| F4 | major | Four ways to run `mem` as a child; the most used has no time limit | One mechanism | Reliability | Medium | S-M | now |
| F5 | major | Store writes: 15 log-name constants, several rollback schemes, some rollback failures hidden | Cohesion | Data safety | High | M | now (part), close |
| F6 | major | Hand-over to Python: about ten types, 86 core files, and driver exits with no reason | Dependencies point down | Simplicity | Very high | L | close |
| F7 | major | One command line described three to four times | Single source of truth | Simplicity | Very high: est. 4,000+ lines | L | close |
| F8 | major | 16 production files embedded from `memory_cli/` | Stability of dependencies | Port closure | Blocks the close | S | first at close |
| F9 | minor | Cycles inside `memories` (7 modules) and `notes` (7 modules) | Acyclic dependencies | Maintainability | Medium | M | now |
| F10 | minor | Four JSON value types and about nine state-file readers | Rule of three | Simplicity | Medium | M | after F1, rest at close |
| F11 | minor | States kept as text, one of which decides whether to go on spending | Types over strings | Cost control | Medium | S-M | now |
| F12 | minor | Test probes (1,620 lines) and self-checks (1,327) ship in the binary | Simplicity | Simplicity | Medium | S | close |
| F13 | minor | `mem-core` is not "pure logic"; eight hidden inputs | Honest signatures | Testability | Low-medium | S | now |
| F14 | minor | Tests: 6 MB of Python goldens, repeated harness and worlds | Few, meaningful tests | Maintainability | Medium | M | close |
| F15 | note | Public surface wider than its use | Information hiding | Maintainability | Low | S | close |
| F16 | note | 3,682 of 12,810 comment lines name Python | Density | Readability | Low | with each PR | close |

No critical finding.

### F1. A failed read counts as "no file" (now)

**1a. Undo can delete a record it should restore.** `drv:corroborate/journal.rs`: `read_bytes` is `fs::read(path).ok()`. `watch` stores that as the text before the action. `record` then writes `created: old.is_none()`. `undo.rs::to_restore` turns `created: true` into "remove the file".
- Result: if a record cannot be read for a moment while it is watched (sharing violation on Windows, too many open files) and the action then changes it, `mem-corroborate undo` deletes it instead of restoring it.
- The undo side already distinguishes `NotFound` from other errors, with a comment that says why. The journal side does not.
- Python has the same flaw (`corroborate/state.py:46`). Rare, but it is the only path I found where an undo destroys data.
- Fix: `watch` returns an error for any read failure but `NotFound`, and the group is not applied.

**1b. The same kind of state file has four different policies:**

| File | Missing | Cannot be read | Not UTF-8 or broken JSON | Where |
|---|---|---|---|---|
| `fill-attempts.json` | empty | **empty, then overwritten** | **empty, then overwritten** | `drv:corroborate/fill/auto.rs:250` |
| `digest-attempts.json` | empty | **empty, then overwritten** | **empty, then overwritten** | `drv:corroborate/digest/pass.rs::read_state` |
| `reword-attempts.json` | empty | refused | **empty, then overwritten** | `drv:corroborate/reword/auto.rs::read_state` |
| `seen.json` (run) | empty | refused | not UTF-8 refused, broken JSON empty | `drv:corroborate/run.rs::seen` |
| `seen.json` (undo) | empty | **empty** | **empty** | `drv:corroborate/undo.rs::read_object` |
| `status.json` | empty | **empty, then overwritten** | **empty, then overwritten** | `drv:jobs.rs::read_status`, `save_status` |
| integrate done list, records | none | **none** | **none** | `core:integrate/state.rs::read_json` |
| capture session offset | 0 | **0** | **0** | `core:capture/state.rs::read_json` |
| capture exclusions | empty | refused | refused | `core:capture/state.rs::exclusions` |
| settle state | first use | refused | refused | `core:session/settle/state.rs` |

- The port decisions say for B3a "an unreadable attempts file refuses the pass with no write". The code does that only for JSON it cannot model, not for a read error.
- Cost effect (inferred): an unreadable `status.json` of `mem-auto` loses `window`; `count_new` then counts from 0 and a paid run may start. An unreadable capture offset sends the whole session to the model again.
- Fix: one reader, `StateFile::read(path) -> Missing | Unusable(why) | Value`, and each caller says what it does with `Unusable`.

**1c. Failures nobody sees:**

| Where | What is lost |
|---|---|
| `core:notes/synthesis/logged.rs::write_logged`, `core:notes/note_edit.rs::roll_back` | A rollback that fails is `let _ =`. The user hears only the first error; `note_edit` then hands the call to Python on a half-restored store |
| `core:notes/unify.rs::undone` | `let _ = apply_index(..)`, then the message says "nothing was written" |
| `drv:corroborate/auto.rs::logged` | `let Ok(result) = pass() else { return }`: a pass that fails leaves no line anywhere |
| `drv:capture/sweep.rs::hook` | Every error but an unreadable exclusion list ends in `_ => {}` |
| `core:files.rs::glob_suffix`, `subfolders` | A folder that cannot be listed reads as an empty one, for memories too |

`core:notes/synthesis/part.rs::restore` and `core:memories/command/act.rs::put_back` do it right: they return what could not be put back.

Harmless, leave alone: of the 189 `let _ =` in production code, 68 are `write!` into a `String`; most others are cleanup of temporary files and killed children.

**1d. `mem-synthesize --budget nan`** (or `inf`) is accepted (`value_parser!(f64)`), and `spent >= budget` is then never true, so no topic is ever stopped by the budget. Same in Python. Fixed by F2's shared budget parser.

### F2. Each driver writes its own start, status and end (now)

`drv:jobs.rs`, `env.rs`, `paths.rs`, `session.rs` and `codex.rs` exist as a shared kit, but it holds small pieces, so each driver assembles the sequence again.

| Decision | Copies | How they differ already |
|---|---|---|
| Which `claude` binary | 7: `auto/run`, `corroborate/shared`, `synthesize/run`, `capture/window`, `integrate/run`, `settle/plan` (inline), `research/cli` | Only research reads `MEM_CLAUDE`, although the session hook exports it for everyone |
| `--budget` | 8 readers | `0`: default in settle, auto, corroborate, research; refused in integrate and capture; runs nothing in synthesize. `1e3`: handed to Python by settle, accepted elsewhere. `nan`: see F1d |
| Runner setting (`MEM_RUNNER`, file, option) | 5: `settle/plan`, `codex.rs`, `corroborate/run`, `digest/pass`, `fill/dry_run` | Same order, four different inputs |
| Store of the call, "no store at" | 5 | settle silent for `run`; auto prints by itself |
| `MEM_IMPL` + preflight | 7 | research refuses unreadable variables, the others hand over |
| clap run + print + exit code | 6 | Same |
| `mem` child: binary, `child_env`, `Mem {..}` | 9 of `sibling_mem`, 8 of `Mem {` | The kit drops `MEM_MEMORIES`; settle, integrate and split put it back, auto and synthesize do not, so their `mem` calls ignore a memories folder set in the environment (Python does the same) |
| Settings file with `disableAllHooks` | 12 writers | 6 with plain `fs::write`, 6 with a private write |
| Run folder `stamp-pid` | 10 sites | research refuses an existing folder, the others reuse it |
| Pruning old runs | 3 functions | 30 days; 20 newest or 14 days (twice). **`synthesize-*` and `backfill-*` folders, with full transcripts, are never pruned** |
| "This `running` status is stale" | 5 | `jobs` twice, corroborate, settle, auto |
| `ack` | 3 | Two in `jobs.rs` differ only in keeping a null |
| End status and `failure {at, reason, log}` | 6 | Reason cut at 150, 200, 300 characters or not at all |
| Append a line to a log | 5 | synthesize's log sets no private mode |
| Private file write | 3 `write_private` | Two truncate in place, one replaces atomically; same name |
| Brief templates | 5 fillers | settle, integrate and split read the installed Python copy first; synthesize and research embed; corroborate has its own copies |
| Session result to verdict and cost | 7 | settle ignores `cost_known`; integrate, split and auto stop on it |

(The last row is partly decided: `Spend` follows Python on purpose. The point is that the rule is not visible in one place.)

Inside corroborate, `fill/auto.rs`, `reword/auto.rs` and `digest/pass.rs` (1,598 lines) are the same pass three times: take the lock, read the attempts, stop when waiting, writer session, code check, checker session, apply, charge. The rule of three is met.

Where it belongs:
- `drv:start.rs`: preflight, parse, store, claude, budget, runner, `MemHost` (binary, environment, store).
- `drv:run.rs`: folder, lock, `Status` as a struct, begin, end, ack, prune. The struct keeps unknown keys in an `extra` list.
- `drv:corroborate/pass.rs`: writer, check, charge; the three passes give their questions and what to do with the answers.

Do **not** build a `Driver` trait. The runs differ in real ways (integrate settles an intent, capture advances an offset). Functions and two structs are enough.

Fitness function: add to `mem/tests/driver_layout.rs` that `CLAUDE_CODE_EXECPATH`, `MEM_RUNNER_OPTION`, `disableAllHooks`, `"%Y%m%d-%H%M%S"` and `STALE_RUNNING_SECONDS` appear only in the kit.

### F3. `PyError` as control flow (now)

`core:py.rs`: `PyError { name: &'static str, message }`. In production code 22 lines name `KeyboardInterrupt`, and 10 lines compare an error's name with a text (`"KeyboardInterrupt"`, `"OSError"`, `"RuntimeError"`, `"FileNotFoundError"`).

- An interrupt is made into a `PyError` in 12 places and recognised again by text, although `platform::interrupt::Interrupted` already exists. The port decisions say "recognise an interrupt by `interrupt::requested()`, never by the error's class"; `ask_file.rs:142`, `fill/auto.rs:525` and `research/run.rs:41` still use the class.
- `drv:synthesize/lean.rs:282` decides by `"OSError"`, `drv:auto/commands.rs:44` by `"RuntimeError"`. Renaming a class changes behavior and the compiler says nothing.
- Around it each driver has its own stop type: `Halt` four times, `End` three times, `Fail`, `NoAnswer`, `StopError`, `Stopped` twice.

Proposal: `enum Stop { Interrupted(i32), Refused(String), Failed(PyError) }` in the kit, with `Step<T> = Result<T, Stop>`. `PyError` stays as the worded I/O error until the close, then loses `name`.

Fitness function: `"KeyboardInterrupt"` allowed in one file.

### F4. Four ways to run `mem` (now)

`drv:mem_child.rs` (Python has one function with a `timeout`):

| Function | Time limit | On timeout or interrupt | Callers |
|---|---|---|---|
| `Mem::call`, `call_with`, `call_finishing` | **none** | waits for the child | settle, integrate, synthesize, auto, split |
| `run_timed` | 60 s | kills the child only, not what it started | capture |
| `run_bounded` | given | kills the tree | corroborate |
| `Mem::call_bounded` | given, 1 MiB | kills the tree | research |

- Inferred: a `mem` that hangs (for example in a git hook) keeps a settle or auto run, and its run lock, forever.
- `run_timed` writes again the pipe handling that `platform::capture` has.
- Proposal: one `Mem::run(args, Limits { timeout, output, retry_busy, on_interrupt })` on `platform::capture`. A generous default (10 minutes) for the calls without a limit.

### F5. Writes to the store (part now, part at close)

- `.curation-log` is defined as a constant **15 times** (13 `CURATION_LOG`, `LOG_NAME`, `LOG_FILE`). `.split-recovery` 4 times, `.settle-state.json` 4 times.
- `FileJournal` survives a crash and is used by split, integrate and import. Note edit, synthesis edits (`logged.rs`, `part.rs`), memory edits (`act.rs`) and history merges each have their own rollback in memory.
- `rename.rs::write_and_report` and `unify.rs::write_and_report` replace several files in a loop and return at the first error **without putting back** the ones already written. Issue #329 covers the wording of these errors; the half-done store is the larger problem.
- `put_back_log` exists twice with the same body.

Proposal: `core:store_write` with the log name, `append_group` and `Transaction { files, log }`, which either commits or returns what it could not put back. Now: the constant, the shared `put_back` that reports, rename and unify. At close: `FileJournal` behind the same type for all, once no caller hands over after a rollback.

### F6. The hand-over machinery (close)

The 830 sites are known. What they rest on:

- **About ten types for one idea**: `Deferral` + `Kind`, `Outcome::Defer`, `Unsupported` (371 uses, 73 files), `Unjudged` (3 types), `Stop::Unsupported`, `Beyond`, `OnlyPython` (2 structs, 4 enum variants), `Unmodeled`, `Uncertain`, `Unhashable`, `MentionUnsupported`, `UnsupportedPath`, `Preflight::Defer`.
- **It reaches the core.** 554 sites in 86 core files build an `Outcome::Defer`. The core knows that another engine exists.
- **It shapes the commands.** "Decide everything before the first write" means that write commands plan twice: `remember.rs::run` calls `deferral_before_lock` and then judges the same records under the lock. `Remembered.announced` exists only so that Python does not print a line twice.
- **Driver exits without a reason.** These are not in the 830. The driver entry points return `Option<i32>` and `None` means Python. `settle/plan.rs::run_plan_with` alone has several such exits, through `?` on an `Option`. Without Python, a user would see `cannot find the Python of this installation` and exit 1, with no cause. **Each needs a message before the close.** Doing it now (`Result<i32, Deferral>`, as the commands do) makes them countable.

Order for removal: driver exits get reasons; each kind of refusal gets its native answer; `Outcome::Defer` goes, and the compiler lists the rest; then the double planning; then `fallback.rs`, `installation.rs` and the replay in `stdin.rs` (1,000 lines, part of `stdin.rs` stays), `child_env`'s `PYTHONPATH`, `Package`, `MEM_IMPL`.

Most `Unsupported` do not disappear: they become "this file cannot be read: why". So merge them into **one** `Unreadable(why)` type, do not delete them.

### F7. One command line, described three to four times (close)

| Layer | Lines | Purpose |
|---|---|---|
| `cli/options.rs`, `usage_table.rs` (generated from argparse) | 2,663 | What argparse accepts, and its help |
| `cli/unparsed.rs`, `canonical.rs`, `usage.rs` | 2,128 | Would argparse refuse this line; rewrite it as argparse reads it |
| Hand-written option loops | about 1,000 in 32 files | Read the words again |
| clap in the read commands, some hooks and the drivers | - | The same again |

- The table's source is the Python parser (`scripts/gen_cli_options.py`). When Python goes, the source of truth goes with it.
- `canonical` already rewrites `--opt=value` and abbreviations, so branches such as the `inline` one in `memory/confirm.rs::parse` are partly dead in practice (inferred).

Proposal at close: one clap definition per command, beside the command; delete the five files, the loops and the generator. Keep `cli_canonical_corpus.tsv` and `cli_unparsed_corpus.tsv` as the acceptance test of the change.
Not now: an intermediate table-driven reader would be written twice.

### F8. Embedded files from the Python tree (first step of the close)

16 files under `memory_cli/` are embedded by production code: 11 briefs, 4 templates and `mem.py`. The last one is only there because `mem stats` prints how many lines `mem.py` has (`read/stats.rs:148`): drop that figure at the close. Unit tests embed two more Python files and three templates. Deleting `memory_cli/` breaks the build. The seven corroborate briefs were copied already.
Move them to `rust/mem/assets/`, let the wheel put them where Python reads them, and drop the "installed copy first" rule of settle, integrate and split.

### F9. Cycles inside the two large core modules (now)

`tests/layout.rs` orders only top-level modules, and `memories` and `notes` are 54% of the core.

- `memories`: `command`, `load`, `move_memory`, `parse`, `search`, `sightings`, `write` form one cycle. Causes: `command/scope.rs` takes `relative_path` from `move_memory::target`; `sightings/edges.rs` takes `Outcome` from `command`; `parse` takes `day_key` from `sightings`, which takes `Folders` from `search`.
- `notes`: `check`, `find`, `index`, `new`, `rename`, `show`, `synthesis`. Causes: `rename::refused` used as a general helper; `Problem` in `check` used by `index`; `synthesis/part.rs` needs `new`, and `new` needs `synthesis`.
- `platform`: `executables` and `processes` name each other.

Fix: move the shared small pieces down (`Outcome` and `refused` to `outcome.rs`, `Problem` to its own file, `day_key` to `model`, `relative_path` to `platform::files`). Then give `layout.rs` ranks for the submodules of these two.

`settle` is hard to find for the same reason: 3,297 lines in `core:session/settle`, 1,814 in the driver, 240 in `mem:memory/settle`. It is a feature like `capture`; move it to the top level with the others.

### F10. JSON models (partly after F1, rest at close)

- Value types: `serde_json::Value`, `PyValue` (1,287 production uses, 97 files), `usage::Json` (31 files), `yaml::Value`. `truthy` is written 9 times, Python's type names 3 times.
- Writers: `PyValue::dumps*`, `json/dump.rs`, `usage::Json::to_pretty`, `session/store/keep.rs::dump`, `escape_json`.
- `corroborate/fill/state.rs::entry` prints a `PyValue` and parses it again with serde to ask one question.
- `PyValue` is needed: it keeps key order, large integers and lone surrogates, and the state files are shared data. `usage::Json` is a subset of it and can go now (S).
- At close: rename it `Json`, drop `Beyond` for the numbers, and drop the exact error words of `json/syntax.rs` (525 lines; the grammar check itself stays).
- State files with a fixed shape (`FillState`, `RewordState`, `DigestState`, `status.json`) should be structs with an `extra` list. Today `Vec<(String, PyValue)>` appears in 49 signatures or fields, with 94 hand-written key lookups.

### F11. States kept as text (now)

- `TopicRow.status: String` is read back by content: `contains(NO_COST)` decides whether to go on spending in `synthesize/run.rs:73`, `backfill.rs:148` and `auto/phases.rs:152`; `split(',').next() == Some("ok")` decides the exit code. **A change of wording changes the budget rule.** Make it an enum with a `Display`.
- `settle/run.rs:423`: `why.starts_with("mem settle due failed")`.
- Rewording outcomes: `Vec<(String, &'static str)>` with seven words compared in `reword/auto.rs` and in `core:corroborate/reword/state.rs`.
- Capture's `Applied.outcome`: `"remembered"`, `"sighting"`, anything else counts as left out.
- Leave `Memory.kind`, `status` and `origin` as text for now: they come from fixed vocabularies and touch most of the core for little gain.

### F12. Probes and self-checks in the shipped binary (close)

- `mem:parity/` has 16 hidden `__*` commands (1,620 lines); `__update` rewrites a record file. Only `tests/parity` uses them, and some core exports exist only for them (`may_hold_secret`, `refuted_pairs`, `pairs_by`, `link_targets`, `to_json`). They go with the differential tests.
- Six `self_check.rs` files (1,327 lines) repeat unit tests: budget rules, brief placeholders, lock taken twice. What they add for a user is "the binary and its `mem` start". One shared 100-line check would do. **Owner decision** (section 5).

### F13. What `mem-core` is (now, small)

The brief calls it pure logic. In fact it holds whole commands: 50 production files write, 99 read, 4 start processes. That is a good split (engine against terminal and drivers), so **change the sentence, not the code**. State it in `lib.rs`: the core never prints and never reads the clock or the environment by itself.

Breaches of that rule today:
- Clock: `config::today`, `store_history/commit.rs:72`, `usage.rs:173`.
- Environment: `platform/executables.rs:121,180`, `memories/locations/git.rs:34`, `research/pdf.rs:74`, `store_history/git_run.rs:130`, `store_history/point.rs:122`.
- Printing: `memories/locations.rs:325`, `runner/auth.rs:213`, `platform/write_lock.rs:166`.

### F14. Tests (close)

- 6 MB of goldens (`mem-core/tests/golden`), generated by Python scripts, among them seeded random cases (`capture` 2.7 MB, `digest` 1.2 MB, `corroborate` 1.1 MB). After the close they cannot be generated again, and a wanted change in behavior means editing JSON by hand. Keep per function the hand-picked hostile cases and drop the random ones.
- The golden harness (`cases`, `list`, `text`, `strings`) is written again in six files. One `tests/support/mod.rs`.
- `mem/tests/corroborate_fill.rs` and `corroborate_reword.rs` have the same `World`; `driver/split/tests.rs` (498 lines) builds another. 16 files have their own `fn store`, 9 their own `fn memory`.
- On the Python side `tests/parity` is 66,901 lines in 151 files. At the close it is not a parity suite any more but the only process-level test of the CLI. Decide early which files become plain CLI tests; that is the largest single item of the close.
- `mem`'s library is public only so that `mem/tests` can reach the corroborate passes. Tests beside the code would let those modules be private.

### F15, F16. Notes

- Of 1,095 public core items with a unique name, 377 are never named by production code in `mem`. No use at all: `platform::executables::is_script`. Tests only: `write_python_launcher`, `fill_wont_write`.
- Module headers describe what goes to `mem-py`. Rewrite each when its module is touched, not in a sweep.

## 3. Byte-parity code by size

| Code | Lines | Can go | What depends on it |
|---|---|---|---|
| CLI tables and argparse model | 4,791 | close | all commands, through `or_unparsed` (48 sites) |
| Probes | 1,620 | with the parity tests | `tests/parity` only |
| Fallback, installation, stdin replay | 1,000 | close, about 850 | `main.rs`, driver entries, hooks |
| JSON error words (`json/syntax.rs`) | 525 | wording only, about 250 | settle state, settle verdicts, integrate rows |
| Stream parser errors (`headless/parse/raise.rs`, `decode.rs`) | 274 | **now**, replaced by one "unreadable stream" error | `drv:session.rs` |
| `answer_line`, `answer_text`, `type_name`, `row_repr` in the drivers | about 90 | **now** | run logs only |
| `WinError` / `Errno` words (`files.rs`) | about 150 | close | 94 `io_error` calls; keep the function, simplify its text |
| PyYAML error words (`yaml/libyaml_error.rs`) | 176 | close | 5 callers |
| `py/textwrap.rs` | 109 | now, if the layout may change | one listing |
| **Total that can go** | **about 7,500**, plus about 1,000 of option loops replaced | | |

These look like parity and are **not**; see section 6: `unicode15.rs`, `yaml/emit.rs`, `yaml/scalar.rs`, `universal_newlines`, `html_text`.

## 4. Sequence

| # | Pull request | Finding | Effort | When | Check |
|---|---|---|---|---|---|
| 1 | One state-file reader (`Missing`, `Unusable`, `Value`); journal `watch` refuses an unreadable file; failed rollbacks and passes are reported | F1 | S-M | now | One failing-first test per row of table 1b, with a folder in place of the file; undo test with an unreadable record |
| 2 | `Stop` enum in the driver kit; interrupts no longer a `PyError` | F3 | M | now | `driver_layout`: `"KeyboardInterrupt"` in one file; interrupt tests unchanged |
| 3 | One child runner on `platform::capture`, with a limit everywhere | F4 | S-M | now | Test: a child that starts a sleeping grandchild is gone after the limit; one `Command::new` for `mem` |
| 4 | `drv:start.rs`: claude, budget, runner, store, preflight, `MemHost`; driver exits carry a reason | F2, F6 | M | now | `driver_layout` tokens; one table test for budgets; count of `None` hand-overs is 0 |
| 5 | `drv:run.rs`: folder, typed status, begin, end, ack, prune (synthesize too); `TopicRow` status as an enum | F2, F11 | M | now | Existing status goldens unchanged; no `contains(NO_COST)` left |
| 6 | One writer-and-checker pass for fill, reword and digest | F2 | M | now | `corroborate_fill`, `corroborate_reword` and digest tests pass unchanged on one shared world |
| 7 | `core:store_write`: one log name, one transaction; rename and unify put back on failure. Break the cycles in `memories` and `notes` while moving | F5, F9 | M-L | now | Test: second replace fails, all files as before; `layout.rs` ranks submodules |
| 8 | Move briefs and templates to `rust/mem/assets/`; settle the future of `tests/parity` | F8, F14 | S + M | first at close | `cargo build` with `memory_cli/` absent |
| 9 | Remove the hand-over: `Outcome::Defer`, double planning, fallback, probes; one `Unreadable` type | F6, F10, F12 | L, by feature | close | `rg 'Defer|mem-py|MEM_IMPL'` gives 0; exit codes of the CLI suite unchanged |
| 10 | One clap definition per command; delete tables, model and loops | F7 | L, by command group | close | The two `.tsv` corpora as acceptance test |

Why this order: 1 is small and removes the data risk. 2 and 3 fix the types that 4 to 6 move around. 4 to 6 shrink the drivers before 9 has to visit every exit. 7 needs nothing from the drivers and **can run in parallel** with 2 to 6. In 9 and 10, features can be split among workers once the shared types are in.

While Python is installed, steps 1 to 7 must keep file formats and exit codes.

## 5. Decisions for the owner

| Decision | Options | My view |
|---|---|---|
| `--budget 0` or an unusable value | a) refuse everywhere; b) default everywhere | a), because a silent default spends money the caller did not ask for |
| Self-checks | a) keep six; b) one shared start check; c) remove | b) |
| Transcripts of `synthesize-*` runs | a) prune after 30 days as the others; b) keep | a) |
| `MEM_CLAUDE` | a) all drivers; b) none | a), the hook exports it for all |
| Random golden cases | a) drop; b) freeze | a) |
| Steps 1-7 before or after the close | a) now; b) after | a) for 1-3. 4-7 now only if they do not delay the open batches, which edit the same files |

ADR draft (step 2-6):

> **Drivers share functions and data types, not a trait.** Status: proposed, 2026-12-22.
> Context: seven drivers repeat start, status and end; copies already differ in budgets, pruning and stop rules.
> Decision: a kit of functions with three types (`MemHost`, `Run`, `Stop`); each driver keeps its own sequence.
> Alternatives: a `Driver` trait with a common run loop (rejected: integrate settles an intent first, capture moves an offset, auto runs others in process); leave as is (rejected: every rule change is made 5 to 12 times).
> Consequences: `driver_layout.rs` guards the kit by tokens; a driver with a new need extends the kit.
> Revisit if: two drivers end up with the same sequence line by line.

## 6. Do not touch

| What | Why |
|---|---|
| `py/chars/unicode15.rs`, the pinned `unicode-normalization` | Section handles are stored in the notes. Newer tables would change handles that exist |
| `yaml/emit.rs`, `yaml/scalar.rs`, `libyaml-safer` as the writer | The store is text under git. Another emitter rewrites every file it touches |
| `universal_newlines`, `platform/safe_io.rs`, `write_lock.rs`, `locks.rs` | Needed for stores shared between systems (#332) |
| `FileJournal`'s format | Journals of a crashed run must stay readable |
| `net/` guards, `research/gate.rs`, `plan.rs` | Reviewed twice for security; no duplication found |
| `html_text` (1,694 lines) | One clear job with its own corpus. A library is a separate decision with its own dependency |
| File sizes | The large files (`file_journal.rs`, `edit/synthesis.rs`, `remember.rs`) are cohesive. Splitting them gains nothing |
| The 830 sites one by one | Step 9 lets the compiler list them |
| `Memory`'s text vocabularies | Large change, small gain |
| Comments naming Python, as one sweep | Conflicts with every open branch |

## 7. Limits of this audit

- Nothing was compiled or run. Counts come from `rg` and small scripts that cut test modules by pattern, so treat them as accurate to a few percent.
- Line savings are estimates.
- The drivers, their kit, the CLI layer, JSON and state files were read closely. In `memories`, `notes`, `net`, `research` and `store_history` I read selected functions, and the rest through outlines and searches.
- Issue #326 and the port decisions were read to leave out what is known.
