# Port generator package (parity stage 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

Status: done · 2026-12-01, merged in #280 (repository tooling, in tag `agent-skills-v1.7.0`); amended after a pre-mortem (2026-12-01: A1–A11) · Date: 2026-12-01 · Branch: `feat/antigravity-port` · Base: `dev`

**Goal:** split `scripts/port.py` (1,594 lines) into a package with one module per target and no target branch outside the target modules, so parity stage 4 adds Antigravity mainly as one module plus one registry line. Stage 4 still extends the record with a generation hook for extra files (Antigravity `rules/`) and edits the literal prose that names both tools (report "Not mapped" column, `--help` description, module docstring), `validate.py` `CATALOGS`/`PUBLIC_PATHS`, `.gitattributes` and CLAUDE.md § Generated files.

**Architecture:** `scripts/portkit/` holds `core` (paths, records, text helpers), `generate`, `verify`, one module per target (`copilot`, `codex`) and `targets` (the registry). `Target` becomes a frozen dataclass of data fields and function fields defined in its target module; shared code calls the fields and never names a target. `scripts/port.py` stays the entry path and holds only the command line and `--report`.

**Tech Stack:** Python 3.11+ standard library, pytest, Ruff and basedpyright (ADR 0031).

**Spec:** [parity plan § Stage 3](../2026-11-28-google-copilot-parity.md#stage-3-generator-refactor-m) and [audit S6](../../../studies/2026-11-28-google-copilot-parity-audit.md). Owner ruling D4 (2026-12-01): stage 3 runs before stage 4.

## Global Constraints

- Behavior unchanged: every generated file byte-identical, file modes identical, `--report`, `--help` and the `--check` OK line identical; `--check` exactly as strict (ADR 0015).
- Test assertions unchanged. Only imports and patch targets of tests move, in their own commit.
- `scripts/port.py` stays at its path: `scripts/validate.py` runs it by path and `scripts/affected_tests.py` lists it. A package named `port/` would shadow the module, hence `portkit`.
- Every touched Python file passes Ruff and basedpyright with no finding (ADR 0031), including the complexity limits of the repo config.
- Python floor 3.11: no `typing.override`, no `type X = ...` statements and no `TypeAlias` (Ruff targets 3.12 and suggests `type`, a SyntaxError on 3.11): write plain assignments. Tasks 4 and 5 also run `uvx python@3.11 scripts/port.py --check`.
- The repo paths the tests patch (`ROOT`, `PLUGIN`, `CLAUDE_MARKETPLACE`, `POLICY`, `ROUTING`, `README`, `PORTS_DOC`) are defined only in `portkit/core.py` and read everywhere as `core.NAME` at call time; nothing does `from portkit.core import <one of them>` and `port.py` re-exports none, so one `monkeypatch.setattr(core, ...)` reaches every reader and a stale `port.ROOT` patch fails loudly instead of writing into the real plugin.
- Generated output must not move: no changes under `ports/` or `user-config/`; under `plugins/` only `plugins/memory/tests/models/test_runner_models.py` (Task 4, imports only).
- Baselines live in `${XDG_CACHE_HOME:-$HOME/.cache}/agent-skills-tmp/port-baselines/<task-1-sha>/` (not the session scratchpad, not `/tmp`), and Task 1's commit SHA is written in this plan when it lands, so any task can rebuild them from `git archive <sha>`. Task 1 SHA: `1c7383ff`.

## Review Focus

1. A test that patches paths writes into the real `plugins/agent-skills` tree because some reader bypasses `core.NAME`: after each task, `git status --porcelain` in the worktree is empty except the task's own files.
2. The moved verifier is weaker than before while `--check` still passes on a valid repo: the tamper suite of Task 1 must fail each case on every commit.
3. The order of generated writes or of verifier messages changes and a byte-diff or a message-order assertion catches it late: compare full `--check` outputs of the tamper cases with the Task 1 baseline.
4. `Verifier` built through `__new__` in `test_checker_rejects…` breaks because a moved method reads a new attribute: keep `Verifier` methods reading only `errors`, `src` and `core.*`.
5. `affected_tests.py` stops mapping an edit of `portkit/codex.py` to the memory host suite that checks the Codex model table: add `scripts/portkit/` to `HOST_ALSO`.

## Interfaces (fixed here; tasks refer to them)

`portkit/core.py`:

```python
@dataclass(frozen=True, eq=False)  # eq=False: hash by identity; one field is a Mapping
class Target:
    # data fields kept from today's Target, same meaning
    key: str; label: str; dir: str; root: str; base: str
    catalog: str; policy: str; explore: str; delegation: str; routing: str
    # new data fields
    column: str                                   # report header, rewrite-error prefix ("Copilot CLI", "Codex")
    agents_dir: str                               # "com.github.copilot/agents" | "agents"
    agent_suffix: str                             # ".agent.md" | ".toml"
    source_plugins: tuple[tuple[str, str], ...]   # replaces SOURCE_PLUGINS; Codex: (("memory", "plugins/memory"),)
    roles_dir: str                                # replaces ROLES_DIR; Copilot: ""
    invocation_swaps: tuple[tuple[str, str], ...] # Copilot: (("/agent-skills:", "/"),)
    label_swaps: tuple[tuple[str, str], ...]      # Codex: model label pairs
    stale_tokens: tuple[str, ...]
    rewrites: Mapping[str, tuple[tuple[str, str], ...]]  # Codex: CODEX_REWRITES
    command_extras: tuple[tuple[str, str], ...]   # Codex: (("agents/openai.yaml", OPENAI_YAML),)
    # function fields, no defaults: a new target decides each
    agent_errors: Callable[[dict, object], list[str]]
    manifest: Callable[[dict], tuple[str, dict]]
    command_skill: Callable[[Doc, str, str], str]
    agent_rules: Callable[[dict], list[str]]
    agent_text: Callable[[Doc, str, str], str]
    catalog_data: Callable[[dict, str], dict]
    models_tables: Callable[[Catalog], list[str]]
    check_agent: Callable[["Verifier", Doc, str], None]
    check_command: Callable[["Verifier", Doc, Loaded], None]
    check_manifest: Callable[["Verifier", dict], None]
    check_repo: Callable[["Verifier"], None]
    report_cells: Callable[[Sources], tuple[str, ...]]   # one cell per shared report row
```

Shared steps call them in today's order: `transform` applies `rewrites`, then path swaps, then `invocation_swaps`, then `label_swaps`; `stale_token` checks `CLAUDE_ONLY_TOKENS + target.stale_tokens`; `expected_text` uses the same data through `_swap_all` without presence checks, so the verifier stays independent of the generator; `Verifier.run` keeps today's order (agents × targets, source-plugin agents, per target skill/command/catalog/policy/routing, manifests, `ports/` CLAUDE.md/AGENTS.md, `check_repo`).

Dependency rule: `core` ← `copilot`, `codex` ← `targets` ← `generate`, `verify` ← `scripts/port.py`. Target modules import `generate`/`verify` only under `TYPE_CHECKING`. `targets.py` (`TARGETS = (COPILOT, CODEX)`) is the only module that imports target modules.

Build order (A4): Task 2 defines `Target` with the data fields and the generation function fields only, and moves the `COPILOT`, `CODEX` and `TARGETS` definitions below the helpers they use (`Doc`, `q`, `frontmatter`; `Verifier.codex_agent`'s default `role_dir=f"{CODEX.dir}/agents"` must then become a non-default argument or be read at call time); Task 3 adds the verifier function fields.

Guard (A7): `Target.__post_init__` raises `ValueError` unless `bool(source_plugins) == bool(roles_dir)` and `roles_dir` contains no `/` and no `..`, because `prune` deletes every non-generated file under each role dir and an empty one would resolve to the source plugin's root.

Agent-error order (A10): source-agent errors keep today's order (Copilot model, Codex model, then tools), and every target still checks the `memory` source agents it checks today (`_source_agents` checks them against Copilot's tool map too).

Allowed output change: the combined source error "tool 'X' is not in TOOL_MAP and TOOL_CAPABILITY" may become one line per target, Copilot lines first, only if no test asserts the combined text; record it in the ADR 0015 review section.

---

### Task 1: Characterize the verifier and the output

**Files:**
- Create: `scripts/tests/test_port_tamper.py`
- Test: same file

**Interfaces:**
- Consumes: `scripts/port.py --check` by path (no import of `port`), so the file needs no edit in later tasks.
- Produces: the regression gate every later task runs.

- [x] **Step 1: Write the tamper suite.** One parametrized test `test_check_rejects_tamper(case)`, marked `slow`. A session-scoped fixture copies a minimal repo once (`plugins/`, `ports/`, `user-config/`, both marketplace catalogs, `.claude-plugin/`, `README.md`, `docs/ports.md`, `shared/`, `scripts/` without `tests/`) into a tmp dir; the template is built from `git ls-files` (so untracked files under `ports/` stay out); each case gets one fresh `shutil.copytree` of the template (no hard links, no restore logic), applies one tamper, runs `sys.executable <copy>/scripts/port.py --check`, and asserts exit code 1 and the verifier's own line for that rule, matched separately from drift lines: a fragment from a line ending `; run python3 scripts/port.py` ("differs from the generated version") never counts, because drift fires on any edited generated file and would mask a deleted verifier check (A1). With `PORT_TAMPER_DUMP=<dir>` set, the test writes each case's full `--check` output there (A3). Plus `test_check_passes_untampered` (exit 0). At most ~20 cases, one per verifier rule, on each target where the rule exists: an edited, a deleted and an extra generated file; a flipped executable bit; a stale source token; agent model, reasoning effort, duplicate tools, `## Tools` section, read-only rule, preloaded-skill order, turn limit; command keys and argument hint, Codex `openai.yaml`; manifest keys and version; catalog entry; policy banner; a routing token; `AGENTS.md` under `ports/`; a root `marketplace.json` (Copilot); an unknown tool in a source agent (fragment `tool 'X' is not in TOOL_MAP`, present in both message forms); a `memory` source agent with an unmapped model.
- [x] **Step 2: Run it.** `uv run --with pytest pytest scripts/tests/test_port_tamper.py -q` → all pass on unmodified code (they characterize today's verifier). If a planned case produces only drift lines and no verifier line, the verifier does not check that rule: drop the case and list it in the task report, do not add the check.
- [x] **Step 3: Save baselines (not committed)** in the baseline dir of Global Constraints: `python3 scripts/port.py --report`, `--help`, `--check` outputs; each tamper case's full output via `PORT_TAMPER_DUMP`; a from-scratch regeneration: `git archive HEAD | tar -x -C <dir>`, delete the whole-file generated paths of CLAUDE.md § Generated files (keep `README.md` and `docs/ports.md`, whose blocks the generator rewrites in place and which must exist, A5), run `python3 scripts/port.py` there, keep the tree and `find <paths> -printf '%m %P\n' | sort`. Write the Task 1 commit SHA into Global Constraints.
- [x] **Step 4: Commit** `test(port): characterize --check with a tamper suite`.

### Task 2: Target record on the generation side, inside port.py

**Files:**
- Modify: `scripts/port.py`

**Interfaces:**
- Produces: the `Target` record of § Interfaces with all generation fields filled for `COPILOT` and `CODEX`, functions grouped in a "Copilot target" and a "Codex target" section of `port.py`, ready to move in Task 4.

- [x] **Step 1:** Replace the target branches in `transform`, `stale_token`, `expected_text`, `_expected_kind_swaps`, `_agent_model_errors`/`_agent_tool_errors`/`check_agent`, `Generator.manifest`, `commands`, `instructions`, `agents_for`, `agent_file`, `catalogs`, `ports_doc`/models tables, with calls to the record's fields; `SOURCE_PLUGINS` and `ROLES_DIR` become `source_plugins`/`roles_dir`; `_source_agents`, `role_dirs` and `catalog_plugins` iterate every target's `source_plugins` without duplicates (Copilot keeps an empty tuple, so its catalog is unchanged). Every module-level name a test reads keeps working; tests are not edited.
- [x] **Step 2: Verify:** `uv run --with pytest pytest scripts/tests -q` passes (tamper suite included), and every tamper case's full output equals its baseline; `python3 scripts/port.py` prints `Wrote 0 of N files, removed 0 stale` with N as in the baseline; `python3 scripts/validate.py`; Ruff and basedpyright clean on `scripts/port.py`; `git status --porcelain` shows only `scripts/port.py`.
- [x] **Step 3: Commit** `refactor(port): target record drives generation`.

### Task 3: Target record on the verifier and report side, inside port.py

**Files:**
- Modify: `scripts/port.py`

**Interfaces:**
- Consumes: Task 2's record.
- Produces: `check_agent`, `check_command`, `check_manifest`, `check_repo`, `report_cells` filled for both targets; `Verifier.copilot_agent`/`codex_agent` become the targets' `check_agent`; `Check` defined before `Target`.

- [x] **Step 1:** Move the per-target verifier bodies into the target sections as the record's functions; `Verifier.run` iterates `TARGETS` in today's order; `forbidden_files`' root `marketplace.json` rule becomes Copilot's `check_repo`; `report` fills one column per target from `report_cells` and prints the OK line as `" and ".join(t.key for t in TARGETS)` (same text). Split `run` into helpers if the complexity limits demand it.
- [x] **Step 2: Verify:** as Task 2, plus every tamper case's full output equals its baseline (except the allowed message split, if taken) and `--report` equals its baseline.
- [x] **Step 3: Commit** `refactor(port): target record drives verification and report`.

### Task 4: Package split

**Files:**
- Create: `scripts/portkit/__init__.py`, `core.py`, `generate.py`, `verify.py`, `copilot.py`, `codex.py`, `targets.py`
- Modify: `scripts/port.py` (CLI, `report`, `_parser`, `_fail`, `main` only), `scripts/affected_tests.py` (`HOST_ALSO` gains `scripts/portkit/`)
- Modify (second commit): `scripts/tests/test_port.py`, `scripts/tests/test_models.py`, `plugins/memory/tests/models/test_runner_models.py`

**Interfaces:**
- Consumes: the sections of Tasks 2 and 3.
- Produces: the module layout and dependency rule of § Interfaces.

- [x] **Step 1 (commit 1):** Move code along the section lines; path reads become `core.NAME`; `port.py` keeps the docstring, the CLI and `report`. Commit `refactor(port): split into the portkit package (tests follow in the next commit)`. Here `test_port.py` errors at collection (module-level `port.TARGETS`, `port.CODEX_REWRITES`, `MEMORY_ROLES`): do not add re-exports to `port.py` to quiet it. The gate at this commit is the tamper suite plus the byte diff; the task is green only after Step 2 (A9).
- [x] **Step 2 (commit 2, tests only):** imports become `from portkit import codex, copilot, core, generate, verify` and `from portkit.targets import TARGETS` (keep `import port` for `port.main`); every `setattr(port, <path>)` becomes `setattr(core, ...)`; reads move to the module that defines the name; `test_models.py` and `test_runner_models.py` read `codex.CODEX_PAIRS`. `test_runner_models.py` adds `# pyright: ignore[reportMissingImports]` on the import (its pyright env lacks `scripts/`); `scripts/tests/test_affected_tests.py` adds `scripts/portkit/codex.py` to the parametrize list that holds `scripts/port.py`. No assertion changes: `git diff --word-diff` of the commit shows only import, attribute-qualifier and patch-target edits plus ruff-format rewraps (A11). Commit `test(port): follow the portkit modules`.
- [x] **Step 3: Verify:** as Task 3; the memory host suite of CLAUDE.md § Where a change goes (model facts row) passes; the from-scratch regeneration of the baseline step on both sides gives `diff -r` empty and identical mode lists; review the move with `git diff --color-moved=dimmed-zebra`.

### Task 5: Boundary test and docs

**Files:**
- Create: `scripts/tests/test_portkit_boundaries.py`
- Modify: `scripts/portkit/__init__.py` (module map docstring), `CLAUDE.md` (one line naming `scripts/portkit/` where the commands table names `port.py`), `docs/ports.md` (generator location), `docs/adr/0015-*.md` and `docs/adr/0029-*.md` (`## Review 2026-12-01`), `docs/superpowers/plans/2026-11-28-google-copilot-parity.md` (tick stage 3), `docs/studies/2026-11-28-google-copilot-parity-audit.md` only if it tracks S6 as open

- [x] **Step 1: Write the boundary test** (`ast`, no import side effects beyond `portkit.targets`): (a) the portkit modules equal `{__init__, core, generate, verify, targets}` plus `portkit.<t.key>` for each target, and every function field of each target has `__module__ == f"portkit.{t.key}"`; (b) in `core`, `generate`, `verify`, `__init__` and `scripts/port.py`: no import of a target module, no identifier containing a target key (case-insensitive), no string constant equal to a key; (c) target modules import no other target module and import `generate`/`verify` only under `TYPE_CHECKING`; (d) no file under `scripts/` or `plugins/` does `from portkit.core import` one of the seven patched paths; (e) for every target, `bool(source_plugins) == bool(roles_dir)` and `roles_dir` has no `/` or `..` (A7). Keys come from `TARGETS`, so stage 4 extends the test without editing it.
- [x] **Step 2: Prove it bites:** temporarily add `if t.key == "codex": pass` to `generate.py`, then `from portkit.codex import CODEX_PAIRS` to `verify.py`; the test fails for each; revert both.
- [x] **Step 3: Docs:** the ADR review sections state the new layout, the record interface, the allowed message split if taken, and what stage 4 must still edit (Goal) besides `portkit/antigravity.py` and one registry line. No CHANGELOG line: a pure refactor (CLAUDE.md § Rules).
- [x] **Step 4: Verify:** `python3 scripts/validate.py`, `claude plugin validate .`, `uv run --with pytest pytest scripts/tests -q`, `pre-commit run --hook-stage pre-push --from-ref origin/dev --to-ref HEAD`.
- [x] **Step 5: Commit** `test(portkit): boundary test; docs for the package`.
