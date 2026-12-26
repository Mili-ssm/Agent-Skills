# memory-cli Rust port: decisions taken during the pipelines work

Status: in progress · Extended until the port closes

Copied on 2026-12-18 from the working notes `/home/mili/.cache/memcli-c-notes.md`, so that they survive a cleanup of the cache. This file is the one to read and extend from now on. Plan: [2026-12-05-memory-cli-rust-port.md](2026-12-05-memory-cli-rust-port.md); order of the pipelines: [2026-12-18-memory-cli-pipelines-port-design.md](done/2026-12-18-memory-cli-pipelines-port-design.md).

- YAML anchor names: Rust's scanner accepts `&x.1`, PyYAML/libyaml refuses (only alnum, - and _). Found 2026-12-17 in A4 review; fix with group C.

## JSON nesting depth (decided 2026-12-18)
Python 3.12 and 3.15 load ~5000-deep JSON; Rust's readers stop at DEPTH_LIMIT 500 (py/json/syntax.rs) and hand over. Decision: raise to 1000 and read natively up to it; deeper is corrupt state: clear refusal, exit as Python's failure path, nothing written (accepted divergence: Python would still read 1000–~5000). Check stack use of the recursive value parser on Windows (smaller main-thread stack) before raising.

## Accepted: offload-policy from a removed cwd (2026-12-18)
Python 3.12 `hook offload-policy` with the cwd removed: FileNotFoundError on stderr, exit 0, empty stdout (no policy). Rust prints the policy (it does not depend on the cwd). Pre-existing since #92; kept as an improvement under the functional-parity ruling.

## Lone surrogates in JSON state (2026-12-18)
C2e first added a global stand-in range U+10F000..U+10F7FF to `surrogate_of`: real plane-16 private-use characters became "surrogates" everywhere (sort, hand-over, json writes). Decision: no new global stand-ins; lone surrogates live only in the wide JSON value model (UTF-16 units). Known pre-existing risk: ESCAPE_BASE U+10FF80..U+10FFFF (invalid-byte stand-ins) still collides with real characters there.

## Open: invalid-byte file names printed by settle pending (pre-existing, 2026-12-18)
A found pair listing a memory whose file name holds an invalid byte prints the stand-in U+10FF80 as UTF-8 on stdout; Python writes the raw byte (surrogateescape stdout). An `offers` key for such a file (lone surrogate as dict key) still defers. Fix both in a later C2 round.

## Accepted: synthesis add with its note, index failure (2026-12-18)
When the index cannot be updated after the note is written, Python leaves the note on disk although `_add_with_note` promises "both or neither" (`target` is still None in its except branch). Rust removes the note and restores the synthesis: kept as an improvement.

## Standard input that is not UTF-8 (2026-12-18)
In a UTF-8 locale with PYTHONUTF8 unset, Python 3.12 decodes strictly and 3.15 with surrogateescape; Rust hands such input over today. Decision for the end of the port (no mem-py left): always tolerate it (surrogateescape), one behaviour on every OS and version. Lows left from the E2 review: `prints_utf8` is an alias of `decodes_utf8` (stdin.rs), and `PYTHONUTF8=0` without a locale defers although both versions read UTF-8.

## Research gate (2026-12-18)
R1 report: an unreadable forbidden-terms list is refused by Python 3.12 and 3.13; Python 3.14+ may fail open there. Under confirmation by the security review; if true it is a bug in the released Python version, not only a port question.

## Research security review (2026-12-18), decisions
Confirmed by probe: from Python 3.14 `Path.exists()` is False on a permission error, so `read_terms` (memory_cli/memories/terms.py) treats an unreadable folder as "no list" and the research gate opens. 3.12 and 3.13 raise. Live in the released Python version.
Part A (egress), in work on rust/r1-research-checks: three list states, joined or split terms, more secret patterns, types that only the gate can build.
Part B (what comes back), next brief:
- plan.rs: refuse control and bidi characters in every stored value; store the URL without fragment, no white space, at most 2 KB; claim and fact at most 500 characters; at most 20 commands; drop duplicates. `Plan::run` pairs each command with its result.
- rows.rs: a deadline for the whole page check; ports 80 and 443 only; a private-constructor page fetcher over `fetch_text`.
- page.rs, pdf.rs: output cap 16 MB with the tree killed, a page limit, minimal environment and an empty folder for pdftotext; `Call` without Default, built from the environment.
- launcher type that applies `refuse_unsafe_script` (Windows .cmd), a timeout and a clean environment.
For the driver brief (R2): pass the URLs the session saw and drop others, if real logs show redirects do not break it; print a notice when there is no terms list.
Owner decisions open: (1) patch the released Python now; (2) `source_kind` is only the model's word, yet it alone lets a dispute through (#5); (3) `fact` is never compared with the quote (#1a).

## S2a review decisions (2026-12-18)
- Interrupt: Python kills the session on Ctrl+C (`headless.run_raw`, `except BaseException`), Rust did not (own process group, no handler). Fixed in the shared kit (branch rust/k3-interrupt), SIGTERM and SIGHUP included (better than Python, which leaves the session alive on them).
- A fixer cut by its timeout may leave an edit outside its report unreverted: parity with Python (`NO_COST` stops before `guard_parts`). Improvement for after the port: run the guard before the stop.

## Research gate: second security review at 64bbfa59 (2026-12-18), decisions. Last review round of R1
R1 part C (fix all, rust/r1-research-checks, worktree memcli-r1; confirm by tests, no third review; the driver gets its own security review):
1. `on_page` refuses a quote over 1000 characters (medium).
2. Term matching (medium): lower->upper and letter<->digit changes are boundaries too (`AcmeCorpClient`, `acmecorp2` are caught; `acmecorporation` still passes); no 5-letter minimum when the term itself has a separator (`R2 D2` / `R2-D2`).
3. Look-alike folding lost Cyrillic and Greek terms (regression; term `Новак-Банк`, text `НОВАК БАНК`): run the split/joined rules on the unmapped AND the mapped text, refuse on either; add к->k and dotless i->i; apply the map after NFKD too.
4. Ports: allowed ports in `fetch::Options`, checked on every hop (a 302 to :6379, a tab in the URL), 80/443 in `fetch_text`.
5. Two hosts for a dispute: strip the trailing dot, compare the last two labels (cost accepted: two *.github.io or *.co.uk sources count as one).
6. Terms: the notice whenever there are zero terms (a comments-only file too); `Unreadable` when the parent is a dangling link, or HOME / XDG_CONFIG_HOME is not readable as UTF-8.
7. Bearer: also refuse a value with a lower->upper change inside a segment (`authentication-header-field` still passes).
8. Fields of `Checked` and `WebInput` become pub(super) with read-only accessors; move the golden that builds the literal into a unit test. `check_rows` takes `&WebInput` and derives the ids.
9. `egress_secret` also on the percent-decoded, invisible-free text.

R2 driver brief must say:
1. `load_terms(&env)` and `Call::from_env` from the real environment, once per run; show every notice.
2. Question through `question_problem`; notes through `web_input` with true scope and origin; `ByOwner` only for `--contrast` handles.
3. Web prompt only from `item_ids` and `Item::text()`: no handles, `key()`, dropped items or raw question; the web session has no store access.
4. `WebReply::Unreadable` is a failure, not "no results"; drop rows whose URL the session did not see, if real logs show redirects do not break it.
5. `check_rows` with the same input, a `PageFetcher` over `SystemResolver` and `Direct`, one `until` inside the run's limit.
6. Keep `Checked` and `WebInput` in memory; never rebuild them from files or model output.
7. Apply only through `Plan::run` and `mem_argv`: no shell, `refuse_unsafe_script` first, a timeout, a minimal environment, the real exit code; never run `left_out`.
8. Escape control characters in every row, reason and stderr printed or saved.
- R2 port rule and `--allow-host` (2026-12-18): a host the owner names with `--allow-host` is fetched on any port, on the first hop only (the same reach `allow_hosts` already has); every other hop keeps 80/443.

## S2b1 review (backfill, references) at 0abc5996: no change (2026-12-18)
- Parity with Python, kept: exit 0 when `mem check` fails after a backfill applied references (the table shows it; the topics run does fail); a signal during `mem synthesis refs` leaves the references written and the part not marked (asked again); a part the answer never names is marked done (documented in `_mark_done`); done-list saves are not locked.
- Refuted: no state folder -> `make_root` fails before the empty `done_file` path is used.
- After the port, worth improving: name the synthesis that `--backfill` skips because its file cannot be read; exit 1 when references were applied and `mem check` fails.

## R2 parity review at f47778f9 (2026-12-18)
- Kept: a web or verdict reply nested past the JSON limit stops the run (fails closed); the 1 MiB cap on an apply call; Rust stops fetching at the deadline.
- After the port, worth improving (Python has it too): the apply step has no overall deadline, only 120 s per command and 20 commands.

## R2 driver security review at f47778f9 (2026-12-18): decisions
Measured with real Haiku sessions (claude 2.1.352), argv as the pipelines use it, cwd under ~/.local/state: `~/.claude/CLAUDE.md` IS loaded in spite of `--setting-sources project` (home is an ancestor): 17,433 input tokens. With env `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1`: not loaded, 5,625 tokens. `--safe-mode` works too (4,726) but an older CLI refuses an unknown flag, and it drops plugins. The account's e-mail address stays in the context whatever we pass (also with `--system-prompt`): known limit, told to the owner.
R2c fixes:
1. All three sessions of mem-research get `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1` and `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`. The web session runs in a fresh private temporary folder with a neutral name, outside home and the state folder; its transcript is still saved in the run folder. Python does neither: an accepted difference. Owner ruling 2026-12-18: only mem-research; the other pipelines keep loading the personal CLAUDE.md as Python does. No Python release for this either: it ships with the port.
2. Text a model wrote that reaches the report or stdout (memory answer, verdict answer, reasons, handles given back): one line each, capped, control AND invisible characters escaped (the set of mem-core research/chars.rs), and the block labelled as text from a model that read web pages: data, not instructions.
3. Saved files: reply.txt escaped, check.json and apply.json in ASCII JSON.
4. notes.rs reads a note with universal newlines (a lone CR too); a note whose frontmatter cannot be read is not sent.
5. Apply: each command's timeout is min(120 s, time left of the run), no command starts past the deadline, the report says what was left out; apply.json is written on an interrupt too.
6. Web depths refuse when MEM_SANDBOX=1 before any session. The run folder is created exclusively. Stale header of research.rs fixed. Test helpers: use driver_world's `alive` and signal helper instead of copies.
Not now: rows whose URL the session did not see are kept, as in Python (redirects make honest ones differ); prompts on stdin instead of argv (visible in /proc to other local accounts; Python the same, shared by every driver): after the port.

## I1 review (integrate state, undo, reconcile) at 0dd9b7e6 (2026-12-18)
Fix in the round after I2 (worktree memcli-i1), each with a test that fails first:
- log.rs about 83: a curation log that is not UTF-8 reads as empty; it must fail as Python does (UnicodeDecodeError is no OSError), so reconcile keeps the intent.
- state.rs about 402: a failed removal of the intent is ignored; it must fail the reconcile (Python's unlink raises).
- driver/integrate/undo.rs about 48: a stop after some groups were undone must still report how many (check Python's output at entry/integrate.py 597-611).
- log.rs about 41 and 80: universal newlines (a lone CR, CRLF), as `read_text` does.
- Share the `.integrate-recovery` folder name with notes/recover.rs `INTEGRATE_FOLDER`.
Parity with Python, kept: a group that a hand `mem restore` undid counts as committed (its notes are not offered again); an adopted group goes into the current run's record; unknown fields of a record are dropped on rewrite.

## R2 closing reviews at 2cc3693e (2026-12-18): decisions
Fixed: a `mem` command that ended with code 0 as an interrupt came counts as applied; changelog claims (numbers in a finding's quote is no difference; two accepted sources on two sites; the Python fallback of --self-check); a parity case for the fact its quote does not cover; the name of the killed-run case.
Rejected, verified: session flags ARE asserted on every call (`known_differences` in research_run_world.py); ports are checked on every hop (net/fetch.rs); `UNROUTED_BINARIES` is empty only until the next unrouted driver (integrate) lands; the Windows temporary folder inside the profile stays accepted.
For A2: test_research_start_cli.py and test_synthesize_start_cli.py differ only in names: make one shared start test, parametrized by entry, when the third one is needed. The synthesize twin of the killed-run case has the same overstated name.

## CI across midnight UTC (2026-12-22)
The test clock pins today at the start of each worker, but files get the real time: a run that crosses 00:00 UTC made `mem remember --seen-on` refuse every lesson of the capture tests ("mem failed (2)", 26 tests, #370). Reproduced by moving the pinned day back by one. Fix, with C1b: the apply step passes the earlier of the transcript's day and today, in Python and Rust.

## Reviews of 2026-12-22
- **C1a** (fe78717b): the skip decisions of `apply.py` (temporary project, not a memory of this project or global any more, a command that raises) were missing from the core; C1b ports them. Rejected: lone surrogates, the cost of `echo_reason`.
- **A1a pure half** (f73c813e): a malformed split intent is distinct from none (it was the way to overwrite it); a claim that is not text is read; declined keys compare without order. An empty `claim:` reads as "", not "None" (accepted difference).
- **A1a driver** (25dd80cf): two rows of its case table lacked a proof; they go with A1c. Rejected: the cost of a session lost on an interrupt and a declined list that is not UTF-8 (both as in Python). Convention: a driver recognises an interrupt by `interrupt::requested()`, never by the error's class.
- **A1b** (6a9f58a2): tests for member paths outside the store added, all refused already. Rejected: receipts with integers past 128 bits stay refused.
- **B1a** (e50fb697): the temporary-project rule and the tracked handles become explicit inputs of `counted_projects` and `collect` (with B1b). Rejected: the sort of file names that are not UTF-8, a model id with a lone surrogate.

## Corroborate journal (B1c, 2026-12-22): parity kept
Python writes the journal row after the change it covers: a kill in between leaves one change that `mem-corroborate undo` does not see (`mem restore` still can, from the curation log). Undo also has no list of allowed folders and does not detect an altered backup. Rust does the same. After the port, worth improving: write the backup and a row before the change.

## Later reviews of 2026-12-22
- **B1b** (7d90747e, b1786b45): kept as Python: `reword_state_after` carries `spent` over to a newer version of a lesson, so one refusal there ends its retries; looks unintended, improve after the port. Accepted difference: a reword state whose `lessons` is no object reads as empty (Python raises). For B3: a short form with a lone surrogate is refused, not stored with U+FFFD.
- **B1c** (13d3b05b, fixed in d55f3ea8), accepted differences from Python: `seen.json` is written before the `undone` marker, so a failed write can be retried; an unreadable file refuses the undo (Python takes it for gone).
- **C1b**: `mem` is found before the session is paid for; `under_temp` uses one temporary folder as `tempfile.gettempdir()` picks it; the home folder on Windows comes from `account_home` everywhere, which makes the parent search native there.
- **#371 on macOS** (703bcbcf): `killpg` answers EPERM, not ESRCH, for a group whose members have all exited; `kill_tree` takes it as gone when the child has exited.
- **C2a** (fix 6ee72e05): capture resolves broken `workspace.toml`, remote links and stale registry flags natively, registry writes included, for capture only. Left for later: a project that still cannot be read is looked up again at every sweep; the project is resolved twice per session. Kept as in Python: the day count after a kill in a window, a shrunk transcript in the sweep.
- **B2a**: `Spend::spent_up` follows Python (only over the Codex cap); the rule "unknown spend refuses every later session" was a mistake of the brief.
- **A2**: `mem-auto` and `mem-integrate` leave `[project.scripts]`, as research and synthesize did: an editable install runs them with `python -m memory_cli --bin`.
- **B3a**: the automatic fill keeps a short form the user wrote during the run; Python overwrites it. Accepted, because a text of the user is never overwritten. An unreadable attempts file refuses the pass with no write.
- **B4b**: a digest or state file Python alone can read (NaN) is refused with no write.

## Reviews of 2026-12-22, second session
- **C2b** (a78bda39..31f58202): one comment fixed. Rejected after a check in the code: the corroboration start after a capture is asserted (`wait_for` on the start log); the failure line and attempts are compared as whole files with Python; a project the sweep cannot read is not an examination, on purpose. Accepted gaps: no process case counts the sweep's reads; the kill between windows is POSIX only.
- **B2b, B3a, B4b**: an unreadable `seen.json` refuses the pass (Python reads it as empty and overwrites it); a failed `applied.json` is reported apart and is no failed apply; `digest_auto` lets an interrupt through. Fixed in `rust/b5-corroborate-join`. Rejected: a non-`OSError` session error as a failed session (deliberate, 2064e911); a shared Claude-side cap in `Spend` (Python has only the Codex cap).

## Z start sites: sized (2026-12-22)
Three parts, one pull request each:
- **Z1 hooks**: `hooks/hook/detached.rs` starts the sibling binary (`mem` itself, or a registered entry) and the interpreter only when that file is missing; `mem hook session-end --tail` runs in Rust (commit within 30 s, then `mem-auto` and `mem-settle`). Branch `rust/z1-hook-starts`, on top of the capture switch.
- **Z2 settle after a global write**: `remember` and `memory edit` hand over whole ("a global write that may start a settle run") only because the start is Python's (`settle/state.py maybe_start`). After batch D1, which edits the same files.
- **Z3 Codex host**: its hook forms read options from config files, which only Python does (`hooks/options.py`).

## Fixes and reviews of 2026-12-22, close
- **Run lock**: `jobs::take_lock` returns a `RunLock` that unlocks when dropped, because closing the file is not enough while a child that another thread is starting still has the handle.
- **Tests**: each driver world has its own temporary folder (`driver_world.own_temp`); without `TMP`, Python and Rust fall back to different folders on Windows and macOS. A lock is waited for after `taskkill`, which returns before the grandchildren end.
- **Undo fails closed**, unlike Python (accepted): before an action only `NotFound` counts as absent; an unlistable folder used to mark every record in it as created. A file unreadable after the action gets a row with no hash, which undo refuses. An unreadable file fails its one edit, so a paid reword pass keeps its state.
- **Parallel loads**: cap 4 threads, 32 items per thread, by measurement; session start may reach eight (two loads at once), measured faster. Rejected: a parsed-record cache and a hand-written YAML fast path (correctness risk).
- **Rejected in review**: `ſ` read as `s` in `Sources:`; own temporary folders for test_corroborate_state_cli.py and test_corroborate_applier.py (they pass on every OS).
