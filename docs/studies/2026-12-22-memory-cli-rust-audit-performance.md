# memory-cli Rust `mem`: performance audit (checkout 0fbe5cb9, 2026-12-22)

## Summary
No user-facing hook is near its budget on the owner's store: session start is ~60 ms of hook CPU path against 500 ms, session end 1.4 ms against 1.5 s.
The one severe cost is that `mem check`, and therefore `mem history commit`, is not answered natively on this store: it hands over to Python (p50 3.5 s).
The rest is one cost repeated everywhere: every command parses the whole store's YAML, single-threaded, and some writes do it two or three times.

## Setup
- Machine: 20 threads (Ryzen AI 9 365), 30 GiB, btrfs, swap full. **Load average 8 to 20 during all runs** (other agents), so wall times are pessimistic and noisy.
- Binary: `perf` profile (thin LTO, symbols), rustc/cargo 1.99.0. **`release` profile not built or measured.**
- Data: copies of the owner's store (901 global memories, ~890 project memories, 1,221 notes; 397 MB of which 361 MB `.sources`), remotes removed, `HOME`/`XDG_*`/`MEM_*` pointed at the copies; detached children replaced by `/bin/true`.
- Method: fresh process per run, wall time around spawn and wait (includes ~0.5 ms harness spawn), 2 warm-up runs dropped, warm page cache only. Runs inside the shared flock, `nice -n 19`. Profiles: callgrind (instruction counts, not wall time). `GIT_TRACE2_PERF` for git spawns. No perf or strace available.
- Peak RSS: `ru_maxrss` has a ~15 MB floor inherited from the Python harness; only values above it mean something.

## Baseline (measured; ms; 1x store)
| Command | n | p50 | p95 | sd | peak RSS |
|---|---|---|---|---|---|
| `mem --help` / `protocol` | 30 | 0.8 / 0.9 | 1.0 / 1.3 | 0.1-0.2 | floor |
| hook `session-env` | 30 | 1.2 | 1.4 | 0.2 | floor |
| hook `session-start-sync` (spawn stubbed) | 30 | 1.3 | 1.8 | 0.2 | floor |
| hook `session-index` | 30 | 55.9 | 76.3 | 8.3 | floor |
| hook `session-index status` | 30 | 0.9 | 1.2 | 0.1 | floor |
| hook `offload-policy` / `subagent-start` | 30 | 0.8 / 0.9 | 1.0 / 1.1 | 0.1 | floor |
| hook `pre-compact` / `post-compact` | 30 | 0.9 / 1.1 | 1.2 / 1.3 | 0.1 | floor |
| hook `session-end` (spawn stubbed) | 30 | 1.4 | 1.6 | 0.1 | floor |
| launcher `./run offload-policy` | 15 | 5.6 | 7.6 | 1.0 | floor |
| launcher `./run session-index` | 15 | 60.2 | 69.7 | 6.5 | floor |
| `signal --hook` | 30 | 49.6 | 58.8 | 6.5 | floor |
| `session-index` (CLI) | 30 | 54.8 | 67.2 | 7.8 | floor |
| `search` (all) | 15 | 117 | 131 | 8 | 26 MB |
| `search --scope memories` / `notes` | 15 | 61 / 59 | 77 / 63 | 7 / 3 | 23 MB |
| `search --also` (2 queries) | 15 | 133 | 144 | 6 | 27 MB |
| `show` note | 15 | 7.5 | 8.6 | 0.6 | floor |
| `show m:` global / project | 15 | 42 / 45 | 49 / 59 | 6 / 8 | floor |
| `memories` / `--all` | 15 | 37 / 43 | 55 / 53 | 8 | floor |
| `rules` / `--more` | 15 | 46 / 41 | 55 / 54 | 7 | floor |
| `related` (note) | 15 | 176 | 194 | 8 | 57 MB |
| `curate` / `--global` | 15 | 129 / 52 | 138 / 66 | 4 / 7 | floor |
| `index` | 7 | 67 | 83 | 14 | 21 MB |
| `confirm` | 7 | 185 | 208 | 23 | floor |
| `note edit --claim` | 7 | 243 | 272 | 20 | 25 MB |
| `remember` (project) / `--global` | 7 | 517 / 293 | 787 / 449 | 135 / 83 | floor |
| `history commit`: native attempt before hand-over | 7 | 87-106 | 106-144 | 9-24 | 20 MB |
| `history commit` via `MEM_IMPL=python` (installed 0.9.1) | 7 | **3,500** | **5,149** | 825 | 51 MB |
| `check` via `MEM_IMPL=python` (installed 0.9.1) | 15 | **3,083** | **5,607** | 1,489 | 51 MB |

Runs with n=7 give only a rough p95. `remember` wall (517) exceeds its CPU (315): it waits, probably on fsync (inferred, not profiled).

Empty store (n=15): hook `session-index` 2.4 ms, CLI `session-index` 13.8, `rules` 4.6. `signal` stayed at 74 ms because its `cwd` still pointed at the full project memory folder, so it is not an empty-store figure.

## Scaling: store ten times larger (measured; load average 20-24, so wall times are inflated)
Synthetic store: every memory and note copied 9 times with a changed claim or title; ~18k memories, ~12k notes.
| Command | 1x p50 | 10x p50 / p95 (n) | 10x peak RSS |
|---|---|---|---|
| `session-index` (CLI) | 55 ms | **825 / 880 ms** (3) | 55 MB |
| hook `session-index` (native) | 56 ms | **738 / 772 ms** (3), over the 500 ms budget | 55 MB |
| `signal --hook` | 50 ms | 1,079 / 1,252 ms (5) | 45 MB |
| `search` | 117 ms | 3,866 / 8,250 ms (5; cpu 2,439) | 166 MB |
| `related` | 176 ms | 3,832 / 3,953 ms (5) | **460 MB** |
| `memories` | 37 ms | 831 / 913 ms (5) | 41 MB |
| `show m:` / `show` note | 42 / 7.5 ms | 629 / 120 ms (5) | 42 MB |
| `confirm` | 185 ms | 4,291 ms wall, 1,643 cpu (1) | 41 MB |
| `curate` | 129 ms | **did not finish in ~100 s** (killed) | not measured |

- Linear commands grow 10-20x. `curate` grows far more than 100x: superlinear (pair comparison is the inferred cause, not profiled). The copies are near-duplicates, which is a worst case for pairing.
- One earlier hook run at 10x printed the fixed rules fallback after 1.2 s p50 (p95 2.6 s); likely a harness artifact (the copied registry did not match the folder name, so the native path deferred and no `mem-py` was present). Inferred.
- Findings 2 and 4 are what keep the 500 ms budget at growth: at 10x, parallel loading (A) is needed for session start; `related` memory needs the interned tokens of finding 4; `curate` needs a look at its pair budget before the store grows.

## Findings, ranked by time saved times frequency
### 1. `check` / `history commit` fall back to Python on the owner's store (measured; largest)
- Evidence: native `check` exits "a store content the loaders do not support"; `history commit` "a store `mem check` cannot judge". Python takes 3.1-3.5 s p50, so a real `mem history commit` costs about 3.6 s (native attempt plus Python; the sum is inferred).
- Who waits: an agent running `check` or `history commit`. The session start and end commits are detached, so no user waits, but they burn ~3 s CPU each.
- Cause: some note case returns `Stop::Unsupported` in `mem-core/src/notes/check.rs::check` or `check/*.rs`. Bisecting showed the trigger is under `literature/` and that more than one file causes it; which rule is **not identified**.
- Fix: find the site(s), word the case natively, or report it as a problem instead of handing over. Gain: 3.5 s to about 0.1-0.15 s (inferred from the native attempt time and `index`). Effort S-M. Risk: commit gating must hold back the same files.

### 2. Frontmatter YAML loading is the dominant cost of every whole-store command (measured share; fix inferred)
- Evidence (callgrind): `yaml::load` is 81% of `show m:`, 81% of `memories`, 81% of `confirm`, 55% of `signal`, 42% of `session-index`, 34% of `search`; ~135k instructions per memory, saphyr `fetch_plain_scalar` largest self time. `memories/load.rs::load_memories_within` reads files one by one on one thread.
- Fix A (cheapest): load files in parallel with `std::thread::scope` in `load_memories_within` and `notes/discover.rs`, joining in order. Estimated 2.5-4x on the load phase on idle cores: `show m:` 42 to ~15 ms, `signal` 50 to ~20 ms, `session-index` 55 to ~35 ms, `search` 117 to ~70 ms. **Estimate, no experiment run**; gain shrinks on a loaded machine. Effort S-M. Risk low (order must stay sorted; global/project already load on two threads in session start).
- Fix B: a fast path for the flat `key: scalar` frontmatter subset, falling back to the full loader. Estimated up to 2x on parse; effort L, high correctness risk (YAML 1.1 rules, parity). Not recommended before A.
- Fix C: a parsed-record cache keyed by mtime/size. Not recommended: invalidation risk, and A is likely enough.

### 3. Writes parse the same records two or three times (measured)
| Command | Parses vs records | Where | Expected gain (inferred) |
|---|---|---|---|
| `confirm` | 3,584 memory parses = 2 x 1,792 | `memories/confirm.rs`: `decide` calls `command/scope.rs::load`, and `scope::load` is called again (line ~214, probably under the lock) | ~40%, 185 to ~110 ms |
| `note edit` | 2,442 note parses = 2 x 1,221; 3,664 YAML loads | `notes/note_edit.rs::prepare` (`rename::listings_of`) and `commit` (`held_listings`), `notes/index.rs::pending` | ~30-40%, 243 to ~160 ms |
| `remember` | 2,670 = 1,792 + 878 (one folder twice) | `memories/remember.rs`: `deferral_by_records` load, then load again in `apply` | ~15%, plus tokenize below |
- The re-read under the lock is a correctness guard against concurrent writers: keep it, but re-parse only files whose mtime/size changed, or make the pre-lock pass cheaper. Effort M. Risk medium (lost updates if done carelessly).

### 4. `tokenize` allocates a `String` per token on whole-store passes (measured share)
- `memories/matching/tokens.rs::tokenize`: 28% of `search`, 29% of `remember`, 22% of `related`. `related` also spends 9% hashing `String`s with SipHash and builds the full BM25 corpus (`notes/search.rs::Corpus::from_notes`, 67% of the command, 57 MB peak).
- Fix: tokenize into borrowed slices or interned ids (session start already interns for pairs), and a faster hasher for internal maps. Estimated 10-20% on `search`, `related`, `remember`. Effort M. Risk: ranking ties and order must not change.

### 5. Small (leave unless the code is touched)
- `session-index` runs `git worktree list` 3 times (~1 ms each): memoize, saves ~2 ms.
- `curate` runs `git cat-file -e` 9 times for one commit id (12 git processes, ~11 ms of 130): cache per id, saves ~8 ms.

## Leave alone
- Process start (0.8 ms), all non-index hooks (about 1-1.5 ms), `show` of a note (7.5 ms), `index`, `curate`, `rules`, `memories` (under 70 ms, interactive).
- Session start and session end budgets: met with large margin.
- Release profile choices (already measured in `rust/Cargo.toml`). `git` spawning.
- The bash launcher adds ~5 ms: not worth changing.

## Since the earlier measurements
- `search` p50 104 ms (2026-12-06) vs 117 ms now; `session-index` 42.8 ms (after PR #77) vs 55 ms now. Load here was 8-20 and the store grew, so **no regression can be claimed**. Due counts and pair work are no longer the top share of session start; YAML load is (42% of CLI `session-index`).

## Not measured
- `release` binary; idle-machine numbers; cold page cache.
- 10x: `remember`, `note edit`, `index`, `rules`, writes in general; a profile of `curate` at 10x; more than 1-5 runs.
- Any fix: no experiment was run, all gains are inferred.
- `related` (hook variants), `mem-auto` and drivers (out of scope), Windows and macOS, Codex host.
- `pre-compact`/`post-compact` with a large real transcript (an empty one was used).
- The hook `session-index` callgrind profile is invalid (hit its 4 s limit); the CLI profile stands in.
- `signal` is not wired in the installed plugin's `hooks.json` (no `PreToolUse` entry found), so it may run less often than every prompt.

## Scripts
`/home/mili/.cache/memcli-audit-perf-scripts/`: `bench.py`, `cases.json`, `cg.py`, `gitcalls.py`, `make10x.py`.

## After finding 2: records read on several threads (2026-12-22, branch rust/parallel-load)
Cap 4 threads, 32 items per thread; perf profile, store copy, n=30 interleaved (check: n=60, load average 14-18); p50/p95 ms.

| Case | Before | After |
|---|---|---|
| confirm | 110/173 | 59/71 |
| show m: | 45/71 | 24/55 |
| memories | 56/83 | 29/80 |
| search | 145/225 | 113/253 |
| hook session-index | 50/54 | 41/47 |
| related | 260/362 | 243/318 (inside the noise) |
| check (links on threads too) | 355/489 | 276/382 |

CPU time grows 1-26%. Cap 8 gained 2-4 ms more for about a fifth more CPU. Profile of `check` before the links change: broken links 40% (the link regex half of it), YAML 18%, synthesis sections 13%.
