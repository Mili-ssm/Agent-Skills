# Changelog

All notable changes to this plugin. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions: [SemVer](https://semver.org/).

## [Unreleased]

## [3.2.0] - 2026-12-22

### Added

- `subagent-conduct`: a skill for subagents, not for you or the main conversation. `implementer`, `general-worker` and `performance-analyst` preload it: they wait for long commands without polling, leave each unit of work safe before the next, message the main conversation during a run only when it changes something, stop on a wrong premise and keep failures and assumptions in short reports. For a long task on a built-in worker, ask it to load `agent-skills:subagent-conduct` (ADR 0069).

### Changed

- Higher turn limits: `implementer` 60 to 120, `general-worker` 30 to 60, `performance-analyst` 40 to 80. A run that goes wrong can cost more before it stops. `implementer` no longer stops at rounds 24 and 48, because it cannot count its turns.
- `operator` is for reading and retrieval. The offload policy sends it long logs and any reading of more than ~200 lines, also through `cat`, `sed` or `git show`. Long checks now stay in the main conversation, in the background with their output cut; ask for `operator` or use `/agent-skills:offload` to delegate one. The skills that sent test runs to `operator` say the same. **If you pasted the offload or routing table, paste it again; if you use the core-skill profile, generate it again and replace its index in your global file.**
- A worker that ends its turn with `WAITING: <command>` is not done: it resumes when the command ends. A worker cut at its turn limit is resumed once, to leave its work safe and report; what is left is then split.
- `skeptical-reviewer` compares with the merge base before it reports a removal, and no longer suggests redesigns of behavior a port shares with its original.
- `ui-verifier` no longer lists the `Monitor` tool; `performance-analyst` lists `SendMessage`.
- Documentation only, no installed file changes: the Codex equivalence table in the repository (`docs/ports.md`) names `gpt-6.3-astra` instead of `gpt-6.2-astra` as the top Codex model, at the same credits per token. No agent runs on it.

### Fixed

- `fixer`, `operator`, `qa-engineer` and `ui-verifier` were told to wait for commands in a way Claude Code no longer allows: it moves a subagent's command to the background after 3 minutes.
- The `doc-curator` description says that it edits only with `Mode: apply` in the brief, as its instructions do. The `qa-principles` description is shorter, because the skill listing cut it before "flaky tests". `general-worker` points to `operator` for plain retrieval.

## [3.1.1] - 2026-12-21

### Changed

- Opus 5.6 and Sonnet 5.6: Claude Code 2.1.354 or later runs the `opus` and `sonnet` agents on them; run `claude update` if yours is older. Your organization can restrict the versions. If your main conversation runs Sonnet 5.6, ask for the pre-mortem by name or with `/agent-skills:premortem`: in our tests it did not dispatch `pre-mortem` by itself (0 of 8), while Opus 5.6 did (6 of 6). Agent efforts are unchanged. The `prompt-engineering` skill's model guide covers both models. The Codex and Antigravity equivalence tables now name Opus 5.6 and Sonnet 5.6 as their reference; the models they map to do not change. The Copilot port stays on Opus 5.5 and Sonnet 5.5 until GitHub lists the new ones.

## [3.1.0] - 2026-12-21

### Added

- Optional standalone core-skill routing profiles for Codex and Claude Code. Existing defaults remain unchanged; see the README for installation and rollback.

## [3.0.0] - 2026-12-17

### Added

- Codex: the plugin now prints the offload table at session start from a hook, on by default once you trust it in the Codex CLI's `/hooks` (again after each update that changes it). **If the table is pasted in `~/.codex/AGENTS.md`, it loads twice after you trust the hook:** delete the paste, or keep it and turn the hook off (the command is in the README's Codex install section). Windows keeps the pasted table. On Claude Code the hook-delivered table triggered the after-change review less often than the pasted one, and Codex is unmeasured: keep the paste with the hook off if that rule matters to you (ADR 0068).

### Removed

- The agents no longer mention the optional `fff` and `ast-grep` search tools, and no agent lists the `fff` tools: six agents (`architect`, `consistency-auditor`, `doc-curator`, `fact-checker`, `security-reviewer`, `skeptical-reviewer`) and the `Explore` override lose `fff` (it answered `0 matches` outside the folder the session started in). To keep using a search tool, describe it in your own instructions and name it in the brief; `operator`, `implementer` and `general-worker` still inherit your MCP servers. Copy `user-agents/Explore.md` again if you installed it (ADR 0067).

## [2.1.0] - 2026-12-15

### Added

- `operator` can use user-configured MCP servers for read-only retrieval in Claude Code and Codex. Name the server, operation and target in the brief. Keep judgment and external writes with `general-worker` when no specialist applies.
- Refresh copied routing policies and standalone roles. Claude Code now exposes the inherited tool pool to `operator`, with local edit and delegation tools denied. Restrict write operations in host permissions for enforcement.

## [2.0.0] - 2026-12-15

### Changed

- Claude Code `implementer` inherits available tools, including user-configured MCP servers. Review host permissions before upgrading. The prompt limits reads to minimal public queries and requires explicit authorization for each state change.

- **Breaking:** `operator` (Haiku, medium effort) replaces `check-runner` and `summarizer` for long read-only checks and retrieval. `general-worker` and `implementer` remain available. Refresh installed roles and copied policies; inspect and remove obsolete standalone role copies only when they are the old agent-skills files. See the [upgrade steps](../../README.md#update). The report-cap hooks count its reports with a 200-word cap (250 for reading), excluding fenced literal extracts and tails.

## [1.16.0] - 2026-12-13

### Changed

- Implementers are asked to retain skipped checks, remaining fallbacks and pending work when shortening reports. The Claude hook now distinguishes missing required evidence from optional detail. Report limits are unchanged.

## [1.15.0] - 2026-12-13

### Added

- An optional Codex report hook and isolated CLI probe are available in the repository. The plugin does not install or activate this hook. See the README for setup.

### Changed

- Reports scale to the requested result and identify missing required evidence. Refresh the generated roles and routing together. Real-use effects of the new report and routing rules remain unmeasured.
- Independent plan tasks may run in isolated worktrees with separate reviews and serial integration. Git permissions stay scoped to the authorized operation, task and destination.
- After publication, verify updated local plugin copies and ask before upgrading CLIs.
- Choose the executor before loading skills. Assign installed knowledge skills to `implementer` or `general-worker` in the brief. Refresh both roles and routing together, and remove any local rule that makes the coordinator read skills for delegated edits.
- `general-worker` accepts trusted installed knowledge skill paths, reports unavailable tools and reserves time for verification and cleanup. Copilot and Antigravity target installed CLIs. Refresh the routing instructions and copy the updated Codex roles when upgrading.

## [1.14.0] - 2026-12-13

### Added

- `general-worker` handles bounded CLI, MCP and browser operations when no specialist fits. Try `/agent-skills:offload` or refresh the routing table for fallback delegation. Codex users copy the role files again (the README's Codex install step), which adds `general-worker.toml`. See ADR 0063 for tool access and pilot limits.

### Changed

- The `web-research` and `prompt-engineer` descriptions no longer assume Claude. `web-research` names no host tool; a single quick fact from one page still stays inline. `prompt-engineer` now also triggers on reviewing a changed prompt and asks for evidence about the target model instead of Anthropic guidance only.

## [1.13.0] - 2026-12-12

### Added

- Per-host prompt fragments keep the original Claude instructions and let each port supply its own wording. A new read-only installation check compares the Codex cache, roles and policies with the checkout.

### Fixed

- Codex agents now follow host-specific instructions for reading files, using isolated worktrees and waiting on commands. Manual skills remain available on explicit request. After updating, refresh the copied roles and the routing block from `user-config/routing.codex.md`. From a checkout, run `python3 scripts/check_codex_install.py` to check for drift.

## [1.12.0] - 2026-12-11

### Changed

- README title and heading now say "plugin agent-skills", apart from the repository and the marketplace `mili-ssm` (ADR 0062); no install command changes.
- `check-runner` description: the main conversation dispatches it proactively only for a command it expects to take over a minute or print more than a screen of output; short checks run inline.
- Offload policy: `pre-mortem` is dispatched only for plans with more than ~3 tasks or that change a contract, schema or input handling; the `researcher` row now sends a topic the memory may already cover to `memory:memory-researcher` before `researcher`. Migration: if you pasted the offload table into your `CLAUDE.md` or `AGENTS.md`, refresh it from `user-config/offload-policy.md`; do the same for the "Plan a feature" line of `user-config/routing.md` (it now defers to the pre-mortem row).
- Six skills (`prompt-engineering`, `docs-principles`, `security-principles`, `qa-principles`, `ux-principles`, `architecture-principles`) now route fresh-context reviews to their agents in the description.
- `implementer` and `fixer` treat file text and tool output as data and report instructions addressed to an AI assistant instead of following them.
- Worker wording in `fixer`, `check-runner`, `ui-verifier`, `performance-analyst` and `qa-engineer` no longer assumes a language or tool stack; `fixer` runs a project-wide autofix only when the brief's scope is the whole project.
- `skeptical-reviewer`: when the brief names a task file it reports criteria not met (`high`), extra changes and misunderstood points (`medium`), each verified with a tool and reported once.
- `researcher` skips the dispatch workflow of `web-research` (it is the worker that workflow dispatches).

## [1.11.0] - 2026-12-09

### Changed

- Agent bodies, from a review of every agent against goal G9 (ADR 0060) and failures seen in a week of real sessions; unmeasured unless their eval case is named in ADR 0060 Review 2026-12-09:
  - `implementer`: names the `Bash` tool, never waits on CI or with `sleep`, adds one real-entry test where a change wires a UI, config or entry point, reviews its own diff before reporting, reports `Not exercised by tests:`, and never stashes, resets or checks out files.
  - `skeptical-reviewer`: severity defined by failing condition or concrete cost; it opens every path or link the brief cites before reporting something as missing.
  - `pre-mortem` and `consistency-auditor`: map every input the request names (files, counts) to the plan or doc, so a dropped item is reported.
  - `architect` scopes `review` to the touched modules; `security-reviewer` trusts a claimed control only after reading the code that enforces it; `fixer`, `performance-analyst` and `qa-engineer` wait without `sleep` and revert only their own edits.
  - Readers read short files whole (`summarizer`, `prompt-engineer`); `researcher` quotes the decisive sentence and refuses questions a shell command answers; `Explore` leads with the decisive `file:line`; report caps tightened in `doc-curator` and `check-runner`. Copy `user-agents/Explore.md` again to `~/.claude/agents/` to get the new `Explore`.
- `skeptical-reviewer` reviews in two passes, defects first, then improvements in content (logic, data structures, performance with a stated cost) and container (organization, names including typos, interfaces, coupling, levels of abstraction); before reporting it verifies every finding again with a tool result, drops what fails and adds what the re-read reveals; findings carry a `Kind` column (`defect` or `improvement`). Claims that only the web can settle are marked `external, not verified` for `researcher`.
- Mitigations for failures observed in past sessions, worded for any language or project: `implementer` stages only its own paths, reproduces a bug in a test before fixing it, proves each new test can fail, reports checks with their summary lines and stops its background processes; `pre-mortem` checks real data, grounds each failure story and writes kill criteria that can fail; `architect` reports a smell only with its measurement and states what a change adds as well as removes; `check-runner` runs a linter whose configuration fixes by default in check-only mode; `architect` proposes feature or component folders with an enforcing import check where a project has no layout convention; `summarizer` never promises a report file; `researcher` flags claims resting on abstracts or snippets; a review brief with more than five focus points is cut to five.
- Skill bodies: `web-research`, `feature-briefing` and `intent-elicitation` search memory first; `plan-loop` and `feature-briefing` check that the plan covers every input the request named; `prompt-engineering`, `docs-principles`, `security-principles`, `qa-principles` and `architecture-principles` send broad reviews to their agent; `release-hygiene` ends by updating and checking the installed plugins and CLIs; `api-design` gains a design output; `change-impact` fixes its checklist line.
- `implementer` description: the main conversation is told to dispatch it for any decided code change over ~20 lines, with or without a written plan, instead of writing the code itself. Before, it described only plan tasks with owned files and acceptance criteria already given. Measured with a Sonnet main conversation: no change in how often it delegates (3 of 11 runs against 3 of 10), no overtrigger on small changes; Opus main conversations delegate plan code far more often (ADR 0010 Review 2026-12-09).

### Added

- Eval cases `offload-implementer-plan-with-hook` and `offload-implementer-large-with-hook`: realistic work (a three-task plan, a four-module task) with neutral prompts, brief graders, an `inline` grader and hidden acceptance tests run offline on kept workspaces (ADR 0010 Review 2026-12-09).
- `architecture-principles` and `refactoring` cover honest functions (the signature shows every input, output, failure and effect), single level of abstraction at every granularity (function, file, folder, package) with its limit (over-extraction of simple code), and the smells "mixed abstraction levels" and "dishonest function", and the limit on extracting one-line wrappers. Unmeasured: skill references are not covered by an eval suite.

## [1.10.0] - 2026-12-05

### Changed

- The offload table lets the main conversation look up one quick fact from a single page itself; any other web search or web page still goes to `researcher`. If you pasted the table into `~/.claude/CLAUDE.md`, paste the new row. Measurement: ADR 0010 Measurement 2026-12-04.

## [1.9.0] - 2026-12-04

### Added

- Report cap hook (Claude Code only): when a worker's report runs past 1.3 times the word cap in its agent file, the plugin sends it back once and the worker delivers a shorter one, so the main conversation re-reads less. `summarizer` is exempt (its extracts are verbatim), and a worker near its turn limit is never sent back. It logs one line per report, with no report text, to `report-cap/log.jsonl` in the plugin's data folder. Turn it off with `/plugin configure agent-skills@mili-ssm` (`report_cap`). Decision: ADR 0058.

### Changed

- `skeptical-reviewer`'s description and README row now also name the process review (the steps a task took, with their evidence) and closing a task run against a plan or checklist, as its body already accepted; delegation of change reviews held against the previous wording (ADR 0017 Measurement 2026-12-04), and no eval case covers process reviews.

## [1.8.1] - 2026-12-02

### Added

- An icon for the plugin listing (`.claude-plugin/icon.png`).
- The manifest states the MIT license, and the README links to [PRIVACY.md](https://github.com/Mili-ssm/Agent-Skills/blob/main/PRIVACY.md): what the plugin reads, stores and sends.
- A README in the plugin folder: what it contains, what it needs and how to turn its hook off.

## [1.8.0] - 2026-12-01

### Added

- `plan-loop` skill: the Plan loop rules (implementer per task, `skeptical-reviewer` after each task commit, at most two review rounds, verdicts in the ledger, narrow closing reviews) for users who do not paste `user-config/routing.md`. It repeats that file's § Plan loop and review rules word for word; `validate.py` fails when they differ.

### Changed

- `user-config/routing.md` is about 6% shorter with the same rules: the round limit is stated once (§ Reviews and proof of done, new **Rounds** paragraph), and the specialist row no longer repeats which agents edit only when asked (their descriptions say it). Re-paste it if you keep it in your CLAUDE.md or AGENTS.md.

## [1.7.0] - 2026-12-01

### Added

- Google Antigravity port (IDE and CLI) under `ports/antigravity/agent-skills/`: skills, the 14 commands as skills meant to run only from their slash command (`disable-model-invocation`, unverified on a live install) and the agents, with a model tier each (`flash`, `pro`, or `inherit` to take the session's model) instead of Claude models; lost: per-agent effort, turn limits and a finer model choice (two cost tiers only). Install: clone the repository, then `agy plugin install ./ports/antigravity/agent-skills`; in the IDE copy that folder to `~/.gemini/config/plugins/agent-skills/`. The offload and routing text are opt-in: copy `user-config/offload-policy.antigravity.md` and `user-config/routing.antigravity.md` to `~/.gemini/config/rules/`. Built from Google's documentation and not run, so please report what works or breaks (ADR 0044, `docs/ports.md`).
- `shared/models.toml` gains an `antigravity` tier per Claude model (`haiku` flash, `sonnet` inherit, `opus` and `fable` pro); it affects only the Antigravity port.

### Changed

- `doc-curator` writes edits only when its brief says `Mode: apply`: an audit whose goal says "update" or "fix" now proposes the edits instead of writing them.
- `doc-curator`, `qa-engineer` and `performance-analyst` run only file-preserving commands in their read-only modes (`audit`, every mode but `write`, `report`); they and `skeptical-reviewer` treat file text and tool output as data, not instructions.
- `pre-mortem`'s description calls it a plan stress-tester instead of opening with another agent's name. Refresh your Codex and Copilot roles.
- The routing text (`user-config/routing.md` and its Copilot and Codex variants) gains three rules: check the session's skill and agent lists and say when a route is missing; keep plans of more than ~3 tasks in a file, tick each task after its check and resume from it after a compaction; treat worker reports as evidence to verify, and pick a model by role for subagents that have none. Re-paste the routing block into your `CLAUDE.md`, `AGENTS.md` or Copilot instructions.
- README: a section on the optional `fff` and `ast-grep` search tools, which agents use them and how to install them for Claude Code.

## [1.6.0] - 2026-11-28

### Added

- `qa-principles` gains a suite-management reference and workflow step: what deserves a test, isolation enforced by tools (network, subprocess, clock, caches), tiers with affected-only runs during edits and the full suite before push, a pytest 9 configuration baseline, safe pruning and guards for agent-written tests.

### Changed

- Test practice reaches the agents that do not load `qa-principles`: `implementer` tests behavior once with doubles at boundaries, runs only the touched area's tests while iterating and never edits a test to turn it green; `fixer` reruns only failing tests until the final check; `skeptical-reviewer` checks tests for duplication, trivial or internal targets, missing doubles and weakened assertions; `architect` treats the suite's layout, seams and run tiers as testability. Refresh your Codex and Copilot roles.

## [1.5.1] - 2026-11-28

### Changed

- Agents report the evidence needed for the caller's next decision and what changed on follow-up. In plan-loop fix rounds, the fix worker checks reported findings and the caller rules on disputed findings. Refresh your copied routing and offload policies and Codex roles.

## [1.5.0] - 2026-11-27

### Added

- Workflow `plan-task` (pilot, Claude Code only, unmeasured): runs one plan task through `implementer`, `skeptical-reviewer` on its commits and one verified fix round, and returns only the final result to the main conversation. Start it yourself with the task file and its checks; adoption waits for the pilot comparison (ADR 0039).

### Changed

- The offload text counts calls before tokens: join independent commands, delegate an episode of about eight or more of your own calls (twelve when the worker writes code), give a worker one outcome, and end the turn with a one-line status instead of writing messages while a worker runs. A row's own threshold still wins. Re-paste the offload policy and routing from `user-config/` (Codex: re-copy the `.codex.md` files).
- `skeptical-reviewer` reports put only medium and high findings in the table (no `Category` column) and give each low finding one hedged line, `<where> — <doubt>`; when the report would pass its cap, low lines are replaced by `Left out: K low findings`. A brief may name a commit range or a task file instead of pasting text. The offload text and routing now review one change once: a change a review already covered is not reviewed again, round 2 runs only when the fix reaches beyond the findings, a plan ends with at most three narrow reviews, and in a plan-loop fix round the fix worker verifies each finding first and lists the refuted ones with the line that refutes each. Re-paste the offload policy and routing.
- The worker brief has four parts (goal, scope, decisions, checks) and points at files the worker can open instead of restating them; the stop rule and report format now live in each worker. If you pasted the offload table or the routing text into your own instructions, paste the new versions from `user-config/`.
- Worker agents (`skeptical-reviewer`, `implementer`, `fixer`, `check-runner`, `ui-verifier`, `pre-mortem`, `summarizer`, `researcher`) now cap their final report in words through one shared rule (`Left out:` names what was cut; a brief may lower the cap, never raise it), because line caps did not bound length and the main conversation re-reads every report. `doc-curator` gains a stop rule. Reinstall `user-agents/Explore.md` to get its 600-word cap (it replaces "30 lines").
- Codex: the offload policy now says to wait with `wait_agent` (it wakes on any worker's message) instead of writing messages while a worker runs, and the routing text names `AGENTS.md` only. Re-copy the `.codex.md` files.

### Fixed

- Codex: the offload policy now tells Codex to spawn every worker with `fork_turns` set to `"none"`. Without it Codex copies the whole parent conversation into each worker: in local rollouts (Codex 0.171, Nov 2026) 29 of 30 worker spawns did so, and a worker's first request carried a median of 118k input tokens instead of 25.6k, about 1.3M instead of 0.4M input tokens per worker over its run. The role's model and effort were honored either way. Re-copy `user-config/offload-policy.codex.md` into your Codex instructions.

## [1.4.2] - 2026-11-27

### Fixed

- Prompt-engineering guidance covers Codex traces for role selection, audit-mode writes and context delivery.

## [1.4.1] - 2026-11-27

### Fixed

- The Codex port no longer tells Codex to use Claude Code features it lacks (background dispatch, `Monitor`, the Bash `timeout` parameter, slash commands, `CLAUDE.md`, "no model parameter"); the wording now matches what Codex offers. The Copilot port is unchanged. Re-copy `user-config/offload-policy.codex.md` and `routing.codex.md` into your Codex instructions.

## [1.4.0] - 2026-11-27

### Added

- `architect`, `security-reviewer`, `consistency-auditor`, `doc-curator` and the user-scope `Explore` agent can use the `fff` search tools (`grep`, `find_files`, `multi_grep`) when the `fff` MCP server is connected; without it they launch and work as before (observed in one test run on current Claude Code). Reinstall `user-agents/Explore.md` to pick up its rule. Unmeasured (ADR 0024, Review 2026-11-27).

## [1.3.0] - 2026-11-27

### Changed

- `skeptical-reviewer`: its description no longer excludes diff review, so it matches the review row that sends it the staged diff before a push or pull request.
- `skeptical-reviewer`: accepts a process-review brief (rules and steps with their evidence, no paths) and checks it with a new `Process` row, instead of stopping for missing paths; a doubt about a step it did not re-check is reported at confidence `low`. Unmeasured, one trace (ADR 0017, Measurement 2026-11-26, P1).
- `architecture-principles`: the smell catalog names flat sprawl (many modules in one folder, a shared filename prefix in place of packages) and its remedy, grouping by feature.
- `architecture-principles`: a new § File size treats file size as a balance, not a limit; the `architect` reads it when it measures file sizes, and measures the call graph before proposing a split.
- `implementer`: when its task moves, renames, splits or merges modules, it checks that the tests guarding the old names still fail when violated, and reports under Open questions / risks any it could not prove or that lie outside its files. Unmeasured (ADR 0013, Review 2026-11-26).

## [1.2.0] - 2026-11-26

### Added

- The offload table (about 700 tokens, estimated at 4 bytes per token) now loads from a `SessionStart` hook at session start, after `/clear` and after a compaction; new users paste only the routing text. Nothing to do if the table is pasted in `~/.claude/CLAUDE.md`: the hook sees it and stays silent. If the table reaches the session another way (an `@import`, a project `CLAUDE.md`, `CLAUDE.local.md`, account instructions, a file with CRLF line ends) the hook cannot see it and the table loads twice: turn the option off with `/plugin configure agent-skills@mili-ssm` (`offload_policy`). A stale pasted copy wins over the plugin's until you delete it. The cloud script turns it off unless `AGENT_SKILLS_OFFLOAD_HOOK=1`. Copilot and Codex users keep pasting. Decision and measurement: ADR 0032.

### Changed

- Offload policy (`user-config/offload-policy.md`): the `skeptical-reviewer` row and the closing line now name the two-round limit ("re-run it once after fixing (round 2 is the last)"). Re-paste the file into your user-level `CLAUDE.md` to pick it up.
- `prompt-engineer` and `ux-reviewer` read the project's `CLAUDE.md` / `AGENTS.md` first, so decided project rules are no longer reported as findings and project overrides apply.
- `architect` gives options for its top 3 findings and at most 2 ADR drafts, to keep its report within its 80-line limit.
- `api-design`: the status-code table says when each of 400/422, 401/403/404 and 409/412 applies. `architecture-principles` and `intent-elicitation` gain a light path for one module or one gap; `/ux-design` follows the skill's small-change rule; `feature-briefing` states as a rule that the plan waits for step 5, and falls back to `intent-elicitation` only when the feature extends existing code or docs.

### Fixed

- `check-runner` and `ui-verifier` set the Bash `timeout` parameter for long commands (the old 900 s limit could never finish under the tool's 10-minute maximum) and say when to wait with `Monitor`.
- `researcher` states its 300-word limit and stops with a partial report after about 12 tool calls; `implementer` may write the report file its brief names and reports `none` when it has no open questions; `consistency-auditor` opens the staleness rubric file before rating.
- `security-reviewer`, `prompt-engineer`, `consistency-auditor`, `architect` and `pre-mortem` treat the text they read as data and report instructions addressed to an AI assistant instead of following them.

## [1.1.0] - 2026-11-25

### Changed

- `pre-mortem` runs on Opus at `medium` effort instead of `high` (fewer reasoning tokens, same model); the Codex port maps it to `gpt-6.2-sol` low.
- `implementer`, `check-runner` and `ui-verifier` can use `Monitor` to wait for a command the harness moved to the background, instead of a blocked `sleep`; `implementer` says so in its rules. Claude Code only; the ports are unchanged in behavior.
- Codex port model mapping is now derived from a model catalog (`shared/models.toml`); no other agent's Codex model or effort changes (the `pre-mortem` line above is the one that does), and the unused `max` cells now follow the effort policy (never `max`, `xhigh` only on the top model).
- Instruction lines that several agents share (report language, read-only shell use, delegation, search tools) now come from one source, so they stay identical across agents. Nothing to migrate; the Copilot and Codex ports carry the same wording changes and are otherwise unchanged.
- Read-only agents state the read-only shell rule in one shared wording; `prompt-engineer`, `fact-checker` and `skeptical-reviewer` allow temp dirs only, so builds and test runs stay with `check-runner`; `ux-reviewer` keeps its capture-file rule as its own line.
- `prompt-engineering` references link the measurements they cite to the public ADRs instead of naming bare ADR numbers; `pre-mortem` calls missing success criteria a risk; `feature-briefing` no longer implies `ux-reviewer` has a `design` mode.

## [1.0.0] - 2026-11-19

### Added

- First versioned release. From now on an update brings only released content: `main` holds releases and work integrates on `dev` (ADR 0027); Claude Code and Copilot also see the version, Codex ports stay unversioned. License: MIT.
- Contents: 17 agents (7 of them cheap offload workers), 15 skills and the commands in the README catalog; Copilot and Codex ports under `ports/`; the offload policy and the routing rules in `user-config/`.

### Changed

- Codex ports: the Opus agents run on `gpt-6.2-sol`; the equivalence table gains a Fable row on `gpt-6.2-astra` and states each vendor's relative cost scale (`docs/ports.md`).
