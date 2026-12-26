# Design note: porting the six remaining pipelines (Task 14, third round)

Status: done · Built in #370 and #371 · Accepted 2026-12-18 after a pre-mortem (its amendments are folded in). Base: memory-cli `rust/batch-c4` (c6edfbf4). Source: architect analysis 2026-12-18. Builds on [2026-12-09-memory-cli-drivers-design.md](../2026-12-09-memory-cli-drivers-design.md); its rulings hold (D5: integrate ships together with mem-auto).

## Conclusion

Six entry points still run in Python: research, synthesize, integrate, auto (with split), capture, corroborate. Port them in 14 pull requests (about 28 briefs) in this order: shared kit, research beside synthesize, integrate, split and auto with capture beside them, corroborate, start sites. mem-auto runs synthesize, integrate and split in process, so those land first.

## 1. Facts that shape the order

- About 14,000 Python lines, 10,800 of them code outside docstrings and the ported web transport. Settle grew 2.6 times in Rust, so expect 16,000 to 28,000 Rust lines.
- Static count of pipeline test cases: 340 reach the entry as a process but run Python today, 48 reach it with patches, 669 call Python functions. The rust-only percentage shows none of this.
- The ratchet baseline holds every passing id, Python-backed ones included. Registering a binary (`BINARIES` in hatch_build.py, `NATIVE_ENTRIES` in core/resources.py) turns each unported case of that entry into a regression.
- integrate's test world calls `entry.main` directly, so its 60 cases stay on Python. About 20 of them patch internals that no separate process sees.
- `resources.mem_command` never reaches a native driver from an editable install: test_auto_process.py uses it and would stay green on Python after a flip. Tests start drivers through the harness's `process_mode.mem_command`.
- tests/auto has 23 `inprocess_only` marks, skipped in both Rust modes.
- A user upgrades from Python to Rust, so state left half-finished by Python is what Rust must read.

## 2. Boundaries

| Where | What |
|---|---|
| `mem-core` modules `capture`, `corroborate`, `research`; additions to `notes/synthesis` and `memories/rules/digest` | Pure decisions: parsers, checks, fingerprints, plans. `tests/layout.rs` enforces the order of layers |
| `rust/mem/src/driver/<entry>/` | Orchestration: command line, run, status |
| `rust/mem/src/driver/` shared: `jobs`, `env`, `mem_child`, `session`, `codex`, `briefs` | Run lock, status and log files, pruning, environments, the `mem` child, one model session with its spend ledger |

An architecture test enforces it: a driver imports no other driver except auto (synthesize, integrate, split), and sessions, run locks and `Command::new` appear only in the shared modules.

## 3. Rulings

| # | Question | Ruling | Reason |
|---|---|---|---|
| P1 | When does an entry switch to Rust? | Its code merges unrouted; its last pull request registers the binary | Otherwise every unported case is a ratchet regression |
| P2 | Two JSON models (`driver/jobs/json.rs`, `py/json/value.rs`) | The kit keeps one, `PyValue`, once golden files written by Python match in every format in use (indent 1 and 2, ASCII and UTF-8, sorted keys, compact sorted), with NaN and a log path that is not UTF-8; one form for lone surrogates. If a golden still differs after one fix round, `Json` stays for status files | A third copy would follow |
| P3 | `--self-check` of synthesize and integrate runs a fake Python `claude` | Drop that run; keep the parser, lock, budget and brief checks | `mem-settle --self-check` already starts no model; the suite covers the flow |
| P4 | Dead code | Not ported: `runner.claude_outcome`, `checks.quote_found`, `window.run_window`, the missing-engine fallbacks of entry/corroborate.py, `lean=False`, `cost_by_family` with `model_family`, the `SPLIT_ENABLED` switch, `fill_auto(runner=)` | No caller, or only tests and evals. Each pull request rechecks its own rows before dropping them |
| P5 | Plugin evals (11 scripts) and 17 plugin test files import `memory_cli` | Provisional: evals pin the last Python release, tests move to the command line. Decide at Task 13 | Blocks nothing before Python is removed; the owner may choose otherwise |
| P6 | Text differences | Functional parity; files written stay byte-equal; `seen.json` fingerprints must hash the same | A changed fingerprint pays again for every old lesson |

## 4. Pull requests

S is one brief, M two or three. Each ends with review, at most one fix round and CI on the three OSes.

- **Every unrouted pull request** adds cases that start its unrouted binary on the three OSes.
- **Every flip** proves four things: its tests start Rust (the start log shows no Python driver); Python writes the state, is killed at each recorded step, and Rust finishes it (intents, `retry` and window marks, a stale `running`, capture offsets and exclusions, `seen.json`, the corroborate journal); on Windows, killing the tree from the hook's start frees the lock; its skipped in-process tests are each mapped to a Rust test or an accepted gap.
- Pull requests target `rust/port`: the ratchet has no baseline for another base and passes with a notice only.

- [x] **K2 test kit** (S, first). A process world for drivers beside the in-process one: `settle_run_world.py` becomes `driver_world`, on Windows too (drop the `RUN` skip or record why it stays). Integrate tests that patch nothing move to it; those that patch internals stay, and `integrate/test_run.py` leaves `AUDITED`. A test-only list `UNROUTED_BINARIES`, separate from `BINARIES`, is built by the harness. Check: one case proves that the Rust process started and no Python driver did; 0 ratchet regressions; no new skips.
- [x] **K1 driver kit** (S, after K2; changes nothing under `tests/` that K2 owns). Settle's private pieces move to the shared modules; `save_status` takes keep-null (settle) or drop-null (capture, corroborate). Check: settle suites unchanged, the golden files of P2, the architecture test.
- [x] **K3 interrupt** (S, added 2026-12-18). Rust left the model session running on Ctrl+C, where Python kills it; the shared kit now kills it on SIGINT, SIGTERM, SIGHUP and the Windows console events. Every driver installs it for a real run. Check: SIGINT compared with Python in each driver.
- [x] **R research** (M, flips). Core, shareable page text and pdftotext, driver. Check: 25 process cases, a refusal corpus compared with Python.
- [x] **S1 synthesize core** (M). Parsers, scope guard, units, reference answers. Check: differential corpus of reports.
- [x] **S2 synthesize driver** (M, flips). Topics, loop, backfill. Check: process world comparing arguments, run folder and store. Until A2, Python auto keeps its own synthesize, so one cross-version case shares the done list.
- [x] **I integrate** (M, unrouted). Run, reconcile, undo, status. Check: the world, and a kill with the intent on disk.
- [x] **A1 split and auto** (M, unrouted). Includes `mem synthesis split --status` with a receipt and the table of skipped auto tests. Three briefs: **A1a** the automatic split (worktree memcli-a1, running since 2026-12-18); **A1b** `mem synthesis split --undo`, `--recover` and `--status` with a receipt, which still go to Python (notes/split.rs header) and which the automatic split calls, so they must be native before A2; **A1c** auto itself, with the process cases that also prove A1a.
- [x] **A2 flip of integrate and auto** (S). Registration, pyproject and tests only. test_auto_process.py starts through the harness; test_sibling_binary.py uses `mem-auto` as its unported example and needs another. Check: Python undoes a Rust run and the reverse.
- [x] **C1 capture core and `run`** (M). Extract, Codex rollout, validate, window, apply. Check: transcripts of both hosts.
- [x] **C2 capture auto, sweep, exclude, ack** (M, flips). Check: 146 process cases; session files read by both versions. Corroborate is still Python then: the shared function that starts a Python entry is named in the brief and tested on Windows.
- [x] **B1 corroborate decide, journal, undo** (M). Check: fingerprints equal to Python's; undo across versions.
- [x] **B2 corroborate run and Applier** (M, unrouted). Claude and Codex.
- [x] **B3 corroborate fill and reword** (M, unrouted).
- [x] **B4 corroborate digest, auto, command line** (M, flips). Check: 89 process cases.
- [ ] **Z start sites** (M). Hooks start the drivers directly, `session-end --tail`, `maybe_start` in remember and edit, the Codex host's hook forms (not sized yet). Check: the start log shows no Python.

Rounds of two implementers, at most one flip in each: K2; K1; R with S1; S2; I with C1; A1; A2; C2; B1; B2 then B3; B4; Z. Only flips touch `hatch_build.py`, `resources.py`, `pyproject.toml` and `driver.rs`.

## 5. Risks and kill criteria

| Risk | Rating | Answer |
|---|---|---|
| A run killed between intent and done applies twice or loses work | high | Python is killed at each recorded step and Rust finishes; the reverse only for undo |
| Capture offsets, exclusions or fingerprints differ: private text captured, or lessons paid for again | high | Exclusions fail closed; files cross-read by both versions; corpus test before the flip |
| Research sends forbidden terms to the web | high | Gate ported first, refusal corpus, `security-reviewer` on that pull request |
| Two budgets or ledgers disagree and overspend | medium | One ledger in the kit |
| Between a flip and Z, a hook still starts Python, which on Windows waits for the binary: killing the parent leaves the run alive with the lock | high | The tree-kill case of every flip; if the lock stays held after two fix rounds, do Z's start sites first |
| Size beyond the estimate | medium | If R exceeds 2.6 times its Python, cut C and B again before starting them |

Stop a pull request when: K2 lists a ratchet regression or more skips (keep both worlds); a flip's start log shows a Python driver where Rust was meant; or any state written by a killed Python run gives a second apply, a lost retry mark or an ignored exclusion.

Alternative considered: capture and corroborate first. It proves the larger and riskier half sooner, but shapes the kit on its least typical user (Codex, its own journal) and leaves corroborate unrouted for four pull requests.
