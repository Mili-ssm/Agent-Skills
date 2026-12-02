# Antigravity port of agent-skills (parity stage 4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

Status: done · 2026-12-01, merged in #281, released in agent-skills 1.7.0; amended after a pre-mortem (2026-12-01: A1–A12) · Date: 2026-12-01 · Branch: `feat/antigravity-agent-skills` (stacked on `feat/antigravity-port`, PR #280) · Base: `dev`

**Goal:** generate `ports/antigravity/agent-skills/`, a plugin the Antigravity IDE and CLI load, with skills, user-only command skills and agents holding only documented fields, plus opt-in `user-config/{offload-policy,routing}.antigravity.md` rule files, all verified by `port.py --check`.

**Architecture:** one new target module `scripts/portkit/antigravity.py` and one `TARGETS` line, after a prerequisite task that adds the record fields a third target needs (optional catalog, a command-description prefix, a policy preamble) and makes shared report prose target-neutral.

**Tech Stack:** Python 3.11+ standard library, pytest, Ruff, basedpyright.

**Spec:** [ADR 0044](../../../adr/0044-antigravity-port-of-agent-skills-from-documentation.md) (every decision and field list), [parity plan § Stage 4](../2026-11-28-google-copilot-parity.md#stage-4-antigravity-port-of-agent-skills-m), [ADR 0015 Review 2026-12-01](../../../adr/0015-ports-for-copilot-and-codex.md) (the record).

## Global Constraints

- Copilot and Codex output stays byte-identical (`ports/copilot/**`, `ports/codex/**`, catalogs, `user-config/*.{copilot,codex}.md`, their parts of the README and `docs/ports.md` blocks), except the report and `--help` prose that Task 1 makes target-neutral.
- Baselines: `~/.cache/agent-skills-tmp/port-baselines/1c7383ff/` (still valid at a2acd7f4; ignore `codex-preloaded-skill.txt` and `*.pre-split.txt`). Compare Copilot/Codex output after Task 2a with the commands in Task 2a Step 3.
- Antigravity files hold only fields ADR 0044 lists: `plugin.json` keys `name`, `description`, `version`, `author`, `repository`, `license`; `SKILL.md` keys `name`, `description` (+ `disable-model-invocation: true` on command skills); agent keys `name`, `description`, `model`, `mainAgent` (always `false`), `tools`; `tools` values only `read_file`, `edit_file`, `write_file`, `run_command`, plus `search_web` for web agents only; `model` values only `flash`, `inherit`, `pro`; skill and command-skill descriptions ≤ 1,024 characters. No `rules/` in the plugin.
- Shared modules name no target (`scripts/tests/test_portkit_boundaries.py`); `antigravity.py` imports no other target module; Codex's `READ_ONLY_RULE` text stays in `codex.py` unchanged.
- Python floor 3.11 (no `type` statements, no `TypeAlias`); Ruff and basedpyright clean on every touched file (ADR 0031).
- No network and no Antigravity binary in any test or check.

## Review Focus

1. A command skill without `disable-model-invocation: true`, or whose description does not open with the user-only rule.
2. An agent `tools` value outside the documented ids, or `search_web` on an agent that is not a web agent; `researcher` without `search_web`.
3. Claude-only text left in Antigravity output: `/agent-skills:` or `agent-skills:` prefixes, Claude tool names a model would try to call (`Monitor`, Bash `timeout`), model labels "(Haiku)", "(Sonnet)", "(Opus)", `${CLAUDE_PLUGIN_ROOT}`, `${CLAUDE_SKILL_DIR}`, `~/.claude/plugins`.
4. The opt-in rule files without their `trigger: always_on` frontmatter, or over 24,000 bytes.
5. Drift and prune on files under `ports/antigravity/`.

---

### Task 1: Record prerequisites, byte-identical for existing targets

**Files:**
- Modify: `scripts/portkit/core.py`, `generate.py`, `verify.py`, `copilot.py`, `codex.py`, `scripts/port.py`, `shared/models.toml`, `scripts/promptkit/models.py`
- Test: one unit test for the `antigravity` model field (in `scripts/tests/test_models.py`); existing tests unchanged

**Interfaces:**
- Produces: `Target.catalog: str | None` (None = no catalog; `Generator.catalogs`, `Verifier.catalog` and `catalog_plugins` skip it); `Target.command_prefix: str` (prepended to every command description before quoting, in `Generator.commands` and in the verifier's expected description; Copilot and Codex `""`); `Target.policy_preamble: str` (written before the generated policy and routing text in `user-config/*.<key>.md` and expected by the verifier; Copilot and Codex `""`); `Model.antigravity: str | None` from an `antigravity` key on Claude models in `shared/models.toml` (`haiku` = "flash", `sonnet` = "inherit", `opus` and `fable` = "pro").

- [x] **Step 1:** Add the three fields and wire them; `Generator.prompts()` keeps looping over every target (a third target gets its README `<details>` block like the others).
- [x] **Step 2:** The report's shared rows and the `--help` description stop naming Copilot and Codex: cells come from each target's `report_cells`, the header from `column`; wording that compared the two tools moves into their cells. Record old and new `--report`/`--help` text in the task report.
- [x] **Step 3:** `antigravity` key in `shared/models.toml` and `promptkit.models`; the unit test reads it for each Claude alias.
- [x] **Step 4: Verify:** `uv run --with pytest pytest scripts/tests -q`; tamper dumps (`PORT_TAMPER_DUMP`) and `--check` equal the baselines (`diff -r`); `python3 scripts/port.py` writes 0 files; `validate.py`; the memory host suite (CLAUDE.md § Where a change goes, model facts row); pre-commit clean.
- [x] **Step 5: Commit** `refactor(portkit): fields for a third target, neutral report prose`.

### Task 2a: Antigravity target: generation

**Files:**
- Create: `scripts/portkit/antigravity.py`
- Modify: `scripts/portkit/targets.py` (one line); generated `ports/antigravity/agent-skills/**`, `user-config/offload-policy.antigravity.md`, `user-config/routing.antigravity.md`, README and `docs/ports.md` generated blocks; `.gitattributes` (the two new `user-config` files as generated, like the Copilot and Codex lines)

**Interfaces:**
- Consumes: Task 1's fields.
- Produces: `ANTIGRAVITY = Target(key="antigravity", label="Antigravity", column="Antigravity", dir="ports/antigravity/agent-skills", root="~/.gemini/config/plugins/agent-skills", base=<same convention as the other targets' base>, catalog=None, policy="user-config/offload-policy.antigravity.md", routing="user-config/routing.antigravity.md", source_plugins=(), roles_dir="", agents_dir="agents", agent_suffix=".md", command_prefix="Runs only when the user types its slash command; never invoke it on your own. ", policy_preamble="---\ntrigger: always_on\n---\n\n", invocation_swaps=(("/agent-skills:", "/"), ("agent-skills:", "")), ...)` with every function field. Verifier fields may be minimal in this task (they become strict in 2b) but must not reject the generated output.

- [x] **Step 1:** Generation per ADR 0044 §§ 2–5: `plugin.json`; skills as for the other ports; commands as `skills/<name>/SKILL.md` with `disable-model-invocation: true`; agents as `agents/<name>.md` with `name`, `description`, `model` from `Model.antigravity`, `mainAgent: false`, `tools` by this precedence: (1) the source lists `WebSearch` or `WebFetch` → `read_file`, `search_web`; (2) else read-only (`disallowedTools` has Edit or Write) → `read_file`, `run_command`; (3) else map Read/Grep/Glob/Bash → `read_file`, `run_command`, Edit → `edit_file`, Write → `write_file`, dropping `Skill`, `Monitor`, `NotebookEdit`, `mcp__*`; read-only agents (cases 1 and 2) get `ANTIGRAVITY_READ_ONLY_RULE`, written in `antigravity.py`, naming `edit_file`/`write_file` as not granted and `run_command` as unable to change files. Preloads inlined as for Codex. In skills, `${CLAUDE_SKILL_DIR}` paths become paths relative to the skill's folder ("from this skill's folder, run `scripts/…`"); in agents, `${CLAUDE_PLUGIN_ROOT}` becomes `~/.gemini/config/plugins/agent-skills`. Rewrites and label swaps: start from Codex's agent rewrites (check-runner, implementer, ui-verifier: `Monitor`, Bash `timeout`) and model labels ("(Haiku)" → "(Flash)", "(Sonnet)" → "(main model)", "(Opus)" → "(Pro)"), adapted to Antigravity terms; `explore` and `delegation` substitution strings use documented Antigravity terms (subagents), else generic wording; list every choice in the task report.
- [x] **Step 2:** `stale_tokens` for this target: `/agent-skills:`, `agent-skills:`, `${CLAUDE_PLUGIN_ROOT}`, `${CLAUDE_SKILL_DIR}`, `~/.claude/plugins`, `Monitor`, "(Haiku)", "(Sonnet)", "(Opus)". Generation fails (PortError) on any survivor, so every survivor gets a rewrite.
- [x] **Step 3: Verify:** `uv run --with pytest pytest scripts/tests -q` (the boundary test now covers `antigravity`); `python3 scripts/port.py --check`; Copilot/Codex unchanged: `git diff --stat HEAD -- ports/copilot ports/codex .github .agents user-config/*.copilot.md user-config/*.codex.md` is empty, and each tamper dump equals its baseline after `grep -v -e 'ports/antigravity/' -e 'antigravity'` on both sides and with the OK line's target list normalized; `validate.py`; pre-commit clean.
- [x] **Step 4: Commit** `feat(portkit): Antigravity target for agent-skills` (generated files in the same commit).

### Task 2b: Antigravity target: verifier and tamper cases

**Files:**
- Modify: `scripts/portkit/antigravity.py`, `scripts/tests/test_port_tamper.py`

- [x] **Step 1:** Strict verifier fields: `check_manifest` (keys ⊆ the six, `name` equals the plugin name, version equals the Claude plugin's), `check_command` (`disable-model-invocation: true`; description equals `command_prefix` + the transformed source; ≤ 1,024 characters), a skill-description length check (≤ 1,024), `check_agent` (keys ⊆ the five, `mainAgent: false`; `tools` ⊆ four ids and equal to the precedence of Task 2a for that source agent; `model` equals the mapping; the read-only rule present exactly for read-only agents; preload order), `agent_errors` (a source agent whose model has no `antigravity` mapping), `report_cells`, `models_tables` (a tier table for `docs/ports.md`), `check_repo` (no `rules/` folder in the plugin).
- [x] **Step 2:** Tamper cases: an undocumented agent key; an undocumented tool id; `search_web` removed from `researcher` and added to a non-web agent; `mainAgent: true` on an agent; a wrong model tier; a command skill without `disable-model-invocation`; a command description without the prefix; an extra `plugin.json` key; a missing preamble in `user-config/routing.antigravity.md`; a stale token in an agent body; the three drift cases on a file under `ports/antigravity/`.
- [x] **Step 3: Verify and commit** as Task 2a Step 3; commit `test(portkit): strict Antigravity verifier and tamper cases`.

### Task 3: Docs and release notes

**Files:**
- Modify: `README.md` (install block, ports table), `docs/ports.md` (mapping, model tiers, limits, intro), `scripts/validate.py` (`PUBLIC_PATHS` gains the port path and the two `user-config/*.antigravity.md` files; the module docstring's ports line), `plugins/agent-skills/CHANGELOG.md` (`[Unreleased]`), `docs/platform-parity.md` (cells this port settles, marked unverified), `docs/superpowers/plans/2026-11-28-google-copilot-parity.md` (stage 4 boxes), `docs/backlog.md`, `docs/adr/0044-*.md` (Status accepted once the owner approves the branch), `docs/adr/0015-*.md` and `0029-*.md` (Status lines gain "Amended by 0044")

- [x] **Step 1:** README: Antigravity install (clone; `agy plugin install ./ports/antigravity/agent-skills`; IDE: copy the folder to `~/.gemini/config/plugins/agent-skills/`, the path script references assume, or to `.agents/plugins/agent-skills/`), the opt-in rule files (copy to `~/.gemini/config/rules/`), the label "built from documentation, not run" and a request to report; `docs/ports.md`: the mapping and ADR 0044 § Consequences' unverified cells; CHANGELOG line for users (new port, install, limits).
- [x] **Step 2: Verify:** `validate.py`, `claude plugin validate .`, `python3 scripts/port.py --check`, links resolve.
- [x] **Step 3: Commit** `docs: Antigravity port of agent-skills`.
