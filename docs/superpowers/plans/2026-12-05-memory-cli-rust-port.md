# memory-cli Rust port: plan

Status: in progress · Started 2026-12-05 · Rewritten 2026-12-26 · [History](done/2026-12-05-memory-cli-rust-port-history.md): every finished task and status note up to 2026-12-26, word for word · Evidence for the port: [review](../../studies/2026-12-05-memory-cli-rust-port-review.md)

Words: a **hand-over** (`Defer` in the code) is a case the Rust binary passes to the Python program `mem-py`; **rust-only** is a test run with no `mem-py`, so a hand-over fails; the **quick lane** is `~/.cache/memcli-quick.sh`, which runs chosen tests on GitHub; F2 to F9 and "performance 3" are findings of the audits linked in Task 12z step 4.

How to keep this file: it says only what is true and what is left. **Replace** § Where to resume at each close, never add a second one; tick a box when its pull request merges, and move a finished task to the history.

## Where to resume

**2026-12-26.** rust/port is at 8e7b9409 (#375, wave 1). Wave 2 is joined in `rust/wave2` (worktree `~/.cache/memcli-wave2`) and compiles with no warning. Its runs on GitHub (logs in `~/.cache/memcli-quick-logs/`):

| Run | Result |
|---|---|
| `wave2-rust` | Six Rust tests fail on Linux, five of them on Windows too (cargo stops there before the sixth), all of them expecting a hand-over that is now answered. `a_row_that_defers_after_a_merge_defers_before_the_merge_writes` guards against a half-done write: find another case for it, do not delete it |
| `wave2-all` (whole parity suite) and `wave2-only` (the same without Python) | Running when this was written |

**First step:** read those two logs and go on with § Wave 2.

**Progress**, tests that start the binary and pass without Python, CI of #375: Linux 97.7 % (13,138 of 13,447), macOS 97.7 % (13,119 of 13,425), Windows 97.7 % (12,667 of 12,961).

## What is left, in order

| Stage | Outcome |
|---|---|
| § Wave 2 | The commands on memories, notes and syntheses no longer need Python; the owner's decisions of 2026-12-24 on the drivers are built |
| § Task 12z | Close: compatible with existing stores, no Python, imitation and debt trimmed, whole port reviewed |
| § Task 13, 13b | Release |
| § Task 15 | Work after the port: evolution (#373), backlog, pending fixes |

## Goal and done criteria

`mem` and the `mem-*` drivers are Rust binaries in a wheel built by a hatchling hook (`hatch_build.py`), installed with `uv tool install memory-cli`. Done when:

1. The binary's own command-line tests and `cargo test` pass on the three OSes with no Python installed. Until Task 12z step 2, the Python suite run through the binary is the check, with functional parity: same effects, exit codes, streams and meaning.
2. `mem hook session-index` answers in 50 ms or less (p95) on Linux and 150 ms on Windows. **Not measured yet** on the Rust hook: measure it on the copy of the owner's store before Task 13; there is no Windows check in CI.
3. The release workflow builds, rehearses and publishes the wheels (§ Task 13 says what is missing).
4. Task 12z is done (owner, 2026-12-11 and 2026-12-26: completing the last command does not close the port).

## Wave 2

### Wave 2a: the joined branch
- [ ] Convert the tests that assert a hand-over, from the two logs, split by test file between two implementers at most. Five cases of `test_the_conservation_check_agrees_with_python` may be real faults: the main conversation looks at them first.
- [ ] A note folder that cannot be listed stops every command that writes. Today only `rename`, `unify` and the `note` commands check it (`unlisted_folder` in `notes/discover.rs`).
- [ ] What still hands over after the join (`mem triage`, `mem remember`, `--root -x` and the due-count cache did before it).
- [ ] Whole parity suite on Linux through the quick lane, review, one pull request, merge; then remove the worktrees memcli-m1, memcli-m2, memcli-n2 and memcli-wave2.

### Wave 2b: the drivers

Owner, 2026-12-24: now, in wave 2. None of this is built, checked in the code on 2026-12-26:
- [ ] F4: one runner of `mem` children with a time limit. Today `Mem::once` (`driver/mem_child.rs`) waits without one, so a stuck child stops a background run for good.
- [ ] Every driver refuses a `--budget` of zero or not a number. Today settle takes its default, and synthesize accepts any number, `nan` included.
- [ ] Every driver reads `MEM_CLAUDE`. Today only research does.
- [ ] `synthesize-*` transcripts are deleted after 30 days, as the others.
- [ ] F3, one typed stop instead of a `KeyboardInterrupt` text; then F2, one start, run and close shared by the drivers, with one shared self-check instead of six.
- [ ] F9 import cycles, and performance 3 (a write parses the store twice).
- [ ] The random golden cases that only Python can regenerate are dropped; the hand-picked ones stay (`corroborate_golden.rs`, `digest_golden.rs`).

## Task 12z: Close of the port: end of Python parity, trim and in-depth review (owner, 2026-12-11 and 2026-12-26)
**Owner, 2026-12-26:** the final review also trims. Parity with Python stops being a goal; the only compatibility that stays is with **existing stores**, with the owner's store as the reference. Technical debt goes, and so does every choice that only imitates Python without a real advantage.

Why: at #375 the port has 91,982 lines of Rust code against 35,072 of Python (`python3 ~/.cache/memcli-loc.py <worktree>`: no test files, `#[cfg(test)]` items, probes in `mem/src/parity`, comments, docstrings or blank lines; 2.6 times the lines, about 2 times the decision points). Part of that is imitation that nobody needs once Python is gone, and every later change pays for it.

Steps, in this order, because each one removes the safety net of the one before:

1. [ ] **Store compatibility test, while Python still runs.** On a copy of the owner's store and of its linked projects, compare memory-cli 0.9.1 with the binary: every record loads with the same meaning; `check`, `index`, `search` with a fixed list of queries, `show`, `memories`, `rules` and `curate` give the same results; each kind of write followed by its `restore` leaves the files as they were. Every difference is fixed or accepted here by name. The copy stays on the owner's machine: memory-cli is public, so neither its text nor its names go into the repository, CI or an issue. CI gets a synthetic store with the same shapes (old records, linked projects, syntheses, logs, both line endings), which also serves the cross-OS audit of memory-cli #332.
2. [ ] **Remove Python and the hand-over**: F8 (files embedded from `memory_cli/`), F6 (`Defer`, fallback, `mem-py`, `MEM_IMPL`, probes), F7 (one definition per command line). Each case still handed over is answered, or refused with its cause. Before `tests/parity` goes, the cases that protect behavior become tests of the binary alone; those that only compare with Python are deleted.
3. [ ] **Trim what only imitates Python.** List each imitation with its lines, the advantage it has for a user and a verdict (keep, simplify, delete), then one family per pull request. Start with:

| Candidate | Question |
|---|---|
| `mem-core/src/py` (4,188 lines) | Which of its number, date, text and JSON rules does a stored file need? The rest follows Rust |
| `mem/src/cli` (3,856 lines): option tables, abbreviations, odd number spellings | Is clap alone enough? |
| `mem-core/src/yaml` (1,222 lines) | Reading old records stays; must new ones copy PyYAML's layout? |
| Error texts and quoting in Python's style, `crt_errno`, Win32 wording | One plain message of our own |
| Crates rejected only for a byte or order mismatch: dunce, path-clean, walkdir/ignore, pulldown-cmark, shlex, wait-timeout, tempfile persist, os_str_bytes, jiff parsing | Evaluate again. `which` stays rejected (security: it accepts relative `PATH` entries) |
| `\\?\` stripping in `files.rs` | Does any rule beyond ours matter to a stored path? |
| Order of effects, double planning, files read twice, kept only because Python did so | The simplest order that is safe |

4. [ ] **Technical debt**: what is still open in the [quality](../../studies/2026-12-22-memory-cli-rust-audit-quality.md) and [performance](../../studies/2026-12-22-memory-cli-rust-audit-performance.md) audits, and:
   - deferred refactors: C14 one request context, C3b one JSON value type (duplicate keys differ today), C10 one journal rollback helper; two writers of indent-2 JSON; settle verdicts keep their own JSON grammar; the `cfg!(windows)` error wrapper copied in six places;
   - F5, the rest: a crash in the middle of a command that writes several files is not covered (only an error is, `platform/store_write.rs`);
   - deferred tests: clap-definition tests, `store_history` git argument asserts;
   - open questions with a user effect: a store push is not killed with its parent on SIGTERM, SIGINT or SIGHUP, and the fetch runs before the push lock (`store_history/sync.rs`); the YAML loader may accept a `%FOO` line that 0.9.1 refuses (step 1 tells); a line break inside a frontmatter value goes to Python, which keeps only its first line: refuse it or store it whole, never copy that loss.
5. [ ] **In-depth review of the result**, last, so that nobody reviews code about to be deleted. Parallel narrow reviews, one focus each: behavior per command family; error and edge paths (refusals, partial writes, rollback, non-UTF-8, Windows error text); input handling and file safety (`security-reviewer`); architecture and module boundaries (`architect`); test and CI coverage (`qa-engineer`); docs against code.

Limits:
- A trim may change wording, order of output or an odd accepted spelling. It may not change what is stored, lose data, weaken a refusal that protects a write, or change exit codes and output that the plugin or its hooks read. A change a user would notice gets a CHANGELOG line.
- A format change in stored files is not a trim: it needs the owner's decision and a migration.

Check: step 1 passes again at the end; `rg 'mem-py|MEM_IMPL|Defer'` finds nothing in `rust/`; the build works with `memory_cli/` absent; every medium or high finding is fixed or ruled on here; the full suite is green on the three OSes; the line count is reported before and after with the same script (no target: lines are a signal, not the goal). Done criteria 1 and 4 of this plan (difference from Python, fallback for unported commands) end with step 2.

**Owner, 2026-12-26:** until the first Rust release has run for a while, 0.9.1 must still be able to read and use a store the binary wrote, so that going back is only reinstalling it. This covers the files of the store and nothing else: error texts, output, wording and spellings owe 0.9.1 nothing. Step 1 checks it by running 0.9.1 on the copy after the binary's writes.

## Task 13: Release

- [ ] **Wheels**: today the workflow builds the host architecture per OS and refuses plain `linux_*` wheels, which PyPI rejects. Build manylinux and musllinux wheels, and settle with the owner which ARM ones.
- [ ] **Speed**: done criterion 2 measured and recorded in the review study.
- [ ] **Merge to `main`**: done criteria 1, 2 and 4 hold, the full suite is green on the three OSes, and the owner approves.
- [ ] **Rehearsal** from `main`, after the merge and before the tag, because the workflow publishes to TestPyPI only from there: install on the three OSes, Windows included, and run the plugin's host suite.
- [ ] **Release** together with the plugin, whose `cli-min-version` rises. A real Windows session of Claude Code runs the hooks once.

## Task 13b: Distribution channels

After Task 12z step 2: `mem-core` as a library and `mem` as a binary on crates.io, and one standalone binary per OS on GitHub releases. Check: `cargo install` and a downloaded binary run the plugin's host suite without Python.

## Task 15: Work after the port (owner, 2026-12-26)
Outcome: after the release, the improvements and pending fixes that waited for the port are built, once, in Rust. Each source keeps its own items; this list only says where they are:

- [ ] memory-cli #373, the evolution: nearest memories, refine instead of add, syntheses that nobody proposes. Study: `docs/studies/2026-12-26-repeated-lessons.md` in memory-cli.
- [ ] memory-cli #326 and its sub-issues: behavior to decide, cleanups, flaky tests, charsets and PDF on Windows, stores ten times larger. First strike what Task 12z already solved or made moot.
- [ ] The memory and `memory-cli` rows still open in [docs/backlog.md](../../backlog.md).
- [ ] A typed search `Query` model (filters, scopes, fields, ranking) that the command line parses into and the engine alone executes (owner, 2026-12-07, not scheduled). A file-system trait for pure unit tests waits with it.
- [ ] Hooks stop being commands of their own (owner, 2026-12-10, details to confirm): each event is an ordinary command, and one adapter, `mem hook`, reads a table shipped by the plugin. Shape and reasons: [history](done/2026-12-05-memory-cli-rust-port-history.md), "Post-port proposal".

First step: read these sources once, drop what is done or moot, and give the owner one ordered list: faults that can lose or hide data, then #373, then the rest.

## Owner decisions in force

| Date | Decision |
|---|---|
| 2026-12-05 | The port lives in `rust/port`; `main` merges into it after each of its releases; it reaches `main` as one release with the owner's approval. The installed CLI never breaks |
| 2026-12-06 | No partial release |
| 2026-12-08 | The pipelines are ported too (done: #370, #371) |
| 2026-12-15 | A store is used from several OSes: whatever is written into it is OS-neutral (memory-cli #332) |
| 2026-12-16 | `fetch-sources`: rustls with ring and bundled roots; the test feature `loopback-seam` stays out of a release |
| 2026-12-17 | Same functionality, not the same bytes. A corrupt or odd input gets a clear refusal and no write |
| 2026-12-24 | The driver decisions of § Wave 2b; stores ten times larger wait until after the port (#326) |
| 2026-12-26 | Parity with Python ends at Task 12z; stores stay compatible, and 0.9.1 can read them until the release has settled. Evolution (#373) after the port, once, in Rust |

Decisions of detail and accepted review findings: [decisions](2026-12-18-memory-cli-port-decisions.md). Working rules for implementers, tests, CI and machine load: [rules](2026-12-18-memory-cli-port-rules.md).

## Risks

| Risk | Rating | Mitigation |
|---|---|---|
| The trim changes how an existing store is read or written | high | Task 12z step 1 before any trim, and again at the end |
| Tests that protect behavior disappear with `tests/parity` | high | Task 12z step 2 converts them first; `qa-engineer` reviews what is left |
| The release matrix has never been exercised | medium | Task 13 rehearsal; start the wheel work before the close ends |
| The hooks have not run in a real Windows or Codex session | medium | One real session before the release |
| Drift: a fix released from `main` misses the port | low | `main` merges into `rust/port` after each release |

## Loose ends

- [ ] Known flakes: Windows, `mem-py.exe` not found beside the binary (moot at 12z); macOS, `test_a_part_over_files_that_changed_warns_after_the_write[second-path]` and `test_search_cli`; three `test_research_run.py` lines in `tests/ratchet-flaky.txt` that also hide a real failure; the fake `claude` counts its calls without a lock.
- [ ] macOS: `session-end` with a variable that is not UTF-8 was never looked into; the saved case is `~/.cache/memcli-macos-nonutf8-test.py`.
- [ ] Windows: whether the drivers have tests for interrupts, standard input and detached children (`qa-engineer` in 12z step 5).
- [ ] GitHub issues: #150 with #151 to #209, and #327, are open though their work is done or replaced by 12z. Close them with the merge of 12z step 2.
- [ ] Local branches `rust/k3-interrupt-pr` and `rust/task14r2-run`: look whether their commits are in rust/port, then delete them.
- [ ] Owner: may the plans branch `docs/rust-port-task11` be pushed? It exists only on this machine.
- [ ] Owner: one global memory (`google-antigravity-loads-agents-md-gemini-md-and`) shows link syntax as an example and `mem check` reports it as a broken link; recommended: write it as code.
