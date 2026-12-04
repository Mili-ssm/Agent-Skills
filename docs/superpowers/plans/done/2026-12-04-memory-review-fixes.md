# Memory review fixes: defects, presented information, memory-cli debt

Status: done (released 2026-12-04 in memory-cli 0.8.0 and memory 0.30.0) · Owner request and rulings of 2026-12-04 · Source: a four-part review of `memory` 0.29.0 and `memory-cli` 0.7.0 run on 2026-12-04 (hook text, command output, plugin–engine boundary defects, engine debt); its findings were verified against the code before this plan.

**Goal:** every confirmed defect fixed, the text the hooks and commands show made denser and less noisy, and the engine's duplicated knowledge removed.

## Owner rulings (2026-12-04)

| Ruling | Consequence |
|---|---|
| Fix all the defects | Tasks 1, 2 and 9 cover every row of the defect table, low ones included |
| Hook text: remove redundancy and duplicates; **keep the counts** (`Store`, `Global memories`, `This project`), they invite the model to explore | The counts stay; only repeated markers and stale notices go |
| Better use of the same tokens beats fewer tokens | Freed space goes to more lessons or to metadata that changes behavior; no size target |
| Command output changes are approved | Tasks 3 and 4 |
| Pay the engine debt now | Tasks 6 to 8, 10 and 11 |

## Decisions taken here (routine; reasons given)

| Decision | Reason |
|---|---|
| The "Resuming earlier work" bullet stays in the session text | Removing it needs one hook to know what another printed: coupling for about 30 tokens |
| `--handles` does not become the default; the score column stays | Format breaks with medium risk, outside the approved set; proposed to the owner separately |
| `--self-check` stays as it is | The changelog promises it; moving it is an owner decision still open |
| Ruff complexity limit stays 6 | The review found no pile-up at the limit; ADR 0031 gets a Review note (task 12) |
| `commands/memory.py` becomes a folder, with a new ADR amending 0028 | ADR 0028's own revisit triggers fired (a module over 2,600 lines) |
| Nothing is pushed or released without the owner's word | Standing rule for both repositories |
| Engine work on branch `feat/review-2026-12-04` of `packages/memory-cli`; plugin work on `fix/memory-review-2026-12-04` here | The plugin's host tests run against the published engine, so plugin text that depends on new engine output lands after the engine release (task 13) |

## Amendments from the pre-mortem (2026-12-04): these override the task text below

Execution order: 1, 2, 8, 10 (pure moves early, so later briefs edit smaller files), 3a, 3b, 3c, 4a, 4b, 4c, 5, 6a, 6b, 6c, 7a, 7b, 11; task 9 in parallel (other repository); 12 and 13 last.

| # | Amendment | Why (evidence) |
|---|---|---|
| A1 | Task 1: the lock is taken where the memory is loaded (`commands/memory.py` `_act`: load, apply, write), not inside `write.update`: `add_sighting` and `observe` compute `observed + 1` from a `Memory` loaded earlier. The lock file lives outside the synced folder (state dir or `.git/`). Wait at most 2 s, then a documented exit code that is not 3, 4 or 5 (`corroborate/run.py` reads those). Order: write lock before commit lock; never held across a subprocess. Every `replace_file` writer (sync merge, curate apply, settle, edit, split) is locked or its exemption is written down. The race test is deterministic (a barrier between load and write) | A lock in `update` alone leaves the race |
| A2 | Task 3a: the cut-off goes in the `search` printer (`commands/read.py`), not in `rank`, which `related`, `search-eval`, `--deep` and multi-query search share. Record a `mem search-eval` baseline first; the result stays at or above it. A single matching note under the cut-off is still shown or counted with its handle | Recall loss in shared callers |
| A3 | Before 3a and 4a: characterization tests pin the `search`, `curate --notes` and `memories` lines that the engine's own passes parse (`research/pipeline.py` `RESULT_LINE`, `entry/split_auto.py`, `synthesize/topics.py`, `entry/auto.py`), and each parser runs on the new output | Those passes return empty silently on a format they do not know |
| A4 | Task 4b: `curate --notes` keeps its format; only the memory sections regroup. `memory-status-checker` and `memory-curator` move to `--full` in task 13, before the release | Hidden consumers |
| A5 | Task 8: an order test (project, parents, global, children) for both code paths comes first; the golden file holds only help and error cases | "Golden unchanged" proves nothing about order |
| A6 | Task 9: strip the `rc`/`dev` suffix before `cli_version_lt` (its arithmetic breaks on `0rc1`); tests for `0.8.0rc1` and `0.8.0.dev2`; nothing newer than bash 3.2. `subagent-start.sh` keeps the name match as a fallback when `agent_type` is absent (the Codex input shape is unverified) | Parser and host differences |
| A7 | Real-store checks run the branch (`uv run --project packages/memory-cli mem …`, read-only commands), not the installed 0.7.0 | The installed engine is the released one |
| A8 | Splits: 3a cut-off, stop words, missing-terms line; 3b memory count line and `--limit`; 3c paths, paging footer, snippet, missing record, `m:` prefix, `related`. 4a `memories` default; 4b `curate`; 4c memory line dates, count words, plural, `BrokenPipeError`, diagnostics. 6a unused names, constants, leftovers; 6b job helpers; 6c frontmatter module (CRLF/BOM is a behavior change: CHANGELOG line). 7a import moves; 7b the six `session_cmd` copies (diff their timeouts and tools first) | One outcome per brief |

Kill criteria: the race test still loses updates with the lock in `_act` → re-plan the lock; `search-eval` falls below its baseline → keep only the missing-terms line; a background parser returns empty on fixture output → revert that format change; a hook exceeds 1 s under lock contention → shorten the wait; a task diff over about 800 changed lines → split it.

## Checks

| Repository | Commands |
|---|---|
| `packages/memory-cli` | `uv run --group dev pytest tests -q -n auto -p no:cacheprovider`; `uv run --group dev ruff check --no-fix .`; `uv run --group dev ruff format --check .`; `uv run --group dev basedpyright --warnings` |
| This repository | `python3 scripts/validate.py`; `claude plugin validate .`; the memory host tests (CLAUDE.md § Where a change goes) |

Every engine task adds its line under `## [Unreleased]` in `packages/memory-cli/CHANGELOG.md`, written for users; a pure refactor adds none.

## Engine tasks (`packages/memory-cli`, in this order, one commit each)

### Task 1: Memory writes are serialized

Done 2026-12-04, engine branch `feat/review-2026-12-04`: afb1456, e64fb58, 242b3b7. One store-wide lock in the state folder (`core/write_lock.py`), exit 6 when busy, child calls retry; two review rounds. Ruling: local `git` plumbing of milliseconds and the detached settle start may run inside the lock (docstring).

- [x] `memories/write.py` `update` (read-modify-write) and `_write_new` run under a lock, so parallel writers lose nothing. Evidence: 20 parallel `mem confirm --source sess-N --outcome worked` on one memory left `observed: 16`.
- Check: a test that runs N parallel confirms on one memory in a temp store and reads `observed == N` with N sources; it fails before the fix.

### Task 2: Hook-mode failures leave a signal

Done 2026-12-04: engine commits aa397b4 and 7588cf1 (review round 1 fixed: per-key identity fallback, stopped merge not recorded, scrubbed reason).

- [x] Git commits made by the engine carry a fallback identity only when the user has none (`core/store_history/git_run.py` `_GIT_FLAGS`), so a machine without `user.email` still commits.
- [x] When the last hook-mode `history commit` failed, the session start text says so in one line (`session/notices.py`).
- [x] When building the session text raises (`commands/hooks.py`, today only `logger.debug`), the hook log record carries an `error` field.
- [x] `mem-capture auto` and `sweep` on malformed hook JSON or a missing `transcript_path` leave a status or log line (suspicion 3 of the review: confirm first; skip with a note if they already do).
- Check: tests per bullet; the identity one runs with `GIT_CONFIG_GLOBAL=/dev/null`.

### Task 3: Search shows what matches and says what it hides

Done 2026-12-04, engine branch `feat/review-2026-12-04`: 2c7a1a8, 71d3bec, 1b7c427 (3a); a21b7e5, d5379d2, 3762d66 (3b, 3c). Cut-off 0.5 × top in the printer, `--all-notes`; `search-eval` unchanged (recall@10 0.74); 12-query table in the session report. Ruling: `m:` prefixes count forgotten memories, as `show` reads them by exact handle.

- [x] Notes: a relative cut-off (about half the top score), the stop-word list the memories already use, a line naming query terms no note holds, and a flag that turns the cut-off off (`notes/search.py` `rank`; memories already demand half the terms in `memories/matching.py`).
- [x] Memories: when more than the 3 shown match, a line says how many and how to see them; `--limit` applies to them; help text states the cap (`commands/read.py`, `limit=3`).
- [x] `--detail paths` no longer prints `no matches` when memories match.
- [x] The paging footer appears only when notes above the cut-off remain; `--detail snippet` skips a body line equal to the title.
- [x] A missing record prints one line with the next command; a unique `m:` prefix resolves as note handles do; `related` says it is for notes.
- Check: tests per bullet; on the real store `mem search "memory plugin hooks review technical debt"` lists no medicine or economics note.

### Task 4: Listing commands are compact

Done 2026-12-04, engine branch `feat/review-2026-12-04`: bde5074, fd121a2, 0b91b47, bb68d58, 7d2d105, 30530df. Finding: a memory has no body apart from its claim, so one line per memory saved 4%; the size comes from a default page of 50 (not applied with `--kind`; `--limit 0` prints all): 189.6 KB to 19.6 KB. `curate` 18.7 KB to 10.1 KB.

- [x] `mem memories` lists one line per memory by default, with `--limit`/`--offset` and `--full` for bodies; `topic: none` is not printed. Before changing the default, list every caller in `plugins/memory` (agents, skills, hooks, evals) that reads bodies and report them: they are updated in task 13.
- [x] `mem curate` prints a repeated reason once with its handles under it, cuts long claims, and drops numbers and common words from `differ in`.
- [x] The memory line labels its date (`created`) and shows the end date only when one is set (`commands/read.py`; `skills/memory/SKILL.md` describes the bracket: list what task 13 must update).
- [x] `session-index` and `stats` count the same thing under the same word; `1 files` plural; `BrokenPipeError` caught in the shared print path; `diagnostics` gives a hint for unknown fields.
- Check: tests per bullet; `mem memories | wc -c` on the real store under 60 KB.

### Task 5: Session text spends its tokens on content

Done 2026-12-04, engine branch `feat/review-2026-12-04`: a2ea91a, 40f7dfb. Real store: 5,502 to 4,984 characters, 23 to 25 lessons under the unchanged `RULES_LIMIT` of 3,200. Ruling after review: unacked merges and supersedes stay announced until `mem settle ack` (no time window).

- [x] A lesson vouched for by the user carries no marker (one preamble sentence says so); only the exceptions are marked, with their last-seen date, and no line contradicts its own marker ("seen once" beside "held in 2 projects").
- [x] "More lessons" is one line of `topic N` pairs; topics already shown print no heading again.
- [x] The settle notice appears only for settlings that changed something and are recent; "kept distinct" needs no notice.
- [x] The `Curation due` line states its count once.
- [x] The counts stay (owner ruling). Space freed goes to more lessons when the renderer works under a budget; say in the report what the budget is and what changed.
- Check: tests; the real-store output is not longer than before and shows at least as many lessons.

### Task 6: One home for small shared knowledge

Done 2026-12-04, engine branch `feat/review-2026-12-04`: 9b876a3, ab82e22 (6a, 6b); bb34bee, 15ec65c, 117728c (6c: `core/frontmatter.py`; a CRLF note that `check` accepted was refused by `_set_field`, a BOM was read only by notes). Kept apart on purpose: `State.save_status` of auto and settle, `split_auto.write_private` (atomic).

- [x] Unused names removed after a `git blame` check (`settle/verdicts.py` `Busy`, `corroborate/run.py` `ANSWERS`, `commands/import_recovery.py` `JOURNAL`).
- [x] `LOCAL_DIRS` and `MAX_FILE_BYTES` in one `core/` module; copied job helpers (`budget_of`, `stamp`, `cmd_ack`, `save_status`, `write_private`, `repo_above`) in `core/jobs.py`.
- [x] Leftovers from before the extraction removed (`engine/run.py` mentions, the "no yaml" guard, the `engine/..` candidate), each after checking nothing uses it; `PACKAGE` renamed in `tests/architecture/test_import_graph.py`.
- [x] One frontmatter split/join module in the base layer replaces the seven readers; it accepts CRLF and a BOM everywhere.
- Check: full suite; a test that `_set_field` edits a CRLF note.

### Task 7: Background-job plumbing lives in `core/`

Done 2026-12-04: ce7e6d0 (7a). 7b ruled out: the six `session_cmd` copies differ in model, tools, time-out, environment and logging, and the shared subprocess step already has one home, `headless.run_raw`.

- [x] What eight modules import from `synthesize` (`sp.mem`, `sp.parse`, `session_env`, `state_dir`, `history_commit`, `default_store`) moves to `core/`; the six copies of `session_cmd`/`run_session` become one; the frozen `corroborate→synthesize` and `research→synthesize` edges are deleted from the import-graph test. This is the first step of backlog A4.
- Check: full suite; the import-graph test passes with the two edges removed.

### Task 8: One rule for which memories are visible

Done 2026-12-04, engine branch `feat/review-2026-12-04`: 6ec4539, cf8db3a, d3079cc. Finding: the read and write paths differ on purpose (the write path reads parents whole so a refusal can name the holder), so the gain is one home, not fewer lines.

- [x] `memories/visible.py` holds the ordered view (project, parents nearest first, global, children) that `commands/common.py` and `commands/memory.py` code twice; handlers keep messages and refusals. Behavior unchanged: `tests/golden/mem_cli.json` passes untouched.
- Check: full suite, golden file unchanged.

### Task 10: `commands/memory/` is a folder of command families

Done 2026-12-04, engine branch `feat/review-2026-12-04`: 683ac67. Nine modules, the largest 525 lines; 155 top-level definitions AST-identical to the old file (checked by script).

- [x] After task 8: one module per family (remember; confirm and observe; triage, supersede, merge, distinct; edit; restore, move, promote; listing and rules; settle), shared helpers in one module. A move only. The ADR of task 12 records it.
- Check: full suite; no module of the folder over 1,500 lines.

### Task 11: Capture and web text have one home each

Done 2026-12-04, engine branch `feat/review-2026-12-04`: 479f1d3 (11a, 77 top-level definitions AST-identical), b482bd9, c52ca9b (11b: `research/web.py`; the SSRF guard moved verbatim; stored source text now drops hidden content and reads PDFs as UTF-8).

- [x] `entry/capture.py` keeps the parser and launch; sweep and apply move into the `capture/` package.
- [x] One `research/web.py` (fetch, HTML to text, PDF to text with `-enc UTF-8`) used by `commands/sources.py` and `research/checks.py`.
- Check: full suite.

## Plugin tasks (this repository)

### Task 9: Launcher and hook defects

Done 2026-12-04: commits fcc3fd30 and f13ffc5d (review round 1 fixed: a failed check is cached as `fail` for the session and cleared at the next session start). Not verified: `shellcheck` (not installed), the Codex SubagentStart input shape.

- [x] `hooks/cli.sh`: a failed or empty `mem protocol` answer is not cached as `bad`; only an answer that parsed and lacks protocol 1 is. `CLI_VERSION_RE` accepts `.devN` and `rcN` suffixes.
- [x] `hooks/subagent-start.sh`: the skip matches `agent_type` only; the input read is bounded like the other hooks.
- [x] `hooks/session-env.sh`: its steps fit the hook's 5 s `timeout`.
- [x] The fallback text in `hooks/session-index.sh` cannot drift from the engine's rules text: a host test compares them (it lacks the "Resuming" bullet today).
- [x] `docs/codex.md` states that Codex runs no `session-start-sync` and no `session-env`, and why; a host test asserts the Codex offload rewrite leaves no `memory:memory-` or `SendMessage`.
- [x] The low-version warning also reaches a resumed session.
- Check: host tests; `python3 scripts/validate.py`; a CHANGELOG line.

### Task 12: Decision records and backlog

Done 2026-12-04: ADRs 0055 (amends 0028), 0056, 0057; ADR 0031 Review 2026-12-04; backlog updated.

- [x] New ADR: a command module may become a folder of command families (amends 0028). ADR 0031 `## Review 2026-12-04`: limit 6 kept, with its trigger. ADR for the unmeasured session-text change with kill criteria (CLAUDE.md § Rules).
- [x] `docs/backlog.md`: A4 updated, this plan listed, dates moved.

### Task 13: After the engine release (owner releases)

Prepared 2026-12-04: skills, agents and docs follow the new output (67a20bc6, d8e27cc9; about 40 claims checked against the engine branch); the release-only changes are stashed (§ Release steps). Not done on purpose: the subagent start text stays as ADR 0054 fixed it. Released 2026-12-04: memory-cli 0.8.0 (memory-cli PR #22, tag `v0.8.0`), memory 0.30.0; pins, `.pre-commit-config.yaml` and both plugin manifests set.

- [x] `hooks/cli-min-version` and `tests/cli-version` to the new engine; skills and agents updated for the new `search`, `memories` and bracket output; subagent start text tightened; plugin CHANGELOG.

## Deferred, with reasons

| Item | Why |
|---|---|
| `fsync` before replace; `read-tree` racing readers; log rotation; macOS `setsid` | Unconfirmed suspicions; each needs its own reproduction first |
| `--handles` default, relative score column | Format breaks; owner decision |
| `--self-check` into `tests/` | Owner decision |
| `mem projects link`: a `confirm` between the file move and the registry write still resolves the old folder | Small window in a rare interactive command; widen the lock when that code is next touched |
| A visible child of a `visibility:hidden` parent is dropped from web text | Rare; noted in `research/web.py` |
| Numeric thresholds for the kill criteria of ADR 0057 | Set them with the subagent memory-use analysis due about 2026-12-10 |

## Release steps

The plugin changes valid only with the next engine (memory-cli) release are kept as a git stash of this repository, not a commit: `git stash list` shows `release: memory plugin repointed to the next engine (evals imports, hook test)`. They repoint four eval scripts to `memory_cli.core.mem_child` and update one hook test expectation. They cannot be committed before the release: the commit hook's basedpyright checks against the installed engine (0.7.0), where `core.mem_child` does not exist, and the host tests against 0.7.0 fail with them (46 failures). With them, the host tests against the engine branch pass (325).

1. Engine, in `packages/memory-cli` (README § Release): set `version` in `pyproject.toml`; turn `## [Unreleased]` in `CHANGELOG.md` into `## [X.Y.Z] - YYYY-MM-DD`; open the pull request from `feat/review-2026-12-04` and merge to `main`. Publication runs only when a `v*` tag is pushed (`.github/workflows/release.yml`, after the owner approves the `pypi` environment): `git tag vX.Y.Z` on the `main` commit (equal to the `pyproject.toml` version), push it. Optional rehearsal: `X.Y.ZrcN` and `workflow_dispatch` with `target: testpypi`.
2. Plugin, in this repository: after `uv tool install --upgrade memory-cli` (so basedpyright sees the new engine), `git stash pop` on `fix/memory-review-2026-12-04` and commit; set `plugins/memory/tests/cli-version` and `plugins/memory/hooks/cli-min-version` to X.Y.Z; bump `version` in `plugins/memory/.claude-plugin/plugin.json` and date `## [Unreleased]` in `plugins/memory/CHANGELOG.md` (README § Develop, release steps 1-5); pull requests target `dev` (`gh pr create --base dev`), then `dev` to `main`.
3. Checks, all green: `uv run -q --with "memory-cli==$(cat plugins/memory/tests/cli-version)" --with pytest --with pyyaml --with pytest-xdist pytest plugins/memory/tests -q -n auto -p no:cacheprovider`; `python3 scripts/validate.py` and `python3 scripts/validate.py --release`; `claude plugin validate .`; `uv run --with pytest pytest scripts/tests -q`.
4. After release: `uv tool install --upgrade memory-cli`, update the plugin; the pasted offload tables change only if `user-config/offload-policy.md` changed (it did not).
