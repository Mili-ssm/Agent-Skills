# Design note: porting the six remaining pipelines (Task 14, third round)

Status: draft, awaiting pre-mortem. Base: memory-cli `rust/batch-c4` (c6edfbf4). Source: architect analysis 2026-12-18. Builds on [2026-12-09-memory-cli-drivers-design.md](2026-12-09-memory-cli-drivers-design.md); its rulings hold (D5: integrate ships together with mem-auto).

## Conclusion

Six entry points still run in Python: research, synthesize, integrate, auto (with split), capture, corroborate. Port them in 13 pull requests (about 27 briefs) in this order: shared kit, research beside synthesize, integrate, split and auto with capture beside them, corroborate, start sites. mem-auto runs synthesize, integrate and split in process, so those land first.

## 1. Facts that shape the order

- About 14,000 Python lines, 10,800 of them code outside docstrings and the ported web transport. Settle grew 2.6 times in Rust, so expect 16,000 to 28,000 Rust lines.
- Static count of pipeline test cases: 340 reach the entry as a process but run Python today, 48 reach it with patches, 669 call Python functions. The rust-only percentage shows none of this.
- The ratchet baseline holds every passing id, Python-backed ones included. Registering a binary (`BINARIES` in hatch_build.py, `NATIVE_ENTRIES` in core/resources.py) turns each unported case of that entry into a regression.
- integrate's test world calls `entry.main` directly, so its 60 cases stay on Python until the world uses `run_entry`.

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
| P2 | Two JSON models (`driver/jobs/json.rs`, `py/json/value.rs`) | The kit keeps one, `PyValue`, unless it cannot write the status files byte-equal | A third copy would follow |
| P3 | `--self-check` of synthesize and integrate runs a fake Python `claude` | Drop that run; keep the parser, lock, budget and brief checks | `mem-settle --self-check` already starts no model; the suite covers the flow |
| P4 | Dead code | Not ported: `runner.claude_outcome`, `checks.quote_found`, `window.run_window`, the missing-engine fallbacks of entry/corroborate.py, `lean=False`, `cost_by_family` with `model_family`, the `SPLIT_ENABLED` switch, `fill_auto(runner=)` | No caller, or only tests and evals. Each pull request rechecks its own rows before dropping them |
| P5 | Plugin evals (11 scripts) and 17 plugin test files import `memory_cli` | Provisional: evals pin the last Python release, tests move to the command line. Decide at Task 13 | Blocks nothing before Python is removed; the owner may choose otherwise |
| P6 | Text differences | Functional parity; files written stay byte-equal; `seen.json` fingerprints must hash the same | A changed fingerprint pays again for every old lesson |

## 4. Pull requests

S is one brief, M two or three. Each ends with review, at most one fix round and CI on the three OSes.

- [ ] **K kit** (M). K1: settle's private pieces move to the shared modules, settle unchanged. K2: `settle_run_world.py` becomes a general `driver_world`, integrate's world uses `run_entry`, the harness can run an unrouted binary. Check: settle suites unchanged, the architecture test.
- [ ] **R research** (M, flips). Core, shareable page text and pdftotext, driver. Check: 25 process cases, a refusal corpus compared with Python.
- [ ] **S1 synthesize core** (M). Parsers, scope guard, units, reference answers. Check: differential corpus of reports.
- [ ] **S2 synthesize driver** (M, flips). Topics, loop, backfill. Check: process world comparing arguments, run folder and store.
- [ ] **I integrate** (M, unrouted). Run, reconcile, undo, status. Check: the world, and a kill with the intent on disk.
- [ ] **A split and auto** (M, flips integrate and auto). Includes `mem synthesis split --status` with a receipt. Check: test_auto_process.py; Python undoes a Rust run and the reverse.
- [ ] **C1 capture core and `run`** (M). Extract, Codex rollout, validate, window, apply. Check: transcripts of both hosts.
- [ ] **C2 capture auto, sweep, exclude, ack** (M, flips). Check: 146 process cases; session files read by both versions.
- [ ] **B1 corroborate decide, journal, undo** (M). Check: fingerprints equal to Python's; undo across versions.
- [ ] **B2 corroborate run and Applier** (M, unrouted). Claude and Codex.
- [ ] **B3 corroborate fill and reword** (M, unrouted).
- [ ] **B4 corroborate digest, auto, command line** (M, flips). Check: 89 process cases.
- [ ] **Z start sites** (M). Hooks start the drivers directly, `session-end --tail`, `maybe_start` in remember and edit, the Codex host's hook forms (not sized yet). Check: the start log shows no Python.

Rounds of two implementers: K1 with K2; R with S1; S2; I with C1; A with C2; B1; B2 then B3; B4; Z. Only the flip pull requests touch `hatch_build.py`, `resources.py`, `pyproject.toml` and `driver.rs`.

## 5. Risks and kill criteria

| Risk | Rating | Answer |
|---|---|---|
| A run killed between intent and done applies twice or loses work | high | Tests that kill the process at each recorded step, with Python reading the result |
| Capture offsets, exclusions or fingerprints differ: private text captured, or lessons paid for again | high | Exclusions fail closed; files cross-read by both versions; corpus test before the flip |
| Research sends forbidden terms to the web | high | Gate ported first, refusal corpus, `security-reviewer` on that pull request |
| Two budgets or ledgers disagree and overspend | medium | One ledger in the kit |
| Size beyond the estimate | medium | If R exceeds 2.6 times its Python, cut B again before starting it |

Alternative considered: capture and corroborate first. It proves the larger and riskier half sooner, but shapes the kit on its least typical user (Codex, its own journal) and leaves corroborate unrouted for four pull requests.
