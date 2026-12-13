# Agent-Skills: maintainer notes

Repository `Mili-ssm/Agent-Skills` and its marketplace `mili-ssm` (names: README, ADR 0062): the `agent-skills` plugin, the `memory` plugin, two UI mods and generated Copilot/Codex/Antigravity ports. Developed mostly by Claude sessions; this file holds only what the code does not show. The routing text belongs in the user-level `~/.claude/CLAUDE.md`, and so does the offload table for a user who turns the plugin hooks off (sources: `user-config/routing.md` and `user-config/offload-policy.md`, ADR 0012, 0021); the plugins' session start hooks load the offload tables (ADR 0032). Neither text goes here, because a second copy loads twice.

## Commands

| When | Run |
|---|---|
| Before every commit (no CI enforces it, N5; the opt-in git hooks, row below, run it before a push) | `python3 scripts/validate.py` (also runs `port.py --check`) and `claude plugin validate .` |
| Before pushing a branch that touches Python | `pre-commit run --hook-stage pre-push --from-ref origin/dev --to-ref HEAD`: every touched Python file (`.py`, or an executable python-shebang script) must pass Ruff and basedpyright with no finding (ADR 0031); this stage also runs the repository checks |
| Script tests (`scripts/tests/`) | `uv run --with pytest pytest scripts/tests -q` |
| While editing | `python3 scripts/affected_tests.py --run` (runs only the suites the changed files map to; `--slow` adds slow tests; test layout: `plugins/memory/docs/tests-and-evals.md`) |
| Git hooks, once per clone: a commit checks its staged Python files (Ruff fix and format, basedpyright), a push checks the pushed files and runs `scripts/hooks/pre-push` (validate, scripts, studies and host suites, mod tests, `claude plugin validate`; skips missing tools) | `uv tool install pre-commit && pre-commit install` (`.pre-commit-config.yaml`; it refuses while `core.hooksPath` is set: `git config --unset core.hooksPath` first); without pre-commit, push checks only: `git config core.hooksPath scripts/hooks` |
| Opening a pull request | `gh pr create --base dev` (GitHub's default branch is `main`, which only releases may reach); a release: `gh pr create --base main --head dev` |
| Before a release pull request (`dev` → `main`) | `python3 scripts/validate.py --release` (a changed plugin without a bump, or a tag that disagrees with its `plugin.json`, fails); fix before opening the pull request |
| After changing agents, skills, commands, `user-config/offload-policy.md` or `user-config/routing.md` | `python3 scripts/port.py` (`--report` prints the mapping; the code lives in `scripts/portkit/`, one module per target) |
| After changing a mod | `claude plugin validate plugins/<mod>`, `claude plugin test plugins/<mod>`; type-check with `tsc -p plugins/<mod>` after one `claude --plugin-dir plugins/<mod>`. Exercise the changed behavior live on each affected surface. Delegate browser checks to `ui-verifier`. Record observed results and name any unavailable surface as unverified |
| Measuring a description or prompt change | `claude plugin eval plugins/agent-skills --ablation none --model sonnet -j 4 --runs 2 --max-cost-usd 5 --case '<glob>'` (cases from § Eval protocol; one glob per invocation, `{a,b}` is not supported); offload cases add `--scaffold --allow-tools Bash Edit Write` and a sandbox; `trigger/plan-loop` adds `--scaffold` (without it the case runs with no plan file) |

## Generated files: never edit by hand

`ports/**`, `plugins/memory/codex-agents/**`, `.github/plugin/marketplace.json`, `.agents/plugins/marketplace.json`, `user-config/{offload-policy,routing}.{copilot,codex,antigravity}.md`, `plugins/agent-skills/hooks/offload-policy.md`, the README block between the `recommended-prompt` markers, the rendered `<!-- shared:… -->` blocks in plugin files (edit the fragment, not the block), the `docs/ports.md` block between the `models` markers. Edit the Claude source, then run `scripts/port.py` (code in `scripts/portkit/`).

## Where a change goes

| Change | Edit | Also update |
|---|---|---|
| Skill, agent or command | `plugins/agent-skills/{skills,agents,commands}/` | `port.py`; the README catalog row (validate.py checks names, model and preloads); the eval case when a description changes |
| Shared text (`shared/fragments/`) | the fragment | `python3 -m promptkit.fragments` from `scripts/` re-renders every `<!-- shared:… -->` block; `--check` verifies (validate.py runs it) |
| Model facts (`shared/models.toml`) | the catalog | any edit: `python3 scripts/port.py`, then the host suite (`plugins/memory/tests/models` checks the memory-cli copy of the Codex table), the regenerated `docs/ports.md` models block must show in the diff; change `AGENT_PAIRS` in `scripts/tests/test_models.py` only on purpose; add a CHANGELOG line |
| Offload table | `user-config/offload-policy.md` (single copy; the `agent-skills` hook prints its generated copy, ADR 0032) | `port.py`; the `evals/offload/*-with-policy` cases embed it verbatim (validate.py checks) |
| Routing, plan loop and review rules | `user-config/routing.md` (ADR 0021) | `plugins/agent-skills/skills/plan-loop/SKILL.md` repeats § Plan loop and the review rules word for word (`validate.py` checks, ADR 0019 Review 2026-12-01); `port.py`; no eval embeds it, so the ADR carries a kill criterion (N6) |
| Memory plugin | `plugins/memory/`; first read "Current state and where to resume" in `docs/superpowers/plans/2026-11-17-memory-plugin.md` | its host tests (`uv run -q --with "memory-cli==$(cat plugins/memory/tests/cli-version)" --with pytest --with pyyaml --with pytest-xdist pytest plugins/memory/tests -q -n auto -p no:cacheprovider`; the plugin bundles no engine, engine work goes to the memory-cli repository, ADR 0043); the stage plan's state table; a Codex port from the same folder is planned (ADR 0036); no Copilot port |
| UI mod | `plugins/<mod>/` and its README | `docs/mods-surfaces.md` for anything a surface did unexpectedly |
| Plugin icon | `shared/icons/<name>.svg` | `rsvg-convert -w 1024 -h 1024 shared/icons/<name>.svg -o plugins/<name>/.claude-plugin/icon.png` (`claude plugin validate` 2.1.333: PNG or JPEG, 512–2048 px, under 2 MB; the file may become the listing icon only at the first save or submit) |
| Requirement | `docs/requirements.md` (keep IDs stable: `validate.py` cites them) | a flipped requirement needs an ADR |
| Decision | new `docs/adr/NNNN-kebab-title.md` | ADR rules below |
| Open work: an item opens, closes or changes | its source (plan, study) first | `docs/backlog.md`; any edit there moves its `Updated` and `Expires` dates (expiry rule at its top) |

## Rules the code does not show

- Measure every change to a `description` or to `user-config/offload-policy.md` before merging to `dev` (N6, ADR 0007, 0020) with the § Eval protocol, and record the table in an ADR `## Review YYYY-MM-DD`. Any other prompt change may ship labeled unmeasured, with kill criteria in its ADR.
- One commit per description change, so a regression can be reverted alone.
- Pull requests target `dev`, never `main`: users and cloud sessions install whatever `main` holds (ADR 0027). Release steps: README § Develop.
- Any change under `plugins/<name>/` (for agent-skills also `ports/`, `user-config/`, `user-agents/`), except a pure refactor, adds a line under `## [Unreleased]` in that plugin's `CHANGELOG.md`, written for users (impact, migration).
- The version lives only in `plugins/<name>/.claude-plugin/plugin.json`, never in a marketplace entry; it changes only in a release.
- Paths in `PUBLIC_PATHS` of `validate.py` (marketplace files, `user-config/*.md`, `user-agents/Explore.md`, README anchors) move only with an ADR, a release note in the plugin's changelog and a stub at the old path (ADR 0026).
- Only the workers (`WORKERS` in `validate.py`) say "Use proactively" (ADR 0007, 0010).
- Vocabulary (ADR 0007): "owner" for the human, "subagent" for the mechanism, "quality attribute" in full, "findings" for defects, "risks" for plans; ratings `low | medium | high` unless a domain scale is declared.
- Dense English, tables over prose, one home per fact with links elsewhere (ADR 0002). Cite ADRs by number.
- Read-only agents set `omitClaudeMd: true` and never see this file: a rule they need goes into their agent or skill prompt.

## Eval protocol (ADR 0007 Review 2026-10-30)

Run only the cases a change can move, because a full two-sided suite costs about 6× more runs than this:

| What changed | Cases (`--case` matches the case name: `name:` in its `case.yaml` (offload cases: `offload-<dir>`), else its directory name (`trigger/`, `neg-*`); a path such as `offload/<dir>` never matches) |
|---|---|
| A skill `description` | that skill's `trigger/` case, plus every `neg-*` |
| An agent `description` | trigger cases whose grader names it, its `offload-*` cases, plus every `neg-*` |
| A worker's body | its `offload-*` cases |
| `user-config/offload-policy.md` | every `offload-*-with-policy` and `offload-*-with-hook`; first rerun the canary (ADR 0032: `offload-summarizer` shows no table, `offload-summarizer-with-hook` shows it) |
| Skill bodies, references, commands | no suite covers them: read one trace |
| Only `scripts/port.py` or the ports, Claude files unchanged | no eval (owner, 2026-11): the Claude plugin is what the suites measure |

1. Run the new version at `--runs 2`, Sonnet as the main model (the owner's main conversation runs Sonnet or Opus; a Haiku main conversation measures Haiku's routing, not theirs).
2. Compare with the last result recorded for that case in an ADR. A case that is not 2/2 (fired, or silent for `neg-*`), or falls below its record, reruns at 6 runs on both sides (`main` checked out in a worktree), same flags.
3. A drop of 2 or more of 6 reverts that item; record every number either way.

## ADRs (`docs/adr/`)

- Line 3: `Status: accepted · Date: YYYY-MM-DD`, plus `· Supersedes NNNN`, `· Amends NNNN` or `· Amended by NNNN`. Sections: Context, Decision, Alternatives, Consequences, Revisit if.
- Never rewrite an accepted Decision: append `## Review YYYY-MM-DD` (or `## Measurement YYYY-MM-DD`) and update both Status lines.
- Current state in one call: `grep -n '^Status' docs/adr/*.md`; then read only the ADRs you need.

## Reading long files

`python3 plugins/agent-skills/skills/prompt-engineering/scripts/outline.py PATH` prints headings or declarations with line ranges; then read only the range you need. Never store line numbers in the repo: they go stale with every edit (ADR 0014).
