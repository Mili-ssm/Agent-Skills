# memory-cli Rust port: shared guards design note (sandbox, pinned clock, protocol)

Status: done · Was: accepted (owner, 2026-12-10) · Date: 2026-12-10 · Owner decision of 2026-12-10: a design note before code. Tracker: memory-cli #150. Evidence: an Explore pass over `rust/port` at c5f9934 (file:line below).

## Problem

Three environment guards make almost every native command hand the whole call to `mem-py`, so every child issue carries one or more "Remaining fallbacks" boxes for them. The shared deferral has 38 call sites in 37 files: `cli::defers_for_sandbox_clock_or_protocol` (31 files) and `defers_for_sandbox_clock_or_refused_protocol` (5 files). The port ends with no `mem-py`, so each guard must become native once, in shared code.

## What Python does

| Guard | Python behavior | Where |
|---|---|---|
| Pinned clock | Read only when `MEM_TEST_CLOCK == "1"` and `MEM_TODAY` is non-empty. A value that is not an ISO date prints `memory: MEM_TODAY must be YYYY-MM-DD, got {value!r}` and exits 2. A valid pin replaces `date.today()` process-wide. A bad `MEM_TEST_NOW` falls back silently to `time.time()`. | core/today.py:20-28, 51-52, 61-66 |
| Protocol | Empty means accept. Otherwise `int(raw)` must be in `PROTOCOLS`, else it prints `memory: this mem (memory-cli {version}) supports protocol {listed}, the plugin needs {raw}; {fix}` and exits **78**. `fix` depends on whether the value is below the minimum. | core/protocol.py:25-26, 49-70 |
| Order | `protocol.require()` runs first in every entry point and checks the clock pin **before** the protocol. So a bad `MEM_TODAY` exits 2 before any protocol refusal. | core/protocol.py:53-54; mem.py:881 |
| Sandbox | Only `MEM_SANDBOX == "1"` counts. In `mem.py` `_dispatch`, **after** parsing, it refuses with `mem: <reason>` and exit 2: `import`, `fetch-sources`, `new --url`, `--all-projects`, `--project`, and any `file`/`*_file` option outside the cwd or `MEM_SANDBOX_ROOTS`. `projects link`/`unlink` have their own refusal. The sandbox also narrows **read scope** in three places. | core/safe_io.py:155-197; mem.py:959-961; commands/projects.py:219-221; memories/parents.py:116,157; memories/locations.py:611,685; memories/children.py:63 |

## What Rust does today

- **Clock.** A valid pin is already native (`config::is_day`, mem-core/src/config.rs:394), and so is `MEM_TEST_NOW` (mem-core/src/usage.rs:203-209). Only an **invalid** day defers (rust/mem/src/cli.rs:57-60). Inconsistency: `driver/settle.rs:43-45` defers on **any** pinned `MEM_TODAY`.
- **Protocol.** `protocol::accepted` and the `SERVED` mirror exist (rust/mem/src/protocol.rs:12, 45-55). They are native only for `mem hook` and `history commit --hook`. Every other command defers on any set value.
- **Sandbox.** It is detected and deferred for every command.

## Decision (proposed)

1. **One native preflight, Python's order.** Replace the deferral helpers with `cli::preflight(env) -> Result<(), Exit>`, run first by every native command:
   1. A clock pin that is not a day: print Python's text and exit 2. Use `repr_str` for `{value!r}`.
   2. A refused protocol: print Python's text and exit 78. Reuse `protocol::accepted` and the version source of `mem protocol`. Port `python_int` exactly (whitespace, `+`, underscores), or defer the odd spellings it cannot match.
   3. A valid pin: give the pinned day as a parameter to the command (honest functions: no hidden clock read), as today.

   This makes the clock and protocol boxes native for all 38 call sites at once. Effort: S–M. The work is mainly the test matrix: one shared parity module running every native command under {bad pin, refused low, refused high, accepted}, so each child issue can cite it.
2. **Sandbox, in two steps.**
   - **2a. Refusal table, native and shared.** A pure `sandbox::refusal(command, parsed_args, env, cwd) -> Option<String>` in mem-core mirrors safe_io.py:155-197 and the `projects` refusal. It runs after parsing, as Python does. A command that neither reads files from options nor changes scope is then native under sandbox; that is most read commands. Effort: M.
   - **2b. Read-scope narrowing.** The three location and parent/child branches go into mem-core's memory location resolution, as a `sandboxed: bool` parameter. Until 2b lands, commands that resolve memory locations (listing, search, curate, remember, confirm and so on) keep deferring under sandbox only. Effort: M–L.
3. **Fix the settle inconsistency.** `driver/settle.rs` should defer only where `cli.rs` does, or document why it differs. Settle that before step 1, because step 1 makes the cli.rs rule the only one.
4. **Evidence.** One shared parity module per guard class, on all 3 OSes, compared as bytes (the follow-up to #210). Each child issue ticks its guard box by citing it.

## Alternatives

- **Port each guard per command.** That means 38 copies of the same logic and texts, and it conflicts with the one-home-per-fact rule.
- **Keep the guards as permanent Python fallbacks.** That is incompatible with ending without `mem-py` (owner, 2026-12-06).

## Risks and checks

- Exact text: `{value!r}` quoting and the protocol `{listed}` formatting must be byte-equal. Check with parity cases that include odd values (quotes, non-ASCII).
- Order: a test with both a bad pin and a refused protocol proves exit 2 wins.
- Sandbox 2a: the refusal order against parse errors (Python parses first). Path checks against `MEM_SANDBOX_ROOTS` on Windows (case and separators).

## Plan (one PR each, in order)

1. **G0:** settle's clock rule aligned with cli.rs. Done: memory-cli #213 (2026-12-10).
2. **G1:** native preflight for clock and protocol, plus the shared parity module. Done: #213, ba15fd9 on rust/port; preflight runs once in main.rs (Python checks before parsing for every argv), the per-command guards check only the sandbox; ~143 per-module deferral cases deleted or converted.
3. **G2a:** done, merged 2026-12-11. Sandbox refusal table. PR memory-cli #218: ~20 commands native under sandbox, `tests/parity/test_sandbox_cli.py`.
4. **G2b:** sandbox read scope. Parts 1 and 2A merged in memory-cli #220 (2026-12-11): `sandboxed` parameter in mem-core; memories, rules, show, stats, search, lifetimes native under sandbox (`test_sandbox_scope_cli.py`). Part 2A (confirm, mark, move, pairs, triage, memory edit, restore) merged in #220. Part 2B-1 (curate, remember) merged in #221. Part 2B-2 (settle, project-synthesis) merged in #222; 2B-3 (hook, session-index) merged in #223. **G2b done (2026-12-11)**: only `projects link`/`unlink` ask `defers_for_sandbox`, and they refuse natively.

After each PR merges, its child boxes get updated.
