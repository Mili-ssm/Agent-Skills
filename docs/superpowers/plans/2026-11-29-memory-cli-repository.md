# Independent Memory CLI repository and installation

Status: accepted 2026-11-29 ([ADR 0043](../../adr/0043-the-memory-engine-ships-as-the-memory-cli-package.md)); tasks 1–4 done, `memory-cli` 0.1.0 on PyPI (2026-11-29; task 1 on branch `feat/memory-cli`, PR #267); next: task 5 (hosts resolve the installed CLI).

**Goal.** One `mem` per user, installed with `uv tool install memory-cli` from PyPI, released from the public repository `Mili-ssm/memory-cli` independently of the Memory plugin. Claude and Codex resolve that installation through the protocol check of the [shared CLI spec](../specs/2026-11-29-shared-memory-cli.md); then the plugin drops its bundled engine.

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

- [ ] Child owns version, tags (`v*`), `CHANGELOG.md` and a release workflow: build once, test that artifact on the matrix, publish it through Trusted Publishing from a protected `pypi` environment.
- [x] Owner action, done 2026-11-29 (PyPI and TestPyPI publishers configured): pending publisher for `memory-cli` with owner `Mili-ssm`, repository `memory-cli`, workflow `release.yml`, environment `pypi`; the same on TestPyPI (a separate account) with environment `testpypi`. Rehearse on TestPyPI first.
- [x] Install rehearsal on Linux and macOS under a fresh user profile: install, new-shell discovery, upgrade over the previous candidate, uninstall preserving user data. The installer refuses, with one repair line, when a marker launcher from `mem install-command` occupies the target.
- **Done 2026-11-29:** [memory-cli#2](https://github.com/Mili-ssm/memory-cli/pull/2): `release.yml` (build once, test the artifact on Linux and macOS, install rehearsal, Trusted Publishing; PyPI only from a `v*` tag); GitHub environments `testpypi` (from `main`) and `pypi` (owner approval, `v*` tags only); `main` protected in both repositories. `0.1.0.dev0` published to TestPyPI ([run](https://github.com/Mili-ssm/memory-cli/actions/runs/46315275341)) and installed from there in a clean profile. Found: uv ignored `<3.15` and picked a stale 3.15.0b1, where PyYAML's C extension crashes (works on 3.15.2). **Published 2026-11-29:** [memory-cli 0.1.0 on PyPI](https://pypi.org/project/memory-cli/) (Python 3.12–3.15, [memory-cli#3](https://github.com/Mili-ssm/memory-cli/pull/3), tag `v0.1.0`, owner-approved `pypi` deployment); `uv tool install memory-cli` verified from PyPI in a clean profile.
- **Check:** `uv tool install memory-cli==<candidate>` from TestPyPI passes the rehearsal; publish to PyPI only after the owner's go.

### Task 5 — Hosts resolve the installed CLI

- [ ] The CLI reports its version and supported protocol revisions cheaply; hooks check the revision in-process (`--require-protocol N` on the commands they already run), not in an extra process.
- [ ] Explicit setup records the absolute executable in user configuration; the old plugin-root selector (`hooks.py` rewriting `plugin-root`) no longer decides the executable. Operations needing manifests or agents receive the host root explicitly.
- [ ] Missing or incompatible CLI: the session starts, hooks print one visible repair line, capture hooks leave a pending-capture marker instead of failing silently, `subagent-start.sh` stops advertising a dead path.
- [ ] Cutover: setup removes marker launchers, preserves foreign executables, then installs. Rehearse on a disposable store with an old Codex plugin still active, alternating terminal, Claude and Codex with different `PATH`s.
- **Check:** session-start p95 ≤ 0.5 s with the check enabled; the missing, old, foreign and incompatible cases of the spec pass; all three entry routes report the same executable and store.

### Task 6 — Retire the bundled engine

- [ ] One reviewed plugin release removes `plugins/memory/engine/`, the source-relative launchers and obsolete parent test and release paths; `scripts/affected_tests.py`, `scripts/hooks/pre-push` and `validate.py` release scopes follow; parent tests pin a released CLI.
- [ ] Rollback: the previous plugin and the last known-compatible CLI pair restore a working install; existing notes stay readable.
- **Check:** installed Claude and Codex sessions pass the spec's release gates from released artifacts.

## Kill criteria

- Task 1 not green on the full engine suite within one week → re-plan the extraction.
- Session-start p95 > 0.5 s with the check enabled → stop the cutover and redesign the check.
- Any lost write or double lock holder in the contention test → no release.
- No PyPI name or trusted publisher → stay on plugin-bundled delivery.
