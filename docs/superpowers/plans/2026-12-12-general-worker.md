# General worker pilot

Status: in progress · Decision: [ADR 0063](../../adr/0063-general-worker.md)

Goal: keep intermediate tool output outside the coordinator on bounded tasks without a specialist. Preserve the existing inline thresholds, specialists and built-in Codex worker. Use Sonnet medium and existing equivalents. No deployment, new telemetry or automatic model changes.

Owner decisions, 2026-12-12: the name stays `general-worker`; `check-runner` is not retired now; no other agent is retired without a measurement (ADR 0063 § Alternatives).

## Tasks

- [x] Define a bounded handoff and worker with trusted, explicitly requested skill access on every host. Check Claude and generated permissions, paths and models.
- [x] Route only unmatched tool-heavy tasks, including manual offload. Check the catalog, negative graders, generated files and specialist precedence.
- [x] Apply the two `prompt-engineer` findings (assigned skill against untrusted content; account check only when an account is involved) and the rules from recorded failures. Check: `python3 scripts/validate.py`.
- [x] Write ADR 0063 with the decision, kill criteria and the 50-dispatch review.
- [x] Measure with Claude (Sonnet main): `offload-general-worker-chain` at 6 runs, `offload-general-worker-boundary` and `neg-*` at 2. Record the table in ADR 0063 `## Measurement 2026-12-12`. Raw results: `~/.cache/agent-skills-evals/2026-12-12-general-worker/`.
- [x] Review the diff (`skeptical-reviewer`, one round, fixes confined to its findings), run the project checks and commit.
- [ ] Push and open the pull request to `dev` once the owner approves.

## After the merge

- [ ] Refresh the owner's pasted routing table (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md` from its template) after the release.
- [ ] After about 50 real dispatches, run the review in ADR 0063 § Revisit if and decide what to unify.

Keep an untrusted tool response outside the authority boundary. Stop the pilot on unauthorized actions, repeat submissions or a material specialist regression. Revert the fallback routing to disable automatic use.
