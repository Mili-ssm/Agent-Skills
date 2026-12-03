# Memory move and release fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

Status: in progress · 2026-12-03 (tasks 1-8 and closing reviews done, release steps pending; draft re-reviewed; pre-mortem 2026-12-03 applied, amendments A1–A10) · blocks the memory-cli 0.7.0 and memory 0.29.0 release (owner, 2026-12-03: "Todo, incluido mem move") · mem record `m:owner-decision-2026-12-03-the-memory-cli`

**Goal:** a project memory can move between a project and its parent or child project with one command and be put back, the compaction hook asks the agent to record what the summary left unrecorded, and two cosmetic and message defects are fixed, before the release.

**Architecture:** engine work in `packages/memory-cli` (own repository), on a branch stacked on `chore/pre-release-hardening` (3655e37). `mem move` lives in a new feature module `memory_cli/memories/move.py` and a command in `commands/memory.py`; the move is self-describing in frontmatter (`moved_to`, `moved_from`, `moved_on`), so undo and the review signal never depend on `.curation-log` (per machine, git-ignored, trimmed after 30 days: `core/store_history/commit.py`). Plugin docs and ADR in the Agent-Skills repository on `chore/memory-pre-release`.

**Tech Stack:** Python 3.12+, argparse, pytest (`-n auto`), ruff, basedpyright.

**Spec:** the rulings table below (owner rulings 2026-12-03 in this conversation, recorded in mem).

## Why

- `mem` refuses to change a parent's memory from a child (`commands/memory.py` `_parent_message`: "belongs to the parent …: change it from there"). On 2026-12-03 the recorder, run from `packages/memory-cli`, could not supersede the Agent-Skills state memory and split the state into a pointer and a child copy.
- `PostCompact` counts the summary's `not yet recorded:` lines (`session/handoff.py` `unrecorded`) but tells the agent nothing; on 2026-12-03 eleven such items waited until the owner asked.

## Global Constraints

- No test, worker or experiment reads or writes the owner's real data (`~/.local/share/agent-memory`, `~/.local/state/agent-memory`, `~/.config/agent-memory`); `tests/conftest.py` already isolates HOME/XDG; manual experiments only through `/tmp/claude-1000/s/496679367896/scratchpad/audit/mem`. Workers do not run `mem` by hand.
- Every read of a memory file uses `core/safe_io.read_bounded` (non-following, 1 MiB cap); every new file uses exclusive create (`open("x")`); no file is ever deleted by `mem move` or its undo (owner rule: deleting is the owner's or a curation decision).
- Paths stored in frontmatter are project paths relative to the project root that holds the file (`..`, `packages/memory-cli`), never absolute and never store paths (a linked folder's store path differs per machine).
- No stored "review" flag (owner, 2026-12-03): the review signal is computed at read time.
- Messages print no home path (commit 3655e37 rule).
- English in code, messages and docs.

## Review Focus

1. A moved copy keeps every frontmatter key of the source, unknown keys included (byte copy, not `_render`).
2. Undo from either side, on a machine whose `.curation-log` has no `move` entry.
3. After an upward move, `mem confirm`/`supersede`/`forget` run from the child on the moved handle refuses and names the live location instead of writing to the dead source.
4. A target folder reached through a symlink, or a `--to` path outside the registered parent/child set, is refused before any write.
5. A summary whose unrecorded line says "none (all recorded)" or "(nothing)" does not trigger the nudge.

## Rulings (pre-mortem amendments applied; reopen only on a concrete defect)

| Question | Ruling | Reason |
| --- | --- | --- |
| Command | `mem move m:<handle> --to parent\|<child path>`, one target. Multi-target `--to` and `--keep`/`refines` are deferred (below) | Pre-mortem: copies of a multi-target move cannot be traced and fail half-way with no grouped undo; `refines` is inert because curation loads no parents or children. Specializing into two children = `mem move` to one, `mem remember` in the other |
| What the target gets (A1) | The source file's exact bytes, written with `open("x")` as `<handle>.md` (same handle), then `records.update` adds `moved_from: <rel>/m:<handle>` and `moved_on: <date>`. A name already taken in the target refuses with a message naming the existing memory; no `-2` suffix | `_write_new` names files from the claim and `_render` drops `distinct_from`, `promote`, unknown keys (`memories/write.py`) |
| What stays in the source | The file stays: `status: superseded`, `superseded_by: m:<handle>`, `moved_to: <rel>/m:<handle>`, `moved_on: <date>`; `mem show` prints `moved to:`; one `.curation-log` entry (action `move`) | Every memory filter tests `superseded_by is None` (`commands/curate.py`, `commands/hooks.py`), so search and curation skip the source unchanged; verified 2026-12-03 that `superseded_by` is only displayed and tested for presence for memories |
| Order and crash (A10) | Copy first, then mark the source. A crash between leaves two active memories with the same claim; running the move again finds the copy whose `moved_from` names the source and only marks the source | Never a state where the memory exists nowhere |
| Undo (A2, A3) | Only the last hop (review 2026-12-03: a chain or a reworded copy refuses and names what to undo first; a move or an undo is never replayed from the log). `mem restore m:<handle>` on a source with `moved_to`, or on a copy with `moved_from`, from either side: the source loses `status: superseded`, `superseded_by`, `moved_to`, `moved_on` (status back to active); the copy gets `status: forgotten`, `superseded_by: m:<handle>`, `moved_to: <rel back>`; both get a `log_before` entry. Driven by frontmatter only. When the other side is unreachable, say so and change nothing | `.curation-log` is per machine and trimmed; the project's own handle wins resolution, so a log-driven restore from the target side is a silent no-op (pre-mortem story 2) |
| Writes to a moved source (A4) | Any memory write (`confirm`, `refute`, `supersede`, `merge`, `forget`, `distinct`, `promote`) that resolves to a record with `moved_to` refuses: "m:<h> moved to <rel>: run it there"; `mem restore` and `mem show` are allowed | After an upward move the child's dead source wins resolution (pre-mortem story 5) |
| Who may cross the boundary | Only `mem move` and the restore of a move; every other write keeps the current parent/child refusal | Explicit command = explicit intent |
| Targets allowed (A6) | `parent` = nearest parent with a memory folder (`memories/parents.find_parents`, under HOME); a child path must be a registered child strictly inside the root (`memories/children`). Local targets: `safe_io.refuse_symlink_chain(project_root, target_folder)`; linked targets: only `store/projects/<slug>`. Same checks in restore. Source and target must differ | No new reach beyond the existing parent/child sets |
| Linked and local sides (A5) | Refuse a move from a store-linked folder to a local `.memory/` (the copy would not reach other machines while the superseded source does); local → linked and same-kind moves are allowed | Pre-mortem story 4 |
| Review signal (A8) | `mem curate` lists, computed at read time, a copy whose `moved_on` is set and which was neither confirmed nor superseded after `moved_on` ("moved from <rel>, not reviewed since"); a `mem confirm` (still holds as is) or a reworded `mem supersede` clears it. No stored flag, no acknowledge | Derived, clears when the work is done (owner, 2026-12-03); a confirm is the existing "still true" gesture |
| Version floor (A10) | `plugins/memory/hooks/cli-min-version` and `tests/cli-version` go to 0.7.0 at the plugin release | The plugin's docs name `mem move` |

## Deferred (after the release)

- Multi-target `--to` and `--keep` with a working "refines" link (needs curation to load parents and children first).
- Curation proposes promotion when the same lesson sits in 2 or more children.
- Global to project ("this global memory only holds for one project"): `mem promote` goes the other way only. Revisit if a curation pass finds such globals.

---

### Task 1: PostCompact nudge for unrecorded items

**Files:** Modify `memory_cli/session/handoff.py`, `memory_cli/commands/hooks.py` (`_compact_log`; `_COMPACT_OUT_LIMIT` stays 300). Test: `tests/session/` (handoff) and the existing compact-log tests (`grep -rn compact_log tests`).

**Interfaces:** Produces `handoff.unrecorded(summary) -> int` (fixed) and one new output line of `mem compact-log --hook`.

- [x] Step 1: failing tests: `unrecorded` returns 0 for `not yet recorded: none (all recorded)`, `- not yet recorded: (nothing)`, `not yet recorded: Nothing.`, `**not yet recorded:** none`; returns 2 for two real items. `compact-log --hook` with 2 items prints, as its first line, exactly: `The summary lists 2 items marked "not yet recorded": record each with mem remember before you continue.` (1 item: `1 item`); with 0 items no such line; the existing no-block and plan lines still follow within the 300-character cut.
- [x] Step 2: run them, see them fail.
- [x] Step 3: treat a value whose first word (stripped of `*`, backticks, parentheses, punctuation) is `none` or `nothing` as no item; print the nudge line first.
- [x] Step 4: run the touched test folders; pass.
- [x] Step 5: commit `feat: the compaction hook asks to record the summary's unrecorded items`.

### Task 2: Singular counts and a refusal that names where to run

**Files:** Modify `memory_cli/commands/projects.py` (`f"{len(live)} memories"`, total line), `memory_cli/commands/hooks.py` (`This project: {n} memories.`), `memory_cli/commands/memory.py` (`_parent_message`). Tests beside the existing ones for these outputs.

- [x] Step 1: failing tests: one live memory prints `1 memory` in `mem projects list` and `This project: 1 memory.` at session start; 2 prints `memories`; the total line of `mem projects children` says `1 child` and `1 memory` for one. A write from a child to a parent memory (and from a parent to a child memory) names where to run it and the `mem move` alternative, e.g. `mem: m:<name> belongs to the parent project <relative path>: run the command there, or move it here first with mem move`; read `_parent_message` first and keep its global-scope suffix. Project-relative path, no home path.
- [x] Step 2: fail. Step 3: implement (one small plural helper if none exists; `grep -rn "def plural" memory_cli` first). Step 4: pass. Step 5: commit `fix: singular counts and a parent/child refusal that names where to run`.

### Task 3: `mem move` (copy and mark)

**Files:** Create `memory_cli/memories/move.py`; modify `memory_cli/mem.py` (subcommand `move`: positional handle, required `--to`; add `"move"` to `_NO_STORE_NEEDED` like the other memory writes), `memory_cli/commands/memory.py` (`cmd_move`; the A4 refusal in `_memory_of` for write commands), `memory_cli/commands/read.py` (`moved to:` / `moved from:` lines in `mem show`). Test: `tests/memories/test_move.py`, command tests under `tests/commands/`.

**Interfaces:**
- Produces `move.move_memory(source: records.Memory, source_root: Path, target_folder: Path, target_root: Path, today: datetime.date) -> records.Memory` (the copy) and `move.resolve_target(args, here_root: Path, to: str) -> tuple[Path, Path]` (target project root, target memory folder) raising `ValueError` with a user message on any refusal of the Targets and Linked rulings.
- Frontmatter keys: `moved_to`, `moved_from` (strings `<rel>/m:<handle>`), `moved_on` (date). Add `moved_on` to merge3's date keys only if a merge test shows it needs it; unknown keys already merge as scalars.

- [x] Step 1: failing tests (each separate): round trip parent→child and child→parent keeps every key of the source byte for byte except the added ones; same handle in the target; target name taken → refusal, nothing written; `--to` outside the parent/child set → refusal; target folder or a component a symlink → refusal; linked → local refusal; local → linked allowed; a crash simulated after the copy (patch the source update to raise) then a second `mem move` → one copy, source marked; after an upward move, `mem confirm m:<h>` from the child refuses with the live location and changes no file; `mem show` prints `moved to:`; a 3-way merge of a moved source (machine A) with a confirm of the same file (machine B) ends in a conflict or a merge that keeps it superseded, never an active source with `moved_to`.
- [x] Step 2: fail. Step 3: implement. Step 4: `uv run pytest tests/memories tests/commands -q -n auto` pass. Step 5: commit `feat: mem move moves a project memory to its parent or a child project`.

### Task 4: Undo a move from either side

**Files:** Modify `memory_cli/memories/move.py` (`unmove`), `memory_cli/commands/memory.py` (`cmd_restore` / `_restore_memory_text`: a record with `moved_to` or `moved_from` takes the unmove path before the log path). Test: `tests/memories/test_move.py`.

**Interfaces:** Produces `move.unmove(record: records.Memory, here_root: Path, today: datetime.date) -> tuple[records.Memory, records.Memory]` (source, copy).

- [x] Step 1: failing tests: restore from the source side and from the copy side both leave the source active with no `moved_*`/`superseded_by` keys and the copy `forgotten` with `superseded_by` back; works with an empty `.curation-log` (machine B); other side unreachable (folder removed) → message, no change; both sides get a `log_before` entry; a forgotten copy no longer shows in search; restore of a memory that never moved behaves as before (existing restore tests stay green).
- [x] Step 2–5: fail, implement, pass, commit `feat: mem restore undoes a move from either side`.

### Task 5: Review signal in curation

**Files:** Modify `memory_cli/commands/curate.py` (one new item type in the queue and its count in the summary line). Test beside the existing curate queue tests.

- [x] Step 1: failing tests: a fresh copy is listed as `moved from <rel>, not reviewed since <date>`; after `mem confirm` on it, or after it is superseded, it is not listed; a forgotten copy (undone move) is not listed; the source is never listed.
- [x] Step 2–5: fail, implement (decide "confirmed after `moved_on`" from the field `cmd_confirm` already writes; read it first), pass, commit `feat: curation lists moved memories not reviewed since the move`.

### Task 6: Engine docs, changelog and whole-suite check

**Files:** `packages/memory-cli/README.md` (command list: `mem move`, restore of a move), `packages/memory-cli/CHANGELOG.md` `## [Unreleased]` (Added: `mem move`, move undo, review item, compaction nudge; Fixed: singular counts, unrecorded "none (…)", refusal text).

- [x] Step 1: write the entries for users (impact; migration: none).
- [x] Step 2: `uv run pytest -q -n auto` and `uv run -q --python 3.12 --group dev pytest tests -q -n auto -p no:cacheprovider`, `ruff check memory_cli tests`, `ruff format --check memory_cli tests`, `basedpyright`: all clean.
- [x] Step 3: commit `docs: mem move and the compaction nudge in README and changelog`.

### Task 7: Plugin docs and ADR (Agent-Skills repository)

**Files:** `plugins/memory/skills/memory/SKILL.md` (when to use `mem move` vs `mem promote`; specialize = move + remember; temporary memories with `--for <N>d`; undo with `mem restore`), `plugins/memory/skills/memory-curation/SKILL.md` (the moved-copy item: confirm or reword), `plugins/memory/docs/hooks-and-subagents.md` (PostCompact speaks in three cases), `plugins/memory/README.md` (command list), `plugins/memory/CHANGELOG.md` `## [Unreleased]`, new `docs/adr/0053-memory-move-between-parent-and-child.md` (Decision: the one write allowed across the parent/child boundary, self-describing frontmatter, derived review; Alternatives: manual copy, multi-target, stored flag; Revisit if: the deferred items are asked for, or the nudge fires falsely in `hooks/log.jsonl`; the nudge is a model-facing line shipped unmeasured, kill criterion below).

- [x] Step 1: write; run `python3 scripts/validate.py`, `claude plugin validate .`, and the plugin host suite (CLAUDE.md § Commands) against the branch engine.
- [x] Step 2: commit `docs(memory): mem move, the compaction nudge and ADR 0053`.

### Task 8: Subagent memory text: when to search, and say what helped (Agent-Skills repository)

Owner decision 2026-12-03: rewrite the SubagentStart text in this release, unmeasured, with a kill criterion; the text induces smarter, practical use and asks nothing about reporting (owner, 2026-12-03: usefulness is measured from past transcripts, not by a prompt clause); briefs stop forbidding `mem` reads (writes and experiments stay forbidden). Baseline measured 2026-12-03 over 7 days (mem `m:subagents-can-read-the-memory-the-memory-plugin`): 27% of non-memory subagent runs ran `mem` reads; implementer 5%, skeptical-reviewer 54%, pre-mortem 62%.

**Files:** `plugins/memory/hooks/subagent-start.sh` (the only copy of the text; Codex path unchanged), `plugins/memory/tests/hooks/test_subagent_start.py`, `plugins/memory/tests/hooks/test_plugin_shell.py`, `plugins/memory/docs/hooks-and-subagents.md`, `plugins/memory/CHANGELOG.md`, new `docs/adr/0054-subagent-memory-text-names-when-to-search.md`. Load `prompt-engineering` before writing the text.

- [x] Step 1: new text (one paragraph, calm wording, reason first): the memory holds decisions, pitfalls and constraints from earlier sessions that files do not show; search (`mem search "<topic in English>"`, then `mem show` of one or two hits) when you meet an error you do not understand, a choice your brief does not settle, or before editing an area you do not know; do not search for what your brief already states; a line marked `[memory: ...]` is experience, not fact; do not run `mem remember`; when you found something a later session would need and your brief did not state (a pitfall, a constraint, a decision with its reason), end your report with one `worth remembering:` line per item, and add no such line otherwise (owner, 2026-12-03: this feedback is useful; the fixed prefix lets the caller hand the lines to memory-recorder and lets the week-after analysis count them). Drop the stale ".memory/ at the repository root" sentence (linked projects keep memories in the store).
- [x] Step 2: update the pinned constants in the two host tests; run the plugin host suite.
- [x] Step 3: ADR 0054 with the baseline table, the measurement and the kill criterion. Measurement, one week after memory 0.29.0 is installed (backlog "Next"): from Claude Code subagent transcripts, per agent type, the read rate, and for each run that read, whether a hit gave information absent from its brief and context, and whether that information shows in its reasoning or answer (a judged read of the transcript, sampled when there are many). Kill criterion: the read rate rises but under 1 in 10 sampled reading runs shows a hit that was new and used → revert the text.
- [x] Step 4: commit `feat(memory): subagents learn when the memory helps and name what they used`.

## Release steps this plan leaves (closing reviews 2026-12-03)

- [ ] After memory-cli 0.7.0 is on PyPI: set `plugins/memory/tests/cli-version` and `plugins/memory/hooks/cli-min-version` to 0.7.0 together, then run the plugin host suite against it (until then it runs against 0.6.0, so Task 7 Step 1 checked the docs against the pinned engine, not the branch).
- [ ] With that pin, update `plugins/memory/tests/hooks/test_compact_log.py`: its BLOCK holds one "not yet recorded" item, so the 0.7.0 nudge line changes the expected output.
- [ ] Low findings left on purpose: `superseded_by` on a moved source names its own handle (`moved_to` disambiguates); a `none: <item>` unrecorded line counts as none; a confirm with an already counted source leaves the review item.

## Kill criteria (pre-mortem)

- A move round trip (move, show on both sides, restore, check from both directories) shows a lost key or an active duplicate → stop `mem move` for this release; ship Tasks 1–2 only.
- A 3-way merge with a move on one machine and a confirm on the other leaves an active source that carries `moved_to` → re-plan the sync rules.
- The nudge fires on a summary whose items are all "none" or already recorded, in tests or in `hooks/log.jsonl` after the release → turn the line off.
- A4 or A6 need resolution code outside `parents`/`children` → ship the refusal text only and move `mem move` past the release.
