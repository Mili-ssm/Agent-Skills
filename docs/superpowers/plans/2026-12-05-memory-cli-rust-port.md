# memory-cli Rust port: plan (open draft)

Status: in progress · Open draft · Date: 2026-12-05 · Evidence and verdict: [Rust port review](../../studies/2026-12-05-memory-cli-rust-port-review.md)

Draft rule (owner): re-review and expand this plan right before Phase 1 starts; tasks name outcomes and checks, not steps. Phase 0 tasks are pull requests to memory-cli `main`; from Task 4 on, each task is one pull request into the port branch.

## Where to resume

**Resume here (2026-12-11, night).** Theme: `synthesis` refusals answered natively (largest rust-only gap, 199 Linux failures; they were native subcommands that handed Python's refusals to `mem-py`, not unported ones). Merged: #231 (preflight argv; evidence comment on #154), #232 `add`/`append` (rust-only `test_synthesis_add_cli.py` 99 → 33 failures, the 33 are hand-over tests; evidence comment on #191). #232 lessons: a parity test that forces a hand-over with a refusal breaks once that refusal goes native (`test_fallback_relay_cli.py` now defers on a lone CR); on Windows, Python's `open` prints the C runtime text, so use `files::open_message` (new), not `os_message`.

**Update (2026-12-11, late night):** #233 merged 4d7f804 (after a Windows fix: `Path.mkdir` failures print `[WinError N]`, in `synthesis new` and `note new`), #234 split refusals merged 66bd723; evidence on #191. Hand-over kinds split into 0a plumbing (typed `Deferral`, mem dispatch `Option<i32>` → typed result, stderr line when `mem-py` is missing, harness + `port_coverage.py` by kind; brief /home/mili/.cache/memcli-handover-0a-brief.md, worktree /home/mili/.cache/memcli-handover, branch rust/handover-kinds; implementer running), 0b read-path reasons in the mem crate, 0c classify the ~270 mem-core `defer` sites (seed: gap data). Items 1–2 below are done.

**Open, in order:**
1. **PR #233** `new`/`attach` (rust-only: new 35 → 12, attach 18 → 13). Reviewed (one medium finding refuted by a run). CI was slow (runner queue) at session end. First step: `gh pr checks 233`; merge when green (`gh pr merge 233 --squash`); then `git worktree remove /home/mili/.cache/memcli-syn-new && git branch -D rust/synthesis-new-attach-refusals`; evidence comment on #191 (pattern: the #232 comment).
2. **Branch `rust/synthesis-split-refusals`** (pushed, no PR; worktree /home/mili/.cache/memcli-syn-split; commits f95dc37 + fe689da on top of 88794fe = #233's commit). `split` refusals native (rust-only parity file 28 → 14; `test_split_auto.py` 20 failures stay: 19 are `mem curate --notes` handing over, 1 is `--status` with a receipt). Reviewed; full `MEM_IMPL=rust` parity + architecture 8941 passed. After #233 merges: `git rebase --onto origin/rust/port 88794fe`, rerun the synthesis parity files, push, `gh pr create --base rust/port` with `Refs #191`.
3. **Next implementer: hand-over kinds** (owner decision 2026-12-11, first item of the roadmap to 90–95 %): every deferral carries a kind, `Unported` (behavior missing) or `ByteExact` (Rust could answer but defers only to copy Python's exact text), plus its existing reason (`defer(kind, why)`, ~270 sites in ~44 files; read paths that defer without an `Outcome` get a reason too). Shown only when the hand-over fails (no `mem-py`, i.e. `MEM_IMPL=rust-only`): `mem: hand-over (unported|byte-exact): <why>` instead of the generic launcher message; with `mem-py` present the hand-over stays silent (no product flag, ruling 2026-12-11). `scripts/port_coverage.py` and the CI summary group failures by kind: this is the Task 12y trigger metric and its cleanup list. Seed the classification with the gap analysis of 2026-12-11 (below; data /home/mili/.cache/memcli-gaps-2026-12-11/). Start after items 1–2 (it touches many files); review the classification, since a wrong kind skews the metric.
4. **Then the roadmap to 90–95 %** below (`integrate`, brief ready at /home/mili/.cache/memcli-syn-integrate-brief.md, belongs to R9).

**Roadmap to 90–95 % (gap analysis 2026-12-11, rust/port bfb1198, Linux rust-only 2271 failures, each attributed to its first hand-over argv; data /home/mili/.cache/memcli-gaps-2026-12-11/).** Classes: functional 1501 (66 %), byte-only 616 (27 %, left for 12y), harness 154 (7 %). All functional + harness items ≈ 93.8 % ceiling; realistic 85–92 % (tests with two blockers). Order: S items first, then M, then L; one implementer at a time, one command family per brief.
| R | Item | Class | Linux tests | Size |
|---|---|---|---|---|
| R1 | `mem-settle run` reads its installation without `mem-py` (`driver/settle.rs`) | harness | 94 | S |
| R2 | Refusals (secret, forbidden term, bad `--until`/`--for`/`--seen-on`) via `screen_refusing` in remember, new, confirm, forget, triage, project-synthesis, settle apply | functional | 91 | S |
| R3 | Small unported commands: `signal`, `promote`, `settle ack`, `history init`, `install-command`, `projects list/children/add/remove`, `project-synthesis list/confirm`, `terms remove` | functional | 50 | S each |
| R4 | `remember`/`observe` variants (`--for`, transcript origin, stdin body, short forms, outside-git refusal) | functional | 113 | M, after R2 |
| R5 | `curate` forms (`--new-since`, `apply [--safe]`, `--all`, scopes) + split-auto, case-log | functional | 112 | M |
| R6 | Hook events and `session-index`/`compact-log` forms (incl. Codex host) | functional | 115 | M |
| R7 | `settle apply` other verdicts, `undo`, `due`, first use, codex runner | functional | 59 | M |
| R8 | `history commit` non-repo stores, push list, merge marker, `store_sync` | functional | 54 | M |
| R9 | `synthesis edit/rename/remove/detach/refs/topics/list` + reference pipeline; variants of new/add/attach/append/integrate, `split --undo/--recover`, `new knowledge/literature`, `project-synthesis add` | functional | 99 + 163 | M–L |
| R10 | `note edit/confirm/dispute`; `passages`, `related`, `fetch-sources` (network), `search-eval` | functional | 41 + 21 | M |
| R11 | `import`, `import-recover`, `unify` | functional | 38 | M–L |
| R12 | `projects link/unlink` move variants | functional | 41 | M–L |
| R13 | Parent/child/linked-project writers and readers (handles in parents, auto-link, `--project`, `--all-projects`) | functional | 140 | L |
| R14 | Partial variants across ~15 memory commands (confirm, forget, restore, move, merge, supersede, distinct, triage, memory edit, memories, rules, show handles, stats, rename, check, review) | functional (~⅓ may be byte-only) | 364 | L, after R2, R13 |
| R15 | Preflight tests unblocked by R4/R9 | harness | 52 | S |
| — | Byte-only, for 12y: broken-YAML `skipped` wording (118), argparse wording and JSON/YAML/Unicode quirks (387), path/env wording (111) | byte-only | 616 | — |
Uncertainties: class boundaries partly keyword-based (150–200 tests may be byte-only, mostly in R14); attribution is by first blocker; Windows/macOS not analysed (Windows `init` 184 unclassified). The hand-over kinds item replaces this one-off analysis with a CI metric.

**Deferred lows:** the `cfg!(windows)` `Win32Error::wrap` is copied in six places (`rename.rs`, `split/apply.rs`, `platform/files.rs`, `synthesis.rs` and `new.rs` mkdir, the last two added by #233's fix 13b68a2): one helper, and an audit of every other `create_dir*`/`spawn` caller (Task 12z); `crt_errno` maps only Win32 codes 2, 3, 5 (port-wide; e.g. 32 sharing violation prints Win32 text where Python prints `[Errno 13]`); in the split parity table `sources-that-miss-a-moved-note` names two different shapes (DEFERRED and REFUSED rows); `split/apply.rs` defers after a rollback (check it against the no-write rule).

**Pitfall:** implementers hit the 60-turn cap twice on one-command refusal briefs (~300–800 lines); resuming with "finish in 15 turns, commit, report" worked both times. Keep the ~45-turn budget line in every brief, and split by refusal family if a command is larger.

**Resume here (2026-12-11, evening).** Merged today: #218–#230 (G2a/G2b, Windows stats, CI shards, `MEM_IMPL=rust-only`, ratchet gate, port-coverage table #228, `init` embedded templates #229, native answers without a store #230). Child issues updated for #229/#230 (20 evidence comments + #177; no boxes ticked: no variant is native on all 3 OSes yet; `find` #154 still needs its comment, with #231's evidence).

**Open: PR #231** (`tests/preflight-valid-argv`, worktree /home/mili/.cache/memcli-preflight-argv): valid argv for 7 preflight rows; reviewed, one comment finding fixed (066c948); CI was running at session end. First step: `gh pr checks 231`; merge when green (`gh pr merge 231 --squash`), then `git worktree remove /home/mili/.cache/memcli-preflight-argv && git branch -D tests/preflight-valid-argv`, and comment on #154 (`find` native without a store: `test_a_world_without_a_store_is_answered_by_the_binary_alone[find::run]`).

**Progress measure**: CI job `port coverage` summary (per OS, Δ vs rust/port); after #230: Linux 76.2, macOS 76.2, Windows 75.0 % (first CI measure 73.3/73.3/73.1). Rebuild locally: download `port-junit-*` artifacts of a run, `scripts/port_coverage.py --json`, `scripts/port_summary.py`.

**Next** (ordered by the gap table; owner: CI speed > quality > issues; porting order free): (1) `mem synthesis` (~199 rust-only failures, largest gap); (2) `search` remaining variants (143); (3) `init` on Windows (184 Windows-only), `remember`/`project-synthesis`/`new`/`synthesis new` in a world without store or project (the 4 `BINARY_HANDS_THE_CALL_OVER` rows), `confirm` 52, sandbox 62; (4) the 11 Python-only commands; (5) Windows hand-overs (hooks, `diagnostics`, `stats --orphans`); (6) pipelines (Task 14); (7) ratchet phase 4 from ~2026-12-18; macOS shard rebalance; port-coverage trend; (8) Task 13. Flakes to watch are listed under § CI speed (macOS project-synthesis racy-git, Windows init launcher). The notes below are history.

**Resume here (2026-12-10, night).** Merged: #141 11d2a (`post-compact`), #140 R2b (`mem-settle run`; macOS py3.15 needed one rerun for the known 300 s `uv build` timeout). PR #142 11d2b (`session-end` native; the detached `--tail` stays Python and starts commit, `mem-auto`, `mem-settle`) reviewed plus one fix round (tests only); merge when green. Ruled in review: Python's `handle` starts only capture and tail, so the native hook does too; `harden_env` is Windows-only and Windows defers. Low left: no parity case for the session-end deferral on Windows. PR #142 then failed on macOS only: `test_session_end_with_an_environment_that_is_not_text_goes_to_python_whole` (binary exits 0, empty stderr, starts neither mem-py nor a child; Linux passes). Likely a real macOS bug in part 1's non-UTF-8 guard (`hooks/hook.rs`). Owner ruling 2026-12-10: the test leaves #142 (saved verbatim at /home/mili/.cache/memcli-macos-nonutf8-test.py) and the macOS bug gets its own investigation PR (open item; needs macOS CI iterations). #143 native `compact-log` merged 2026-12-10 04:12 (help follows the native clap convention; deferred lows: logged elapsed time starts after the stdin read). #144 native `protocol` + `diagnostics` merged 06:14 (review fixed an `iso_stamp` panic on non-ASCII and made Unix `is_executable` use `access(2)` X_OK like Python; CI caught `--help` deferring on Windows: help must be decided before any Windows deferral). In progress: `lifetimes` (brief /home/mili/.cache/memcli-12lt-brief.md). Then the rest of item 2. Pitfall: a two-command brief (12dg) hit the implementer's 60-turn cap; one command per brief.

**Earlier note (2026-12-10, session handoff).** Merged since the note below: #136 12j2 (`synthesis split --preview/--apply`), #137 11d part 1 (`history commit --hook`, `session-start-sync`, `pre-compact`), #138 R2 part 1 (`mem-settle status`/`ack`), #139 (de-flaked capture drain test).

Open PRs; their CI waiters died with the session, so check them first (`gh pr checks N`, wait on `gh run view <id> --json status`):
- **#140 R2b**, native `mem-settle run`, branch rust/task14r2b, worktree /home/mili/.cache/memcli-14r2b. Reviewed (code against Python, tests) plus one fix round. It also raises the CI `test` job timeout to 45 min, because macOS reached 30. Last push 4af5afe fixes a test-harness race: xdist workers copied `target/fast/mem-settle` while another worker relinked it; `process_mode._build_rust_binaries` now keeps private per-process copies and retries. Merge when green.
- **#141 11d2a**, native `mem hook post-compact`, worktree /home/mili/.cache/memcli-11d2a. Reviewed plus one fix round. Merge when green; if it conflicts after #140, rebase.

Next:
1. 11d2b `session-end`: the brief is ready at /home/mili/.cache/memcli-11d2b-brief.md. Create worktree /home/mili/.cache/memcli-11d2b from origin/rust/port after #141 merges.
2. `compact-log` (its logic was ported in #141) and the light unported commands, in small PRs: `passages`, `related`, `topics`, `stats`, `review`, `search-eval`, `rename`, `note`, `import`, `import-recover`, `unify`, `promote`, `lifetimes`, `signal`, `protocol`, `diagnostics`, `fetch-sources`.
3. Gaps in ported commands: `curate --done/--notes/--new-since/apply`, `search` YAML wording, the other `history` and `projects` subcommands, native hooks on Windows.
4. The mem-auto design note (curator, synthesize, integrate, split), reviewed before code; then the pipelines one per PR; R4 Codex (`security-reviewer`).
5. Done criterion 2: measure the SessionStart p95 in CI.
6. Task 13.

Tracking (owner, 2026-12-10): GitHub issue #150 and its children #151–#209 (one per route or hook event) are the progress record. Every port PR says `Refs #<child>`. On merge, the child gets a variant table with its evidence (the parity file at the merge commit, and the CI run with the 3-OS legs), and the checklist items the evidence covers get ticked. #195 is the template.

Open gap (found 2026-12-10 while backfilling the issues): tests/parity/test_compact_log_cli.py, test_protocol_diagnostics_cli.py and test_hook_start_cli.py skip Windows wholesale, so Windows has no evidence for those commands. `mem protocol` runs natively on Windows with no Windows test. Being fixed in task 12wd (brief /home/mili/.cache/memcli-12wd-brief.md). Rule for new briefs: a module-level Windows skip is not allowed; skip single cases, with a reason.

**Found 2026-12-10 (#210 probe): Windows newlines.** Python's text-mode stdout and stderr write `\r\n` on Windows; the binary wrote `\n` for every native command. The shared parity helper compares with `text=True`, which hid it. The fix is in progress on #210's branch: the binary translates where Python writes text mode, and not where Python writes `.buffer` bytes. Follow-up: switch the parity helper to byte comparison on Windows, so every native command is re-proven. Until then, no "verified on Windows" tick rests on a text-mode comparison.

**Issue-closing backlog (audits of 2026-12-10, #152 #153 #172 #179 #184 #194 #201–#206).** Levers ordered by how many issues each unblocks:
1. **Windows `installation::install()` returns `None`.** It blocks native hook starts (#203, #205, #206), `init` (#194) and parts of `stats`. Fixing it once is the biggest lever (M–L).
2. **Owner decisions, 2026-12-10.** At the end of the port, help and parse errors print clap's own text, pinned by native goldens, with Python's exit codes; argparse wording is not reproduced. The guards below get a design note before any code.
   **Shared guards that hand over everywhere.** Sandbox, a bad clock pin, a refused protocol, non-text argv or env, and parse errors are a fallback box in almost every child. Making them native is one design decision across commands (clap errors versus argparse text; a sandbox mode in Rust). It needs a design note before code.
3. **Small test-only gaps (S), cheap ticks:**
   - parametrize the shared deferral, lock and registry cases over `restore` (#184);
   - a Windows hand-over test for `init` (#194);
   - a Windows-capable closed-stdin harness for `hook session-index status` (#203);
   - a non-text env/argv case in tests/parity/test_hook_cli.py (#201–#206);
   - a Windows case-insensitive and cross-drive `move` case (#179).
4. **Native `--hook` for `session-index` (#172), Windows native hooks without installation (#202, #204), and the remaining per-command error wording:** M–L each.

Ticks so far: #152 2/8, #153 1/6, #172 2/(3+4), #179 3/(3+5), #184 3/(3+7), #195 1/5, #201 1/5. The rest are 0. No child is closable yet, because every one still has fallback boxes.

Working rules from the owner, 2026-12-09/10:
- One implementer at a time. Reviews, CI waits and read-only workers may run in parallel.
- Local runs: `pytest -n 10` alone (`-n 6` per agent when two run), cargo default jobs (owner, 2026-12-10 morning: the night limit of `-n 2`/`-j 2` under `nice -n 19` is lifted; it returns only when the owner asks for a quiet machine).
- Temp folders stay outside /tmp (`--basetemp` and a different `TMPDIR` under /home/mili/.cache), deleted after each run.
- Merging green PRs is authorized for the porting session.

**Earlier note (2026-12-09).** Merged on `rust/port`: #96–#127 (latest: #123 P1 `settle log`/`due`, #124 P5a `distinct` (+ CI timeouts: Windows parity 60 min, Windows full test suite 45 min), #125 P4 `integrate --candidates`, #126 P2 `settle pending`, #127 P3 `settle undo`). Task 14 decided (port the pipelines; subcommands now, drivers later; design note 2026-12-08-memory-cli-pipelines-design.md). #128 P5.1 `settle apply` (merge/nothing rows) merged 2026-12-09 after the Windows/macOS error-text fix: `files::io_error` words a C runtime error as Python does on Windows (winerror 2/3 -> `[Errno 2] No such file or directory`, 5 -> `[Errno 13] Permission denied`; `safe_io::open_error` folded into it) and quotes the path with `repr_str` (Windows backslashes doubled); `oserror_text` undoes `tempfile`'s `{:?}` escapes; parity tests match `[Errno \d+]` instead of Linux's 36. #129 P5.2 `settle apply` supersede/distinct rows merged 2026-12-09 (07f945c; macOS py3.15 needed one rerun for a 300 s `uv build` timeout in tests/packaging/test_wheel.py). #130 P6a merged 2026-12-09: `platform/file_journal.rs` (Rust `FileJournal`, interchangeable with Python's; `base64` crate; refuses repeated and non-UTF-8 paths before any write) and native `synthesis integrate FILE` for all-`append` rows (`notes/integrate/{rows,plan,apply}.rs`; symlinks on every write target and the group are decided before the lock; `files::path_order` gives pathlib order, case-insensitive on Windows; parity file tests/parity/test_synthesis_integrate_cli.py). Briefs and reports: /home/mili/.cache/memcli-14p6a{1,2}-{brief,report}.md. #131 P6b merged 2026-12-09: `unit N` rows native (`notes/synthesis/change.rs` `add_reference` ports `_RefEditor` for `add` only; `validate_section` refusals, non-ASCII/code/CR parts and `%`/`\` links still defer). With it every Task 14 subcommand of the design note (P1-P6) is merged. **Drivers (design note [2026-12-09-memory-cli-drivers-design.md](2026-12-09-memory-cli-drivers-design.md), accepted): merged #132 R0 (`mem-settle` binary, every start routed through it; `resources.NATIVE_ENTRIES` lists the entries with a binary, since Windows venvs hold `.exe` trampolines for every entry), #133 R1 (Claude runner, `mem-core/src/headless.rs` + `platform/capture.rs`), #134 (Release `test-artifact` timeout 50 min). Open PR #138 R2 part 1 (`mem-settle status`/`ack` native); `run` code kept on branch rust/task14r2-run (unreviewed, needs a process-level world with the fake `claude`, design note A6). Gaps track: merged #135 12d2c (`synthesis attach`, `new --part-of`); open PR #136 12j2 (`synthesis split --preview/--apply`, merged with #135), PR #137 11d part 1 (`history commit --hook`, hooks `session-start-sync`, `pre-compact`; `post-compact` and `session-end` still defer). Briefs and reports: /home/mili/.cache/memcli-<task>-{brief,report}.md. Plan edits: worktree /home/mili/.cache/agent-skills-plans (the main checkout is shared with other sessions). Next: merge the open PRs as CI turns green; R2 part 2 (`run`); 11d part 2; then the mem-auto design note.** Known gap (pre-existing, no test covers it): Python's `os.mkdir`/`os.listdir`/`subprocess` failures on Windows print `[WinError N] <FormatMessage text>`, but `create_dir_all` and `spawn` callers of `io_error` are not wrapped in `Win32Error`, so they print `[Errno N]`. Next after P6:  the drivers `mem-settle run`/`mem-integrate run` with their own notes. Waiter pitfall: `gh pr checks` can keep showing `select tests` IN_PROGRESS after the run completed; wait on `gh run view <id> --json status` instead. Other gaps: `search` YAML wording (1.7 %), `synthesis split --preview/--apply`, history commit hook mode, `curate --done` on git stores, 12d2c, 11d. Still flaky: `test_write_lock_cross.py::...[local-app-data]` (identified with `-rf`), `test_search_cli.py` matrix on macOS. Known low items: `screen.rs make_list` empty folder on defer; `move`/`projects link`/`unlink` OS text instead of Python's `[Errno N]` after the first write. Workflow and worker rules: /home/mili/.cache/memcli-port-rules.md (§ Windows-safe fixtures, § Measuring, TMPDIR differs from --basetemp, parity with -rf). Review lessons: each write port lists Python's guards in its brief; reviewers often stop at 20 turns: ask for the report.

**Earlier note (2026-12-07, 10:40).** Merged on `rust/port`: Task 10 (#66–#77), CI speed (#78), 11a (#79), 12a1, 12a2, 12c, 12f1–12f3, 12q1–12q4, 12r1–12r3, 12b1–12b3 (#80–#95). OPEN, CI was running at close: PR #96 (12d1 native `new`, branch rust/task12d, worktree /home/mili/.cache/memcli-12d) and PR #97 (12e1 native `check`, branch rust/task12e, worktree /home/mili/.cache/memcli-12e); both failed `rust dependencies` because of a NEW advisory RUSTSEC-2026-0649 (serde_json: deserializing `RawValue` from a map skips JSON validation), which blocks every PR: first step next session, on its own PR to `rust/port`: `cargo update -p serde_json` to a patched release if one exists, else an `ignore` entry with a reason in `rust/deny.toml` (check whether the port uses `RawValue` at all) and #96 also `test (windows-latest, py3.12)` (not inspected). Both add a row to `rust/mem/src/main.rs` COMMANDS: after the first merges, merge `rust/port` into the other and resolve that one line. Local reruns: #96 3205 passed, #97 3258 passed (`tests/parity tests/architecture`, MEM_IMPL=rust). Next after those: 12d2 (`synthesis new`/`add`/`attach`, `_set_field`, then `--part-of`), 12e2 (`history commit`), then Task 11 (11a2–11d). Native shares: remember 41 %, confirm/observe 90 %, refute 57 %, forget 60 %, restore 50 %, memory edit 66 %. Workflow per subtask: worktree /home/mili/.cache/memcli-<task> from `rust/port`; implementer brief (rules from § Task 12; commit after each green step; ruff check and format over ALL of tests/ and scripts/; `TMPDIR=/home/mili/.cache/pytest-tmp*` because /tmp is RAM; pytest `-n 2`/cargo `-j 4` when two agents run); skeptical review (ask it to deliver before its turn budget); one fix round; own rerun of parity; PR to `rust/port`; CI on 3 OSes; squash merge. Stacked PRs: retarget to `rust/port` BEFORE the lower one merges, check the stacked branch contains the lower branch's last pushed tip, then `git merge -s ours origin/rust/port`. The parity snapshot compares files AND folders: a deferral must create nothing.

As of 2026-12-05: Task 1 done (memory-cli 0.9.1), Task 2 dropped, Task 3 done (memory-cli PR #54: `docs/record-contract.md`, `tests/parity/`), Task 3b done (memory-cli PR #55; parity set 665 of 694 CLI call sites, 95.8%, kill criterion not fired; 169 of 5355 tests `inprocess_only`). Plan re-reviewed 2026-12-05 (§ Re-review before Phase 1). Task 4 done (memory-cli PR #56 into `rust/port`): hatchling build hook ships the Rust `mem`, Python `mem` renamed `mem-py`, Rust `mem` hands every argv to sibling `mem-py` (Unix `exec`; Windows spawn+wait ignoring Ctrl+C); CI green on 3 OSes; Windows kill criterion not fired. Task 5 done (memory-cli PR #57): `MEM_IMPL=rust` runs the parity set through the built binary (CI leg on 3 OSes: ubuntu ~8 min, macOS ~10, Windows ~14); `MEM_IMPL=python` guard; engine children keep `python -P -m memory_cli`; proxy overhead within noise (p50 ~110 ms both, Linux). Phase 1 done. Left from Task 5: Windows Ctrl+C, stdin and detached-child tests; a plugin host-suite case with native `mem`; a test-only parent-budget override (parent-search tests flake in process mode on slow runners). Testing rule (owner): iterate locally; the cross-OS parity legs only for parity/packaging work. Task 6 done (memory-cli PR #58): `mem-core` frontmatter split and YAML loader (Safe, Hub profiles) on `saphyr-parser` plus a YAML 1.1 resolver table; differential tests vs CSafeLoader. Task 6b done (PR #59): `yaml::dump` on `libyaml-safer` 0.3.0 (MIT) plus a representer; acceptance changed by the owner (below). Task 7 done (PR #60), amended: no PyO3, so Rust loads memories and notes natively and hidden `mem __load-memories`/`__load-notes` entries feed differential tests; error records agree on status and field, not on message text where Python's wording varies by version. Measured (release, p50, as processes): 2000 memories Python 172 ms vs Rust 48 ms; 2000 notes 147 vs 25 ms; Rust start 0.6 ms; YAML parsing ~24 µs per memory is the next lever. Phase 2 done. Task 8 done (PR #61): `pairs_by`, curation decisions and note due counts in `mem-core`; fixes float repr on exact ties (Task 6b) and reads file write days in the local zone (jiff, platform tzdb on Windows). Measured p50: corpus pairs_by Python process 58 ms vs Rust 3 ms; 2058 memories 1699 vs 670 ms (pair loop dominates: faster candidates are the next lever). Open before session-start uses Rust counts: port the "no short form" (nofill) decision kind (needs the corroborate fill rules). Task 9 done (PR #62): `mem-core/platform` mirrors `core/platform`, `safe_io`, `write_lock`, `find_claude`; std file locks (no `fs4`), no `unsafe` on Windows; cross-process tests prove Python and Rust locks exclude each other on 3 OSes (flock / LockFileEx). Known limits kept at Python parity: only the last path component is no-follow; `kill_tree` pid-reuse window. Not ported: signal handling, `jobs.state_dir`. Task 10 is split into parts. 10a done (PR #63): `mem show`/`read` for notes native (clap); config resolution in `mem-core/config`; usage log; clap parse errors, interleaved paths, memory args, `--project`, syntheses and unusual env fall back to `mem-py`, so stderr stays exact; help goldens for show/read refreshed (owner-approved), argparse text kept for Python modes. Measured p50: `show` Python 121 ms vs Rust 1.9 ms. 10b done (PR #64): `mem find` native; p50 2000 notes Python 216 ms vs Rust 20 ms, corpus 274 vs 5 ms. Tooling done (PR #65): workspace lints (pedantic, restriction picks, `#[expect]` with reasons), `fast`/`perf` profiles, release keeps `opt-level=3` (measured: `s` saves 0.6 MB but `find` +31%, `z` +122%), cargo-deny and cargo-shear, CI `select` gate (parity legs skip only for docs-only PRs), `scripts/affected.py` maps `rust/`. Suite times 2026-12-06 (`-n 4`, the most this machine takes with one suite at a time): `cargo test` 4.8 s cold, 0.5 s incremental; Python suite 85 s; `MEM_IMPL=rust` suite 338 s, its parity+commands+mem subset 96 s. 10c done 2026-12-06 (PRs #66–#68, #70); 10c3b (#73) made the search CLI matrix run the memory side natively (156 cases; before, a broken fixture file made every memory case defer). 10d in progress (subtasks in § Task 10): 10d1 #72, 10d3 #71, 10d2 #74 merged. 10d4a #75, 10d4b #76 and 10e #77 merged 2026-12-06: Task 10 done; native `mem session-index` p50 42.8 ms vs Python 305 ms on the owner's store copy (users still reach it through `mem hook session-index`, Python until Task 11). CI: memory-cli PR #78 drops the packaging tests from the Windows 3.12 and parity legs (the `wheel` job runs them) and turns Defender's real-time scan off (Windows Python leg 19.6 → ~14-15 min; parity leg unchanged at ~20 min, bound by process spawns; a ReFS Dev Drive for TMP gave no gain). Next: split Task 11 (hooks) into subtasks; memory display and syntheses in `show` still deferred. Known defect found in Task 3, not fixed: `commands.common._set_field` writes only the first line of a multi-line value.

## Goal and done criteria

The `mem` command is a Rust binary shipped as maturin `bindings = "bin"` wheels, installed with `uv tool install memory-cli` as today. Done when:

1. Every ported command passes the CLI-level tests through the Rust binary (`MEM_IMPL=rust`), its unit tests run under `cargo test`, and the differential corpus shows no difference in stdout, stderr and exit code.
2. SessionStart (`mem hook session-index`) p95 ≤ 50 ms on Linux and ≤ 150 ms on Windows CI.
3. The release workflow builds, rehearses and publishes the wheels on the three OSes.
4. Unported commands (the LLM pipelines, Phase 6) still run through the Python fallback with no user-visible change.
5. An in-depth review of the whole port has run and its findings are fixed or ruled on (owner, 2026-12-11: completing the last command does not close the port). Task 12z.

## Owner decisions (2026-12-05)

| Decision | Reason |
|---|---|
| Port on a separate branch `rust/port`; `main` merges into it regularly | The branch keeps receiving Python changes, so the end-to-end tests stay the current parity oracle |
| Parity is proven by the Python end-to-end tests run against the Rust binary; unit tests are Rust-internal (`cargo test`), Python unit tests are not ported | Behavior is the contract; internals are free to differ |
| Goal: Rust's strengths for CLI work, crates that replace hand-maintained code, stronger compile-time safeguards; speed is a side effect | Owner's stated motivation |
| Constraint: the installable CLI never breaks | `main` keeps shipping the Python CLI until the port is complete; every `rust/port` pull request rehearses `uv tool install` of its wheel |

## Branch and sync model

- Repository: memory-cli. Branch `rust/port` from `main`; task branches `rust/<task>` merge into it by pull request.
- `main` merges into `rust/port` after every `main` release and before every phase gate; a sync that breaks parity is fixed before new porting; the hours each sync costs are logged in the review study.
- One version source: `pyproject.toml`; the Cargo version is checked against it in CI (Task 4), so a release bump on `main` merges without a second edit.
- `rust/port` merges into `main` only after Phase 5's gate, as one release, with the owner's approval.

## Parity oracle

The Python suite drives the binary where it exercises the CLI: 665 direct `mem.main(argv)` calls in 100 test files, the helpers in `tests/support/launch.py`, the golden tests (`tests/mem`, `tests/golden`) and the tests that start `mem` as a process. Not every call is a parity signal: 54 of those 100 files also monkeypatch engine internals (`git_run`, `mem_child`, `write_lock`, `sys.stdin`) or pin the in-process clock (`tests/support/clock.py`), which a subprocess ignores. Task 3b measures the real parity set on `main` before any Rust exists; Task 5 then routes that set to the binary with `MEM_IMPL=rust`.

## Crates expected to replace hand-maintained code

| Python today | Crate | Removes |
|---|---|---|
| `argparse` tables in `mem.py` | `clap` (derive) | Hand-written help, validation and dispatch |
| PyYAML + `core/frontmatter.py` | `serde` + `serde-saphyr` | Field-by-field reading and type checks |
| `core/platform/` locks, safe IO, replace | `fs4`, `tempfile`, `rustix`/`windows-sys` | Per-OS branches |
| Process spawning and tree kill | `std::process` + `windows-sys` job objects | `taskkill` and process-group code |
| Logs (`hook_log`, `.hook` records) | `tracing` with a JSON layer | Hand-built log lines |
| Errors as exit codes | `thiserror` / `anyhow` | Scattered exit handling |
| Dates and expiries | `jiff` | Manual parsing |
| Rust unit tests | `proptest`, `insta` | — |

## Gates (every phase)

| Gate | Check |
|---|---|
| Parity | The parity oracle (§ above) green with `MEM_IMPL=rust` for the phase's commands; the ported module has its own Rust unit tests (`cargo test`); differential corpus 0 diffs |
| Quality | `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test` on Linux, macOS, Windows CI |
| Speed | p50/p95 of the phase's commands, Python vs Rust, same machine, recorded in the review study |
| Kill | Listed per phase; one fired kill criterion stops the port and is recorded in the study |

## Phase 0: preconditions on `main` (Python)

### Task 1: Fix the 2026-12-05 audit findings (done: memory-cli PR #52, released in 0.9.1)
Outcome: the 10 medium and ~12 low findings of the 0.7.0..0.9.0 audit fixed on `main` ([audit-fix plan](done/2026-12-05-memory-cli-audit-fixes.md)) (seam leaks, `commands`↔`hooks` cycle, triple busy-retry runner, `harden_env`, CI guards). A clean seam is what the port replaces. Check: suite, Ruff, basedpyright green; import-graph test forbids package cycles.

### Task 2: Dropped (owner, 2026-12-05)
Python levers for SessionStart are not a precondition: the goal is not speed, and the work would be replaced by the port. They return only if the port stops.

### Task 3: Record contract and parity corpus
Outcome: one reference document of the record frontmatter (fields, types, YAML quoting rules) and a corpus generator that builds stores from test fixtures plus synthetic records (no owner data; owner rule: no private data in shared material). Check: the Python engine round-trips the corpus byte-identically.

### Task 3b: Measure the parity oracle
Outcome: on `main`, a fixture swaps `memory_cli.mem.main` (and the `launch.py` helpers) for a subprocess running `python -m memory_cli` when `MEM_IMPL=python-process` is set; a product-level date override (`MEM_TODAY`, documented as test-only) replaces the in-process clock pin for those tests; every file that cannot pass that way is marked `inprocess_only` or rewritten as a process-level test; an architecture test requires the marker on any new test that both monkeypatches internals and calls `mem.main`. Check: the suite passes in both modes; the parity set's size (calls and files) is recorded in the review study.
**Kill:** a parity set under 60% of the 665 calls re-plans the oracle (process-level tests first) before Phase 1.

## Re-review before Phase 1 (2026-12-05)

| Change | Reason |
|---|---|
| Owner: `rust/port` may live long; we are its main developers and sync often | Confirms § Branch and sync model; no change |
| Task 4 drops the `mem-py` PyO3 crate | No task before Phase 6 calls Rust from Python; the fallback is a process (`python -m memory_cli`). Add it only when a Python caller of Rust code exists (YAGNI) |
| Task 4 switches the build backend from hatchling to maturin (`bindings = "bin"`, `python-source`) and renames the Python `mem` console script to `mem-py` | Facts: `pyproject.toml` uses hatchling and `mem = memory_cli.launcher:main`; the binary must own `mem` |
| Task 5 reuses `tests/support/process_mode.py` (Task 3b): `MEM_IMPL=rust` points it at the built binary | The process-mode switch already exists; only its target changes |
| The engine's own children keep `resources.mem_command()` = `python -P -m memory_cli` until their command is ported | Unchanged behavior; Task 5 still decides the final target |
| Local toolchain: rustc 1.99 | Pinned as `rust-version` in Task 4 |
| Task 4 result: maturin `bindings = "bin"` was dropped for a hatchling custom build hook (`hatch_build.py`) | maturin refuses `[project.scripts]` with bin bindings, so `mem-*` became plain-text data scripts that Windows cannot run; uv copies `mem.exe` without `python.exe` on Windows. Real console scripts get uv `.exe` trampolines that embed their interpreter, so the binary runs its sibling `mem-py` with no interpreter discovery |
| Task 4 moved the fallback (sibling `mem-py`, Unix `exec`, Windows Ctrl+C) out of Task 5 | Needed so the port branch's installed CLI never breaks |
| Open, Task 13: Linux wheels carry `linux_x86_64`; publish jobs refuse them until manylinux/musllinux builds exist | PyPI rejects plain Linux tags |

## Phase 1: skeleton

### Task 4: Cargo workspace and CI
Outcome: `rust/` in memory-cli with crates `mem-core` (library) and `mem` (binary, clap) (re-review: no `mem-py`); maturin build of a bin wheel in which the Rust binary owns `mem` and the Python console script moves to `mem-py` (the fallback target; the other `mem-*` entries stay Python); CI matrix Linux x86_64/aarch64 (manylinux, musllinux), macOS x86_64/arm64, Windows x86_64/arm64. Spike first: one wheel holding the bin, the Python package and (if possible) the PyO3 module, or the PyO3 module only in a dev build; the installed binary finds its venv's Python on Windows (where uv copies `mem.exe` into `~/.local/bin`) and macOS (symlinked `current_exe`). Check: wheels install with `uv tool install` on each CI OS, the fallback runs an unported command, and a CI check fails when the Cargo version differs from `pyproject.toml`.
**Kill:** the fallback needs a hand-built interpreter-discovery layer on Windows.

### Task 5: Dispatcher with Python fallback
Outcome: the Rust `mem` handles `--version` and `protocol`, and execs the venv's Python (`python -m memory_cli`) for every other command, passing argv, stdin, environment and exit code through unchanged. `MEM_IMPL=python` forces the fallback. The `MEM_IMPL=rust` switch of § Parity oracle lands here; tests that import engine modules directly keep testing the Python engine only. Decide here which `mem` the engine's own children start (`resources.mem_command()`: today `python -m memory_cli`) so tests prove what ships. Windows has no `exec`: the binary proxies stdin, exit code and Ctrl+C and leaves `mem hook`'s detached children alive; tests cover each, and a plugin host-suite case runs with `mem` as a native binary (its `run.cmd` turns failures into exit 0, so failures must be visible elsewhere). Check: the Task 3b parity set passes through the binary; plugin launchers (`run`, `run.cmd`) still find `mem`; proxy overhead measured.

## Phase 2: records

### Task 6: Frontmatter and YAML parity
Outcome: `mem-core` splits and parses records with `serde-saphyr`, exposed through `mem-py`. Check: property-based differential test (generated frontmatter: dates, `yes`/`no`, octal-looking strings, quoting) against PyYAML `safe_load`, plus the corpus.
**Kill:** a PyYAML divergence that needs a fork or a hand-written parser to fix.

### Task 6b: YAML emitter parity
Owner decision 2026-12-05: records need the same information, not PyYAML's bytes (an LLM reads them). Acceptance: PyYAML Safe and Hub loaders read the same values; a Rust re-emit is a byte fixpoint; readable block YAML; engine-written corpus records stay byte-identical, so the first Rust rewrite of an existing store makes no diff. Accepted divergences: `docs/record-contract.md` § Rust writer (memory-cli). CLI stdout keeps exact parity.
Outcome: records Python writes (`yaml.safe_dump` call sites in `memories/write.py`, `memories/project_move.py`, `commands/edit.py` and others; `width=10**6`, `allow_unicode`, `sort_keys=False`) are re-emitted byte-identically by Rust. Check: corpus written by Python, re-emitted by Rust, bytes equal; the reverse too.
**Kill:** byte parity needs a hand-written YAML emitter.

### Task 7: Memory and note loading
Outcome: `load_memories` and note reading in Rust, used by Python through `mem-py` when `MEM_IMPL=rust`. Check: Python suite green both ways; SessionStart measured.

## Phase 3: hot path

### Task 8: Matching and curation counts
Outcome: `matching.pairs_by` and the due counts in Rust. Check: identical pairs on the corpus; time recorded.

### Task 9: Platform seam
Outcome: locks (`fs4`), atomic replace (`tempfile` + fsync), no-follow opens, owner checks, detached processes with tree kill, the PATH rules of `find_claude`/`resolve`. Check: the `tests/core/test_platform_*` cases ported to `cargo test`, run on Windows CI.

### Task 10: Read commands
Outcome: `show`, `find`, `search`, `index`, `session-index` native in the binary, including the tokenizer, BM25 ranking and settings-file reading they share. Owner decision before this task: keep argparse's help and usage text (clap custom templates) or approve one reviewed refresh of the help/usage goldens (`tests/golden/mem_cli.json`); any other golden refresh stops the phase for review. Check: `tests/commands` goldens through the binary; corpus diff; speed table against 0.9.0's measured 297 ms SessionStart.
Task 10c subtasks (2026-12-06), one pull request each:
- [x] 10c1 (PR #66): note ranking core in `mem-core/notes/search` (term postings, cached link graph); 22 differential tests, scores bit-equal; 2000 notes, 3 queries: Rust 43 ms vs Python in-process 133 ms.
- [x] 10c2 (PR #68): memory side of `search` in `mem-core/memories/search`; 59 differential tests; ~2000 memories: Rust 28 ms vs Python in-process 106 ms. Added `MEM_TEST_PARENT_BUDGET_MS` (test-only, gated by `MEM_TEST_CLOCK=1`), closing the Task 5 leftover. TOML 1.1 syntax in `workspace.toml` defers (tomllib accepts it only from Python 3.15).
- [x] 10c2b (folded into PR #70): linked-project resolution in a reusable `mem-core/memories/locations` (registry, flags, remotes, worktrees); every path where Python writes or prints during resolution defers. Needed because the owner's store links 7 projects. Windows pitfall: `canonicalize` returns `\\?\` paths; `usage::resolve` strips them.
- [x] 10c3 (PR #70, with 10c2b): `mem search` native; defers `--project`, `--all-projects`, `--deep`; 184-case parity test; owner's store copy: 42/42 cases agree, p50 Rust 104 ms vs Python 342 ms. Open: Python `mem-py` crashes on a cp1252 Windows console printing characters outside cp1252 (U+FB01), a pre-existing defect the Rust path does not have; parity tests set `PYTHONUTF8=1`. Lever: the corpus build dominates `search` (~40 ms of 2000 notes); git calls for linked projects add the rest.
- [x] 10c4 (PR #67): `mem index` native, byte-identical READMEs; no write lock and no usage entry, like Python; corpus: Rust 2.5 ms vs Python 130 ms.

Task 10d subtasks (2026-12-06), one pull request each; 10d1 and 10d3 run in parallel, 10d2 after 10d1, 10d4a and 10d4b last (amended after a pre-mortem, 2026-12-06):
- [x] 10d1 (PR #72): rules engine in `mem-core/memories/rules` (`rules.py`: eligible, choose, block in the flat/grouped/digest layouts, index_lines, not_fitted, more_line; the digest file and its topics; `curate._got_worse`); differential test.
- [x] 10d3 (PR #71): session notices in `mem-core/session` (background-run failure lines, settled line, `store_due_lines` with its due cache, history and sync lines, leftovers, parents and children lines); differential test.
- [x] 10d2 (PR #74; CI needed three test fixes: ext4 clamps out-of-range mtimes, Windows has no `time.tzset`, slow runners overran the 0.25 s parent budget in `test_search_memories`, now on the test budget everywhere): due counts complete: the `nofill` decision kind (`corroborate.decide.fill_wont_write`), `read_passes`/`read_marks`, fill attempts, the `PAIR_WORK` budget; differential test against `_index_due_counts`.
- [x] Spike before 10d4 (2026-12-06, owner's store: 1,150 notes, 906 memories, perf profile, p50): Python `mem session-index` 318 ms; Rust pieces as separate processes: rules 26 ms, notices 6 ms, due counts 83 ms (start and load ~34, decisions without pairs ~26, pair loop ~23). Kill criterion fired, but git is not the cost: YAML loading and the curation decisions are. Decision: 10d4a goes ahead (correctness, ~3x faster); 10e below buys the speed before Task 11's 50 ms check.
- [x] 10e (PR #77): session start speed. Kept, each measured: pair candidates on interned sorted ids and a bitset (same pairs, same order, budget charged before the near check), note heads decoded once, a first-byte prefilter before the YAML resolver regexes (a test ties it to every pattern), global load and note count on scoped threads joined in fixed order. Owner's store copy: Rust p50 42.8 ms, p95 52.5 ms (from 94); Python 305 ms. Left for p95: YAML loading ~19 ms, due counts ~14 ms.
- [x] 10d4a (PR #75; owner's store copy: Python 303 ms, Rust 94 ms, 5/5 same-day starts native, registry unchanged): `mem session-index` native (`--list`, `max(limit, 0)`, the fit to 1,500 characters), engine parity plus measured cost; users never run this path (the plugin runs `mem hook session-index` with `MEM_REQUIRE_PROTOCOL=2`), so the 50 ms check moves to Task 11. Repository marks use `tracked_memories` with `failed=frozenset()` (a git failure marks nothing), not search's `marks_of` (marks all). Registry: Python rewrites it on every start; Rust re-emits the bytes `json.dumps(indent=2, ensure_ascii=False)` would write with insertion order kept (`serde_json` lacks `preserve_order`), skips the write when equal, defers when different; an unreadable registry means Python writes nothing, so Rust proceeds. Due-cache miss defers. Any Rust error defers (Python's fallback text and the plugin's differ). `--hook` defers until Task 11. Check: session goldens through the binary; byte fixpoint test of multi-entry, `link`-bearing and non-ASCII registries; real-store copy, kill if Rust defers on more than 1 of 5 same-day starts.
- [x] 10d4b (PR #76; Codex native when `mem` resolves on PATH, defers when the launcher is missing; known limit: Rust's exec check reads mode bits where Python uses `os.access`): the Codex host lines (`MEM_HOST=codex` texts, `launcher_missing` with `shell_mem`); defer until then.

**Kill (after Task 10):** parity bugs still open after two fix rounds.

## Phase 4: hooks

### Task 11: `mem hook` handlers
Outcome: the eight handlers (`hooks/`, ~1.3k lines) native, with the stdin deadline, detached children and logs of protocol revision 2. Check: `tests/hooks` through the binary; done criterion 2, including the 50 ms session start measured on `mem hook session-index` (moved from 10d4). `deferred_to_python` must stop deferring every `MEM_REQUIRE_PROTOCOL` run for `hook`, or the plugin never reaches Rust.

Order (owner, 2026-12-06): no release ships a partial port and development is paused until the port is complete, so order follows CI speed, not user value: after 11a, Task 12 writes go first, by their share of process time in the `MEM_IMPL=rust` suite (measured 2026-12-06 over 11,003 calls, 891 s: `remember` 14 %, `new` 11 %, `history commit` 8 %, `synthesis add` 8 %, `confirm` 6 %, `synthesis new` 5 %, `check` 4 %, `synthesis attach` 4 %; hooks ~0 % because `tests/hooks` run in process); then 11a2–11d. Dropped: routing the Python engine's children through the binary (children are absent from the measured calls, so no CI gain). No PyO3 bridge (Task 7); a Python library API only if a consumer appears.

Task 11 subtasks (2026-12-06, amended after a pre-mortem), one pull request each, in order. Rules for all: the binary chooses native or defer from argv and env BEFORE reading stdin (event, args, `--host`, protocol value); an event not native, an unknown event or a bad `--host` defers the whole call (exec of `mem-py`), and after stdin is read it never execs `mem-py hook ...` (the payload is gone). Under `MEM_REQUIRE_PROTOCOL` the binary runs natively only for values Python's `int()` maps to a revision it serves (` 2`, `+2`, `02`, `0_2` count); others defer. The oracle is the plugin's golden hook runner at process level (`plugins/memory/tests`, `MEM_HOOK_IMPL=mem MEM_HOOK_CLI_BIN=<bin folder>`; a run that fell back to bash fails), because `tests/hooks` call `dispatch.run`/`handle()` in process and `MEM_IMPL=rust` does not reach them; mark them Python-only. Detached children start as `<python> -P -m memory_cli --bin <script>` with Python's `child_env` (PYTHONPATH to the package, PYTHONUTF8 on Windows), so the golden stub intercepts them; the binary learns the interpreter from the shebang of its sibling `mem-py` (POSIX first line; Windows: the shebang the console-script trampoline embeds), and an event that needs a child defers when none is found (11b, the first handler that spawns). Kill waits are bounded by the hook's remaining time (taskkill can take 10 s).
- [x] 11a (PR #79): dispatch core (`hooks/dispatch.py`, `registry.py`: never exits non-zero), the pre-stdin choice and protocol parsing above, `HookInput` with the stdin deadline, host options and store env (`options.py`, `codex_options.py`, `store_env.py`); handlers `offload-policy` (bytes in, bytes out) and `session-index status` (reads stdin, prints the `cli-status` line). Check: golden runner under `MEM_HOOK_IMPL=mem` for these events; process-level byte goldens.
- [x] 11a2 (PR #102; Windows defers every call, since Python spells the default store as a `WindowsPath`: pending for the complete port; `auto_settle` on and a missing store marker defer until `settle log` and `mem init` are ported): `session-env` (writes `CLAUDE_ENV_FILE` with bash `%q` quoting, the `.hook` records of `hook_record.py`, user config files, `mem init` bounded to 3 s, `settle log`, `find_claude`). Kill: any byte difference in a user config file or `CLAUDE_ENV_FILE` reverts it to deferring.
- [x] 11b (PR #104; Claude host on POSIX; Windows, Codex and editable installs' sweep defer; empty-store timing Rust p50 4.7 ms vs Python 120 ms, done criterion 2 on the owner's store copy still to measure): `session-index` hook: status line, failed-check cache, exported options, the detached `mem-capture sweep`, the hook log (`core/hook_log.py`: Python's `json.dumps` separators, key order, `ensure_ascii`; Windows append atomicity), `record_root`; native text from 10d; when the native text defers (due-cache miss, registry change) it runs `mem-py session-index --hook` as a child with the raw stdin bytes, the exported env and the time left of the 4 s, printing the fixed rules text on time-out without waiting on the kill. Check (done criterion 2): p95 ≤ 50 ms with `hyperfine --input` on `cd <root>/hooks; ./run session-index` from a project folder, auto capture on, owner's store copy, N ≥ 50, plus `mem hook` direct and the deferral rate over a simulated day. Kill: more than 1 in 20 starts defer, or a Windows CI hook run over 4.5 s.
- [x] 11c (PR #110): `subagent-start` (the signal text: strong matches of the brief against memories); forwards through the shared fallback.
- [ ] 11d: `session-start-sync`, `pre-compact`, `post-compact` (`compact_log.check`, hook log), `session-end`.

## Phase 5: writes and release

### Task 12: Write commands
Outcome: every write subcommand native (the list comes from `mem --help` at task start: `remember`, `confirm`, `observe`, `refute`, `forget`, `move`, `supersede`, `merge`, `distinct`, `restore`, `promote`, `triage`, `new`, `note`, `rename`, `unify`, `import`, the `synthesis` writes, `curate`/`settle` apply) and the write lock. Check: suite and corpus; concurrent-writer tests on all OSes.

Task 12 subtasks (2026-12-06, amended after a pre-mortem), one pull request each, shared core first (it outranks CI share). Rules for all:
- Oracle: records compared in the canonical tagged form (types and key order kept: Python writes a changed date as a quoted string, `'2026-12-06'`, and an untouched one as a date; parsing through Python hides both), which is the owner's semantic parity of Task 6b; JSON files (`.curation-log` with `t` masked, `projects.json`, usage log) byte-equal; stdout, stderr, exit exact. A Rust write follows Python's sequence of writes one by one (`_confirm_observe` writes up to three times and key order depends on it), never merged.
- Every native/defer choice is made before the first side effect. Stdin (owner decision 2026-12-08, amends the earlier "before reading stdin"): a command may read stdin first and then decide; if it defers after reading, it runs `mem-py` as a child with the read bytes on its stdin, the same argv and env, and passes through its stdout, stderr and exit code (as the `session-index` hook does). Nothing is written before the decision either way. Side effects after the write are ported, not predicted: the project registry refresh writes the bytes 10d4a already re-emits; a command whose child spawn is decided after the write (global `remember` → `settle_state.maybe_start`) defers until 11b's child launch exists.
- Same lock as Python: port `jobs.state_dir`/`data_dir` (`MEM_DATA`, `XDG_STATE_HOME`, `LOCALAPPDATA`, no HOME → the account's home) and prove a lock held by Python excludes a Rust writer under each combination, on all OSes.
- Secrets and terms (`--note`, `--because`: `secret_in`, `terms.py`, a lookbehind the `regex` crate lacks) defer until their own step ports them with a differential corpus.
- Tests pin the UTC wall clock of `t` under `MEM_TEST_CLOCK` in both implementations. Progress is measured locally (per-command process time from the suite's call log, Linux, `-n 4`, plus the deferral count), CI time once per phase: the Windows legs vary 20–30 min.
- [x] 12a1 (PR #80): `update`, frontmatter `join` (BOM, CRLF, closing fence), `log_before`, `state_dir` and the lock, via a hidden `mem __update` differential entry.
- [x] 12a2 (PR #81): plain `confirm`/`observe` native (memory handle resolution, refusals, `lifetimes_for`, `standing_changes`, the registry refresh); `--source`, `--note`, `--by-owner`, `--for` defer.
- [ ] 12f (next, measured 2026-12-06 on the `MEM_IMPL=rust` suite with 12c: only 33 % of `remember` and 14 % of `confirm` calls run natively; most deferrals carry `--global` (565 of ~770 deferred `remember` calls), `--source`/`--origin`/`--short`, and `confirm --by-owner --global` (342 of 561)). `settle_state.maybe_start` returns at once unless the settle flag is `1`, so global `remember` needs no child launch while the flag is off (decided before the write; flag on → defer). Global writes check forbidden terms, so the scans come first:
  - [x] 12f1 (PR #83; security review: no divergence): secret and term scans in `mem-core` (`secret_in`, `terms.py`: hard and soft terms, case and accent folding, the `forbidden-terms` file, the lookbehind pattern via a hand-written check or `fancy-regex`), differential corpus incl. Unicode whitespace and IGNORECASE cases.
  - [x] 12r (owner, 2026-12-06; after #82 and #83 merge, before 12f2; architect review of the layout, three behavior-neutral PRs): owner rulings: one module style, `foo.rs` + `foo/` (lint `clippy::mod_module_files = "deny"`); commands grouped now as the Python package does; `__*` probes stay in the release binary until Task 13b; `tests/parity` stays flat (`scripts/affected.py` `TEST_DEPTH = 3` sends nested tests to a full run).
    - [x] 12r1 (PR #87; also each parity worker runs a private copy of the binary, a relink unlinked the shared one): probes out of `mem/src/main.rs` (merge hotspot: 20 of 23 commits) into `mem/src/parity.rs` + `parity/` with its own dispatcher; `remember.rs`'s `__remember-text` part moves there too.
    - [x] 12r2 (PR #90; DAG `py < yaml < frontmatter < files < config < {platform, usage} < memories < notes < session`): break the `mem-core` cycles: `session/register.rs` → `memories/locations/register.rs`; `usage::resolve` → `files.rs`; `session::now` and `cli.rs` `is_day` → `config`; `py.rs` `yaml::Value` part → `yaml/python.rs`; `pyjson.rs` → `py/json.rs`; a `mem-core/tests/layout.rs` checks the edges `py < yaml < files < config < {platform, usage} < memories < notes < session` and keeps `rustix`/`windows_sys` inside `platform/`.
    - [x] 12r3 (PR #92): pure renames with no branch open (plus a CI check that every tracked `.rs` file is in cargo's dep-info, so an orphan file fails: owner 2026-12-07): every `X/mod.rs` → `X.rs`; commands into `read/{find,index,search,show}` and `memory/{confirm,remember}`; `find`'s shared filter helpers into `read.rs`; boundary checks: no command imports `parity` or another group.
  - [x] 12q (owner, 2026-12-06: review code quality while the port continues; 4 area reviews against the owner guidelines (one abstraction level per grouping, honest functions, reuse, simplicity, LLM navigability), findings in /home/mili/.cache/rust-quality/findings.md; behavior-neutral except 12q1). Order: 12r1, 12q1, 12q2, then 12f2/12f3; 12r2 + 12q4 and 12r3 + 12q3 at the next points with no branch open.
    - [x] 12q1 (PR #84; three real defects fixed: float repr ties, `version_list` empty short, usage `outside` incl. an unreadable cwd): possible parity bugs: `py::repr_float` lacks the round-half-even tie fix of `yaml/emit.rs` `python_repr` (one function, tie test); `version_list` twins differ on an empty short; `usage::outside` vs `resolve`; one surrogate stand-in helper.
    - [x] 12q2 (PR #86, replaces #85): shared write-command core before 12f2/12f3: one settings-stack loader (`confirm/lifetimes.rs` and `search/lifetimes.rs` differ only in leniency); a shared helper for defer/done, the write lock, the registry refresh and the usage line, so `remember` stops importing `confirm`; split `remember::prepare`.
    - [x] 12q3 (PR #92): a pure `plan` per command as in `hook.rs`; `cli::emit` (broken pipe ×7) and `cli::parse` (clap preamble ×4); tables in `main.rs`; `read/args.rs`.
    - [x] 12q4 (PR #91; Windows open errors now report the C runtime errno text, as Python's `os.open`; 12q4a dedup + types, 12q4b effects injected; no const candidates found; owner suggestions 2026-12-07, applied selectively: a table or value built at start-up (`OnceLock`, lazy init) that could be fixed at compile time becomes `const`, measured with hyperfine on start-up; hidden effects (clock, TZ, PATH, env) injected through small traits or closures; generics on hot paths, `dyn`/fn pointers for tables): one `Unsupported`; `Memory.scope` typed; duplicate helpers (newlines, squash, civil dates, bounded read, `quarantined`, notes `get`/`title`/`in_fence`); hidden clock/TZ/env reads injected; doc fixes.
  - [x] 12f2 (PR #88; native share of `remember` 33 % → 41 %; 384 of 474 remaining deferrals are `--origin transcript`, which needs the session port and 11b): `remember --global` (settle flag off) and `--source`, `--origin`, `--short`, `--outcome`, `--seen-on`, `--until`/`--valid-until` as far as they match exactly.
  - [x] 12f3 (PR #89, stacked on #88; native share of `confirm`/`observe` 14 % → 85 %): `confirm --by-owner [--global]`, `--source`, `--note`, `--for`, `--until`.
  Local note: 4 `tests/capture` cases fail in `MEM_IMPL=rust` on this machine on `rust/port` too (CI passes them); likely the real `claude` on PATH.
- [x] 12b: `refute`, `forget`, `restore`, `triage`, `memory edit`, and the secret/term scans that `--note`/`--because` need.
  - [x] 12b1 (PR #93; native share refute 57 %, forget 60 %, restore 50 % — most restore deferrals undo a move): `refute`, `forget`, `restore` (handle-based writes on the `memories/command` core, as `confirm`; `--because` scanned like `--note`).
  - [x] 12b2 (PR #94; also: parity snapshots compare folders, which caught `remember` taking the lock before a record-based deferral): `triage` (hold, accept and refusals native; a reject that writes defers).
  - [x] 12b3 (PR #95; native share 66 %): `memory edit` (needs: terms scan after status/short refusals in `act.rs`, an `action` key in the usage entry, post-write stderr, `_guard_shrink`, undo on failure; `--body-file`, `--reword-failed` and the settle flag defer).
- [x] 12c (PR #82): `remember` (auto-link through `project_root`, `.git/info/exclude`, registry; global scope defers until 11b).
- [ ] 12d: `new` (templates, names, link part), `common._set_field` (keep its multi-line defect visible as a deferral), `synthesis new`/`add`/`attach`.
  - [x] 12d1 (PR #96; Windows `[WinError N]` for a failed `os.replace`): `new` (literature, knowledge, research; `--body-file` and `--part-of` defer).
  - [x] 12d2a (PR #99): `synthesis new`, `common._set_field` → `frontmatter::set_field` (no caller yet; multi-line values are an error the caller defers on).
  - [x] 12d2b (PR #101; native share 22 %: 362 of 386 deferrals carry references `[..]` in the body, so the re-scope criterion fired): `synthesis add`/`append` for bodies without references.
  - [x] 12d2b2 (native share 22 % → 61 %, 302 of 495): references in `synthesis add`/`append` bodies (`units._parse`: references, orphans, unlisted references).
  - [x] 12d2b3 (PR #105; signal relay in `platform/relay.rs`, `libc` as a Unix dependency of mem-core; macOS test legs got 30 min): read-then-forward stdin (owner decision 2026-12-08): a shared fallback that runs `mem-py` as a child with the read stdin bytes; then `--body-file -` native in `synthesis add`/`append` (170 of the 193 remaining deferrals) and the other `-` body readers (`memory edit`, `new`, …).
  - [ ] 12d2c (after 12d2b, same module): `synthesis attach`, `new --part-of`.
  - [x] 12d3 (PR #112): `new --body-file PATH|-` and `synthesis new --summary-file PATH|-` (90 % and 83 % of their deferrals), covering and `check:` hints; a check guard defers before writing unless the store's `check` is judged.
  Measured 2026-12-08 (`MEM_IMPL=rust` full suite through a timing shim, 14,301 calls, 1,582 s; `__*` probes are test-only): remember 9.9 % of process time (49 % still deferred: `--global --origin --reach --weight` and repeated `--source`), history commit 6.9 % (89 % deferred: 94 of 105 sampled deferrals carry no flag, so the store-state guards, most likely `check` that cannot judge syntheses), search 3.7 % (44 %), confirm 3.2 % (18 %), init 2.1 %, curate 1.7 %, synthesis integrate 1.6 %, settle pending 1.1 %, synthesis split 0.7 %, memories 0.6 %, projects link 0.6 %, move 0.5 % (all 100 % Python). Order from this: 12e3, 12f4, then by the next measurement.
  - [x] 12e3 (PR #107; all 341 of check's stops came from the `syntheses/` rule): the rest of `check` (syntheses, YAML errors, `docs/requirements.md`), to unlock `history commit` (confirm the deferral reason first).
  - [x] 12f4 (PR #106; native share 41 % → 86 %): `remember` with `--reach`, `--weight`, repeated `--source`, `--origin` (transcript after 11b), `--global` combinations as far as they match exactly.
- [ ] 12e: `history commit` (`core/store_history/commit.py`, `git_run.py` timeouts; push stays Python) and `check` (read-only).
  - [x] 12e1 (PR #97; paths walk as `posixpath.realpath`, keeping the spelling given): `check` (rules ported; YAML errors, syntheses and `docs/requirements.md` defer).
  - [x] 12e2 (PR #100; validation after `git add -A` as Python; pipe reads bounded by the git deadline): `history commit` (no hook mode, no push).
- [x] 12g (PR #109): `init` native, incl. editable installs (hatchling `_editable_impl_*.pth`); defers on code `.pth` lines, `.start` files, several candidates, or a PYTHONPATH whose first `memory_cli` is another.
- [ ] 12h: `curate`. [x] 12h1 (PR #111): the read-only queue (plain, `--project`, `--global`). Open: `--done` (marks, pass dates, store commit), `--notes`, `--new-since`, `apply`.
- [x] 10g (PR #114): `memories` and `rules` (read-only forms). [x] 10h (PR #113): `search --deep`. [x] 10i (PR #115): `session-index` registry write.
- [x] 12i (PR #116): `move` (parent or registered child) and `merge`. [ ] 12j: `synthesis split`: [x] 12j1 (PR #117) `--status`, `--candidate`; open: `--preview`, `--apply` (port `prepare_split`). [ ] 12k: [ ] 12k1 (PR #118) `projects link`; open: `project-synthesis add`.
Kill: a type or key-order difference on an engine-written record after a Rust write stops that subtask; one lost update in the cross-implementation lock test stops all native writes; more than 10 % of `MEM_IMPL=rust` calls to a ported command still deferring re-scopes it.

Post-port idea (owner suggestion 2026-12-07, not scheduled): a typed search `Query` model (filters, scopes, fields, ranking) that the CLI arguments parse into and the engine alone executes; a query DSL would then be one more parser into it. A store-wide filesystem trait for pure unit tests likewise waits until after the port.

Post-port proposal (owner 2026-12-10, open; recommendation recorded, details to confirm before work starts): hooks stop being commands of their own.
- **Shape.** Each hook event becomes an ordinary command with options: `session-index`, `signal`, `compact-log`, `history commit`, a detached `settle`/`auto` start, and pre-compact's instruction as plugin text. One generic adapter, `mem hook`, runs in one process. A data table shipped by the plugin maps event → command, payload fields → arguments, and output → the host's wrapping.
- **Output.** Plain text stays the default, because the LLM is the reader. `--json` is added only where a program needs the fields.
- **Why.**
  - Commands stay reusable by skills and agents.
  - Host differences (Claude, Codex, Copilot, Antigravity) live in data, not code.
  - Wording iterates without a CLI release.
  - It keeps one process and the CLI's hook guarantees (never a non-zero exit, stdin deadline, hook log, protocol check). Shell scripts would cost one start per command (against the SessionStart budget) and per-OS JSON handling.
- **When.** After the port, because the port pins the current output as its parity oracle. Exception: a new hook or host before then gets this shape directly.

### Task 12y: Relax byte parity and remove byte-only code (owner proposal 2026-12-11; checkpoint at ~90–95 % rust-only coverage)
Status: proposed; the trigger is the mix of remaining failures, not a fixed %: once what still fails is mostly byte-only (wording, quoting, OS error text) rather than functional (wrong effect, exit code, data, missing behavior), the owner confirms scope and 12y starts (owner 2026-12-11: "90 o incluso 95 %, dependerá del tipo de errores que resten"). Until then, priority among remaining gaps: functional failures first, byte-only failures last (they may be loosened in 12y instead of ported); a gap whose failures are byte-only is noted as such, not worked. Intent: once most commands are native, the parity oracle moves from byte-exact to functional/semantic parity (same effects, exit codes, data and meaning of messages), and code that existed only to copy Python's exact bytes goes. Candidates: Python/CRT/Win32 error-text emulation (`crt_errno`, `Win32Error`, `os_message`/`open_message`, `repr_str` quoting), version-specific wording, crates rejected for byte or order mismatch (walkdir, shlex, dunce, pulldown-cmark; security rejections stand). Steps: (1) classify parity assertions into semantic vs byte-only; (2) loosen byte-only ones to semantic checks (exit code, error class, path named, effect on disk) without weakening the semantic ones; (3) delete the byte-only code, one family per PR, full suite green on 3 OSes. Risk: a loosened test hides a real difference; mitigation: each loosened assertion names the semantic property it still checks. Until 12y, byte parity stays the gate (cheap to keep, relaxed later).

### Task 12z: In-depth review of the whole port (owner, 2026-12-11)
Outcome: before Task 13, parallel narrow reviews of `rust/port` against `main`, one focus each: parity and semantics per command family, error and edge paths (refusals, partial writes, rollback, non-UTF-8, Windows error text), input handling and file safety (`security-reviewer`), architecture and module boundaries (`architect`), test and CI coverage (`qa-engineer`: what `MEM_IMPL=rust-only` does not exercise), docs against code; plus the deferred lows collected in this plan. Check: every medium/high finding fixed or ruled on in this plan, rust-only parity and the full suite green on the three OSes.

### Task 13: Release rehearsal
Outcome: release workflow builds and tests the wheels, TestPyPI rehearsal from `main` only, Windows install rehearsal; the plugin's `cli-min-version` raised in a coordinated release. Check: install from TestPyPI on the three OSes runs the plugin's host suite.
**Gate to `main`:** done criteria 1–3 and 5 hold; owner approves the merge.

### Task 13b: Distribution channels (after the port is complete)
Outcome: besides the PyPI wheel (binary inside, as today), `mem-core` as a library crate and `mem` as a binary on crates.io, and standalone binaries per OS on GitHub releases; only once no command needs `mem-py`. Check: `cargo install` and a downloaded binary run the plugin's host suite without Python.

## Phase 6: pipelines (owner decision)

### Task 14: Decide the pipelines
Outcome: owner decision recorded: keep synthesize, corroborate, settle, research, capture and integrate in Python behind the fallback (default; they wait on headless sessions), or port them one per pull request with the same gates. Removing Python entirely needs this phase.

**Owner decision (2026-12-08): port them one by one**, one pull request per pipeline with the same gates (parity, review, CI on 3 OSes); the release still waits for the complete port. Chosen over keeping them in Python (the plan's default) and over porting only `settle`. Order by measured weight (2026-12-08, deferred share of `MEM_IMPL=rust` suite time): `synthesis integrate` 1.7 %, `settle pending` 1.6 %, `settle apply` 0.6 %, `settle undo`/`log` 0.4 % each; then synthesize, corroborate, research, capture. Before the first one: a short design note per pipeline on how it starts headless sessions and children (the riskiest part), reviewed before code. Design note for settle and integrate: [2026-12-08-memory-cli-pipelines-design.md](2026-12-08-memory-cli-pipelines-design.md) (the subcommands start no session; the drivers `mem-settle run`/`mem-integrate run` do). Owner rulings 2026-12-08: port the subcommands now, the drivers later with their own notes; a record that changes between Rust's pre-lock decision and the reload under the lock defers to Python. PR order: P1 `settle log`/`due`, P2 `settle pending`, P3 `settle undo`, P4 `integrate --candidates`, P5a `distinct`, P5 `settle apply`, P6 `integrate FILE`.

## Risks

| Risk | Rating | Mitigation |
|---|---|---|
| Drift: `main` changes faster than the port | high | Sync after every `main` release; corpus regenerated from `main`; sync hours logged |
| YAML divergence corrupts records on write | high | Task 6 before any write; writes last (Task 12); corpus round-trip |
| Build matrix cost (6+ wheels, Windows arm64) | medium | Task 4 proves it before any porting |
| Token and review cost of a second implementation | medium | One task per pull request; kill criteria after Tasks 3b, 4, 6, 6b, 10 |
| Parity oracle smaller than it looks (patched internals, in-process clock) | high | Task 3b measures it on `main` first |
| Python and Rust write different YAML (noise commits, corrupted records) | high | Task 6b before any Rust write |
| Tests prove a Python/Rust mix that never ships | medium | Task 5 decides which `mem` the children start |
| Windows proxy loses exit codes or children; `run.cmd` hides failures | high | Task 5 tests; host-suite case with a native `mem` |

Cross-phase kill: two syncs in a row costing over a day of fixes each freeze porting and re-plan the scope. Pre-mortem 2026-12-05 (amendments A1–A11) is folded into Tasks 3b, 4, 5, 6b, 10 and the sync model.
| Windows behavior regressions | medium | Task 9 runs the platform tests on Windows CI |

## Refactor candidates (scan 2026-12-10, rust/port f6d55d3)

Owner 2026-12-10: apply the low and medium lots (C1, C6, C2, C4, C5, C11, main.rs, C7+C8, C3a); C3a keeps behavior via an explicit flag and reports the surrogate gap separately.

Architect scan: jscpd 2.56% duplicated (1,638/63,883 lines), clippy pedantic clean, no dead code. Candidates, after G1 merges (they touch the same `run()` bodies), one implementer each, behavior unchanged, full parity run as gate:

- [x] C1 `cli::answer(Outcome)`/`cli::finish`: 22 identical Outcome→exit blocks (~210 lines, low risk) — #214
- [x] C6 one `#[cfg(test)] cli::argv` test helper replacing 31 copies (~125, very low) — #215
- [x] C2 merge memory/{distinct,supersede,merge}.rs into memory/pairs.rs like mark.rs (~150, low) — #215
- [x] C4 `py::hex`, `py::store_hash`, one `new_group` (~55, low) — #215
- [x] C5 `config::is_store`/`writable_store`, drop 7 local STORE_MARKER (~45, low) — #215
- [x] C11 `cli::bare`/`cli::help` for no-arg commands (~40, low) — #215
- [x] C7 + C8 mem-core pair lookup/finish and decide-then-lock helper (~70, low–medium) — #215
- [x] C3a one `py::json::write_str` with an explicit surrogate flag (~105, medium; check usage.rs-only `\udcXX` mapping as a possible parity gap) — #216
- [x] main.rs: doc line points at COMMANDS, slice instead of `[Command; N]` (stops the recurring merge conflict) — #215 (C11)
- Deferred: C14 request context (medium), C3b one JSON Value (high: duplicate-key semantics differ), C10 journal rollback helper, C12.

## Test redundancy candidates (QA scan 2026-12-10, rust/port f6d55d3)

Owner 2026-12-10: apply T1–T4 (low risk); medium items stay deferred.

cargo test --workspace ≈ 2.3 s, so the cost is upkeep, not runtime. Delete only where a named parity test keeps the coverage:

- [x] T1 delete Rust tests re-asserting texts parity compares byte-exact: settle apply (3), remember (4), yaml emit (7, keep one small quoting table + key cases), stats (3), index (3) (~20 tests, ~370 lines, low) — #216
- [x] T2 delete the 7 `only_<cmd>_with_an_exact_root_is_taken` copies; one `split_args` table in cli.rs (low) — #216
- [x] T3 after G1: drop per-command guard asserts in plan tests (C7; G1 already rewrites these) — nothing to delete: each remaining sandbox assert is its branch's only test
- [x] T4 merge repeated `plan(..).is_none()` loops and test helpers (`os`, `write`, `words`; overlaps refactor C6) — #215 (C6); plan() loops left: shapes differ
- Deferred: clap-definition tests (medium), store_history git argv asserts (medium). Keep: find/show (no parity module), platform/*, config, search scoring, layout.rs, headless_run.rs.

## Crate candidates (scan 2026-12-10, rust/port f6d55d3)

Probes diffed against Python 3.15. Fold into the refactor lot:
- [x] H1 (replaces C4 hex): digest `format!("{:x}")` / `{:.16x}` via generic-array LowerHex (already a dep); random hex via `u128` formatting (~45 lines) — #215 (C4)
- [x] J1 (shapes C3a): `serde_json::to_string(&str)` for ensure_ascii=False (measured byte-identical on all code points); one `py/json.rs` pass for ensure_ascii=True; floats and separators stay hand-written (~100) — #216 (C3)
- [x] D1 calendar arithmetic in py/dates.rs + yaml.rs onto jiff (already a dep); keep parser, ranges and Python error texts (~45) — #216
- [x] U1 `utf8_chunks` in files.rs stand-in loop (~8) — #216
- Rejected by owner 2026-12-10: P1 percent-encoding (new dep for 20 stable lines).
- Rejected with measured mismatch: which, dunce, path-clean, walkdir/ignore, pulldown-cmark, shlex, wait-timeout, tempfile persist, os_str_bytes, jiff parsing.

Parity findings from the scan (to verify, each its own small fix):
- [x] F1 `date.fromisoformat` range errors changed in Python 3.14 (verified: 3.12 "month must be in 1..12", 3.14 "month must be in 1..12, not 13"); py/dates.rs copies 3.12. Check if the text reaches output; if so defer or follow the running Python. — Ruled 2026-12-10: the texts reach only memory-load error records (memories/parse.rs `PyError::value`), where Task 7 already accepted version-dependent wording (records agree on status and field, not message); `confirm --until` defers on any bad date. No change.
- [x] F2 the JSON escaper copies disagree on stand-ins: usage.rs writes `\udcXX`, done.rs/state.rs/jobs/json.rs write `\udbff\udfXX`; check against Python and fix in J1. Confirmed 2026-12-10 (C3 probe): Python `json.dumps(ensure_ascii=True)` writes `\udcXX`; done.rs (curate.py), state.rs and jobs/json.rs ASCII mode differ (a Python reader gets U+10FFxx, a different string): fix by passing `Mode::AsciiSurrogateEscape`. Fixed on rust/refactor-c3 (54e90e0, parity test in test_curate_done_cli.py). Open: Utf8 sites (memories/write/journal.rs, memories/locations/register.rs, session/settle/found.rs, settle/apply/log.rs, jobs/json.rs dumps_indented) write the raw stand-in where Python raises; under functional parity (owner 2026-12-10) keep unless a reader breaks. Known limit (ruled 2026-12-10, review of 54e90e0): a real U+10FF80..U+10FFFF character in a valid UTF-8 name is indistinguishable from a stand-in and is written `\udcXX` (Python: `\udbff\udfXX`); pre-existing in usage.rs, needs a stand-in-aware name type to fix; a Rust reader of `\udcXX` JSON (settle state, jobs) defers to Python, as for Python-written files. — #216
- [ ] F3 files.rs strips `\\?\` always; Python strips only when the stripped path resolves the same and keeps an input prefix.

### Owner 2026-12-10: functional parity, not bytes

Byte-exact is a soft means while parity tests compare bytes; the goal is the same functionality. So: F1 is handled by deferring (or one wording) without per-version text copies, and tests must not pin a Python version's text; after the port, re-evaluate the crates rejected only for byte/order mismatches (walkdir, shlex, dunce, pulldown-cmark, path-clean, jiff parsing). `which` stays rejected (security: relative PATH entries).

### Windows `install()` (2026-12-10)

Owner decision: venv rule — `mem-py.exe` in `<venv>\Scripts` with `<venv>\pyvenv.cfg` → `<venv>\Scripts\python.exe` and `<venv>\Lib\site-packages`; else defer. Reason: uv ≥ 0.9.9 stores the trampoline's Python path as PE resources (astral-sh/uv#15068), not a trailer (UVSC/UVPY + u32 LE length, uv 0.5–0.9.8); a hand PE parser or a crate was rejected as more code. Branch rust/win-install; proven only on Windows CI.
Merged #217 (2026-12-10). Next lever: the hook parity modules (session-start-sync, pre-compact, session-index, subagent-start, session-env, post-compact, start) and test_stats_cli.py are still skipped on windows-latest, so #202–#208, #161, #189 cannot tick Windows boxes; unskip them (they now can run natively in the CI venv) and fix what Windows shows.

- [x] stats: #219 (2026-12-11), fake venv install in `tests/parity/install_world.py`-style `build_install` with a rustc-compiled `mem-py.exe` stub; both Windows failures were test spellings (`/` vs `\`, CRLF settings files), not Rust. `--orphans` still defers on Windows.
- [ ] Next: hook modules, settle run, init (same recipe; expect test-side spelling/CRLF issues first).
- [ ] Stale skips: tests/parity/test_sandbox_scope_cli.py has two `skipif(os.name == "nt", reason="native stats needs the POSIX installation lookup")` that #219 made obsolete; unskip with the Windows `build_install`.

## CI speed (owner, 2026-12-11)

Priority order for remaining work: (1) what speeds CI and development, (2) code and project quality, (3) closing issues; porting order otherwise indifferent (porting barely speeds CI: each deferred path was under 2 % of suite time, and parity runs Python as the oracle anyway). Measured on #223's run 48731050796: parity MEM_IMPL=rust windows 48 min (was ~20), macOS 34, test windows py3.12 30, the rest 15-25. Owner ruling: **shard only** (parity legs on Windows and macOS into 2-3 parallel shards, Windows test leg if needed); keep the 3 OS x 3 Python matrix on PRs.
- [x] Shard the slow CI legs: #225 merged 2026-12-11; PR round 50 → 21 min (run 48746040213; Windows shards 17-19, macOS 19/12 unbalanced, weights are Linux-based).
- [x] (#225) Owner ruling 2026-12-11: on PRs the `test` matrix skips tests/parity (it builds Rust via `mem_binary` regardless of MEM_IMPL, so it ran 12x per PR); the `parity` jobs cover it; py3.14/3.15 parity only in the nightly. Same branch as the shards (rust/ci-shards).
- [x] Owner ruling 2026-12-11: port-coverage measure as a test-harness mode `MEM_IMPL=rust-only` (binary laid out without `mem-py`, so every hand-over fails with the existing "not next to this binary" message; no product flag), plus a script that groups failures by command/variant and prints the % of tests passing without Python. Run on demand or nightly on Linux, never a PR gate. Next after the CI-shards PR.
- [ ] Owner ruling 2026-12-11, PR gate becomes a ratchet ("no regressions"), in phases:
  1. merge #225 (shards, parity only in `parity` jobs on PRs);
  2. `MEM_IMPL=rust-only` harness mode + per-command report: done, #226 merged 2026-12-11 (first measure, Linux: 73.2 % of 9899 Rust-starting tests pass without Python; top gaps preflight cases 241, synthesis 199, init 185, search 143);
  3. done, #227 merged 2026-12-11 (scripts/ratchet.py; baseline = newest of last 10 completed rust/port push runs holding all N shards per OS; fails on collection errors and gh errors; pushes to rust/port now run full CI). Original spec: ratchet job on PRs: run rust-only per OS, compare the passing test ids with the latest rust/port push run's artifact (per OS; not a committed file, to avoid conflicts between parallel PRs); fail on any test green on port and red on the PR; job summary prints "+N new green, 0 regressions"; retry failures once and keep a short known-flaky list;
  4. after a week of a reliable ratchet, move the full fallback suite (hand-over to Python, 3 OS x 3 Python) to rust/port pushes and the nightly. The hand-over tests (stub `mem-py` exit 97: defers before any write) always stay on PRs.
- [x] Port-coverage tracking (owner 2026-12-11: "buen seguimiento del % portado"): CI job `port-coverage` renders a per-OS table (Rust-started tests, % passing without Python, Δ vs rust/port) and the largest gaps per command into the job summary; rust/port pushes keep a `port-coverage` artifact (90 days). Done: #228 merged 2026-12-11 (first figures: Linux 73.3 %, macOS 73.3 %, Windows 73.1 %). Later: a trend over rust/port runs.
- [x] Owner ruling 2026-12-11: `mem init` takes the store templates embedded in the binary (compiled from `memory_cli/templates`), not from the `mem-py` installation; copies keep content, not Python's permission bits and times (functional parity). Why: without `mem-py` the binary cannot find the templates, so init hands over; ~185 rust-only tests fail at their `mem init` setup. Done: #229 merged 2026-12-11.
- [ ] Known flake (Windows parity 1/3, PR #230 run 48805719351, attempts 1 and 2; gone on the next push): ~20 setup errors `mem.main(["init", folder])` exit 1, stderr `the Python launcher mem-py.exe is not next to this binary` (tests/core/test_lock_contention.py, tests/settle/test_settle_codex.py, test_inprocess_mem.py). Same shard passed on rust/port. If it returns: the debug patch of commit d34ecf8 (prints binary path and folder listing in `process_mode.mem_main`) shows what the binary saw.
- [ ] Known flake (seen once, 2026-12-11, macOS parity, run 48779683729; rerun green): `test_project_synthesis_add_cli.py::test_a_part_over_files_that_changed_warns_after_the_write[second-path]`, Rust gave no uncommitted warning; the edit keeps the file size (`# Guide\n` → `changed\n`), suspected racy-git timing in `tree.rs::changed`. If it repeats: reproduce with a same-second same-size edit, then decide test vs product fix.
  Risk accepted for phase 4: a bug visible only through the fallback surfaces after merge, on rust/port.
