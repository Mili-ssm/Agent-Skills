# Independent Memory CLI repository and installation

Status: done · 2026-11-30 ([ADR 0043](../../../adr/0043-the-memory-engine-ships-as-the-memory-cli-package.md)): `memory-cli` 0.2.1 on PyPI, `memory` plugin 0.24.0 released without the bundled engine (#267, #268, release #269, tag `memory-v0.24.0`); verified in a live headless Claude session (hooks and the model's `mem` reach `memory-cli` 0.2.1). Codex checked live by the owner on 2026-11-30 in the VS Code extension. Follow-ups done 2026-11-30: [follow-ups plan](2026-11-30-memory-cli-followups.md).

**Goal.** One `mem` per user, installed with `uv tool install memory-cli` from PyPI, released from the public repository `Mili-ssm/memory-cli` independently of the Memory plugin. Claude and Codex resolve that installation through the protocol check of the [shared CLI spec](../../specs/2026-11-29-shared-memory-cli.md); then the plugin drops its bundled engine.

**Decisions** (ADR 0043): distribution and repository `memory-cli`, import package `memory_cli`; public, MIT, PyPI Trusted Publishing; Linux and macOS first (Windows is a later plan); the plugin engine is frozen during the extraction (critical fixes only, applied to both copies).

**Order and why.** Rename inside this repository first, so the plugin and the wheel run one source and the extraction is a pure move (pre-mortem 2026-11-29). Nothing reaches PyPI before the wheel holds only `memory_cli/`, because a published version can never be re-uploaded.

### Task 1 — One import package inside the parent

- [x] Move every engine package, `mem.py` and `templates/` under `plugins/memory/engine/memory_cli/`; rewrite imports, mock targets and module-name strings in the engine and its tests; add `memory_cli/__main__.py` and keep `engine/run.py` as the PEP 723 launcher, so the `bin/` launchers (ADR 0035) stay unchanged.
- [x] One resource module replaces every `Path(__file__).parents[N]` lookup: package data (templates, briefs), the plugin root (source-relative, `None` when absent: behavior unchanged until task 5), and the command that starts a child entry point from the running installation, so an older `mem` on `PATH` never intercepts it. Agent-facing command strings stay resolvable from a shell.
- [x] `plugins/memory/engine/pyproject.toml` builds a wheel and sdist named `memory-cli` with the eight console entry points. The prototype `packages/memory-cli/` is removed; its wheel test moves to the engine tests with platform-aware paths.
- **Check:** the full engine suite passes with the same pass and skip counts as before the move on Python 3.12 and 3.14; `test_import_graph.py` pins the `memory_cli` package set; the wheel test builds the wheel, asserts `memory_cli` is its only top-level package, and runs help for all eight commands, init, remember and search outside the checkout; `python3 scripts/validate.py`, `claude plugin validate .`, Ruff and basedpyright on touched files pass.

### Task 2 — Extract the child repository

- [x] Create `Mili-ssm/memory-cli` (public, MIT) from an attributed snapshot of `plugins/memory/engine/` at a recorded parent commit: package, tests, fixtures, license, README, changelog. Exclude caches, stores and transcripts. Assemble outside `packages/` first, verify a fresh clone against the inventory, then place the checkout at `Agent-Skills/packages/memory-cli/`.
- [x] Parent: tracked `packages/README.md` (repository URL, optional clone, end-user install versus local development); ignore only `/packages/memory-cli/`; a fresh parent clone passes its checks without the child.
- [x] Split host-specific integration tests (they need `plugins/memory/bin`, `hooks/`, agents) from CLI tests; the host tests stay in the parent.
- **Done 2026-11-29:** [Mili-ssm/memory-cli](https://github.com/Mili-ssm/memory-cli) `main` holds the snapshot of `675ce579` plus the standalone adaptations; 3,240 CLI tests pass on Python 3.12 and 3.14 (host-only tests stay here: bash hooks, manifests, agent files, `bin/` launchers, eval harnesses; CLI tests from mixed host files were ported).
- **Check:** from a fresh child clone alone: build sdist, then a wheel from the sdist; the CLI suite passes; `git -C packages/memory-cli rev-parse --show-toplevel` is the child and `git ls-files packages/memory-cli` is empty in the parent.

### Task 3 — POSIX hardening and CI in the child

- [x] GitHub Actions matrix: Ubuntu and macOS × Python 3.12 and 3.14, running the suite and the installed-wheel test outside the checkout.
- [x] The wheel test runs each background job end to end (settle, corroborate, capture) with a deterministic fake runner and asserts its log or state file appears.
- [x] Contention test: concurrent CLI processes on one store never hold a lock together and lose no write; a guard test pins the lock primitive (`fcntl.flock`) and the lock file paths, so the plugin's frozen copy and the CLI keep excluding each other. The real old-engine-versus-CLI pairing runs in the task 5 rehearsal (the child's CI must not fetch Agent-Skills).
- **Done 2026-11-29:** [memory-cli#1](https://github.com/Mili-ssm/memory-cli/pull/1) (`bb502c2`): 7 jobs green (ubuntu and macOS × 3.12 and 3.14, lint, wheel per OS), 3,262 tests; lock and job tests 20 of 20 locally. Back-port candidate for the frozen plugin copy, not applied (critical fixes only, and unverified on a real macOS host): capture now resolves its work folder before building the session's permission rules (`/var` → `/private/var`).
- **Check:** green matrix on a pushed branch; contention test passes 20 consecutive runs.

### Task 4 — Release pipeline and first publication

- [x] Child owns version, tags (`v*`), `CHANGELOG.md` and a release workflow: build once, test that artifact on the matrix, publish it through Trusted Publishing from a protected `pypi` environment.
- [x] Owner action, done 2026-11-29 (PyPI and TestPyPI publishers configured): pending publisher for `memory-cli` with owner `Mili-ssm`, repository `memory-cli`, workflow `release.yml`, environment `pypi`; the same on TestPyPI (a separate account) with environment `testpypi`. Rehearse on TestPyPI first.
- [x] Install rehearsal on Linux and macOS under a fresh user profile: install, new-shell discovery, upgrade over the previous candidate, uninstall preserving user data. The installer refuses, with one repair line, when a marker launcher from `mem install-command` occupies the target.
- **Done 2026-11-29:** [memory-cli#2](https://github.com/Mili-ssm/memory-cli/pull/2): `release.yml` (build once, test the artifact on Linux and macOS, install rehearsal, Trusted Publishing; PyPI only from a `v*` tag); GitHub environments `testpypi` (from `main`) and `pypi` (owner approval, `v*` tags only); `main` protected in both repositories. `0.1.0.dev0` published to TestPyPI ([run](https://github.com/Mili-ssm/memory-cli/actions/runs/46315275341)) and installed from there in a clean profile. Found: uv ignored `<3.15` and picked a stale 3.15.0b1, where PyYAML's C extension crashes (works on 3.15.2). **Published 2026-11-29:** [memory-cli 0.1.0 on PyPI](https://pypi.org/project/memory-cli/) (Python 3.12–3.15, [memory-cli#3](https://github.com/Mili-ssm/memory-cli/pull/3), tag `v0.1.0`, owner-approved `pypi` deployment); `uv tool install memory-cli` verified from PyPI in a clean profile.
- **Check:** `uv tool install memory-cli==<candidate>` from TestPyPI passes the rehearsal; publish to PyPI only after the owner's go.

### Task 5 — Hosts resolve the installed CLI

Design (2026-11-29). Every hook already reaches the engine through `plugins/memory/bin/*`, so those launchers become the adapter and the hooks barely change.

| Part | Decision |
|---|---|
| Resolution | Each `bin/` launcher (one shared helper) looks for the installed console script of its own name: `$MEM_CLI_BIN` (a folder), then uv's tool bin folder (`$UV_TOOL_BIN_DIR`, else `$XDG_BIN_HOME`, else `~/.local/bin`), then `PATH`. It skips plugin `bin/` folders (a sibling `hooks/`), files carrying the `agent-memory launcher` marker (they exec the plugin and would loop) and scripts whose shebang interpreter is gone (a stale uv tool venv); `MEM_LAUNCHER_ACTIVE` guards against any remaining loop |
| Verification | The first time a candidate is seen, or when it is newer than the cache, the launcher runs `<candidate> protocol` once and caches the verdict in `<state>/cli-check`; later starts cost only shell builtins. 0.1.0 (no `protocol` command) and foreign `mem` binaries are rejected |
| Environment | The launcher execs the CLI with `MEM_PLUGIN_ROOT=<plugin folder>` (manifests, `skills/…/SKILL.md`, `--plugin-dir`) and `MEM_REQUIRE_PROTOCOL=1` |
| Protocol | Revision 1 starts with `memory-cli` 0.2.0: `mem protocol` prints `{"version", "protocols"}`, and any entry point started with `MEM_REQUIRE_PROTOCOL=N` outside its set prints one line (required, available, repair command) and exits 78. `plugin_root()` reads `MEM_PLUGIN_ROOT`, then the source tree, then the `<state>/plugin-root` record the session-start hook refreshes, so a bare `mem` run by an agent still finds the plugin |
| Missing or rejected CLI | Hooks discard stderr, so the launcher writes one status line to `<state>/cli-status` and `session-index.sh` prints it in the session text. Task 5: then fall back to the bundled engine. Task 6: exit 127; the session still starts. Captures missed meanwhile are lost unless `auto_capture` is on (its sweep covers 7 days only) |
| Old launchers | `mem install-command` stops creating launchers from 0.2.0 (`uv tool install memory-cli` replaces it); `--remove` deletes only marker files, reports foreign ones and exits 0. Cutover: `uvx --from memory-cli mem install-command --remove; uv tool install memory-cli` |
| Dropped (YAGNI) | A recorded executable path and a `mem setup` command: the uv default folder covers GUI hosts, and `MEM_CLI_BIN` overrides. Revisit if a host cannot find a tool folder set only in a shell profile |
| Pre-mortem 2026-11-29 | Amended above: stderr never reached the user, 0.1.0 passed as revision 1, the sweep claim was false, `--remove` stopped `&&` chains; loops through two plugin `bin/` folders and foreign `mem` binaries |

- [x] `memory-cli` 0.2.0: `MEM_PLUGIN_ROOT` honoured by `resources.plugin_root()`; `mem protocol` and the `MEM_REQUIRE_PROTOCOL` check; `install-command` without `--remove` refuses with the uv command; released through `release.yml`.
- [x] Plugin adapters: `bin/*` resolve and exec the installed CLI with fallback; `session-index.sh` prints the install line when it ran the fallback; tests cover resolution order, marker skip (no loop), foreign `mem` kept, `MEM_PLUGIN_ROOT` and protocol variables passed, protocol refusal surfaced.
- **Done 2026-11-30:** [memory-cli 0.2.0](https://pypi.org/project/memory-cli/0.2.0/) ([#4](https://github.com/Mili-ssm/memory-cli/pull/4)); plugin adapters on branch `feat/memory-cli` (`hooks/cli.sh`, verification through the sibling `mem`, cache per install folder, bash 3.2-safe, not yet run on a real bash 3.2). Owner's machine cut over: old launchers removed, `mem` is `memory-cli` 0.2.0. Measured on the real store, 30 runs of `session-index --hook`: released 0.23.0 launcher p50 339 / p95 365 ms; branch adapter → installed CLI 363 / 385 ms; installed CLI direct 355 / 370 ms. Within the 0.5 s budget; the adapter costs about 8 ms and the rest is inferred to be the interpreter (the tool runs on 3.15.2, the bundled engine on 3.14). Live Claude and Codex sessions reach the adapter only after the plugin release.
- **Check:** the session-start index hook on the real store with the installed CLI has p95 no worse than with the bundled engine and ≤ 0.5 s (20 runs each); hooks run with a `PATH` lacking `~/.local/bin` still reach the CLI; terminal, Claude and Codex report the same executable and store (`mem diagnostics`).

### Task 6 — Retire the bundled engine

Owner decision 2026-11-29: transition. Superseded 2026-11-30 by the owner: the owner is the only user, so task 6 starts now, on a branch stacked on `feat/memory-cli`.

- [x] Evals stop importing engine internals through `sys.path` and stop reading `engine/tests/fixtures/` (copy the fixtures they need); an eval-import smoke test joins the host tests.
- [x] Remove `plugins/memory/engine/` and the launchers' fallback; host tests (`tests/plugin/`, eval harness tests) move to `plugins/memory/tests/` and run against a pinned released CLI (`uv run --with memory-cli==X.Y.Z`); `scripts/affected_tests.py`, `scripts/hooks/pre-push`, `validate.py`, `pyrightconfig.json`, Ruff config, `CLAUDE.md` commands and plugin docs follow.
- [x] Plugin CHANGELOG migration note (breaking: the CLI must be installed); README install steps; the owner's own cutover on this machine.
- [x] Rollback: marketplace users follow `main`, so rollback is a revert release; the immediate fix for a user is `uv tool install memory-cli`. Notes stay readable (no store format change).
- **Done 2026-11-30** (branch `feat/memory-retire-engine`, stacked on `feat/memory-cli`): host tests in `plugins/memory/tests/` (285 passed on Python 3.12, 3.14 and default) against the CLI pinned in `plugins/memory/tests/cli-version`; evals import the published package and set `MEM_PLUGIN_ROOT`; `plugins/memory/engine/` deleted; launchers exit 127 with the status line when no CLI is usable; loop guard by PID. Left for later (backlog): the `project_syntheses` eval expects engine paths; `integrate/run_trial.py --self-check` fails on its recovery lock (pre-existing). Both fixed 2026-11-30 in the [follow-ups plan](2026-11-30-memory-cli-followups.md).
- **Check:** a fresh clone passes `validate.py`, the host tests and the pre-push hook; installed Claude and Codex sessions start, index and capture through the installed CLI.

## Kill criteria

- Task 1 not green on the full engine suite within one week → re-plan the extraction.
- Session-start p95 > 0.5 s with the check enabled → stop the cutover and redesign the check.
- Any lost write or double lock holder in the contention test → no release.
- No PyPI name or trusted publisher → stay on plugin-bundled delivery.
