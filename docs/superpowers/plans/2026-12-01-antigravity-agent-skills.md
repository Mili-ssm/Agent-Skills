# Antigravity port of agent-skills (parity stage 4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

Status: proposed · Date: 2026-12-01 · Branch: `feat/antigravity-agent-skills` (stacked on `feat/antigravity-port`, PR #280) · Base: `dev` once #280 merges

**Goal:** generate `ports/antigravity/agent-skills/`, a plugin the Antigravity IDE and CLI load, with skills, user-only command skills, agents and the offload and routing rules, holding only documented fields, verified by `port.py --check`.

**Architecture:** one new target module `scripts/portkit/antigravity.py` and one `TARGETS` line, after a prerequisite task that makes the record accept a target with no catalog and no pasted user-config files, adds a generation hook for extra files, and makes shared report prose target-neutral.

**Tech Stack:** Python 3.11+ standard library, pytest, Ruff, basedpyright.

**Spec:** [ADR 0044](../../adr/0044-antigravity-port-of-agent-skills-from-documentation.md) (every decision and field list), [parity plan § Stage 4](2026-11-28-google-copilot-parity.md#stage-4-antigravity-port-of-agent-skills-m), [ADR 0015 Review 2026-12-01](../../adr/0015-ports-for-copilot-and-codex.md) (the record and the stage-4 edit list).

## Global Constraints

- Copilot and Codex output stays byte-identical (`ports/copilot/**`, `ports/codex/**`, catalogs, `user-config/*.{copilot,codex}.md`, README and `docs/ports.md` blocks), except the report and `--help` prose that Task 1 makes target-neutral; the tamper suite (`scripts/tests/test_port_tamper.py`) passes on every commit.
- Antigravity files hold only fields ADR 0044 lists: `plugin.json` keys `name`, `description`, `version`, `author`, `repository`, `license`; `SKILL.md` keys `name`, `description` (+ `disable-model-invocation: true` on command skills); agent keys `name`, `description`, `model`, `tools`; agent `tools` values only `read_file`, `edit_file`, `write_file`, `run_command`; `model` values only `flash`, `pro`; rule files start with frontmatter `trigger: always_on` and stay under 24,000 bytes.
- Shared modules name no target (`scripts/tests/test_portkit_boundaries.py`); `antigravity.py` imports no other target module; text shared by two or more targets moves to `core`.
- Python floor 3.11 (no `type` statements, no `TypeAlias`); Ruff and basedpyright clean on every touched file (ADR 0031).
- No network and no Antigravity binary in any test or check: everything is verified against the documented field lists.

## Review Focus

1. A command skill without `disable-model-invocation: true`, or whose description does not open with the user-only rule: the verifier rejects both.
2. An agent `tools` value outside the four documented ids (a wrong id may hang the subagent): the verifier rejects it, and `researcher` (web tools) omits `tools`.
3. A rule file without the `always_on` frontmatter (silently discarded by Antigravity) or over 24,000 bytes (truncated): the verifier rejects both.
4. Claude-only tokens left in Antigravity text (`/agent-skills:` invocations, `agent-skills:` agent prefixes, Claude tool names in prose that a model would try to call): `stale_token` covers them for this target.
5. `prune` or `drift` touching `ports/antigravity/` files it did not generate, or missing them: the drift tamper cases run for the new target too.

---

### Task 1: Record prerequisites, byte-identical for existing targets

**Files:**
- Modify: `scripts/portkit/core.py`, `generate.py`, `verify.py`, `copilot.py`, `codex.py`, `scripts/port.py`, `shared/models.toml`, `scripts/promptkit/models.py`
- Test: `scripts/tests/test_port.py` or `test_models.py` (the `antigravity` model field), existing suites unchanged

**Interfaces:**
- Produces: `Target.catalog`, `Target.policy`, `Target.routing` typed `str | None` (None = the target has no catalog / no pasted user-config file; shared steps skip it); new function field `extra_files: Callable[[Sources], list[tuple[str, str]]]` (published path relative to `dir`, text), Copilot and Codex return `[]`; `core.READ_ONLY_RULE` (moved from `codex`); `Model.antigravity: str | None` loaded from an `antigravity` key on Claude models in `shared/models.toml` (`haiku` = "flash", `sonnet`/`opus`/`fable` = "pro").

- [ ] **Step 1:** Make the three fields optional and add `extra_files`, wired into `Generator` after agents and into `drift`/`prune` through the normal `put` path; `Target.__post_init__` keeps the A7 guard.
- [ ] **Step 2:** The report's shared rows and the `--help` description stop naming Copilot and Codex: cells come from each target's `report_cells` and the column header from `column`; any wording that compared the two tools moves into the targets' cells. Record the old and new `--report`/`--help` text in the task report.
- [ ] **Step 3:** `antigravity` key in `shared/models.toml` and `promptkit.models`; a unit test reads it for each Claude alias.
- [ ] **Step 4: Verify:** `uv run --with pytest pytest scripts/tests -q`; tamper dumps equal the baselines of the port-package plan (regenerate them first on this branch's base into `${XDG_CACHE_HOME:-$HOME/.cache}/agent-skills-tmp/port-baselines/<base-sha>/`); `python3 scripts/port.py` writes 0 files; `validate.py`; the memory host suite (`shared/models.toml` changed, CLAUDE.md § Where a change goes); pre-commit clean.
- [ ] **Step 5: Commit** `refactor(portkit): optional catalog and user-config, extra files hook, neutral report prose`.

### Task 2: Antigravity target: manifest, skills, command skills, agents

**Files:**
- Create: `scripts/portkit/antigravity.py`
- Modify: `scripts/portkit/targets.py` (one line), generated `ports/antigravity/agent-skills/**`

**Interfaces:**
- Consumes: Task 1's record.
- Produces: `ANTIGRAVITY = Target(key="antigravity", column="Antigravity", dir="ports/antigravity/agent-skills", catalog=None, policy=None, routing=None, source_plugins=(), roles_dir="", agents_dir="agents", agent_suffix=".md", invocation_swaps=(("/agent-skills:", "/"),), ...)` with every function field; `extra_files` returns `[]` until Task 3.

- [ ] **Step 1:** Generation per ADR 0044 §§ 2–5: `plugin.json`; skills copied like the other ports; each command as `skills/<name>/SKILL.md` with `disable-model-invocation: true` and a description opening "Runs only when the user types `/<name>`; never invoke it on your own." followed by the command's description; agents as `agents/<name>.md` with `name`, `description`, `model` from `Model.antigravity`, `tools` mapped (Read/Grep/Glob/Bash → `read_file`, `run_command`; Edit → `edit_file`; Write → `write_file`; omit `tools` when the source agent lists `WebSearch` or `WebFetch`; drop `Skill`, `Monitor`, `NotebookEdit` and `mcp__*`), read-only agents (`disallowedTools` has Edit or Write) get `read_file`, `run_command` and `core.READ_ONLY_RULE`, preloaded skills inlined as for Codex. `explore` and `delegation` substitution strings: use Antigravity's documented terms (subagents); where the docs name none, generic wording ("a read-only subagent"); list each choice in the task report.
- [ ] **Step 2:** Verifier fields: `check_manifest` (key set ⊆ the six keys, `name` equals the plugin name, version equals the Claude plugin's), `check_command` (`disable-model-invocation: true`, the user-only opening), `check_agent` (keys ⊆ four, `tools` ⊆ four ids, `model` ∈ {flash, pro} and equal to the source model's mapping, read-only rule present for read-only agents, preload order), `agent_errors` (a source agent with a model lacking an `antigravity` mapping), `stale_tokens` covering `/agent-skills:` and `agent-skills:` prefixes, `report_cells`, `models_tables` (a tier table for `docs/ports.md`), `catalog_data` unused (catalog None), `check_repo` no-op until Task 3.
- [ ] **Step 3:** Tamper cases for the new target in `scripts/tests/test_port_tamper.py`: an undocumented agent key, an undocumented tool id, a wrong model tier, a command skill without `disable-model-invocation`, an extra `plugin.json` key, plus the three drift cases on a file under `ports/antigravity/`.
- [ ] **Step 4: Verify:** suites pass (boundary test now covers `antigravity`); Copilot/Codex tamper dumps equal their Task 1 baselines; `python3 scripts/port.py --check`; `validate.py`; pre-commit clean.
- [ ] **Step 5: Commit** `feat(portkit): Antigravity target for agent-skills` (generated files in the same commit).

### Task 3: Antigravity rules

**Files:**
- Modify: `scripts/portkit/antigravity.py`, `scripts/tests/test_port_tamper.py`, generated `ports/antigravity/agent-skills/rules/*.md`

- [ ] **Step 1:** `extra_files` emits `rules/offload-policy.md` and `rules/routing.md`: frontmatter `trigger: always_on`, then the text of `user-config/offload-policy.md` and `user-config/routing.md` through `transform` for this target, with the same banner convention the other ports use for generated policy text.
- [ ] **Step 2:** `check_repo` verifies both files exist, start with exactly that frontmatter, equal the expected transformed text, carry no stale token, and are under 24,000 bytes; tamper cases for a missing frontmatter, a changed trigger and an oversized file.
- [ ] **Step 3: Verify and commit** as Task 2; commit `feat(portkit): Antigravity rules carry the offload and routing text`.

### Task 4: Docs and release notes

**Files:**
- Modify: `README.md` (install block and the ports table), `docs/ports.md` (mapping column, model tiers, limits), `plugins/agent-skills/CHANGELOG.md` (`[Unreleased]`), `docs/platform-parity.md` (Antigravity cells this port settles, marked unverified), `docs/superpowers/plans/2026-11-28-google-copilot-parity.md` (stage 4 boxes), `docs/backlog.md`, `docs/adr/0044-*.md` (Status accepted once the owner approves the branch), `docs/adr/0015-*.md` and `0029-*.md` (Status lines: "Amended by 0044")

- [ ] **Step 1:** README: Antigravity install (clone, `agy plugin install ./ports/antigravity/agent-skills`; IDE: copy the folder to `.agents/plugins/agent-skills/` or `~/.gemini/config/plugins/agent-skills/`), labeled "built from documentation, not run", with a request to report; `docs/ports.md`: the mapping and the unverified cells of ADR 0044 § Consequences; CHANGELOG line for users (new port, how to install, limits).
- [ ] **Step 2: Verify:** `validate.py` (README anchors and catalog rows), `claude plugin validate .`, `python3 scripts/port.py --check`, links resolve.
- [ ] **Step 3: Commit** `docs: Antigravity port of agent-skills`.
