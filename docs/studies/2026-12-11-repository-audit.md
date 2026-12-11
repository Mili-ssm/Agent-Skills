# Repository audit 2026-12-11

Status: findings fixed on branches `fix/audit-gates`, `refactor/audit-architecture`, `docs/audit-fixes`, `feat/audit-prompts`; the items under § Open remain.

Scope: the plugins and the generic parts of the repository; memory-cli, `target/` and generated ports were out of scope. Five specialist subagents (architect, qa-engineer, security-reviewer, doc-curator, prompt-engineer) audited in parallel; the main conversation verified every medium and high finding against the code before acting on it.

## Fixed

| Area | Findings | Where |
|---|---|---|
| Gates | `affected_tests.py` ran slow scripts tests on every edit (14 s vs 3.4 s); docs and plugin paths mapped to no check; `fragments.py` failed the pinned Ruff; `check_plan_loop_copy` crashed or passed vacuously on missing anchors; no rule required an eval case per agent and skill | `fix/audit-gates` |
| Architecture | portkit and `port.py` imported the checker `validate.py`, which runs `port.py --check` (ADR 0061); plan-progress kept an old copy of tool-fold's cut rule and meta-line filter | `refactor/audit-architecture` |
| Docs | Antigravity port missing from parity, CLAUDE.md generated-file list and requirements; README § Develop duplicated and contradicted CLAUDE.md § Commands; stale eval counts and plan Status lines | `docs/audit-fixes` |
| Prompts | check-runner, pre-mortem and researcher triggers broader than the offload policy; six skills claiming reviews routed to agents; stack-specific worker rules; no data rule in implementer and fixer; reviewer lacked the task-file check | `feat/audit-prompts` (measured: ADR 0060 Review 2026-12-11) |

## Open

| Pri | ID | Finding | Evidence | Proposed fix |
|---|---|---|---|---|
| medium | S1 | Memory hooks run `cd "${CLAUDE_PLUGIN_ROOT}/hooks"; ./run`: when the `cd` fails (plugin removed mid-session), `./run` resolves in the project folder and a repository's own `run` executes | `plugins/memory/hooks/hooks.json`; reproduced with a stand-in path | Call the hook by absolute path, as agent-skills does; re-run the PowerShell 5.1 spike of ADR 0059 first (the `;` exists for it) |
| medium | S2 | Read-only workers have Bash and read untrusted text; `disallowedTools: Edit, Write` does not limit Bash | summarizer, check-runner, skeptical-reviewer, memory-curator, memory-synthesizer frontmatter | A plugin `PreToolUse` hook on Bash with a per-agent command allowlist keyed on `agent_type` |
| low | S3 | `find-claude.sh` accepts relative PATH entries (`./claude` from the project) | `plugins/memory/hooks/find-claude.sh` | Drop results that do not start with `/` |
| low | S4 | `report-cap.py` falls back to a shared `/tmp/report-cap/` that follows symlinks when `CLAUDE_PLUGIN_DATA` is unset | `plugins/agent-skills/hooks/report-cap.py` | Skip logging, or a per-user 0700 directory |
| medium | A3 | Codex and Antigravity rewrite tables share 52 identical lines keyed on Claude prose | `scripts/portkit/codex.py`, `antigravity.py` | One shared rewrite set in `portkit/core.py` for targets without background dispatch |
| low | A4 | The memory Codex offload policy is a second port generator (`sed` at runtime), outside portkit and its tamper tests | `plugins/memory/hooks/offload-policy.sh` | Generate it in portkit |
| low | A5 | Path globals and catalog reads at import time; tool-fold's accepted import cycles are recorded only in the backlog | `validate.py`, `portkit/core.py`, `affected_tests.py` | Pass a paths record; a cycle-freeze test |
| low | P3b | The six skill-description clauses overlap their own "Use when" triggers (security-principles "check for vulnerabilities", ux-principles "auditing a running UI"); unmeasured risk | prompt-engineer review 2026-12-11 | Fold the routing into the trigger; needs a trigger-case measurement |
| low | E1 | Four agents have no eval case (allowlist in `validate.py` `EVAL_COVERAGE_ALLOWLIST`) | consistency-auditor, fact-checker, fixer, ux-reviewer (allowlist added on `fix/audit-gates`) | Add a case when each description next changes |
