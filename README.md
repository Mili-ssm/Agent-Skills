# Agent-Skills: the mili-ssm plugin marketplace

One repository, one marketplace, four plugins (ADR 0062):

| Name | Kind | Where | Install / ID |
|---|---|---|---|
| `Mili-ssm/Agent-Skills` | GitHub repository (also the local folder name) | this repository | `git clone`; the marketplace source |
| `mili-ssm` | Marketplace | `.claude-plugin/marketplace.json` | `/plugin marketplace add Mili-ssm/Agent-Skills` |
| `agent-skills` | Plugin | `plugins/agent-skills/` | `agent-skills@mili-ssm`; subagents `agent-skills:<name>` |
| `memory` | Plugin | `plugins/memory/` | `memory@mili-ssm`; subagents `memory:<name>` |
| `plan-progress` | Plugin (mod) | `plugins/plan-progress/` | `plan-progress@mili-ssm` |
| `tool-fold` | Plugin (mod) | `plugins/tool-fold/` | `tool-fold@mili-ssm` |

The marketplace `mili-ssm` holds four plugins, each installed on its own (ADR 0011): `agent-skills`, `memory` and two opt-in mods.

| Plugin | What | Docs |
|---|---|---|
| `agent-skills` | Specialist skills, agents and offload workers (below) | [Catalog](#catalog), [`plugins/agent-skills/`](plugins/agent-skills/) |
| `plan-progress` (mod) | While a plan exists: card above the prompt (progress by task, tasks in progress or the next one), task toasts | [README](plugins/plan-progress/README.md) |
| `tool-fold` (mod) | Folds tool, skill and agent calls into one line each; running agents get a live card; Claude's own card per request: time, calls, skills, agents, context, session, Haiku activity and conclusion (ADR 0016) | [README](plugins/tool-fold/README.md) |
| `memory` | Notes and memories reachable from every repository and subagent: the `mem` command, a short start text, curation and syntheses (ADR 0023) | [README](plugins/memory/README.md) |

`tool-fold` makes offloading to Haiku/Sonnet and its cost visible (ADR 0010) and keeps tool output out of the way until asked for; `plan-progress` tracks Superpowers plans.

## Plugin agent-skills

Generic specialist skills and agents (architecture, QA, UX/UI, docs, requirements, security, performance) and cheap offload workers. [Superpowers](https://github.com/obra/superpowers) supplies the methods and the plan loop, and Playwright the browser; this plugin adds the specialist lenses and the agents that do the work ([boundary](docs/requirements.md#superpowers-boundary)). Personal plugin of its owner (ADR 0008).

## Install

<details>
<summary>Claude Code</summary>

| Where | How |
|---|---|
| Local session | `/plugin install agent-skills --marketplace Mili-ssm/Agent-Skills` |
| Local shell | `claude plugin install agent-skills --marketplace Mili-ssm/Agent-Skills` |
| Cloud environment | Paste [`scripts/cloud-setup.sh`](scripts/cloud-setup.sh) as the environment's setup script (cloud sessions ignore plugins declared in a repo) |
| Desktop app (`/plugin` does not run there) | **+** next to the prompt box → Plugins → Add marketplace `Mili-ssm/Agent-Skills` → Add plugin; or install from a shell at user scope (above), which the app's local sessions also load |
| VS Code extension | Install from a shell at user scope (above): the extension runs Claude Code on the same `~/.claude` config |
| Older Claude Code | `/plugin marketplace add Mili-ssm/Agent-Skills`, then `/plugin install agent-skills@mili-ssm` |
| A mod | Same commands with the mod's name; in cloud set `AGENT_SKILLS_MODS="tool-fold plan-progress"` in the environment |
| The `memory` plugin | Same commands with the name `memory`; set its `store` option to the folder of notes |

</details>

<details>
<summary>GitHub Copilot CLI</summary>

```bash
copilot plugin marketplace add Mili-ssm/Agent-Skills
```

```bash
copilot plugin install agent-skills@mili-ssm
```

Then add the prompt from [Recommended prompt](#recommended-prompt) (its GitHub Copilot CLI section) to `~/.copilot/copilot-instructions.md` (or `$COPILOT_HOME/copilot-instructions.md`); the files are also [`offload-policy.copilot.md`](user-config/offload-policy.copilot.md) and [`routing.copilot.md`](user-config/routing.copilot.md).

</details>

<details>
<summary>OpenAI Codex</summary>

```bash
codex plugin marketplace add Mili-ssm/Agent-Skills
```

```bash
codex plugin add agent-skills@mili-ssm
```

Codex plugins cannot carry agents, so copy the role files from the installed plugin:

```bash
mkdir -p ~/.codex/agents && cp ~/.codex/plugins/cache/mili-ssm/agent-skills/local/agents/*.toml ~/.codex/agents/
```

Then add the routing text from [Recommended prompt](#recommended-prompt) (its OpenAI Codex section, without the "Offload policy" part: the hook below loads that) to `~/.codex/AGENTS.md`; the files are [`routing.codex.md`](user-config/routing.codex.md) and, for those who keep the hook off, [`offload-policy.codex.md`](user-config/offload-policy.codex.md). Repeat the role-file copy after each plugin update.

The plugin's `SessionStart` hook prints the offload table (ADR 0068), so you need not paste it. It runs only once trusted: run the Codex CLI in a terminal, open `/hooks` and trust it (the VS Code extension never asks and skips an untrusted hook without a warning); every plugin update that changes `hooks/codex.json` needs trusting again. If the table is already pasted in `~/.codex/AGENTS.md`, it then loads twice: delete the paste after a new session shows the table, or keep the paste and turn the hook off:

```bash
d="${XDG_CONFIG_HOME:-$HOME/.config}/agent-skills" && mkdir -p "$d" && echo false > "$d/offload_policy"
```

Windows has no hook (it exits at once): keep pasting. Unmeasured on Codex: on Claude Code the hook-delivered table triggered the after-change review less often than the pasted one (ADR 0032 Measurement 2026-12-17), so keep the paste and turn the hook off if that rule matters to you.

</details>

<details>
<summary>Google Antigravity (IDE and CLI) — built from documentation, not run</summary>

Nobody has run this port in Antigravity; it follows Google's published plugin pages (ADR 0044). Please [open an issue](https://github.com/Mili-ssm/Agent-Skills/issues) with what worked or broke.

```bash
git clone https://github.com/Mili-ssm/Agent-Skills && cd Agent-Skills
```

```bash
agy plugin install ./ports/antigravity/agent-skills
```

IDE: copy the folder `ports/antigravity/agent-skills` to `~/.gemini/config/plugins/agent-skills/` (global; the agents' script paths assume this location) or to `.agents/plugins/agent-skills/` (one project; script paths in agents then need editing).

Optional, opt-in: for the offload table and the routing text, copy [`offload-policy.antigravity.md`](user-config/offload-policy.antigravity.md) and [`routing.antigravity.md`](user-config/routing.antigravity.md) to `~/.gemini/config/rules/` (they carry the `trigger: always_on` frontmatter Antigravity requires). Nothing loads them by default. Limits and unverified cells: [docs/ports.md](docs/ports.md).

</details>

## Offload setup (ADR 0010)

The cloud script does this; locally run it once:

```bash
# Explore on Haiku (overrides the built-in, which uses the main model)
mkdir -p ~/.claude/agents && cp user-agents/Explore.md ~/.claude/agents/
# Subagents without their own model run on Sonnet
# add to ~/.claude/settings.json: "env": {"CLAUDE_CODE_SUBAGENT_MODEL": "sonnet"}
```

**Claude Code:** nothing to paste for the offload table. The plugin's `SessionStart` hook prints it at session start, after `/clear` and after a compaction (implemented, ADR 0032; evals at 6 runs per case, 2026-12-17: equal to the pasted table on two cases, but the after-change review fired in 0 of 6 runs against 3 of 6, so paste the table and turn the option off if that rule matters to you). It stays silent when the option `offload_policy` is `false` (`/plugin configure agent-skills@mili-ssm`) and when `~/.claude/CLAUDE.md` already holds the table, so users who pasted it need do nothing. Turn the option off if the table reaches the session another way (an `@import`, a project `CLAUDE.md`, account instructions), or it loads twice. Either way, paste the routing text from [`user-config/routing.md`](user-config/routing.md): a Claude Code user may paste the whole block below (the hook sees the pasted table's heading and stays silent, so nothing loads twice) or leave out its "Offload policy" section and let the hook load it. **Copilot CLI:** no hook parity; paste both files (below). **Codex:** paste the routing text; the plugin's hook loads the table once trusted, or paste the table and turn the hook off ([Install](#install), ADR 0068). Without the table, force a worker per task with `/agent-skills:offload <task>` (the table raised `check-runner` and `summarizer` delegation from 0–2/3 to 3/3, ADR 0010).

The cloud script turns the table hook off (`offload_policy: false`; `AGENT_SKILLS_OFFLOAD_HOOK=1` keeps it on), because the owner's account preferences already carry the table. It can also write the table for you: with `AGENT_SKILLS_OFFLOAD_POLICY=1` it writes it between two marker comments in `~/.claude/CLAUDE.md` and replaces that block on every run, so updates apply. It is off by default because account-level preferences may already carry the table, and a second copy costs context twice.

**Bundled report cap (Claude Code, ADR 0058):** the plugin's `PreToolUse` and `SubagentStop` hooks send a worker's report back once when it runs past 1.3 times the word cap in its agent file, and the worker delivers a shorter one; `operator` has a 200-word cap (250 for reading), with fenced literal extracts and tails excluded from the count; a worker near its turn limit is never sent back. Option `report_cap` (default on, `/plugin configure agent-skills@mili-ssm`); log: `report-cap/log.jsonl` in the plugin's data folder ([PRIVACY.md](PRIVACY.md)).

### Optional Codex report cap

Run `python3 scripts/probe_codex_report_cap.py` from the repository to check one retry and both delivery channels with a local scripted provider. The probe uses a temporary home and bypasses hook trust only there. It does not activate the hook.

For local use, add a [user SubagentStop command](https://developers.openai.com/codex/hooks/#subagentstop) to `$CODEX_HOME/hooks.json` (default `~/.codex/hooks.json`) pointing to `python3 -I "/absolute/path/to/trusted-copy/scripts/codex_report_cap.py"`. Preserve other hooks. Keep the matching `ports/codex/agent-skills/agents/` and `plugins/agent-skills/agents/` trees alongside `scripts/` in that private copy. Review in `/hooks` after setup or replacement. Disable the entry there to roll back.

The hook requests a rewrite above 1.3 times the role’s word cap and skips active continuations, and missing or different installed roles. For `operator`, fenced literal extracts and tails are excluded from the count. It compares the user role file with the snapshot. Same-name project overrides cannot be distinguished from the event alone. It logs no content. Refresh the snapshot with the roles after updates. If you restrict the hook by agent name, include `operator` and review any new entry in `/hooks`.

## Search tools on your machine (ADR 0067)

The agents' prompts name no optional search tool. When your machine has one (an MCP search server, a structural search command), say in your own instructions when to use it, and have the main conversation name it in the brief of a subagent that needs it. Agents with a fixed `tools` list cannot call an MCP tool; command-line tools work through Bash.

Claude Code `operator`, `implementer` and `general-worker` inherit available tools, including user-configured MCP servers. This also exposes other built-ins except those explicitly denied. Restrict operations in host permissions when enforcement matters. For `operator`, name the server, read operation and target in the brief. Delegate unspecialized writes and judgment to `general-worker`. The implementation brief scopes lookups and requires explicit authorization for changes through MCP. See [port limits](docs/ports.md#limits).

## Recommended prompt

Paste the block for your tool into your `CLAUDE.md`, `AGENTS.md` or Copilot instructions (Claude Code users may leave out the "Offload policy" section and let the hook load it, but must paste the routing text, ADR 0032; Codex users may do the same once they trust its hook, [Install](#install)): it holds the offload table and the routing table (which skill, agent or command for which need). Sources: [`offload-policy.md`](user-config/offload-policy.md), [`routing.md`](user-config/routing.md).

<!-- BEGIN generated: recommended-prompt -->

<details>
<summary>Claude Code</summary>

````markdown
## Offload policy (main conversation only)

Delegate before pulling large sources, logs or command output into this context, because every token here is the most expensive one. Subagents cannot dispatch subagents: they do this work themselves.

| Situation | Delegate to |
|---|---|
| Searching or reading more than 3 files, or an unfamiliar codebase | `Explore` |
| Finding why a CI run, a build, a deployment or a test suite failed in a long log you have not read | `agent-skills:operator` |
| Reading more than ~200 lines (logs, docs, PDFs, large diffs, source) to answer from them, map them, or pull out a part you cannot locate with grep; printing them with `cat`, `sed` or `git show` counts as reading. Not the diff of a change you review yourself | `agent-skills:operator` |
| Multi-step tool work at the offload threshold | Choose by the final request before the first call. If the operation requires weighing conflicting evidence, recommending a next step or writes, delegate the entire task to `agent-skills:general-worker`, including any procedural lookup. For read-only retrieval alone (CLI or authorized read-only MCP) delegate to `agent-skills:operator`. For either role proactively assign relevant trusted knowledge skills and permitted operations, targets, effects and a completion check. |
| Any web search or web page, except one quick fact from a single page | `agent-skills:researcher`, one per question, in parallel; with the memory plugin installed, a question its notes may already answer goes first to `memory:memory-researcher`, which researches outside only for what is missing |
| Writing the code of a plan task (more than ~20 changed lines), even when it looks easy | `agent-skills:implementer`: write its brief, then review its diff instead of writing the code yourself |
| Mechanical lint/type/test fixes after a change | `agent-skills:fixer` |
| Verifying a changed web UI in a browser | `agent-skills:ui-verifier` |
| Before executing a plan, spec or design with more than ~3 tasks, or one that changes a contract, schema or input handling | `agent-skills:pre-mortem` |
| Before your final answer, whenever you or a worker (e.g. `implementer`) changed the project since its last review: code, docs, files, a deletion. The review is part of done, because the author is anchored on its own reasoning and a fresh context sees what it no longer does. Run it in the background with the checks, triage every finding yourself and verify the medium/high ones in one call that prints every cited range, except for plan-loop fix rounds (see Routing). A change a review already covered is not reviewed again. After fixing, re-run it once only when the fix reaches beyond the findings (it touches a file or behavior no finding named) (round 2 is the last); otherwise confirm the fix by reading it and the checks | `agent-skills:skeptical-reviewer` |

Keep inline: decisions, edits under ~20 lines, integrating results, reading a range you located with grep, and any check with its output cut (`| tail`, `-q`), in the background when it is long, because a dispatch costs more than its few lines. A task whose design is still open is not delegated: settle it here, or ask the owner, then brief it.

Every call re-reads this whole context, so count calls before tokens:

- Join commands that do not need each other's output in one shell call, and send independent tool calls in one message. A lookup of up to ~3 steps stays here as one call.
- Delegate an episode you expect to take eight or more calls of your own (twelve when the worker writes code), or to print more than ~8k tokens you will not need word for word, when a short answer can replace it. A dispatch costs this context about as much as five to eight of your calls (brief, report, notices and what you re-read afterwards), so smaller work is cheaper batched here. A row above that names its own threshold (long reading to `operator`, plan code to `implementer`) applies instead of this rule for its case, and `skeptical-reviewer` has no size threshold: it reviews every change; this rule covers the rest.
- Give a worker one outcome. Split a brief with several goals or more than about five focus points, because a worker that runs out of turns returns nothing until you resume it and ask it to leave the work safe and report.
- When you have nothing to do until a worker returns, end your turn with a one-line status instead of writing messages while you wait, because each one re-reads this context. A message a worker sends during its run needs a reply only when you would redirect it, and a worker that ends with `WAITING: <command>` is not done: it resumes by itself when the command ends.

A worker sees none of this conversation, so its brief carries what only this conversation knows:

1. **Goal** and acceptance criteria it can check itself: one outcome per brief.
2. **Scope**: the paths it owns, and what it must not touch.
3. **Decisions already taken, each with its reason**, so it neither reopens nor contradicts them.
4. **Checks**: the commands that prove the result.

Name a file the worker can open (a committed plan task, a spec, a commit range) instead of restating it, and write out only what exists nowhere but here. Every worker already has its stop rule and its report format: state one only to change it. Tell a built-in worker with a long task to load `agent-skills:subagent-conduct`. For a built-in explorer, request the answer with its decisive source and any uncertainty that changes the next action. A brief to `Explore` still states a length, because that agent's report format is not ours on every tool.

State the what, the limits and the check, not each step: the worker reads the code and works out the how. Independent briefs run in parallel in one message, with disjoint paths.

Before you reply: if the project changed since `skeptical-reviewer` last ran, other than a fix confined to the findings it reported, dispatch it now.

## Routing: which skill, agent or command for which need

Use skills and agents on your own initiative: the owner rarely names one. Choose the executor before loading skills. When a row matches, dispatch the agent or apply the skill for work you keep, and say in one line, the first time in a task, which one and why. Skip the knowledge skills and the specialists for a question you can answer from what you have read and for an edit under ~20 lines that touches no contract, schema or input handling; the offload policy and the review rows keep their own triggers, and each row's own condition applies. This table and the offload policy decide who does the work; a [Superpowers](https://github.com/obra/superpowers) skill loads when a row names it. The owner's manual entries to the same skills and agents (slash commands in Claude Code) never auto-trigger, and you cannot run them. The routes assume this plugin (agent-skills) and Superpowers: check the session's skill and agent lists first, and say when a route is missing instead of improvising its method.

- For delegated work, name required knowledge skills in the brief for `agent-skills:implementer`, `agent-skills:operator` or `agent-skills:general-worker` (trusted installed paths when available). Let specialists use their preloads. Read a skill yourself only for your own decisions, work or coordination. Reuse unchanged guidance already in context.
- If initially small work grows, reassess after four tool calls. Keep the existing thresholds, specialist routes and mandatory reviews. When the remaining work warrants delegation, pass verified findings, completed effects and pending checks. Never repeat an uncertain effect. The executor owns waits, recovery within scope and final verification. Avoid duplicate polling. Keep a running operation with its owner; when waiting blocks progress, report elapsed time, an estimate if known and the next check. Follow the host’s wait rule and resume on handback without asking again.

| Need | Use |
|---|---|
| Recover or clarify intent, requirements, implicit decisions | `intent-elicitation` skill, only while the intent is unclear, because it interviews the owner; `agent-skills:consistency-auditor` for contradictions and stale decisions |
| Plan a feature | `feature-briefing` skill when the plan needs evidence from several sources, else Superpowers `brainstorming` (only while the design is open) then `writing-plans`; then `agent-skills:pre-mortem` before executing when the offload policy's pre-mortem row applies |
| Blast radius of a significant change, migration, rollback | `change-impact` skill |
| Fix a defect | Lint, type, format or import errors, or tests broken by a rename or refactor: `agent-skills:fixer`, no root-cause investigation. Any other defect, a test failing on behavior, or the same error after 2 attempts: Superpowers `systematic-debugging`, then `test-driven-development` |
| Execute a plan | A code plan with `### Task N` headings: Superpowers `subagent-driven-development` as the loop, with this plugin's agents (§ Plan loop). Any other plan or work: `agent-skills:implementer` per task with a brief per the offload policy, its checks run with their output cut, review per the offload policy's reviewer row |
| Writing or changing one of these | The executor applies: `api-design` (an endpoint, route, webhook, status code or error format); `security-principles` (code that takes user input, uploads, auth, redirects or secrets); `qa-principles` (choosing which test cases to write); `observability` (logging, metrics, health checks or alerts); `refactoring` (restructuring with behavior unchanged); `docs-principles` (a README or docs rewrite); `decision-records` (a decision to record); `release-hygiene` (a version, changelog entry or tag); `prompt-engineering` (a prompt, skill, agent definition or CLAUDE.md); `ux-principles` (a page, form or user flow); `architecture-principles` (module boundaries or coupling). |
| A specialist question: an assessment that needs a fresh context (a skill is for work you do yourself) | The agent whose description matches: `agent-skills:architect` (the structure of a codebase, design or plan), `agent-skills:security-reviewer`, `agent-skills:performance-analyst` (something slow, or an optimization to verify), `agent-skills:qa-engineer` (test strategy or coverage gaps), `agent-skills:doc-curator` (a docs audit), `agent-skills:ux-reviewer` (how a UI looks and reads), `agent-skills:fact-checker` (a text against the sources it cites), `agent-skills:prompt-engineer` (a changed prompt, skill, agent definition or CLAUDE.md, even one file; or a trace). `architect` and `security-reviewer` cost the most: use them for work that spans several modules, or a design, plan or security surface under review. Relay every finding of the agent, dropping none, in the owner's reply format, then list the decisions it leaves to the owner |
| Full project assessment, when the owner asks to assess the whole project | `agent-skills:architect`, `agent-skills:qa-engineer`, `agent-skills:security-reviewer` and `agent-skills:doc-curator` in parallel |
| Facts from outside the repository | Choose the researcher per the offload policy first. That executor checks available memory before external research, reusing any findings already supplied. Use `web-research` for research you conduct yourself, except one quick fact from a single page. |
| A bounded multi-step tool operation that meets the offload threshold and has no specialist | Use `agent-skills:operator` for supported read-only retrieval alone. Delegate the whole operation to `agent-skills:general-worker` for judgment, writes or broader tools. Name permitted tools or MCP operations, targets, authorized effects, required knowledge skills (trusted installed paths when available) and a completion check. Keep routine calls inline. |

When several worktrees exist, match the active plan to its branch and working changes before editing. Name the absolute target worktree in each brief and check the resulting diff there.

Explicit authorization for a Git operation also covers repeating that same operation type in the same task and destination, within the authorized scope. It does not imply authorization for another operation, destination or scope, or cover `main`, releases or destructive actions. Honor revocation and required reviews.

### Plans that survive the context

A plan kept only in the conversation is lost on compaction, and the owner cannot see where you are, so:

- Before the first edit of a plan with more than ~3 tasks, or one carried out across several `agent-skills:implementer` dispatches, write it to a file and name its path: reuse the file `writing-plans` saves, or write one `- [ ]` outcome per task with its check. Keep `### Task N` headings in English for plans the Plan loop runs, because its `task-brief` script matches them.
- Tick each task in the file after its check passes and before the next task starts or, for parallel tasks, before the next integration, so a resumed session sees what is done.
- After a compaction or a long pause, find the plan file, check it against `git log` and the checks, correct it, then continue.

### Plan loop

Superpowers `subagent-driven-development` supplies the loop (the order and ledger); this plugin's agents fill both its subagent roles, and where the skill's text differs from these lines, the lines apply. Default to one task at a time. Parallel implementation is allowed only for independent tasks with disjoint paths and checks, each in a separate worktree. Verify that each worker can read its brief and shared decisions before dispatch, using absolute paths for external files. Review each task individually, then integrate sequentially, running its checks and updating the ledger before the next integration (ADR 0065).

- **Implementer**: `agent-skills:implementer`, dispatched with no model parameter: the agent file fixes its model, replacing the skill's rule to name a model at every dispatch. Its brief points to the task brief file, adds only what the offload policy's brief rule asks for, and says: follow the task's test-then-code steps, commit this task locally, and write the full report (commands run, failing and passing output) to the report path, a deliverable that may be long, while the reply stays short.
- **Its result**: `DONE` with a non-empty "Open questions / risks" line is done with concerns; a stop for missing input needs context; `BLOCKED` names what is ruled out: settle it or re-brief. A run cut at its turn limit has no report: resume it once to leave the work safe and report, then split what is left.
- **Task reviewer**: `agent-skills:skeptical-reviewer`, also with no model parameter, which replaces the skill's mid-tier floor for reviewers, after each task's commit. Its brief names the task's commit range and the task brief file, not their text, and asks what is missing, extra or misunderstood against it.
- **Verdicts are yours** (spec, quality, and rulings on refutations, ambiguity and scope): a confirmed missing, extra or misunderstood item fails the spec check. Send medium or high findings with their evidence straight to the fix worker; defer low ones (ask the reviewer for its `Left out` low lines when you keep a ledger); reject a finding only once verified wrong, recorded in the ledger as a ruling. Resolve findings that need a decision before further fixes.
- **Fixes**: a fresh `agent-skills:implementer` per round, briefed with the material findings, their evidence, the owned scope and the checks. It checks the cited evidence against the current code before editing, fixes the confirmed findings, cites current evidence for refuted or stale ones, and reports the check result. Rounds follow § Reviews and proof of done, replacing the skill's five-round cap; a finding still open after round 2 goes to the skill's breaker: park it with a ruling, or rule on the smallest change that unblocks the later tasks.
- **End**: after the last task, at most three narrow `agent-skills:skeptical-reviewer` reviews in parallel replace the skill's whole-branch reviewer, for what no task review could see: interfaces between tasks, docs against code, and the ledger's deferred and parked lines, which they receive.

### Reviews and proof of done

| Situation | Do |
|---|---|
| Before a push, a pull request, a merge, a tag, or a commit on a branch that already has an upstream | `agent-skills:skeptical-reviewer` on `git status`, the staged diff and, for a pull request or merge, its file list; triage the findings before the step, because a step that looks done can be empty or partial. When a review already covered exactly this diff, name it and run `git status --short` and `git diff --stat` yourself instead. Exception: the implementer's task commits in the plan loop are reviewed right after each one, not at push time |
| Before closing a task run against a plan, a skill, a checklist or the project's done criteria | A process review by `agent-skills:skeptical-reviewer`, combined with the change review: pass the rules that applied and the steps taken, each with its evidence, and ask which step was skipped, misordered or claimed without evidence, because the author's own checklist misses what it forgot. In the plan loop it goes into the scheduled review brief; at the round limit, close from the existing report and checks |
| A change with several parts | Several narrow reviews in parallel instead of one broad one, because the reviewer is cheap but weak, each with one focus (the code, the diff or step itself, the docs against the code, architecture and organization), its own paths, a concrete question and what to look for |

Review brief: what changed as paths, a staged diff or a commit range; the intent in one line; rules that are not in `CLAUDE.md` or `AGENTS.md`; what is already verified; the round number and the findings already rejected.

**Rounds**: round 1 reviews the change (in the plan loop, right after the task commit); round 2 reviews the fixes only when they reach beyond the findings (a file or behavior no finding named). There is no round 3, whatever the offload rules say about re-running: confirm the last fixes from their report, the checks run with their output cut and your own reading.

An `agent-skills:operator` PASS is evidence when its report names the command and the result; read its `Not run:` line. Before a commit you make yourself, a push or a pull request, rerun yourself the single command that proves the acceptance criterion (the task's named test, or the build) and keep only its summary line.

### Worker reports and models

- Verify a worker's number, quote or refutation against its source before acting on it, because cheap workers summarize and paraphrase; an `agent-skills:operator` PASS that names its command and result is already evidence.
- When a worker returns a gap, settle it here or ask the owner, then brief again.
- When you dispatch a built-in or general-purpose worker (this plugin's agents fix their own model, so pass none for them): cheap tier (Haiku) to read, run checks and search; mid tier (Sonnet) to write code and for reviews that need judgment; top tier (Opus) for architecture, security, pre-mortems and hard interacting constraints. A model the owner sets wins.
````

</details>

<details>
<summary>GitHub Copilot CLI</summary>

````markdown
## Offload policy (main conversation only)

Delegate before pulling large sources, logs or command output into this context, because every token here is the most expensive one. Subagents cannot dispatch subagents: they do this work themselves.

| Situation | Delegate to |
|---|---|
| Searching or reading more than 3 files, or an unfamiliar codebase | `explore` (built-in agent) |
| Finding why a CI run, a build, a deployment or a test suite failed in a long log you have not read | `operator` |
| Reading more than ~200 lines (logs, docs, PDFs, large diffs, source) to answer from them, map them, or pull out a part you cannot locate with grep; printing them with `cat`, `sed` or `git show` counts as reading. Not the diff of a change you review yourself | `operator` |
| Multi-step tool work at the offload threshold | Choose by the final request before the first call. If the operation requires weighing conflicting evidence, recommending a next step or writes, delegate the entire task to `general-worker`, including any procedural lookup. For read-only retrieval alone (CLI) delegate to `operator`. For either role proactively assign relevant trusted knowledge skills and permitted operations, targets, effects and a completion check. |
| Any web search or web page, except one quick fact from a single page | `researcher`, one per question, in parallel; with the memory plugin installed, a question its notes may already answer goes first to `memory:memory-researcher`, which researches outside only for what is missing |
| Writing the code of a plan task (more than ~20 changed lines), even when it looks easy | `implementer`: write its brief, then review its diff instead of writing the code yourself |
| Mechanical lint/type/test fixes after a change | `fixer` |
| Verifying a changed web UI in a browser | `ui-verifier` |
| Before executing a plan, spec or design with more than ~3 tasks, or one that changes a contract, schema or input handling | `pre-mortem` |
| Before your final answer, whenever you or a worker (e.g. `implementer`) changed the project since its last review: code, docs, files, a deletion. The review is part of done, because the author is anchored on its own reasoning and a fresh context sees what it no longer does. Run it in the background with the checks, triage every finding yourself and verify the medium/high ones in one call that prints every cited range, except for plan-loop fix rounds (see Routing). A change a review already covered is not reviewed again. After fixing, re-run it once only when the fix reaches beyond the findings (it touches a file or behavior no finding named) (round 2 is the last); otherwise confirm the fix by reading it and the checks | `skeptical-reviewer` |

Keep inline: decisions, edits under ~20 lines, integrating results, reading a range you located with grep, and any check with its output cut (`| tail`, `-q`), in the background when it is long, because a dispatch costs more than its few lines. A task whose design is still open is not delegated: settle it here, or ask the owner, then brief it.

Every call re-reads this whole context, so count calls before tokens:

- Join commands that do not need each other's output in one shell call, and send independent tool calls in one message. A lookup of up to ~3 steps stays here as one call.
- Delegate an episode you expect to take eight or more calls of your own (twelve when the worker writes code), or to print more than ~8k tokens you will not need word for word, when a short answer can replace it. A dispatch costs this context about as much as five to eight of your calls (brief, report, notices and what you re-read afterwards), so smaller work is cheaper batched here. A row above that names its own threshold (long reading to `operator`, plan code to `implementer`) applies instead of this rule for its case, and `skeptical-reviewer` has no size threshold: it reviews every change; this rule covers the rest.
- Give a worker one outcome. Split a brief with several goals or more than about five focus points, because a worker that runs out of turns returns nothing until you resume it and ask it to leave the work safe and report.
- When you have nothing to do until a worker returns, end your turn with a one-line status instead of writing messages while you wait, because each one re-reads this context. A message a worker sends during its run needs a reply only when you would redirect it, and a worker that ends with `WAITING: <command>` is not done: it resumes by itself when the command ends.

A worker sees none of this conversation, so its brief carries what only this conversation knows:

1. **Goal** and acceptance criteria it can check itself: one outcome per brief.
2. **Scope**: the paths it owns, and what it must not touch.
3. **Decisions already taken, each with its reason**, so it neither reopens nor contradicts them.
4. **Checks**: the commands that prove the result.

Name a file the worker can open (a committed plan task, a spec, a commit range) instead of restating it, and write out only what exists nowhere but here. Every worker already has its stop rule and its report format: state one only to change it. Tell a built-in worker with a long task to load `agent-skills:subagent-conduct`. For a built-in explorer, request the answer with its decisive source and any uncertainty that changes the next action. A brief to `explore` (built-in agent) still states a length, because that agent's report format is not ours on every tool.

State the what, the limits and the check, not each step: the worker reads the code and works out the how. Independent briefs run in parallel in one message, with disjoint paths.

Before you reply: if the project changed since `skeptical-reviewer` last ran, other than a fix confined to the findings it reported, dispatch it now.

## Routing: which skill, agent or command for which need

Use skills and agents on your own initiative: the owner rarely names one. Choose the executor before loading skills. When a row matches, dispatch the agent or apply the skill for work you keep, and say in one line, the first time in a task, which one and why. Skip the knowledge skills and the specialists for a question you can answer from what you have read and for an edit under ~20 lines that touches no contract, schema or input handling; the offload policy and the review rows keep their own triggers, and each row's own condition applies. This table and the offload policy decide who does the work; a [Superpowers](https://github.com/obra/superpowers) skill loads when a row names it. The owner's manual entries to the same skills and agents (slash commands in Claude Code) never auto-trigger, and you cannot run them. The routes assume this plugin (agent-skills) and Superpowers: check the session's skill and agent lists first, and say when a route is missing instead of improvising its method.

- For delegated work, name required knowledge skills in the brief for `implementer`, `operator` or `general-worker` (trusted installed paths when available). Let specialists use their preloads. Read a skill yourself only for your own decisions, work or coordination. Reuse unchanged guidance already in context.
- If initially small work grows, reassess after four tool calls. Keep the existing thresholds, specialist routes and mandatory reviews. When the remaining work warrants delegation, pass verified findings, completed effects and pending checks. Never repeat an uncertain effect. The executor owns waits, recovery within scope and final verification. Avoid duplicate polling. Keep a running operation with its owner; when waiting blocks progress, report elapsed time, an estimate if known and the next check. Follow the host’s wait rule and resume on handback without asking again.

| Need | Use |
|---|---|
| Recover or clarify intent, requirements, implicit decisions | `intent-elicitation` skill, only while the intent is unclear, because it interviews the owner; `consistency-auditor` for contradictions and stale decisions |
| Plan a feature | `feature-briefing` skill when the plan needs evidence from several sources, else Superpowers `brainstorming` (only while the design is open) then `writing-plans`; then `pre-mortem` before executing when the offload policy's pre-mortem row applies |
| Blast radius of a significant change, migration, rollback | `change-impact` skill |
| Fix a defect | Lint, type, format or import errors, or tests broken by a rename or refactor: `fixer`, no root-cause investigation. Any other defect, a test failing on behavior, or the same error after 2 attempts: Superpowers `systematic-debugging`, then `test-driven-development` |
| Execute a plan | A code plan with `### Task N` headings: Superpowers `subagent-driven-development` as the loop, with this plugin's agents (§ Plan loop). Any other plan or work: `implementer` per task with a brief per the offload policy, its checks run with their output cut, review per the offload policy's reviewer row |
| Writing or changing one of these | The executor applies: `api-design` (an endpoint, route, webhook, status code or error format); `security-principles` (code that takes user input, uploads, auth, redirects or secrets); `qa-principles` (choosing which test cases to write); `observability` (logging, metrics, health checks or alerts); `refactoring` (restructuring with behavior unchanged); `docs-principles` (a README or docs rewrite); `decision-records` (a decision to record); `release-hygiene` (a version, changelog entry or tag); `prompt-engineering` (a prompt, skill, agent definition or CLAUDE.md); `ux-principles` (a page, form or user flow); `architecture-principles` (module boundaries or coupling). |
| A specialist question: an assessment that needs a fresh context (a skill is for work you do yourself) | The agent whose description matches: `architect` (the structure of a codebase, design or plan), `security-reviewer`, `performance-analyst` (something slow, or an optimization to verify), `qa-engineer` (test strategy or coverage gaps), `doc-curator` (a docs audit), `ux-reviewer` (how a UI looks and reads), `fact-checker` (a text against the sources it cites), `prompt-engineer` (a changed prompt, skill, agent definition or CLAUDE.md, even one file; or a trace). `architect` and `security-reviewer` cost the most: use them for work that spans several modules, or a design, plan or security surface under review. Relay every finding of the agent, dropping none, in the owner's reply format, then list the decisions it leaves to the owner |
| Full project assessment, when the owner asks to assess the whole project | `architect`, `qa-engineer`, `security-reviewer` and `doc-curator` in parallel |
| Facts from outside the repository | Choose the researcher per the offload policy first. That executor checks available memory before external research, reusing any findings already supplied. Use `web-research` for research you conduct yourself, except one quick fact from a single page. |
| A bounded multi-step tool operation that meets the offload threshold and has no specialist | Use `operator` for supported read-only retrieval alone. Delegate the whole operation to `general-worker` for judgment, writes or broader tools. Name permitted local tools, targets, authorized effects, required knowledge skills (trusted installed paths when available) and a completion check. Keep routine calls inline. |

When several worktrees exist, match the active plan to its branch and working changes before editing. Name the absolute target worktree in each brief and check the resulting diff there.

Explicit authorization for a Git operation also covers repeating that same operation type in the same task and destination, within the authorized scope. It does not imply authorization for another operation, destination or scope, or cover `main`, releases or destructive actions. Honor revocation and required reviews.

### Plans that survive the context

A plan kept only in the conversation is lost on compaction, and the owner cannot see where you are, so:

- Before the first edit of a plan with more than ~3 tasks, or one carried out across several `implementer` dispatches, write it to a file and name its path: reuse the file `writing-plans` saves, or write one `- [ ]` outcome per task with its check. Keep `### Task N` headings in English for plans the Plan loop runs, because its `task-brief` script matches them.
- Tick each task in the file after its check passes and before the next task starts or, for parallel tasks, before the next integration, so a resumed session sees what is done.
- After a compaction or a long pause, find the plan file, check it against `git log` and the checks, correct it, then continue.

### Plan loop

Superpowers `subagent-driven-development` supplies the loop (the order and ledger); this plugin's agents fill both its subagent roles, and where the skill's text differs from these lines, the lines apply. Default to one task at a time. Parallel implementation is allowed only for independent tasks with disjoint paths and checks, each in a separate worktree. Verify that each worker can read its brief and shared decisions before dispatch, using absolute paths for external files. Review each task individually, then integrate sequentially, running its checks and updating the ledger before the next integration (ADR 0065).

- **Implementer**: `implementer`, dispatched with no model parameter: the agent file fixes its model, replacing the skill's rule to name a model at every dispatch. Its brief points to the task brief file, adds only what the offload policy's brief rule asks for, and says: follow the task's test-then-code steps, commit this task locally, and write the full report (commands run, failing and passing output) to the report path, a deliverable that may be long, while the reply stays short.
- **Its result**: `DONE` with a non-empty "Open questions / risks" line is done with concerns; a stop for missing input needs context; `BLOCKED` names what is ruled out: settle it or re-brief. A run cut at its turn limit has no report: resume it once to leave the work safe and report, then split what is left.
- **Task reviewer**: `skeptical-reviewer`, also with no model parameter, which replaces the skill's mid-tier floor for reviewers, after each task's commit. Its brief names the task's commit range and the task brief file, not their text, and asks what is missing, extra or misunderstood against it.
- **Verdicts are yours** (spec, quality, and rulings on refutations, ambiguity and scope): a confirmed missing, extra or misunderstood item fails the spec check. Send medium or high findings with their evidence straight to the fix worker; defer low ones (ask the reviewer for its `Left out` low lines when you keep a ledger); reject a finding only once verified wrong, recorded in the ledger as a ruling. Resolve findings that need a decision before further fixes.
- **Fixes**: a fresh `implementer` per round, briefed with the material findings, their evidence, the owned scope and the checks. It checks the cited evidence against the current code before editing, fixes the confirmed findings, cites current evidence for refuted or stale ones, and reports the check result. Rounds follow § Reviews and proof of done, replacing the skill's five-round cap; a finding still open after round 2 goes to the skill's breaker: park it with a ruling, or rule on the smallest change that unblocks the later tasks.
- **End**: after the last task, at most three narrow `skeptical-reviewer` reviews in parallel replace the skill's whole-branch reviewer, for what no task review could see: interfaces between tasks, docs against code, and the ledger's deferred and parked lines, which they receive.

### Reviews and proof of done

| Situation | Do |
|---|---|
| Before a push, a pull request, a merge, a tag, or a commit on a branch that already has an upstream | `skeptical-reviewer` on `git status`, the staged diff and, for a pull request or merge, its file list; triage the findings before the step, because a step that looks done can be empty or partial. When a review already covered exactly this diff, name it and run `git status --short` and `git diff --stat` yourself instead. Exception: the implementer's task commits in the plan loop are reviewed right after each one, not at push time |
| Before closing a task run against a plan, a skill, a checklist or the project's done criteria | A process review by `skeptical-reviewer`, combined with the change review: pass the rules that applied and the steps taken, each with its evidence, and ask which step was skipped, misordered or claimed without evidence, because the author's own checklist misses what it forgot. In the plan loop it goes into the scheduled review brief; at the round limit, close from the existing report and checks |
| A change with several parts | Several narrow reviews in parallel instead of one broad one, because the reviewer is cheap but weak, each with one focus (the code, the diff or step itself, the docs against the code, architecture and organization), its own paths, a concrete question and what to look for |

Review brief: what changed as paths, a staged diff or a commit range; the intent in one line; rules that are not in `CLAUDE.md` or `AGENTS.md`; what is already verified; the round number and the findings already rejected.

**Rounds**: round 1 reviews the change (in the plan loop, right after the task commit); round 2 reviews the fixes only when they reach beyond the findings (a file or behavior no finding named). There is no round 3, whatever the offload rules say about re-running: confirm the last fixes from their report, the checks run with their output cut and your own reading.

An `operator` PASS is evidence when its report names the command and the result; read its `Not run:` line. Before a commit you make yourself, a push or a pull request, rerun yourself the single command that proves the acceptance criterion (the task's named test, or the build) and keep only its summary line.

### Worker reports and models

- Verify a worker's number, quote or refutation against its source before acting on it, because cheap workers summarize and paraphrase; an `operator` PASS that names its command and result is already evidence.
- When a worker returns a gap, settle it here or ask the owner, then brief again.
- When you dispatch a built-in or general-purpose worker (this plugin's agents fix their own model, so pass none for them): cheap tier (Haiku) to read, run checks and search; mid tier (Sonnet) to write code and for reviews that need judgment; top tier (Opus) for architecture, security, pre-mortems and hard interacting constraints. A model the owner sets wins.
````

</details>

<details>
<summary>OpenAI Codex</summary>

````markdown
## Offload policy (main conversation only)

Delegate before pulling large sources, logs or command output into this context, because every token here is the most expensive one. Subagents cannot dispatch subagents: they do this work themselves.

| Situation | Delegate to |
|---|---|
| Searching or reading more than 3 files, or an unfamiliar codebase | `explorer` (built-in role) |
| Finding why a CI run, a build, a deployment or a test suite failed in a long log you have not read | `operator` |
| Reading more than ~200 lines (logs, docs, PDFs, large diffs, source) to answer from them, map them, or pull out a part you cannot locate with grep; printing them with `cat`, `sed` or `git show` counts as reading. Not the diff of a change you review yourself | `operator` |
| Multi-step tool work at the offload threshold | Choose by the final request before the first call. If the operation requires weighing conflicting evidence, recommending a next step or writes, delegate the entire task to `general-worker`, including any procedural lookup. For read-only retrieval alone (CLI or authorized read-only MCP) delegate to `operator`. For either role proactively assign relevant trusted knowledge skills and permitted operations, targets, effects and a completion check. |
| Any web search or web page, except one quick fact from a single page | `researcher`, one per question, in parallel; with the memory plugin installed, a question its notes may already answer goes first to `memory:memory-researcher`, which researches outside only for what is missing |
| Writing the code of a plan task (more than ~20 changed lines), even when it looks easy | `implementer`: write its brief, then review its diff instead of writing the code yourself |
| Mechanical lint/type/test fixes after a change | `fixer` |
| Verifying a changed web UI in a browser | `ui-verifier` |
| Before executing a plan, spec or design with more than ~3 tasks, or one that changes a contract, schema or input handling | `pre-mortem` |
| Before your final answer, whenever you or a worker (e.g. `implementer`) changed the project since its last review: code, docs, files, a deletion. The review is part of done, because the author is anchored on its own reasoning and a fresh context sees what it no longer does. Spawn it together with the checks and collect its result before your final answer, triage every finding yourself and verify the medium/high ones in one call that prints every cited range, except for plan-loop fix rounds (see Routing). A change a review already covered is not reviewed again. After fixing, re-run it once only when the fix reaches beyond the findings (it touches a file or behavior no finding named) (round 2 is the last); otherwise confirm the fix by reading it and the checks | `skeptical-reviewer` |

Keep inline: decisions, edits under ~20 lines, integrating results, reading a range you located with grep, and any check with its output cut (`| tail`, `-q`), in the background when it is long, because a dispatch costs more than its few lines. A task whose design is still open is not delegated: settle it here, or ask the owner, then brief it.

Every call re-reads this whole context, so count calls before tokens:

- Join commands that do not need each other's output in one shell call, and send independent tool calls in one message. A lookup of up to ~3 steps stays here as one call.
- Delegate an episode you expect to take eight or more calls of your own (twelve when the worker writes code), or to print more than ~8k tokens you will not need word for word, when a short answer can replace it. A dispatch costs this context about as much as five to eight of your calls (brief, report, notices and what you re-read afterwards), so smaller work is cheaper batched here. A row above that names its own threshold (long reading to `operator`, plan code to `implementer`) applies instead of this rule for its case, and `skeptical-reviewer` has no size threshold: it reviews every change; this rule covers the rest.
- Give a worker one outcome. Split a brief with several goals or more than about five focus points, because a worker that runs out of turns returns nothing until you resume it and ask it to leave the work safe and report.
- When you have nothing to do until a worker returns, wait with `wait_agent`, which wakes on any worker's message, instead of writing messages in between, because each one re-reads this context. A message a worker sends during its run needs a reply only when you would redirect it, and a worker that ends with `WAITING: <command>` is not done: it resumes by itself when the command ends.

Spawn every worker with `fork_turns` set to `"none"`, because the default copies this whole conversation into the worker and makes its first request nearly five times larger. The worker then sees none of this conversation, so its brief carries what only this conversation knows:

1. **Goal** and acceptance criteria it can check itself: one outcome per brief.
2. **Scope**: the paths it owns, and what it must not touch.
3. **Decisions already taken, each with its reason**, so it neither reopens nor contradicts them.
4. **Checks**: the commands that prove the result.

Name a file the worker can open (a committed plan task, a spec, a commit range) instead of restating it, and write out only what exists nowhere but here. Every worker already has its stop rule and its report format: state one only to change it. Tell a built-in worker with a long task to load `agent-skills:subagent-conduct`. For a built-in explorer, request the answer with its decisive source and any uncertainty that changes the next action. A brief to `explorer` (built-in role) still states a length, because that agent's report format is not ours on every tool.

State the what, the limits and the check, not each step: the worker reads the code and works out the how. Independent briefs run in parallel in one message, with disjoint paths.

Before you reply: if the project changed since `skeptical-reviewer` last ran, other than a fix confined to the findings it reported, dispatch it now.

## Routing: which skill, agent or command for which need

Use skills and agents on your own initiative: the owner rarely names one. Choose the executor before loading skills. When a row matches, dispatch the agent or apply the skill for work you keep, and say in one line, the first time in a task, which one and why. Skip the knowledge skills and the specialists for a question you can answer from what you have read and for an edit under ~20 lines that touches no contract, schema or input handling; the offload policy and the review rows keep their own triggers, and each row's own condition applies. This table and the offload policy decide who does the work; a [Superpowers](https://github.com/obra/superpowers) skill loads when a row names it. Run skills marked `allow_implicit_invocation: false` only when the owner explicitly asks to use them by name (including `$name`). The routes assume this plugin (agent-skills) and Superpowers: check the session's skill and agent lists first, and say when a route is missing instead of improvising its method.

- For delegated work, name required knowledge skills in the brief for `implementer`, `operator` or `general-worker` (trusted installed paths when available). Let specialists use their preloads. Read a skill yourself only for your own decisions, work or coordination. Reuse unchanged guidance already in context.
- If initially small work grows, reassess after four tool calls. Keep the existing thresholds, specialist routes and mandatory reviews. When the remaining work warrants delegation, pass verified findings, completed effects and pending checks. Never repeat an uncertain effect. The executor owns waits, recovery within scope and final verification. Avoid duplicate polling. Keep a running operation with its owner; when waiting blocks progress, report elapsed time, an estimate if known and the next check. Follow the host’s wait rule and resume on handback without asking again.

| Need | Use |
|---|---|
| Recover or clarify intent, requirements, implicit decisions | `intent-elicitation` skill, only while the intent is unclear, because it interviews the owner; `consistency-auditor` for contradictions and stale decisions |
| Plan a feature | `feature-briefing` skill when the plan needs evidence from several sources, else Superpowers `brainstorming` (only while the design is open) then `writing-plans`; then `pre-mortem` before executing when the offload policy's pre-mortem row applies |
| Blast radius of a significant change, migration, rollback | `change-impact` skill |
| Fix a defect | Lint, type, format or import errors, or tests broken by a rename or refactor: `fixer`, no root-cause investigation. Any other defect, a test failing on behavior, or the same error after 2 attempts: Superpowers `systematic-debugging`, then `test-driven-development` |
| Execute a plan | A code plan with `### Task N` headings: Superpowers `subagent-driven-development` as the loop, with this plugin's agents (§ Plan loop). Any other plan or work: `implementer` per task with a brief per the offload policy, its checks run with their output cut, review per the offload policy's reviewer row |
| Writing or changing one of these | The executor applies: `api-design` (an endpoint, route, webhook, status code or error format); `security-principles` (code that takes user input, uploads, auth, redirects or secrets); `qa-principles` (choosing which test cases to write); `observability` (logging, metrics, health checks or alerts); `refactoring` (restructuring with behavior unchanged); `docs-principles` (a README or docs rewrite); `decision-records` (a decision to record); `release-hygiene` (a version, changelog entry or tag); `prompt-engineering` (a prompt, skill, agent definition or AGENTS.md); `ux-principles` (a page, form or user flow); `architecture-principles` (module boundaries or coupling). |
| A specialist question: an assessment that needs a fresh context (a skill is for work you do yourself) | The agent whose description matches: `architect` (the structure of a codebase, design or plan), `security-reviewer`, `performance-analyst` (something slow, or an optimization to verify), `qa-engineer` (test strategy or coverage gaps), `doc-curator` (a docs audit), `ux-reviewer` (how a UI looks and reads), `fact-checker` (a text against the sources it cites), `prompt-engineer` (a changed prompt, skill, agent definition or AGENTS.md, even one file; or a trace). `architect` and `security-reviewer` cost the most: use them for work that spans several modules, or a design, plan or security surface under review. Relay every finding of the agent, dropping none, in the owner's reply format, then list the decisions it leaves to the owner |
| Full project assessment, when the owner asks to assess the whole project | `architect`, `qa-engineer`, `security-reviewer` and `doc-curator` in parallel |
| Facts from outside the repository | Choose the researcher per the offload policy first. That executor checks available memory before external research, reusing any findings already supplied. Use `web-research` for research you conduct yourself, except one quick fact from a single page. |
| A bounded multi-step tool operation that meets the offload threshold and has no specialist | Use `operator` for supported read-only retrieval alone. Delegate the whole operation to `general-worker` for judgment, writes or broader tools. Name permitted tools or MCP operations, targets, authorized effects, required knowledge skills (trusted installed paths when available) and a completion check. Keep routine calls inline. |

When several worktrees exist, match the active plan to its branch and working changes before editing. Name the absolute target worktree in each brief and check the resulting diff there.

Explicit authorization for a Git operation also covers repeating that same operation type in the same task and destination, within the authorized scope. It does not imply authorization for another operation, destination or scope, or cover `main`, releases or destructive actions. Honor revocation and required reviews.

### Plans that survive the context

A plan kept only in the conversation is lost on compaction, and the owner cannot see where you are, so:

- Before the first edit of a plan with more than ~3 tasks, or one carried out across several `implementer` dispatches, write it to a file and name its path: reuse the file `writing-plans` saves, or write one `- [ ]` outcome per task with its check. Keep `### Task N` headings in English for plans the Plan loop runs, because its `task-brief` script matches them.
- Tick each task in the file after its check passes and before the next task starts or, for parallel tasks, before the next integration, so a resumed session sees what is done.
- After a compaction or a long pause, find the plan file, check it against `git log` and the checks, correct it, then continue.

### Plan loop

Superpowers `subagent-driven-development` supplies the loop (the order and ledger); this plugin's agents fill both its subagent roles, and where the skill's text differs from these lines, the lines apply. Default to one task at a time. Parallel implementation is allowed only for independent tasks with disjoint paths and checks, each in a separate worktree. Verify that each worker can read its brief and shared decisions before dispatch, using absolute paths for external files. Review each task individually, then integrate sequentially, running its checks and updating the ledger before the next integration (ADR 0065).

- **Implementer**: `implementer`, dispatched without overriding its model or effort: the agent's TOML fixes both, replacing the skill's rule to name a model at every dispatch. Its brief points to the task brief file, adds only what the offload policy's brief rule asks for, and says: follow the task's test-then-code steps, commit this task locally, and write the full report (commands run, failing and passing output) to the report path, a deliverable that may be long, while the reply stays short.
- **Its result**: `DONE` with a non-empty "Open questions / risks" line is done with concerns; a stop for missing input needs context; `BLOCKED` names what is ruled out: settle it or re-brief. A run cut at its turn limit has no report: resume it once to leave the work safe and report, then split what is left.
- **Task reviewer**: `skeptical-reviewer`, also without overriding its model or effort (its TOML fixes both), which replaces the skill's mid-tier floor for reviewers, after each task's commit. Its brief names the task's commit range and the task brief file, not their text, and asks what is missing, extra or misunderstood against it.
- **Verdicts are yours** (spec, quality, and rulings on refutations, ambiguity and scope): a confirmed missing, extra or misunderstood item fails the spec check. Send medium or high findings with their evidence straight to the fix worker; defer low ones (ask the reviewer for its `Left out` low lines when you keep a ledger); reject a finding only once verified wrong, recorded in the ledger as a ruling. Resolve findings that need a decision before further fixes.
- **Fixes**: a fresh `implementer` per round, briefed with the material findings, their evidence, the owned scope and the checks. It checks the cited evidence against the current code before editing, fixes the confirmed findings, cites current evidence for refuted or stale ones, and reports the check result. Rounds follow § Reviews and proof of done, replacing the skill's five-round cap; a finding still open after round 2 goes to the skill's breaker: park it with a ruling, or rule on the smallest change that unblocks the later tasks.
- **End**: after the last task, at most three narrow `skeptical-reviewer` reviews in parallel replace the skill's whole-branch reviewer, for what no task review could see: interfaces between tasks, docs against code, and the ledger's deferred and parked lines, which they receive.

### Reviews and proof of done

| Situation | Do |
|---|---|
| Before a push, a pull request, a merge, a tag, or a commit on a branch that already has an upstream | `skeptical-reviewer` on `git status`, the staged diff and, for a pull request or merge, its file list; triage the findings before the step, because a step that looks done can be empty or partial. When a review already covered exactly this diff, name it and run `git status --short` and `git diff --stat` yourself instead. Exception: the implementer's task commits in the plan loop are reviewed right after each one, not at push time |
| Before closing a task run against a plan, a skill, a checklist or the project's done criteria | A process review by `skeptical-reviewer`, combined with the change review: pass the rules that applied and the steps taken, each with its evidence, and ask which step was skipped, misordered or claimed without evidence, because the author's own checklist misses what it forgot. In the plan loop it goes into the scheduled review brief; at the round limit, close from the existing report and checks |
| A change with several parts | Several narrow reviews in parallel instead of one broad one, because the reviewer is cheap but weak, each with one focus (the code, the diff or step itself, the docs against the code, architecture and organization), its own paths, a concrete question and what to look for |

Review brief: what changed as paths, a staged diff or a commit range; the intent in one line; rules that are not in `AGENTS.md`; what is already verified; the round number and the findings already rejected.

**Rounds**: round 1 reviews the change (in the plan loop, right after the task commit); round 2 reviews the fixes only when they reach beyond the findings (a file or behavior no finding named). There is no round 3, whatever the offload rules say about re-running: confirm the last fixes from their report, the checks run with their output cut and your own reading.

An `operator` PASS is evidence when its report names the command and the result; read its `Not run:` line. Before a commit you make yourself, a push or a pull request, rerun yourself the single command that proves the acceptance criterion (the task's named test, or the build) and keep only its summary line.

### Worker reports and models

- Verify a worker's number, quote or refutation against its source before acting on it, because cheap workers summarize and paraphrase; an `operator` PASS that names its command and result is already evidence.
- When a worker returns a gap, settle it here or ask the owner, then brief again.
- When you dispatch a built-in or general-purpose worker (this plugin's agents fix their own model, so pass none for them): cheap tier (gpt-6-luna) to read, run checks and search; mid tier (gpt-6.1-terra) to write code and for reviews that need judgment; top tier (gpt-6.2-sol) for architecture, security, pre-mortems and hard interacting constraints. A model the owner sets wins.
````

</details>

<details>
<summary>Antigravity</summary>

````markdown
## Offload policy (main conversation only)

Delegate before pulling large sources, logs or command output into this context, because every token here is the most expensive one. Subagents cannot dispatch subagents: they do this work themselves.

| Situation | Delegate to |
|---|---|
| Searching or reading more than 3 files, or an unfamiliar codebase | a read-only subagent |
| Finding why a CI run, a build, a deployment or a test suite failed in a long log you have not read | `operator` |
| Reading more than ~200 lines (logs, docs, PDFs, large diffs, source) to answer from them, map them, or pull out a part you cannot locate with grep; printing them with `cat`, `sed` or `git show` counts as reading. Not the diff of a change you review yourself | `operator` |
| Multi-step tool work at the offload threshold | Choose by the final request before the first call. If the operation requires weighing conflicting evidence, recommending a next step or writes, delegate the entire task to `general-worker`, including any procedural lookup. For read-only retrieval alone (CLI) delegate to `operator`. For either role proactively assign relevant trusted knowledge skills and permitted operations, targets, effects and a completion check. |
| Any web search or web page, except one quick fact from a single page | `researcher`, one per question, in parallel; with the memory plugin installed, a question its notes may already answer goes first to `memory:memory-researcher`, which researches outside only for what is missing |
| Writing the code of a plan task (more than ~20 changed lines), even when it looks easy | `implementer`: write its brief, then review its diff instead of writing the code yourself |
| Mechanical lint/type/test fixes after a change | `fixer` |
| Verifying a changed web UI in a browser | `ui-verifier` |
| Before executing a plan, spec or design with more than ~3 tasks, or one that changes a contract, schema or input handling | `pre-mortem` |
| Before your final answer, whenever you or a worker (e.g. `implementer`) changed the project since its last review: code, docs, files, a deletion. The review is part of done, because the author is anchored on its own reasoning and a fresh context sees what it no longer does. Run it alongside the checks, without blocking, triage every finding yourself and verify the medium/high ones in one call that prints every cited range, except for plan-loop fix rounds (see Routing). A change a review already covered is not reviewed again. After fixing, re-run it once only when the fix reaches beyond the findings (it touches a file or behavior no finding named) (round 2 is the last); otherwise confirm the fix by reading it and the checks | `skeptical-reviewer` |

Keep inline: decisions, edits under ~20 lines, integrating results, reading a range you located with grep, and any check with its output cut (`| tail`, `-q`), in the background when it is long, because a dispatch costs more than its few lines. A task whose design is still open is not delegated: settle it here, or ask the owner, then brief it.

Every call re-reads this whole context, so count calls before tokens:

- Join commands that do not need each other's output in one shell call, and send independent tool calls in one message. A lookup of up to ~3 steps stays here as one call.
- Delegate an episode you expect to take eight or more calls of your own (twelve when the worker writes code), or to print more than ~8k tokens you will not need word for word, when a short answer can replace it. A dispatch costs this context about as much as five to eight of your calls (brief, report, notices and what you re-read afterwards), so smaller work is cheaper batched here. A row above that names its own threshold (long reading to `operator`, plan code to `implementer`) applies instead of this rule for its case, and `skeptical-reviewer` has no size threshold: it reviews every change; this rule covers the rest.
- Give a worker one outcome. Split a brief with several goals or more than about five focus points, because a worker that runs out of turns returns nothing until you resume it and ask it to leave the work safe and report.
- When you have nothing to do until a worker returns, end your turn with a one-line status instead of writing messages while you wait, because each one re-reads this context. A message a worker sends during its run needs a reply only when you would redirect it, and a worker that ends with `WAITING: <command>` is not done: it resumes by itself when the command ends.

A worker sees none of this conversation, so its brief carries what only this conversation knows:

1. **Goal** and acceptance criteria it can check itself: one outcome per brief.
2. **Scope**: the paths it owns, and what it must not touch.
3. **Decisions already taken, each with its reason**, so it neither reopens nor contradicts them.
4. **Checks**: the commands that prove the result.

Name a file the worker can open (a committed plan task, a spec, a commit range) instead of restating it, and write out only what exists nowhere but here. Every worker already has its stop rule and its report format: state one only to change it. Tell a built-in worker with a long task to load `subagent-conduct`. For a built-in explorer, request the answer with its decisive source and any uncertainty that changes the next action. A brief to a read-only subagent still states a length, because that agent's report format is not ours on every tool.

State the what, the limits and the check, not each step: the worker reads the code and works out the how. Independent briefs run in parallel in one message, with disjoint paths.

Before you reply: if the project changed since `skeptical-reviewer` last ran, other than a fix confined to the findings it reported, dispatch it now.

## Routing: which skill, agent or command for which need

Use skills and agents on your own initiative: the owner rarely names one. Choose the executor before loading skills. When a row matches, dispatch the agent or apply the skill for work you keep, and say in one line, the first time in a task, which one and why. Skip the knowledge skills and the specialists for a question you can answer from what you have read and for an edit under ~20 lines that touches no contract, schema or input handling; the offload policy and the review rows keep their own triggers, and each row's own condition applies. This table and the offload policy decide who does the work; a [Superpowers](https://github.com/obra/superpowers) skill loads when a row names it. The owner's manual entries to the same skills and agents (slash commands) never auto-trigger, and you cannot run them. The routes assume this plugin (agent-skills) and Superpowers: check the session's skill and agent lists first, and say when a route is missing instead of improvising its method.

- For delegated work, name required knowledge skills in the brief for `implementer`, `operator` or `general-worker` (trusted installed paths when available). Let specialists use their preloads. Read a skill yourself only for your own decisions, work or coordination. Reuse unchanged guidance already in context.
- If initially small work grows, reassess after four tool calls. Keep the existing thresholds, specialist routes and mandatory reviews. When the remaining work warrants delegation, pass verified findings, completed effects and pending checks. Never repeat an uncertain effect. The executor owns waits, recovery within scope and final verification. Avoid duplicate polling. Keep a running operation with its owner; when waiting blocks progress, report elapsed time, an estimate if known and the next check. Follow the host’s wait rule and resume on handback without asking again.

| Need | Use |
|---|---|
| Recover or clarify intent, requirements, implicit decisions | `intent-elicitation` skill, only while the intent is unclear, because it interviews the owner; `consistency-auditor` for contradictions and stale decisions |
| Plan a feature | `feature-briefing` skill when the plan needs evidence from several sources, else Superpowers `brainstorming` (only while the design is open) then `writing-plans`; then `pre-mortem` before executing when the offload policy's pre-mortem row applies |
| Blast radius of a significant change, migration, rollback | `change-impact` skill |
| Fix a defect | Lint, type, format or import errors, or tests broken by a rename or refactor: `fixer`, no root-cause investigation. Any other defect, a test failing on behavior, or the same error after 2 attempts: Superpowers `systematic-debugging`, then `test-driven-development` |
| Execute a plan | A code plan with `### Task N` headings: Superpowers `subagent-driven-development` as the loop, with this plugin's agents (§ Plan loop). Any other plan or work: `implementer` per task with a brief per the offload policy, its checks run with their output cut, review per the offload policy's reviewer row |
| Writing or changing one of these | The executor applies: `api-design` (an endpoint, route, webhook, status code or error format); `security-principles` (code that takes user input, uploads, auth, redirects or secrets); `qa-principles` (choosing which test cases to write); `observability` (logging, metrics, health checks or alerts); `refactoring` (restructuring with behavior unchanged); `docs-principles` (a README or docs rewrite); `decision-records` (a decision to record); `release-hygiene` (a version, changelog entry or tag); `prompt-engineering` (a prompt, skill, agent definition or rule file); `ux-principles` (a page, form or user flow); `architecture-principles` (module boundaries or coupling). |
| A specialist question: an assessment that needs a fresh context (a skill is for work you do yourself) | The agent whose description matches: `architect` (the structure of a codebase, design or plan), `security-reviewer`, `performance-analyst` (something slow, or an optimization to verify), `qa-engineer` (test strategy or coverage gaps), `doc-curator` (a docs audit), `ux-reviewer` (how a UI looks and reads), `fact-checker` (a text against the sources it cites), `prompt-engineer` (a changed prompt, skill, agent definition or rule file, even one file; or a trace). `architect` and `security-reviewer` cost the most: use them for work that spans several modules, or a design, plan or security surface under review. Relay every finding of the agent, dropping none, in the owner's reply format, then list the decisions it leaves to the owner |
| Full project assessment, when the owner asks to assess the whole project | `architect`, `qa-engineer`, `security-reviewer` and `doc-curator` in parallel |
| Facts from outside the repository | Choose the researcher per the offload policy first. That executor checks available memory before external research, reusing any findings already supplied. Use `web-research` for research you conduct yourself, except one quick fact from a single page. |
| A bounded multi-step tool operation that meets the offload threshold and has no specialist | Use `operator` for supported read-only retrieval alone. Delegate the whole operation to `general-worker` for judgment, writes or broader tools. Name permitted local tools, targets, authorized effects, required knowledge skills (trusted installed paths when available) and a completion check. Keep routine calls inline. |

When several worktrees exist, match the active plan to its branch and working changes before editing. Name the absolute target worktree in each brief and check the resulting diff there.

Explicit authorization for a Git operation also covers repeating that same operation type in the same task and destination, within the authorized scope. It does not imply authorization for another operation, destination or scope, or cover `main`, releases or destructive actions. Honor revocation and required reviews.

### Plans that survive the context

A plan kept only in the conversation is lost on compaction, and the owner cannot see where you are, so:

- Before the first edit of a plan with more than ~3 tasks, or one carried out across several `implementer` dispatches, write it to a file and name its path: reuse the file `writing-plans` saves, or write one `- [ ]` outcome per task with its check. Keep `### Task N` headings in English for plans the Plan loop runs, because its `task-brief` script matches them.
- Tick each task in the file after its check passes and before the next task starts or, for parallel tasks, before the next integration, so a resumed session sees what is done.
- After a compaction or a long pause, find the plan file, check it against `git log` and the checks, correct it, then continue.

### Plan loop

Superpowers `subagent-driven-development` supplies the loop (the order and ledger); this plugin's agents fill both its subagent roles, and where the skill's text differs from these lines, the lines apply. Default to one task at a time. Parallel implementation is allowed only for independent tasks with disjoint paths and checks, each in a separate worktree. Verify that each worker can read its brief and shared decisions before dispatch, using absolute paths for external files. Review each task individually, then integrate sequentially, running its checks and updating the ledger before the next integration (ADR 0065).

- **Implementer**: `implementer`, dispatched without a model override: the agent file fixes its `model` tier, replacing the skill's rule to name a model at every dispatch. Its brief points to the task brief file, adds only what the offload policy's brief rule asks for, and says: follow the task's test-then-code steps, commit this task locally, and write the full report (commands run, failing and passing output) to the report path, a deliverable that may be long, while the reply stays short.
- **Its result**: `DONE` with a non-empty "Open questions / risks" line is done with concerns; a stop for missing input needs context; `BLOCKED` names what is ruled out: settle it or re-brief. A run cut at its turn limit has no report: resume it once to leave the work safe and report, then split what is left.
- **Task reviewer**: `skeptical-reviewer`, also without a model override, which replaces the skill's mid-tier floor for reviewers, after each task's commit. Its brief names the task's commit range and the task brief file, not their text, and asks what is missing, extra or misunderstood against it.
- **Verdicts are yours** (spec, quality, and rulings on refutations, ambiguity and scope): a confirmed missing, extra or misunderstood item fails the spec check. Send medium or high findings with their evidence straight to the fix worker; defer low ones (ask the reviewer for its `Left out` low lines when you keep a ledger); reject a finding only once verified wrong, recorded in the ledger as a ruling. Resolve findings that need a decision before further fixes.
- **Fixes**: a fresh `implementer` per round, briefed with the material findings, their evidence, the owned scope and the checks. It checks the cited evidence against the current code before editing, fixes the confirmed findings, cites current evidence for refuted or stale ones, and reports the check result. Rounds follow § Reviews and proof of done, replacing the skill's five-round cap; a finding still open after round 2 goes to the skill's breaker: park it with a ruling, or rule on the smallest change that unblocks the later tasks.
- **End**: after the last task, at most three narrow `skeptical-reviewer` reviews in parallel replace the skill's whole-branch reviewer, for what no task review could see: interfaces between tasks, docs against code, and the ledger's deferred and parked lines, which they receive.

### Reviews and proof of done

| Situation | Do |
|---|---|
| Before a push, a pull request, a merge, a tag, or a commit on a branch that already has an upstream | `skeptical-reviewer` on `git status`, the staged diff and, for a pull request or merge, its file list; triage the findings before the step, because a step that looks done can be empty or partial. When a review already covered exactly this diff, name it and run `git status --short` and `git diff --stat` yourself instead. Exception: the implementer's task commits in the plan loop are reviewed right after each one, not at push time |
| Before closing a task run against a plan, a skill, a checklist or the project's done criteria | A process review by `skeptical-reviewer`, combined with the change review: pass the rules that applied and the steps taken, each with its evidence, and ask which step was skipped, misordered or claimed without evidence, because the author's own checklist misses what it forgot. In the plan loop it goes into the scheduled review brief; at the round limit, close from the existing report and checks |
| A change with several parts | Several narrow reviews in parallel instead of one broad one, because the reviewer is cheap but weak, each with one focus (the code, the diff or step itself, the docs against the code, architecture and organization), its own paths, a concrete question and what to look for |

Review brief: what changed as paths, a staged diff or a commit range; the intent in one line; rules that are not in your rule files or `AGENTS.md`; what is already verified; the round number and the findings already rejected.

**Rounds**: round 1 reviews the change (in the plan loop, right after the task commit); round 2 reviews the fixes only when they reach beyond the findings (a file or behavior no finding named). There is no round 3, whatever the offload rules say about re-running: confirm the last fixes from their report, the checks run with their output cut and your own reading.

An `operator` PASS is evidence when its report names the command and the result; read its `Not run:` line. Before a commit you make yourself, a push or a pull request, rerun yourself the single command that proves the acceptance criterion (the task's named test, or the build) and keep only its summary line.

### Worker reports and models

- Verify a worker's number, quote or refutation against its source before acting on it, because cheap workers summarize and paraphrase; an `operator` PASS that names its command and result is already evidence.
- When a worker returns a gap, settle it here or ask the owner, then brief again.
- When you dispatch a built-in or general-purpose worker (this plugin's agents fix their own model, so pass none for them): cheap tier (Flash) to read, run checks and search; mid tier (main model) to write code and for reviews that need judgment; top tier (Pro) for architecture, security, pre-mortems and hard interacting constraints. A model the owner sets wins.
````

</details>

<!-- END generated: recommended-prompt -->

## Optional core-skill routing profile

From the matching release tag, run `python3 scripts/core_skill_profile.py NEW_DIR` for Codex or `python3 scripts/core_skill_profile.py --host claude NEW_DIR` for Claude Code. The destination must be new. Copy the three generated user skills (`delegation`, `workflow-routing`, `review-workflow`), including `workflow-routing/reminder.md`, into `~/.codex/skills/` for Codex or `~/.claude/skills/` for Claude Code. The profile uses the installed plugin's `plan-loop`. Regenerate and recopy the profile from the matching tag after each plugin update.

Back up your global `AGENTS.md` or `CLAUDE.md` and existing user skills first. Replace only the pasted Agent-Skills offload policy and routing blocks with generated `core-skills.md`. Preserve personal rules and Memory instructions. The exact heading `## Core skills (main conversation only)` in the global file, three nonempty user `SKILL.md` files and the reminder select the short SessionStart message. Existing disable and deduplication behavior remains in effect. Re-enable the `offload_policy` option if you previously set it to `false` and want the hook message. If the profile is incomplete, the hook falls back to the legacy policy. To roll back, restore the backups and use the legacy policy and routing blocks.

## Other tools (Copilot, Codex, Antigravity)

`agent-skills` also installs in GitHub Copilot CLI, OpenAI Codex and Google Antigravity from generated copies under `ports/`; the mods stay Claude-only. Install steps are in [Install](#install); what maps to what and the limits: [docs/ports.md](docs/ports.md) (ADR 0015, 0044).

## Update

Each plugin has its own version and changelog (`plugins/<name>/CHANGELOG.md`); `main` holds only releases, so an update brings a released version, never work in progress (ADR 0027). License: [MIT](LICENSE).

| Method | Command |
|---|---|
| Automatic (recommended) | `/plugin` → Marketplaces → `mili-ssm` → Enable auto-update; it checks in interactive sessions and applies on the next session or `/reload-plugins` (the cloud script enables it) |
| Manual (shell) | `claude plugin marketplace update mili-ssm && claude plugin update agent-skills@mili-ssm` (same for each plugin), then `/reload-plugins` or a new session. `plugin update` alone does not refresh the marketplace copy |
| Manual (session) | `/plugin` → Marketplaces → `mili-ssm` → Update marketplace (refreshes and updates) |
| Copilot CLI | `copilot plugin marketplace update mili-ssm && copilot plugin update agent-skills@mili-ssm` |
| Codex | `codex plugin marketplace upgrade mili-ssm`, then copy the role files again ([Install](#install)); trust the offload hook again in `/hooks` when `hooks/codex.json` changed |
| Antigravity | `git pull`, then `agy plugin install ./ports/antigravity/agent-skills` again (IDE: copy the folder again) |

**Upgrading to agent-skills 2.0.0:** `operator` replaces `check-runner` and `summarizer`. Refresh the plugin and generated roles, then inspect copied standalone roles in your host configuration and remove the two obsolete files only if they are the old agent-skills copies. Refresh any pasted or imported offload and routing policy blocks from `user-config/`, preserving your own edits. Refresh the optional Codex report hook snapshot with the roles. Restart the host or reload plugins and verify the available roles and policy.

## Catalog

### Which entry point

| Entry point | Starts when | Use it for |
|---|---|---|
| Commands `/agent-skills:<name>` | You type one; they never auto-trigger | A specialist review or workflow when you decide |
| Skills | Their description matches the task, a bonus that can stay silent; force one with its command | Methods and knowledge applied while you work |
| Workers | The [offload policy](user-config/offload-policy.md) loads from the plugin's session start hook (ADR 0032) or is in your user-level `~/.claude/CLAUDE.md`, or you force one with `/agent-skills:offload <task>` | Seven workers for reading, checks, browser verification, after-action review, bounded edits and tool operations on Haiku/Sonnet: `operator`, `researcher`, `implementer`, `fixer`, `ui-verifier`, `skeptical-reviewer`, `general-worker` (plus user-scope `Explore`) |
| Workflow `plan-task` (pilot, Claude Code only, unmeasured) | You start it with a plan task file and its checks | One task through `implementer`, `skeptical-reviewer` and one verified fix round; only the final result reaches the main conversation (ADR 0039) |
| Superpowers | A row of the [routing table](user-config/routing.md) names its skill | Methods: brainstorming, plan writing, the plan loop, TDD, debugging, worktrees and branch finishing |

### Agents (fresh context, return a report)

| Agent | Use when | Preloads | Model | Writes? |
|---|---|---|---|---|
| `architect` | Assess/review/propose architecture | architecture-principles, decision-records | opus | no |
| `qa-engineer` | Test strategy, gaps, case design, flaky tests, mutation | qa-principles | sonnet | when asked |
| `ux-reviewer` | Design consultant: visual quality, usability and accessibility audit with screenshots/axe, or a critique of a spec before it is built | ux-principles | sonnet | no |
| `doc-curator` | Documentation specialist: verify docs against code, organize and compress them | docs-principles, decision-records, prompt-engineering | sonnet | when asked |
| `fact-checker` | Check the claims of a text against the sources it cites: one verdict per claim with the source passage and a replacement | — | sonnet | no |
| `prompt-engineer` | Review prompts, skills, agents, tool descriptions and CLAUDE.md for LLM behavior; rewrites with the check that measures each | prompt-engineering | sonnet | no |
| `consistency-auditor` | Infer intent; find contradictions, stale/implicit decisions | decision-records | sonnet | no |
| `security-reviewer` | Source→sink review, threat model | security-principles | opus | no |
| `pre-mortem` | Attack a plan before execution | — | opus | no |
| `skeptical-reviewer` | Review a finished action (code, docs, layout, deletion, image description), a task's steps against its rules (process review) or a change against a task file's criteria; hedged findings ranked by improvement, to be verified by the caller | — | haiku | no |
| `researcher` | Offloaded web research, one question, cited | web-research | haiku | no |
| `operator` | Read long files and logs, find why a build or CI run failed, and perform bounded read-only retrieval; runs checks when asked | — | haiku | no |
| `implementer` | Apply one bounded plan task with acceptance | subagent-conduct | sonnet | yes |
| `fixer` | Loop on mechanical lint/type/test fixes | — | sonnet | yes |
| `ui-verifier` | QA engineer for interfaces: verify that a changed web UI works in a browser (Playwright), pass/fail per flow, desktop and mobile | — | sonnet | no |
| `general-worker` | Unmatched multi-step CLI, MCP or browser operations. Give it the permitted tools, effects and a check. See the [pilot](docs/adr/0063-general-worker.md). | subagent-conduct | sonnet | when asked |
| `performance-analyst` | Measure, profile, optimize | subagent-conduct | sonnet | when asked |

### Skills

| Skill | Kind | Use when |
|---|---|---|
| `intent-elicitation` | Workflow (interactive) | Intent/requirements unclear; interviews owner, records answers |
| `feature-briefing` | Workflow (orchestrator) | Plan a new feature: brainstorm → parallel evidence → decision → plan → pre-mortem |
| `plan-loop` | Workflow | Execute a `### Task N` plan with this plugin's agents inside Superpowers subagent-driven-development: rounds, verdicts, closing reviews |
| `web-research` | Workflow | Fan out cheap researchers; get cited findings |
| `change-impact` | Workflow | Before a significant change: blast radius, migration, rollback |
| `subagent-conduct` | Workflow (for subagents) | Preloaded by `implementer`, `general-worker` and `performance-analyst`: waiting without polling, leaving work safe, messaging the caller, stopping early, condensing the report |
| `refactoring` | Workflow | Behavior-preserving restructuring |
| `decision-records` | Knowledge | ADRs and staleness rubric |
| `docs-principles` | Knowledge | Repository docs: Diátaxis, density, compression with metrics |
| `prompt-engineering` | Knowledge + script | Text LLMs act on (prompts, skills, agents, briefs, tools, CLAUDE.md), per-model notes, eval practice, agent-run repos; `outline.py` (file map with line ranges, zero model tokens) |
| `architecture-principles` | Knowledge | Principles, software laws, patterns, smells, evaluation |
| `qa-principles` | Knowledge | Test design, strategy, test quality |
| `ux-principles` | Knowledge + script | Heuristics, laws, WCAG, visual system, `ux_audit.py` |
| `security-principles` | Knowledge | STRIDE, OWASP/ASVS, language specifics |
| `api-design` | Knowledge | HTTP/JSON/hypermedia contracts |
| `observability` | Knowledge | Logs, metrics, traces, SLOs |
| `release-hygiene` | Knowledge | Commits, SemVer, changelog, releases |

### Commands (explicit, user-only)

Every skill is also invocable as `/agent-skills:<skill>`. Specialist agents get commands, which never auto-trigger and cost no context per turn; workers are forced with `/agent-skills:offload`:

| Command | Runs |
|---|---|
| `/agent-skills:ux-design <feature>` | `ux-principles` design workflow → spec + Playwright acceptance checks |
| `/agent-skills:ux-review <url>` | `ux-reviewer` |
| `/agent-skills:arch-review [mode] [scope]` | `architect` |
| `/agent-skills:qa-review [mode] [scope]` | `qa-engineer` |
| `/agent-skills:security-audit [mode] [scope]` | `security-reviewer` |
| `/agent-skills:doc-audit [audit\|apply] [paths]` | `doc-curator` |
| `/agent-skills:prompt-review [paths] [models] [symptom]` | `prompt-engineer` |
| `/agent-skills:fact-check [document or claims] [sources]` | `fact-checker` |
| `/agent-skills:consistency-audit [mode] [scope]` | `consistency-auditor` |
| `/agent-skills:premortem [plan]` | `pre-mortem` |
| `/agent-skills:perf-review [optimize] <target>` | `performance-analyst` |
| `/agent-skills:research <question(s)>` | parallel `researcher`, one per question |
| `/agent-skills:brief <feature>` | `feature-briefing` workflow |
| `/agent-skills:offload <task>` | Forces the cheapest suitable worker, including `ui-verifier` |

## Workflow with Superpowers

```text
intent-elicitation ──► brainstorming ──► change-impact ──► writing-plans ──► pre-mortem
   (consistency-auditor)                                                        │
                                                                                ▼
finishing-a-branch ◄── narrow skeptical-reviewer reviews ◄── subagent-driven-development loop
        │              (+ architect / security-reviewer     (per task: implementer ──► skeptical-reviewer)
        │                 / ux-reviewer when needed)
        └─► doc-curator + decision-records + release-hygiene
```

## Design

- Maintainer notes for agents (commands, generated files, ADR rules): [`CLAUDE.md`](CLAUDE.md) · Requirements: [`docs/requirements.md`](docs/requirements.md) · Decisions: [`docs/adr/`](docs/adr/) · Mods per surface (Desktop, VS Code, terminal): [`docs/mods-surfaces.md`](docs/mods-surfaces.md)
- Layout: one marketplace, each plugin in `plugins/<name>/`; the root keeps `docs/`, `scripts/`, the files you copy into user scope (`user-agents/`, `user-config/`) and the generated ports (`ports/`, ADR 0015).
- ADRs are cited by number; current status of each: `grep -n '^Status' docs/adr/*.md`.

## Develop

Commands (validate, tests, hooks, ports, evals, mods) live in one place: [`CLAUDE.md` § Commands](CLAUDE.md#commands).

- Pull requests target `dev`; `main` holds only releases. An install that follows `dev` (`Mili-ssm/Agent-Skills#dev`; cloud: `AGENT_SKILLS_REF=dev`) still updates only when a version changes; to try unreleased work use `claude --plugin-dir plugins/<name>`.
- Mod UI tests mount on every surface the site is raised on: `ToolUse` and the status line everywhere, `AbovePrompt` on terminal and desktop only (not VS Code).

### Release

1. On `dev`, for each plugin that changed since its last tag (`git log <name>-vX.Y.Z..dev -- plugins/<name>`; agent-skills also `ports/ user-config/ user-agents/`): pick the bump (breaking → major, feature → minor, fix → patch; under `0.y.z` a breaking change bumps the minor), set `version` in `plugins/<name>/.claude-plugin/plugin.json`, and turn `## [Unreleased]` into `## [X.Y.Z] - YYYY-MM-DD` above a new empty `[Unreleased]`.
2. `python3 scripts/port.py`, `python3 scripts/validate.py --release`, `claude plugin validate .`.
3. Pull request `dev` → `main` (`gh pr create --base main --head dev`), merged with a merge commit, not a squash, so `dev` can fast-forward to it; merging ships the release to everyone with auto-update.
4. Tag the merge commit for each released plugin: `git fetch origin && git tag -a <name>-vX.Y.Z -m "<name> X.Y.Z" origin/main && git push origin <name>-vX.Y.Z`.
5. Publish the GitHub release of each tag, with its changelog section as notes (GitHub creates none from a tag; the changelog stays the source):

   ```bash
   awk -v v=X.Y.Z 'index($0,"## ["v"]")==1{f=1;next} /^## \[/{f=0} f' plugins/<name>/CHANGELOG.md |
     gh release create <name>-vX.Y.Z --verify-tag --title "<name> X.Y.Z" --notes-file -
   ```

6. Bring the merge commit back: `git switch dev && git merge --ff-only origin/main && git push origin dev`.

7. For each published plugin already installed locally, [update](#update) it and refresh its separate role and policy copies. Verify versions or compare files against the release tag on each installed host. Report drift, pending reloads and hook trust separately. Ask before upgrading any CLI.

### Eval suites

In `plugins/agent-skills/evals/`:

- `trigger/`: one case per skill, plus `performance-analyst` and `pre-mortem`. A case passes when its skill, or the agent named in its grader, fires; `change-impact`, `intent-elicitation` and `ux-principles` accept only the skill, `performance-analyst` and `pre-mortem` only the agent.
- `no-trigger/`: five near-misses (a live bug, an email to shorten, a small flag, a TDD green step, a "why" about an idiom). A case passes when no plugin skill or agent fires; each grader names every skill and agent.
- `offload/`: worker-dispatch cases with no policy, with the [offload policy](user-config/offload-policy.md) (`-with-policy`) or with the plugin's hook (`-with-hook`, `EVAL_OFFLOAD_HOOK=on`, ADR 0032), not every worker in all three; list them in [`plugins/agent-skills/evals/offload/`](plugins/agent-skills/evals/offload/). A case passes when the worker is dispatched, its brief carries what only the conversation knew (the `implementer` case checks the decision with its reason, the off-limits file and the stop rule), the main conversation does none of the work inline (a verbatim-section case also passes on a bounded read), and the answer (or the file written) is right. Run it with `--scaffold --allow-tools Bash Edit Write` and a sandbox: `bubblewrap`, `socat`.
