# 0044 Antigravity port of agent-skills, built from documentation

Status: accepted (amended after a pre-mortem; accepted on merge, 2026-12-01) · Date: 2026-12-01 · Amends 0015, 0029

## Context

- Parity plan stage 4 (`docs/superpowers/plans/2026-11-28-google-copilot-parity.md`); owner rulings: Google target is Antigravity (D1), amended 2026-12-01 to the IDE and the CLI; the owner has no Antigravity and will not use it, so the port ships from documentation with that limit stated (D5, D6), as the Copilot and Codex ports did (0015).
- Stage 3 (0015 Review 2026-12-01) made each target one `scripts/portkit/` module; a third target needs one generation hook for extra files and target-neutral report prose.
- Google's pages, read 2026-12-01 through `researcher` (quotes are close paraphrase; no page carries a date or version):
  - The IDE and `agy` load the same plugin folder: `plugin.json` (only `name` required by the schema at `antigravity.google/schemas/v1/plugin.json`), `skills/<name>/SKILL.md`, `agents/<name>.md`, `rules/*.md`.
  - Install: a GitHub repository URL whose root is the plugin, or a local path (`agy plugin install <path>`); the IDE takes a copied folder in `.agents/plugins/` (project) or `~/.gemini/config/plugins/` (global). No documented subfolder URL, third-party catalog file or marketplace command.
  - Rules: every named `rules/*.md` needs YAML frontmatter (`trigger: always_on | model_decision | glob | manual`), else it is silently discarded; files over 24,000 bytes are truncated; always-on rules share a 20,000-token budget.
  - Agents: `name`, `description` required; `tools` takes ids, and only `read_file`, `edit_file`, `write_file`, `run_command` are documented (a misspelled id "may cause the subagent process to hang"); `model` takes tiers, verbatim on `subagents.md`: "Model tier used when invoked (`inherit`, `flash`, or `pro`)" (`build-plugins` adds `flash_lite`), no Claude model per agent; pages disagree on the default of `tools`.
  - Models (`docs/models`, re-read verbatim 2026-12-01 after the owner asked about Carbon, Hydrogen and Neon): the picker and `agy --model` name Gemini 4 Neon, Carbon, Hydrogen and Argon, Gemini 3.x Flash and Pro, Claude Sonnet 5.5 and Opus 5.5. No page lists those names as agent `model` values, and none says which model the `flash` and `pro` tiers resolve to.
  - Skills: `name`, `description`; the build-plugins page documents `disable-model-invocation: true` as "runs only via `/<name>`".

Re-verified verbatim on 2026-12-01 at the owner's request (`subagents.md`, `build-plugins`, the plugin schema, `skills`, `plugins`, `rules.md`): agent files at `agents/<name>.md`; frontmatter `name`, `description` ("used by the planner to determine when to delegate"), `tools`, `mainAgent` (default `true`: "selectable as primary agent"), `subagent` (default `true`), `model`, `commandExecutionPolicy`, `skills`, `mcpServers`; no complete tool-id list, but Google's own example agent uses `search_web`; skills reference bundled files "using paths relative to the skill directory", with no path variable; `~/.gemini/config/rules/*.md` needs frontmatter.

## Decision

1. Generate `ports/antigravity/agent-skills/` with `scripts/portkit/antigravity.py`, one `TARGETS` line, and no catalog file. Install: clone, then `agy plugin install ./ports/antigravity/agent-skills`; IDE: copy that folder to one of the two plugin paths. Skills name their bundled scripts relative to the skill's own folder, as Google documents; agents, which have no folder of their own, use the documented global plugin path `~/.gemini/config/plugins/agent-skills`.
2. `plugin.json` at the plugin root with `name`, `description`, `version`, `author`, `repository`, `license` only.
3. Skills copy as for the other ports (`name`, `description`). The 14 commands become skills with `disable-model-invocation: true`, and each description opens with the rule that only the user's slash invocation runs it, because one page omits the field. `agent-skills:` prefixes of agents and skills and `/agent-skills:` invocations are rewritten to bare names.
4. Agents carry `name`, `description`, `model`, `mainAgent: false` (they are workers, not chat personas) and `tools` from the four ids the subagents page names: Read, Grep, Glob, Bash → `read_file`, `run_command`; Edit → `edit_file`; Write → `write_file`. A web agent (`researcher`) gets `read_file` and `search_web`, the id Google's own plugin example uses, because omitting `tools` means no tools on one page and all tools on the other. Read-only agents get `read_file` and `run_command` plus an Antigravity read-only rule (Edit and Write are not granted, and `run_command` must not change files); a web agent keeps that rule too. Claude tool names and model labels in agent prose are rewritten as for Codex. Preloaded skills are inlined into the body, as for Codex, instead of the undocumented-semantics `skills` field. No `commandExecutionPolicy` (default `sandbox`).
5. Model tiers: a per-Claude-model `antigravity` field in `shared/models.toml`, like `copilot`: `haiku` → `flash`; `sonnet` → `inherit`; `opus`, `fable` → `pro`. `inherit` keeps the Sonnet workers no dearer than the main conversation, which the offload policy assumes. Losses: no effort, no turn limit, two tiers.
6. The offload policy and the routing text ship as opt-in files, like the other ports: generated `user-config/offload-policy.antigravity.md` and `user-config/routing.antigravity.md`, each opening with `trigger: always_on` frontmatter so a user who wants them copies them to `~/.gemini/config/rules/`. Nothing loads them by default, because the routing text names Claude Code mechanisms (the plan loop, subagent model parameters, CLAUDE.md) that would mislead every Antigravity session.
7. README and `docs/ports.md` label the port "built from documentation, not run", list the unverified cells, and ask Antigravity users to report.

## Alternatives

| Option | Rejected because |
|---|---|
| A separate repository whose root is the plugin, so `agy plugin install <url>` works | A second repo to release and keep in sync; revisit on user demand |
| A `/tree/` subfolder URL in the install text | One practitioner report only; not documented, not testable here |
| `model: inherit` for every agent | Drops the cost intent of the cheap workers; tiers are documented |
| Omit `tools` for web agents | The default is `[]` on `subagents.md` and "All tools" on `build-plugins`: either no tools or every write tool |
| Guessed web ids beyond `search_web` (a fetch tool) | A wrong id may hang the subagent; no page names one |
| Plugin `rules/` with `trigger: always_on` (this ADR's first draft) | Forces Claude-specific routing into every session; a pre-mortem found the plan-loop and dispatch text survives the transform |
| `rules/AGENTS.md` without frontmatter | Documented on one page only, and always on for the same reason |
| `sonnet` → `pro` | Ten of seventeen agents would run on the top tier, dearer than a `flash` main conversation |
| Wait for a tester before building | No tester is in sight (D6); stage 4 was approved without one |

## Consequences

- Antigravity users get skills, user-only commands and agents from one folder, and the offload and routing text as opt-in rule files; `memory` stays out (D2).
- Every Antigravity cell is unverified until a tester runs it: command skills may fire on their own, rules may not reach subagents, `researcher` may lack page fetching (only `search_web` is shown), `flash`/`pro` may not exist on a given install or may resolve to an older Gemini than the picker's Gemini 4 models.
- `port.py --check` verifies that generated files hold only the fields listed here.

## Revisit if

- A tester reports a command skill firing on its own: ship skills and agents without the 14 commands (parity plan stage 4 stop rule). No tester exists (D6), so the owner also re-reads Google's skills pages at each `agent-skills` release: if neither documents `disable-model-invocation`, drop the commands.
- A tester reports a hang, a discarded rule or a rejected field: fix that cell and record a Review.
- Google documents subfolder installs, a catalog format, web tool ids or Claude model ids.
- Antigravity users ask for a one-URL install: reconsider the separate repository.
