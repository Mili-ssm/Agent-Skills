# Design note: the Rust headless runner and the background drivers (Task 14, second round)


Status: in progress · accepted 2026-12-09, pre-mortem folded in (amendments A1–A9), owner rulings D1, D2, D5, D6 recorded in § 3; next R0
Research only, at memory-cli `rust/port` 71b7133. Paths: Python under `memory_cli/`, Rust under `rust/`. Parent plan: [2026-12-05-memory-cli-rust-port.md](2026-12-05-memory-cli-rust-port.md) § Task 14; first round: [2026-12-08-memory-cli-pipelines-design.md](2026-12-08-memory-cli-pipelines-design.md) (all its subcommands merged, #123–#131).

## Conclusion

- The drivers start headless sessions, which no Rust code does yet. Order: **R0** routing and test harness (no behavior change), **R1** the shared Claude runner, **R2** `mem-settle` (at most one session), then a design note for **mem-auto**, which runs integrate, split and the curator in process. The standalone `mem-integrate` driver is ported with mem-auto, not alone (D5). **R4** Codex follows.
- Shipping a Rust `mem-settle` binary is not enough: most starts go through `python -P -m memory_cli --bin mem-settle` (`resources.mem_command`), not the console script. R0 routes every start site to the binary (D1).
- The drivers are background jobs: speed is not the gain. They count toward done criterion 4 and Task 13b (no Python left); the release waits for the complete port (owner, 2026-12-06). The other pipelines (auto, split, synthesize, corroborate, capture, research: about 11,000 Python lines) each get their own note, reusing R0–R1.
- A small parallel track ports the remaining `mem` gaps by weight (§ 5).

## 1. What the drivers do (facts)

| Aspect | `mem-settle run` (entry/settle.py) | `mem-integrate run` (entry/integrate.py) |
|---|---|---|
| Started by | session end (hooks/session_end.py:70-76 → `resources.mem_command("mem-settle")`), post-write starts (settle/state.py:23, hooks/detached.py), Rust hooks (`sweep.rs`), plugin `bin/mem-settle` and hooks/session-end.sh:50 | **mem-auto in process** (`integrate.run_locked`, auto.py:260), plugin `bin/mem-integrate`, a person |
| Options | `run\|status\|ack`, `--store`, `--claude`, `--budget` 0.25, `--minutes` 30, `--dry-run`, `--self-check` (`_parser` :547) | `run\|status`, `--store`, `--claude`, `--undo RUN`, `--budget`, runner flag, `--dry-run`, `--self-check` (`_parser` :638); `--runner codex` refused, exit 2 (:684) |
| Lock | its own: `jobs.take_run_lock(<state>/settle/<sha1(store)[:12]>)` (:409, settle/state.py:29); busy → exit 0, silent | the mem-auto lock (`auto_state.auto_dir`, core/auto_state.py:15; `cmd_run` :533); busy → `mem-integrate: a run holds the lock`, exit 0 |
| Sequence | retry gate (`_attempt` :366, FAILURE_WAIT 30 min) → runner resolved (after the lock and gate; an invalid value writes `failed`, :382) → `mem settle due` (:301) → run folder + status `running` + prune (`_open_job` :337) → `mem settle pending --json` (:195) → if pairs: pairs.json + settings.json (`disableAllHooks`) + one Haiku session (`session_spec` :93) → `session.jsonl` written from the decoded text after the session (:122-126) → verdicts.json (:147) → `mem settle apply --verdicts` (:266) → status, cost, summary (`_finish` :311) | run record (:98) → `history_commit before` (:547) → reconcile (`--recover`, intent adoption, :361-385) → `--candidates` (:248) → per synthesis: place session, check session, `plan.agreed` (:427) → rows → `synthesis integrate FILE` (:305) → done/intent → `history_commit after` (finally) → report |
| Sessions | ≤ 1, 600 s (`SESSION_TIMEOUT` :39) | 2 per synthesis with rows, read-only, 600 s (:61), input cap 128 KiB (:62) |
| Children | `settle due`, `settle pending --json`, `settle apply` (native) | `--recover` (Python), `--candidates`, `FILE`, `history commit -m` (native; a push-listed or non-git store defers, history_commit.rs:4-9) |
| Tests | tests/settle/test_settle_run.py, settle_world.py | tests/integrate/test_run.py (~35), integrate_world.py, test_self_check.py, test_undo.py, test_reconcile.py |

The worlds monkeypatch `mem_child.mem` to run in process (settle_world.py:54, integrate_world.py:158) and `time.strftime` (launch.py:26): a Rust process sees neither, so parity needs process-level worlds (A6). The fake `claude` (tests/support/fakes/claude.py) is reusable as is.

## 2. The shared runner (facts)

| Concern | Python | Rust today |
|---|---|---|
| Claude argv | `-p PROMPT` in argv (headless.py:64-92); the prompt goes on stdin only for a `.cmd`/`.bat` launcher, after `refuse_unsafe_script` (headless.py:93-101, executables.py:136) | none |
| Env | per driver: settle and integrate use `mem_child.session_env` (drops `MEM_STORE`/`MEM_MEMORIES`/`MEM_PROJECT`, mem_child.py:72-87; settle adds `MEM_MEMORIES`); `headless.session_env` (drops every `MEM_*`, `CLAUDE_PLUGIN*`, :191) is corroborate's | none |
| Process | detached group (processes.py:40-59; Windows `CREATE_NEW_PROCESS_GROUP\|CREATE_NO_WINDOW` + breakaway, retried without it on winerror 5); stderr drained concurrently | `platform/processes.rs` `spawn_detached`, `spawn_with_breakaway_fallback`, `kill_tree` |
| Timeout | 600 s per session, no override; on timeout `kill_tree`, drain 2 s (headless.py:48), reap; partial stdout, `timed_out=True` (:129-158). Timeout tests run in process (tests/core/test_headless.py, test_settle_codex.py monkeypatch) | none |
| Decoding | `errors` is a parameter: strict for settle and integrate (`errors=None`: invalid UTF-8 raises, the run fails), `replace` for corroborate (corroborate/run.py:247); CRLF → LF; an incomplete trailing multibyte sequence after a kill is dropped (:176-184) | none |
| Result | `headless.parse` (:277) on the stream-json; `NO_COST` stops spending | none |
| Codex | runner.py: binary search, argv, isolated `HOME`/`CODEX_HOME`, `sync_auth` (:97-291); runner resolved from `--runner`, `MEM_RUNNER`, the runner config file, `MEM_RUNNER_OPTION` (:58-72) | none |
| `mem` children | always the Python engine: `[sys.executable, "-P", "-m", "memory_cli", --bin ENTRY]` (resources.py:56-66), busy retried (`BUSY_EXIT` 6, 2 retries, 1 s: write_lock.py:36-38) | `mem` finds `mem-py` beside itself (fallback.rs); the busy exit is 6 too (memories/command.rs:61) |
| Protocol | `protocol.require` exits 78 when `MEM_REQUIRE_PROTOCOL` names a revision it lacks (protocol.py:49); the plugin sets it on every start (hooks/cli.sh:246) | ported in rust/mem/src/cli.rs for `mem` |

resources.py:62-65 keeps children on Python until "the hot commands (`session-index`, `find`) are ported and children call them": both are native now, so the condition is met. Reusable Rust pieces: `status::store_dir` (status.rs:209), `file_journal::take_run_lock` (file_journal.rs:520), `config::state_dir` (config.rs:153), installation lookup (installation.rs, finds the `memory_cli` folder, hence the briefs, resources.py:22-25).

## 3. Rulings

Ruled by the owner 2026-12-09: D1 (a), D2 (a), D5 (a), D6 allowed in `tests/`, marked. D3 and D4 as recommended (coordinator, 2026-12-09; the owner may revisit).

| # | Question | Options | Recommended |
|---|---|---|---|
| D1 | How every start reaches a Rust driver, and how it defers | (a) ship `mem-settle` as a binary (a `[[bin]]` of the `mem` crate, hatch_build.py:45 lists every name, the Python console script of that name dropped) **and** route the Python start sites: `__main__.py --bin NAME` execs the sibling binary when one exists unless `MEM_IMPL=python`; the Rust binary defers by running `<python> -P -m memory_cli --bin NAME` with `MEM_IMPL=python` (interpreter from installation.rs), so no loop; Rust hooks name the binary. (b) only the console script (most starts keep Python: pre-mortem story 1). (c) keep Python console scripts that exec the binary (Python stays on the path) | (a) |
| D2 | Which `mem` the Rust drivers' children run | (a) the sibling Rust `mem` (it defers itself; busy exit 6 and retries carry over); (b) the Python engine | (a). Python drivers keep `mem_command` until Task 13, flipped there in one change |
| D3 | Codex | the Rust driver resolves the runner before the lock from all four sources and defers on `codex` or an invalid value (Python resolves after the lock and writes `failed` for an invalid one: deferring keeps that); integrate's exit-2 refusal is native; the Codex runner itself in R4 | as stated; R4 has its own security review |
| D4 | First native scope | settle: `run`, `status`, `ack`; defer `--dry-run`, `--self-check`, any unparsed argv, `MEM_IMPL=python`; honor `MEM_REQUIRE_PROTOCOL` as Python does | as stated |
| D5 | Standalone integrate | (a) port it with mem-auto (one note for the orchestrator: curator session, synthesize, integrate, split); (b) port it now as R3, with a cross-implementation test (Python mem-auto integrates, Rust `mem-integrate run`, Python `--undo`, one store) | (a): mem-auto runs integrate in process, so a Rust standalone driver would leave two implementations writing the same done/intent/record files |
| D6 | Rust integration tests that spawn processes | the owner's rule keeps unit tests off processes; R1 needs one marked test per OS for timeout, kill and drain, re-running its own test binary as the fake child (no `sh` on Windows); precedent: fallback.rs tests spawn `/bin/sh` | allow it in `tests/` (integration), marked, not in unit tests |

## 4. Pull requests

| PR | Scope | Parity and tests | Risk |
|---|---|---|---|
| R0 routing + harness | `[[bin]] mem-settle` as a stub that defers everything (D1 route, `MEM_IMPL=python` guard); `__main__.py --bin` execs a sibling binary; the parity harness builds with `--bin mem` and copies every driver binary, and `mem_command(entry)` returns the binary under `MEM_IMPL=rust`; hatch_build.py:45 and tests/packaging/test_wheel.py:115 list every name | every start site in § 1 reaches the stub and ends in Python with no visible change (one case per site); wheel test lists the binaries; Windows | high: routing loops, wrong binary picked |
| R1 runner | `mem-core`: pure Claude argv (`-p`, stdin for `.cmd`/`.bat` after the unsafe-script refusal) and env per driver, stream-json parse, decoder with an `errors` parameter (strict and replace); `platform/`: detached spawn, stderr drained concurrently, timeout as a parameter, `kill_tree`, 2 s drain, reap | unit tests for the pure parts; one marked integration test per OS (D6) for timeout + kill + drain + a partial multibyte character + a grandchild | high: Windows groups, `.cmd` launchers |
| R2 settle | the stub becomes the driver: retry gate, runner resolution (D3), due, run folder, status, prune, pending, session, `session.jsonl` from decoded text, verdicts, apply, finish; `status`, `ack` | new process-level world (no monkeypatch on `mem_child`, run-folder stamps masked) and tests/parity/test_settle_run_cli.py: stdout, exit, status JSON, run tree, store; Python `status` reads a Rust run and the reverse | medium |
| (note) mem-auto | design note for the orchestrator, standalone integrate included (D5) | — | — |
| R4 codex | Codex search, argv, isolated home, `sync_auth`; settle's Codex branch | fake `codex`; `security-reviewer` | high: credentials |

Make `status::store_dir` and `file_journal::take_run_lock` public in `mem-core` instead of copying them (A8). Each PR: the parent plan's gates, the port rules file (/home/mili/.cache/memcli-port-rules.md), and a brief listing Python's guards.

## 5. Parallel track: remaining `mem` gaps

From the parent plan's resume note, by weight where measured: `search` YAML wording (1.7 %), `synthesis split --preview/--apply`, `history commit` hook mode, `curate --done` on git stores, 12d2c, 11d. One small PR each; none touches R0–R4 files.

## 6. Risks and kill criteria

| Risk | Rating | Mitigation |
|---|---|---|
| Production starts keep the Python driver; the Rust one is dead code | high | R0 first, one parity case per start site |
| The harness picks the wrong binary, or never runs the driver | high | R0's harness change and wheel test, green on three OSes |
| Runner deferral misses a source or happens after the lock | high | D3: all four sources resolved before the lock; a case per source |
| Decoding, argv or log-file mismatches | medium | § 2 rows as corrected; parity on `session.jsonl` bytes and the fake's recorded argv |
| Timeout path unproven | high | D6 integration test per OS |
| Lock and state files read differently by Python and Rust | high | shared helpers (A8); cross-reading cases in R2 |
| Protocol pin or `MEM_IMPL` ignored | medium | D4 cases |

Kill criteria: a start site still runs the Python driver after R2 merges → stop and fix routing first; R0's harness not green on three OSes within one PR → re-plan D1 to (c); R1 red on Windows after two fix rounds → stop driver porting and keep the drivers in Python until Task 13b is re-planned.
