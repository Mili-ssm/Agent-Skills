# Using the agent-skills plugin from GitHub Copilot, OpenAI Codex and Google Antigravity

`agent-skills` is written for Claude Code. `scripts/port.py` (command; code in `scripts/portkit/`, one module per target) generates equivalent copies for GitHub Copilot CLI, OpenAI Codex and Google Antigravity under `ports/` (ADR 0015, 0044). The mods (`tool-fold`, `plan-progress`) are Claude-only and are not listed for other tools. What each tool supports of the Claude Code plugin surface, including hooks and Google's Antigravity CLI, is in [platform-parity.md](platform-parity.md).

> Generated files: never edit `ports/`, `plugins/memory/codex-agents/`, `.github/plugin/marketplace.json`, `.agents/plugins/marketplace.json` or `user-config/{offload-policy,routing}.{copilot,codex,antigravity}.md` or the README block between the `recommended-prompt` markers by hand. Change the Claude source, then run `python3 scripts/port.py`; `scripts/validate.py` fails while they are stale.

## Check the local Codex installation

Run `python3 scripts/check_codex_install.py` from the checkout after `python3 scripts/port.py --check`. It compares the tracked distribution with the local plugin cache, copied roles, explicit enablement settings and both policy blocks in `AGENTS.md` under `CODEX_HOME` (default `~/.codex`). Exit 1 indicates drift or a missing prerequisite. Unrelated roles are ignored. A match verifies local files only. See [environment-specific fragments](../shared/fragments/README.md#environment-specific-instructions) for prompt customization.

## Install

Install steps for Copilot CLI, Codex and Antigravity are in the [README](../README.md#install); the recommended prompt (offload table and routing) is in [its section](../README.md#recommended-prompt).

For the 2.0.0 role and copied-policy migration, see [Update](../README.md#update). The Codex installation check compares current tracked files; inspect obsolete standalone role files separately.

## What maps to what

| Claude Code | Copilot CLI | Codex | Antigravity (ADR 0044) |
|---|---|---|---|
| Skill | Same skill; paths point to the installed copy | Same skill (`agent-skills:<skill>`); paths point to the installed copy | Same skill; paths to bundled scripts are relative to the skill's folder |
| Command `/agent-skills:<cmd>` | Skill `/<cmd>`, user-only (`disable-model-invocation`) | Skill `agent-skills:<cmd>`, implicit invocation off (`agents/openai.yaml`) | Skill `/<cmd>` with `disable-model-invocation: true`; the description opens with the rule that only the user's slash invocation runs it |
| Agent | `.agent.md`: same text, same Claude model and effort, tool allowlist | Role file: same text, nearest GPT model, same effort | `agents/<name>.md`: same text, `mainAgent: false`, `model` a tier (`flash`, `inherit`, `pro`), `tools` ids; no effort, no turn limit (stated as rules) |
| `skills:` preload | Skill text appended to the agent | Same | Same |
| `tools` / `disallowedTools` | Enforced by `tools` | Stated as rules. `shell_tool = false` would enforce "no shell", but Codex also reads files through its shell, so it applies only to an agent without Bash, Read, Grep and Glob (none today) | `tools` ids: Read, Grep, Glob, Bash → `read_file`, `run_command`; Edit → `edit_file`; Write → `write_file`; `researcher` gets `search_web`. Read-only agents also get a rule not to change files |
| `omitClaudeMd` | `include-custom-instructions` | No equivalent | No equivalent |
| `maxTurns` | Stated as a rule | Stated as a rule | Stated as a rule |
| A subagent starts without the parent conversation | Same | Not by default: `spawn_agent` takes `fork_turns`, default `"all"` (a copy of the whole parent history). The offload policy tells Codex to pass `"none"`; in local rollouts (Codex 0.171, Nov 2026) a forked worker's first request held a median 118k input tokens against 25.6k fresh, and the role's model and effort held either way | Not documented |
| Claude-only names in the text (`Explore`, `AskUserQuestion`, "CLAUDE.md" for delegation rules) | Mapped to Copilot's equivalents; `/agent-skills:<x>` becomes `/<x>` | Mapped to Codex's; model tags such as "(Haiku)" become the GPT model | Mapped as for Codex; `/agent-skills:<x>` and `agent-skills:` prefixes become bare names. `prompt-engineering` and `prompt-engineer` are about prompting Claude, so their Claude-specific guidance stays as is (useful when Claude is the model in Antigravity's picker) |
| Mods, evals | — | — | — |

`python3 scripts/port.py --report` prints the full mapping; `--check` proves it, file by file.

## Models

Copilot runs the same Claude tiers: the tier and effort pass through, and the Copilot ids come from the catalog (GitHub's docs give display names only, so no id is confirmed). **Opus and Sonnet stay at 5.5 on Copilot:** on Claude Code the aliases resolve to 5.6 (2.1.354 or later), but GitHub's [supported models](https://docs.github.com/en/copilot/reference/ai-models/supported-models) list no 5.6 (read 2026-12-21). Change the two `copilot` ids in the catalog when that page lists them. Codex maps the (model, effort) pair together. Both come from [`shared/models.toml`](../shared/models.toml), the home of model facts (Claude releases, levels, relative costs, effort policy, pins), so the tables below are generated by `python3 scripts/port.py` and verified by `port.py --check`; edit the catalog, not the tables.

<!-- BEGIN generated: models -->

| Claude model | Level | Relative cost per token |
|---|---|---|
| Haiku 5.5 (`haiku`) | 1 | 1 |
| Sonnet 5.6 (`sonnet`) | 2 | 20 |
| Opus 5.6 (`opus`) | 3 | 40 |
| Fable 5.2 (`fable`) | 4.25 | 80 |

| Codex model | Level | Relative cost per token |
|---|---|---|
| `gpt-6-luna` | 1.25 | 1 |
| `gpt-6.1-terra` | 2.25 | 10 |
| `gpt-6.2-sol` | 3.25 | 20 |
| `gpt-6.3-astra` | 4.25 | 80 |

| Claude model | low | medium | high | xhigh | max |
|---|---|---|---|---|---|
| Haiku 5.5 (`haiku`) | `gpt-6-luna` low | `gpt-6-luna` low | `gpt-6-luna` medium | `gpt-6-luna` high | `gpt-6.1-terra` low |
| Sonnet 5.6 (`sonnet`) | `gpt-6-luna` high | `gpt-6.1-terra` low | `gpt-6.1-terra` medium | `gpt-6.2-sol` low | `gpt-6.2-sol` low |
| Opus 5.6 (`opus`) | `gpt-6.2-sol` low | `gpt-6.2-sol` low | `gpt-6.2-sol` medium | `gpt-6.3-astra` low | `gpt-6.3-astra` low |
| Fable 5.2 (`fable`) | `gpt-6.3-astra` low | `gpt-6.3-astra` medium | `gpt-6.3-astra` high | `gpt-6.3-astra` xhigh | `gpt-6.3-astra` xhigh |

| Claude model | Antigravity `model` |
|---|---|
| Haiku 5.5 (`haiku`) | `flash` |
| Sonnet 5.6 (`sonnet`) | `inherit` |
| Opus 5.6 (`opus`) | `pro` |
| Fable 5.2 (`fable`) | `pro` |

<!-- END generated: models -->

**Semantics.** Each Claude pair maps to the allowed Codex pair with the smallest capability grade (`level` plus a step per effort) that matches or beats it, ties to the cheaper; a pair above every allowed target maps to the highest allowed one. Effort policy: `max` is never chosen as a target, and `xhigh` only on the vendor's top model. The two vendors' plans have different budgets, so cost is compared only within a vendor: each scale is relative to the cheapest model of its own vendor. Levels are owner judgments on a scale shared across vendors, fitted so that every cell an agent uses keeps its pair. Pins (`[[overrides]]` in the catalog, each with its owner ruling as `reason`) replace the derived pair of one cell; a pin with a forbidden effort or an unknown model fails to load. Agents use only `low`, `medium` and `high` (`AGENT_EFFORTS` in `scripts/promptkit/frontmatter.py`); the `xhigh` and `max` rows are kept current for when that set widens. `scripts/tests/test_models.py` pins the Codex pair of every cell an agent uses, so a catalog edit that moves one fails until that test is updated on purpose.

**Sources.** Codex cost: plan credits per token (`learn.chatgpt.com/docs/pricing`, read 2026-12-21; `gpt-6.3-astra` costs the same as `gpt-6.2-astra`, and `gpt-6.1-sol` the same as `gpt-6.2-sol`). Claude cost: API list price per token (Haiku 5.5 $0.10/$0.50 per 1M up to 100K-token prompts, Sonnet $2/$10, Opus $4/$20, Fable $8/$40; Anthropic pricing, 2026-12; Opus 5.6 and Sonnet 5.6 cost the same as 5.5, so the relative costs hold). Effort does not change the price per token, only how many tokens a task uses. Each tier uses its newest listed version; terra has no 6.2 release, so it stays on `gpt-6.1-terra`. Models as of 2026-12-21 (model list of Codex CLI 0.179.0, which each machine caches in `~/.codex/models_cache.json`); change `shared/models.toml` when the tools' model lists change. The switch to the derived table and its effect: ADR 0029. A pair missing from the table fails `port.py --check`. Copilot falls back to the session model when a listed model is unavailable. Antigravity agents take a tier, not a model: the `antigravity` key of each Claude model in the catalog (ADR 0044), with `inherit` keeping Sonnet workers no dearer than the main conversation.

## Limits

The Codex `operator` and `implementer` can use authorized MCP tools exposed by the host. The operator accepts only scoped reads. Enforce server permissions in the host because instructions alone cannot prevent writes. The generated Copilot and Antigravity profiles specify local tools only. No port provisions servers or credentials.

- Unmeasured: neither tool has an eval command, and the descriptions and delegation rules were tuned on Claude.
- Paths assume the default install folders; with a custom `COPILOT_HOME` or `CODEX_HOME` the generated commands use that variable.
- Antigravity: built from Google's documentation (read 2026-12-01), not run: the owner has no Antigravity (ADR 0044). Unverified until a tester reports:
  - command skills may fire on their own (`disable-model-invocation` is documented on one page only);
  - rules may not reach subagents;
  - `researcher` may lack page fetching (only `search_web` is documented);
  - `flash` and `pro` may not exist on a given install, or may resolve to an older Gemini than the picker's.
- Antigravity keeps the Claude-specific guidance of the `prompt-engineering` skill and the `prompt-engineer` agent unchanged: both are about prompting Claude, which is useful when Claude is the model picked in Antigravity.
- Antigravity losses: no per-agent Claude model or effort, no turn limit, two cost tiers; `memory` is not ported. Report what worked or broke through a GitHub issue.
- Verified from Copilot's docs source and Codex's source code on 2026-10-30, not by running either tool.
