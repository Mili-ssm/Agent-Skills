# memory-cli Rust port: review after the native Windows port

Date: 2026-12-05 · memory-cli 0.9.0 (`4333e58`) · Updates the [2026-11-23 Rust study](2026-11-23-memory-rust-port.md), whose hook numbers predate `mem hook` (ADR 0059) · Plan: [2026-12-05-memory-cli-rust-port](../superpowers/plans/2026-12-05-memory-cli-rust-port.md)

## Verdict

- **Full rewrite now: bad idea.** No trigger of the earlier study fires, the engine is 3× the size that study priced, it changes daily, and its slowest part has cheaper Python fixes.
- **A gradual port of the hot path, on its own branch, gated by measurement: acceptable**, if the owner wants Rust beyond speed: one binary, strict types as a harness for agent-written code, ~1 ms start-up. Run it after the Python levers below and stop at the first failed gate.
- The LLM pipelines (packages `synthesize`, `corroborate`, `settle`, `research`, `capture`, `integrate`: 12.4k lines) are bound by headless sessions, not CPU; porting them buys nothing measurable. They stay Python until the owner decides otherwise (plan § Phase 6).

## Measurements (2026-12-05, Linux, isolated copy of the owner's 64 MB store, p50 of 8 runs after 2 warm-ups)

| Command | p50 ms | max ms | Budget |
|---|---|---|---|
| `mem hook session-index` (SessionStart text) | 297 | 465 | 500 (study) · 4,000 hard limit (`hooks/session_index.py` `TIME_LIMIT`) |
| `mem session-index --hook` (legacy) | 305 | 321 | same |
| `mem hook subagent-start` (light path) | 39 | 55 | — |
| `mem protocol` | 118 | 136 | — |
| `mem search` | 343 | 364 | — |
| `python3 -c pass` | 14 | 16 | interpreter floor |

Source at `79628bb` (0.7.0) vs `4333e58` (0.9.0), same interpreter: `search` 751 → 350 ms, `show` 436 → 187 ms. The engine got faster during the Windows port.

**Where SessionStart time goes** (cProfile of `session-index --hook`, cumulative, profiled total 0.70 s ≈ 2.3× the wall time):

| Part | Share | Code | Cheaper fix than Rust |
|---|---|---|---|
| Load and parse memories (PyYAML) | ~40% | `memories/parse.py` `load_memories`, `core/yaml_load.py` | Parse cache keyed by path + mtime, or the on-disk index of ADR 0023 |
| Duplicate-pair matching for the "curation due" count | ~34% (33,838 set intersections) | `commands/hooks.py` `_index_due_counts` → `curate._decision_pairs` → `memories/matching.py` `pairs_by` | Compute the count in the background (settle) and read a cached number |
| Imports | ~18% | `mem.py` imports every command module | Lazy imports; the launcher already does it for `hook`, but imports `hooks.dispatch` eagerly for every command |

Shares come from a profiled run, which inflates Python-level work, so they are proportions, not wall milliseconds. Inferred, not measured: the three fixes bring SessionStart near 100 ms and a Rust hot path near 10–40 ms, so Rust would gain tens of milliseconds per session start over fixed Python, invisible next to a model turn. Task 2 of the plan measures the first half.

## Size and churn

| Fact | Value | 2026-11-23 study |
|---|---|---|
| Engine source | 45.4k lines, 176 files | 14.1k lines, 20 files |
| Tests | 62.1k lines, 5,242 passing (32 s, `-n auto`) | 23.8k lines, 1,862 functions |
| Changes to `main`, `79628bb..4333e58` (2026-12-04..05) | 30 merges, 65 commits (`git rev-list --count [--first-parent]`) | 24 commits to `records.py` in a week |
| Hot-path packages (`memories`, `core`, `hooks`, `session`, `notes`, whole packages) | 13.6k lines | 4–5k (inferred; only the functions on the hook and search paths) |
| `commands/` | 12.9k lines | — |

A port chases a moving target: every Python change on `main` is a second change on the Rust branch until parity.

## Trigger check (backlog row "Rust for the hot path")

| Trigger | State |
|---|---|
| A hook stays over budget after the Python levers and a cache | Not met: 297 ms p50 before any lever |
| The record schema goes a month without a new field | Not met: fields still added weekly |
| A Python-free install is required (native Windows, single binary) | Not met: native Windows shipped in Python (0.9.0); `uv tool install` provides Python |

## Arguments

| For a port | Against |
|---|---|
| Start-up ~1 ms vs ~14 ms interpreter + 70–120 ms imports | Python levers recover most of the gap at a fraction of the cost |
| One static binary per platform, no Python | `uv` already hides Python; the bin-wheel build matrix (Linux glibc/musl × x86_64/aarch64, macOS × 2, Windows × 2) is new CI to own |
| Compiler and Clippy as a harness for agent-written code (owner rule: linters are a harness) | Two implementations to keep in parity for the whole transition; double review and token cost (owner: usage limits matter) |
| Safe Rust has no data races (locks, detached children) | Locks and processes are already behind `core/platform/` with tests; Windows parity would be redone |
| — | YAML parity is the hardest piece: `serde_yaml` archived (2024-03-25), `serde_yml` unsound (RUSTSEC-2025-0068); `serde-saphyr` 2.2.0 reads YAML 1.1 booleans like PyYAML but is unproven on our records |

## Ecosystem choices (researched 2026-12-05)

| Need | Choice | Why |
|---|---|---|
| Distribution | maturin `bindings = "bin"` wheels on PyPI (the ruff model), Python package as fallback | Keeps `uv tool install memory-cli`; one wheel per platform, no Python-version axis |
| Calling Rust from Python during the transition | PyO3 module from the same core crate | In-process differential tests against the Python parser; note abi3 does not cover free-threaded 3.14t |
| YAML | `serde-saphyr` 2.2.0, behind a PyYAML parity suite | Only maintained crate found with PyYAML-compatible booleans; writers must still quote `no`-like strings |
| Locks | `fs4` 1.1.1 (or `fd-lock` 4.0.4) | Cross-platform; advisory, like today's `fcntl`/`LockFileEx` seam |
| Atomic replace | `tempfile` `persist` + explicit fsync | `persist` is atomic on one filesystem and does not fsync |
| Git | subprocess `git`, as today | Parity with the Python engine; `gix` 0.91 / `git2` 0.21 add risk without need |
| CLI | `clap` 4.6 | Standard |

Lessons from published ports (pydantic-core, ruff, GitHub Copilot runtime, GitGuardian): one slice per pull request with the original runnable behind a switch; diff stdout, stderr and exit codes on a shared corpus and fuzz the parser (one port found 8 bugs this way, all in the port); review golden-file refreshes by hand. Published speedups are vendor or blog claims, not reproducible benchmarks.

## Owner decision (2026-12-05)

The owner starts the gradual port for Rust's CLI strengths, its crates and its compile-time safeguards, not for speed; the Python levers are dropped and the plan's Phase 0 begins with the audit fixes. The trigger check above stays as the record of why speed alone did not justify it.

## Revisit if

A hook's p95 stays over 500 ms after the Python levers, a single-binary install becomes a requirement, or the owner starts the plan's Phase 1 as a learning experiment.

## Measurement 2026-12-05: parity oracle (Task 3b)

| Metric | Value |
|---|---|
| CLI call sites in tests (`mem.main`, `main` from `memory_cli.mem`, launch helpers; AST walk over `tests/**` minus `support/`) | 694 in 108 files (plan baseline 665 in 100 counted `mem.main` only) |
| Call sites that run with `MEM_IMPL=python-process` | 665 (95.8%); 107 of 108 files |
| Tests marked `inprocess_only` | 169 of 5355 instances (3.2%) |
| Suite, process mode | 5142 passed, 231 skipped, ~2 min |
| Kill criterion (< 60% of calls) | not fired |

Caveat: the static count overstates the set (a helper called from a marked test still counts). Failure clusters: `git_run`, `mem_child`, `write_lock` and `sys.stdin` patches, settle in-process helpers, protocol tests. Source: memory-cli PR #55.
