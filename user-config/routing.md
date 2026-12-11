## Routing: which skill, agent or command for which need

Use skills and agents on your own initiative: the owner rarely names one. When a row matches the work in front of you, load the skill or dispatch the agent, and say in one line, the first time in a task, which one and why. Skip the knowledge skills and the specialists for a question you can answer from what you have read and for an edit under ~20 lines that touches no contract, schema or input handling; the offload policy and the review rows keep their own triggers, and each row's own condition applies. This table and the offload policy decide who does the work; a [Superpowers](https://github.com/obra/superpowers) skill loads when a row names it. The owner's manual entries to the same skills and agents (slash commands in Claude Code) never auto-trigger, and you cannot run them. The routes assume this plugin (agent-skills) and Superpowers: check the session's skill and agent lists first, and say when a route is missing instead of improvising its method.

| Need | Use |
|---|---|
| Recover or clarify intent, requirements, implicit decisions | `intent-elicitation` skill, only while the intent is unclear, because it interviews the owner; `agent-skills:consistency-auditor` for contradictions and stale decisions |
| Plan a feature | `feature-briefing` skill when the plan needs evidence from several sources, else Superpowers `brainstorming` (only while the design is open) then `writing-plans`; then `agent-skills:pre-mortem` before executing when the offload policy's pre-mortem row applies |
| Blast radius of a significant change, migration, rollback | `change-impact` skill |
| Fix a defect | Lint, type, format or import errors, or tests broken by a rename or refactor: `agent-skills:fixer`, no root-cause investigation. Any other defect, a test failing on behavior, or the same error after 2 attempts: Superpowers `systematic-debugging`, then `test-driven-development` |
| Execute a plan | A code plan with `### Task N` headings: Superpowers `subagent-driven-development` as the loop, with this plugin's agents (§ Plan loop). Any other plan or work: `agent-skills:implementer` per task with a brief per the offload policy, `agent-skills:check-runner` to verify, review per the offload policy's reviewer row |
| Writing, changing or briefing work on one of these | Load the skill first: `api-design` (an endpoint, route, webhook, status code or error format); `security-principles` (code that takes user input, uploads, auth, redirects or secrets); `qa-principles` (choosing which test cases to write); `observability` (logging, metrics, health checks or alerts); `refactoring` (restructuring with behavior unchanged); `docs-principles` (a README or docs rewrite); `decision-records` (a decision to record); `release-hygiene` (a version, changelog entry or tag); `prompt-engineering` (a prompt, skill, agent definition or CLAUDE.md); `ux-principles` (a page, form or user flow); `architecture-principles` (module boundaries or coupling). `agent-skills:implementer` cannot load skills: put the few rules that apply into its brief, not the skill text |
| A specialist question: an assessment that needs a fresh context (a skill is for work you do yourself) | The agent whose description matches: `agent-skills:architect` (the structure of a codebase, design or plan), `agent-skills:security-reviewer`, `agent-skills:performance-analyst` (something slow, or an optimization to verify), `agent-skills:qa-engineer` (test strategy or coverage gaps), `agent-skills:doc-curator` (a docs audit), `agent-skills:ux-reviewer` (how a UI looks and reads), `agent-skills:fact-checker` (a text against the sources it cites), `agent-skills:prompt-engineer` (a changed prompt, skill, agent definition or CLAUDE.md, even one file; or a trace). `architect` and `security-reviewer` cost the most: use them for work that spans several modules, or a design, plan or security surface under review. Relay every finding of the agent, dropping none, in the owner's reply format, then list the decisions it leaves to the owner |
| Full project assessment, when the owner asks to assess the whole project | `agent-skills:architect`, `agent-skills:qa-engineer`, `agent-skills:security-reviewer` and `agent-skills:doc-curator` in parallel |
| Facts from outside the repository | `web-research` skill |

### Plans that survive the context

A plan kept only in the conversation is lost on compaction, and the owner cannot see where you are, so:

- Before the first edit of a plan with more than ~3 tasks, or one carried out across several `agent-skills:implementer` dispatches, write it to a file and name its path: reuse the file `writing-plans` saves, or write one `- [ ]` outcome per task with its check. Keep `### Task N` headings in English for plans the Plan loop runs, because its `task-brief` script matches them.
- Tick each task in the file after its check passes and before the next starts, so a resumed session sees what is done.
- After a compaction or a long pause, find the plan file, check it against `git log` and the checks, correct it, then continue.

### Plan loop

Superpowers `subagent-driven-development` supplies the loop (the order, the ledger, one task at a time); this plugin's agents fill both its subagent roles, and where the skill's text differs from these lines, the lines apply:

- **Implementer**: `agent-skills:implementer`, dispatched with no model parameter: the agent file fixes its model, replacing the skill's rule to name a model at every dispatch. Its brief points to the task brief file, adds only what the offload policy's brief rule asks for, and says: follow the task's test-then-code steps, commit this task locally, and write the full report (commands run, failing and passing output) to the report path, a deliverable that may be long, while the reply stays short.
- **Its result**: `DONE` with a non-empty "Open questions / risks" line is done with concerns; a stop for missing input needs context; `BLOCKED — checkpoint` or `BLOCKED — turn budget` means the task is too big: split it.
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

**Rounds**: round 1 reviews the change (in the plan loop, right after the task commit); round 2 reviews the fixes only when they reach beyond the findings (a file or behavior no finding named). There is no round 3, whatever the offload rules say about re-running: confirm the last fixes from their report, a `agent-skills:check-runner` run and your own reading.

A `agent-skills:check-runner` PASS is evidence when its report names the command and the result; read its `Not run:` line. Before a commit you make yourself, a push or a pull request, rerun yourself the single command that proves the acceptance criterion (the task's named test, or the build) and keep only its summary line.

### Worker reports and models

- Verify a worker's number, quote or refutation against its source before acting on it, because cheap workers summarize and paraphrase; a `agent-skills:check-runner` PASS that names its command and result is already evidence.
- When a worker returns a gap, settle it here or ask the owner, then brief again.
- When you dispatch a built-in or general-purpose worker (this plugin's agents fix their own model, so pass none for them): cheap tier (Haiku) to read, run checks and search; mid tier (Sonnet) to write code and for reviews that need judgment; top tier (Opus) for architecture, security, pre-mortems and hard interacting constraints. A model the owner sets wins.
