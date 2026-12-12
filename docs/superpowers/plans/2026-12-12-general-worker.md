# General worker pilot

Status: in progress · Decision: [ADR 0063](../../adr/0063-general-worker.md)

Goal: keep intermediate tool output outside the coordinator on bounded tasks without a specialist. Preserve the existing inline thresholds, specialists and built-in Codex worker. Use Sonnet medium and existing equivalents. No deployment, new telemetry or automatic model changes.

Owner decisions, 2026-12-12: the name stays `general-worker`; no agent is retired into `general-worker`; stage 2 below replaces `check-runner` and `summarizer` by `cheap-worker`.

## Tasks

- [x] Define a bounded handoff and worker with trusted, explicitly requested skill access on every host. Check Claude and generated permissions, paths and models.
- [x] Route only unmatched tool-heavy tasks, including manual offload. Check the catalog, negative graders, generated files and specialist precedence.
- [x] Apply the two `prompt-engineer` findings (assigned skill against untrusted content; account check only when an account is involved) and the rules from recorded failures. Check: `python3 scripts/validate.py`.
- [x] Write ADR 0063 with the decision, kill criteria and the 50-dispatch review.
- [x] Measure with Claude (Sonnet main): `offload-general-worker-chain` at 6 runs, `offload-general-worker-boundary` and `neg-*` at 2. Record the table in ADR 0063 `## Measurement 2026-12-12`. Raw results: `~/.cache/agent-skills-evals/2026-12-12-general-worker/`.
- [x] Review the diff (`skeptical-reviewer`, one round, fixes confined to its findings), run the project checks and commit.
- [ ] Push and open the pull request to `dev` once the owner approves.

## Stage 2: cheap-worker replaces check-runner and summarizer

Owner decision, 2026-12-12 (later the same day, replacing "check-runner is not retired now"): one read-only Haiku worker at medium effort, `cheap-worker`, takes the work of `check-runner` and `summarizer`; both are removed in this branch. `general-worker` stays as the Sonnet fallback. Decision record: ADR 0064.

Design, settled:

| Item | Choice |
|---|---|
| Frontmatter | `model: haiku`, `effort: medium`, `maxTurns: 15`, tools = union of the two agents, `disallowedTools: Edit, Write, NotebookEdit`, `omitClaudeMd: true` |
| Body | Four modes: `checks` (the `check-runner` process, rules and failure table), `answer`, `outline`, `extract` (the `summarizer` modes). Every rule of both bodies is kept; rules they share appear once |
| Description | Both triggers, "Use proactively" kept, one sentence per kind of work |
| Report cap | 250 words, quotes in `answer` included; verbatim output (`extract`, last lines of a command) exempt, so `report-cap.py` exempts `cheap-worker` |
| Offload table | The two rows keep their triggers and point to `agent-skills:cheap-worker` |
| Eval cases | Directories and case names stay (`offload-check-runner*`, `offload-summarizer*`), so earlier records stay comparable; only the delegate pattern and the embedded policy text change |
| Fragments | `check-runner-read-only`, `summarizer-extract`, `summarizer-range-read` are renamed `cheap-worker-*`; port overrides follow |
| Old names | Removed with no alias; CHANGELOG `### Removed` gives the migration (refresh a pasted table) |

- [ ] 1. Agent and scripts: `agents/cheap-worker.md`, fragments, `report-cap.py`, `validate.py` (`WORKERS`), `portkit` overrides, script tests; delete the two agent files. Check: the script tests that name these agents pass.
- [ ] 2. References: `user-config/offload-policy.md`, `user-config/routing.md` with its copy in `skills/plan-loop/SKILL.md`, `commands/offload.md`, eval graders and embedded policy, README catalog, skill and agent bodies, `docs/requirements.md`, `docs/superpowers-seams.md`, `docs/backlog.md`, CHANGELOG; `python3 scripts/port.py`. Check: `python3 scripts/validate.py`, `claude plugin validate .`, full `scripts/tests`.
- [ ] 3. Descriptions that name `check-runner` (`fixer`, `skeptical-reviewer`): one commit each.
- [ ] 4. ADR 0064 (amends 0010), ADR 0063 alternative row updated.
- [ ] 5. Measure (CLAUDE.md § Eval protocol): canary first, then every `offload-*-with-policy`, `offload-*-with-hook`, `offload-check-runner`, `offload-summarizer`, the trigger cases whose grader names either agent, and `neg-*`, at 2 runs; a case below 2/2 or below its record reruns at 6 on both sides. A drop of 2 or more of 6 reverts stage 2. Table in ADR 0064.
- [ ] 6. Reviews: `prompt-engineer` on the new agent, `skeptical-reviewer` on the diff and on docs against code; fix; push.

## After the merge

- [ ] Refresh the owner's pasted routing table (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md` from its template) after the release.
- [ ] After about 50 real dispatches, run the review in ADR 0063 § Revisit if and decide what to unify.

Keep an untrusted tool response outside the authority boundary. Stop the pilot on unauthorized actions, repeat submissions or a material specialist regression. Revert the fallback routing to disable automatic use.
