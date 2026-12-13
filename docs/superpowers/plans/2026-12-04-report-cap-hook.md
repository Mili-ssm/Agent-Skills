# Report cap hook: return an over-long worker report once

Status: in progress (tasks 0–4 done; released 2026-12-04 in agent-skills 1.9.0; task 5's after-read due on or after 2026-12-11) · Date: 2026-12-04 · Branch `feat/report-cap-hook` from `dev` · Source: ADR 0039 Measurement 2026-12-04 (report budget not held) and the stage 7 escalation "Report cap not held" of [the token-reduction plan](2026-11-27-main-context-token-reduction.md); owner approved building and measuring it on 2026-12-04. Amended 2026-12-04 after a pre-mortem (Opus) and a spike.

## Goal

Worker reports land in the main context at or near their stated word cap. Done: the hook ships in `agent-skills`, its tests pass, a live smoke with a real agent shows one return and a shorter report that keeps its paths and numbers, and an ADR names the kill criteria and the after-read that judges it.

## Facts the design rests on

Docs (code.claude.com `hooks.md`, `sub-agents.md`, `tools-reference.md`, read 2026-12-04 through a summarizing fetch) and the Task 0 spike (Claude Code, `claude -p`, Sonnet main, Haiku worker):

| Fact | Source | Consequence |
|---|---|---|
| In auto mode a subagent delivers through `SubagentHandback`; a `PreToolUse` deny on it (reason shown to the worker) makes the worker deliver again, and the main sees no notice: 119 → 39, 131 → 29, 120 → 24 words, foreground and background, two in parallel | spike | Path A |
| Outside auto mode, `SubagentStop` `last_assistant_message` holds the report; `decision: "block"` makes the worker answer again (125 → 45 words), the second stop has `stop_hook_active: true`, and the main receives the short one with no notice | spike (`acceptEdits`) | Path B. In auto mode `last_assistant_message` was empty in the spike but held the report in the live smoke, where `SubagentStop` fired before `SubagentHandback`; the shared marker keeps it to one return |
| `agent_type` is the plugin-scoped name (`spike:writer`, so `agent-skills:<name>`); parallel dispatches get distinct `agent_id`s; a `SendMessage` resume keeps the same `agent_id` | spike | Once-per-`agent_id` means a follow-up is never returned (accepted) |
| `PreToolUse` input has only the main `transcript_path`; the subagent's transcript sits at `<transcript_path without .jsonl>/subagents/agent-<agent_id>.jsonl`; `SubagentStop` gives it as `agent_transcript_path` | spike, undocumented layout | The turn guard reads it; a missing file means no return |
| Plugin agents ignore a `hooks` frontmatter field; an `async` hook cannot block | docs | The hook lives in `hooks/hooks.json`, synchronous |

## Decisions

| Decision | Reason |
|---|---|
| Return a report only when its word count exceeds 1.3 × the agent's cap, and only once per `agent_id` (marker created with `O_CREAT` with `O_EXCL`; return only when this call created it) | The plan's escalation text; one return bounds worker cost, cannot loop and cannot race between parallel calls |
| Words = whitespace tokens that contain a word character (`\w`); table pipes, `---` and bullets do not count | Whitespace split inflates table-heavy reports by about 20% (pre-mortem: 339 vs 281 on ADR 0039's table) |
| The cap is read from the agent's own file (`cap="N words` in its rendered `shared:report-budget` block), under `${CLAUDE_PLUGIN_ROOT}/agents/<name>.md`. No cap found → no action | One home per fact |
| Covered: `agent-skills:` agents with a cap, except `summarizer` (its `extract` mode is exempt from the word cap and copies text verbatim; `maxTurns: 12` leaves no spare turn). `memory` agents and `Explore` are out of v1 | A return must never garble a verbatim extract; smallest change the after-read can judge |
| Turn guard: no return when the subagent transcript shows `maxTurns − 2` or more assistant entries (`maxTurns` from the agent's frontmatter), or when the transcript cannot be read; an agent without `maxTurns` (`pre-mortem`) has no turn limit, so no guard (unverified: a hidden default limit) | A return on the last turn would lose the report (pre-mortem story 2); assistant entries over-count turns, which errs toward delivering |
| Fail open: any error, missing field, unreadable file or unwritable marker → exit 0 with no output | A lost report costs more than a long one |
| Log one JSONL line per decision to `${CLAUDE_PLUGIN_DATA}/report-cap/log.jsonl` (else the system temp dir): time, path (A/B), `agent_type`, SHA-256 of `agent_id` (12 hex), words, cap, action (`returned`, `under`, `exempt`, `once`, `turns`, `error`) | The kill criteria need to pair each return with its second delivery; no prompt text is logged |
| Python 3 standard library, one script `hooks/report-cap.py`, run as `python3 "${CLAUDE_PLUGIN_ROOT}"/hooks/report-cap.py`; it never exits 2 | JSON input, no `jq`; Ruff and basedpyright apply (ADR 0031) |
| Option `report_cap` in `plugin.json` `userConfig`, default on; silent inside `claude plugin eval` (`CLAUDE_CODE_EVAL_CONFINED` set) unless `EVAL_REPORT_CAP_HOOK=on` | Same pattern as `offload_policy` (ADR 0032), so eval cases keep measuring the prompts alone |
| Return text: "Your report has W words; your cap is N. Deliver it again within N words: keep every path, number and quote exact, cut narrative and restated brief, and end with `Left out: <what>` for what you dropped." | Mirrors the `report-budget` fragment |
| Ports (Codex, Copilot, Antigravity) do not get the hook | Hook contracts differ (parity plan); Claude Code only, as the stage 7 escalation says |

## Tasks

### Task 0: spike

- [x] Done 2026-12-04: a throwaway plugin that logs hook input and denies or blocks once; results in the facts table above.

### Task 1: hook script and tests

- [x] `plugins/agent-skills/hooks/report-cap.py` per the decisions: handles `PreToolUse` with `tool_name == "SubagentHandback"` (text `tool_input.message`) and `SubagentStop` (text `last_assistant_message`, silent when `stop_hook_active` is true); other events or tools → silent. Output for path A: `{"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": <text>}}`; path B: `{"decision": "block", "reason": <text>}`. Always exit 0.
- [x] `scripts/tests/test_report_cap_hook.py`, following `test_offload_hook.py`: under cap → silent; over 1.3 × cap → returns once, a second call with the same `agent_id` → silent; a table-heavy report near its cap → silent; `stop_hook_active` → silent; `summarizer`, a non-`agent-skills` agent, an agent with no cap, malformed JSON, missing `agent_id` → silent; turn guard (transcript at `maxTurns − 2`, transcript missing) → silent; option `false` → silent; eval confinement → silent unless `EVAL_REPORT_CAP_HOOK=on`; both output shapes; one log line per call.
- Check: `uv run --with pytest pytest scripts/tests/test_report_cap_hook.py -q`; `uvx ruff@0.17.6 check` and `format --check`, `uvx basedpyright@1.40.2 --warnings` on both files print no finding.

### Task 2: wiring, option and docs

- [x] `hooks/hooks.json`: a `PreToolUse` entry with matcher `SubagentHandback` and a `SubagentStop` entry, both `timeout` 5, keeping the `SessionStart` entry; update its `description`.
- [x] `plugin.json` `userConfig.report_cap` (boolean, default true; its description says what it does, that the worker writes its report twice when it overruns, and where the log is).
- [x] `CHANGELOG.md` of `agent-skills` under `## [Unreleased]`, for users; README: the options section names the new option.
- Check: `python3 scripts/validate.py`, `claude plugin validate .`, `python3 scripts/port.py --check`.

### Task 3: live smoke (main conversation, not a worker)

Evidence 2026-12-04 (ADR 0058 Measurement): the hook fired with correct `agent_type`, cap and words on both paths, in the background and for a parallel pair, all `under`; one real return (`researcher`, cap lowered to 100 in a throwaway copy, auto mode, via path B: 406 → 73 words). A real return through path A was seen only in the spike.


- [x] With `claude -p --plugin-dir <worktree>/plugins/agent-skills`, dispatch `agent-skills:researcher` or `agent-skills:skeptical-reviewer` with a brief that invites a long report: once in auto mode (path A), once in `acceptEdits` (path B), one in the background, plus one parallel pair. Check: the log shows `returned` then a second delivery under 1.3 × cap for the same `agent_id` hash; the second report keeps the first one's paths and numbers; the main receives it with no "not delivered" notice.

### Task 4: ADR

- [x] New ADR `docs/adr/0058-worker-reports-over-cap-are-returned-once-by-a-hook.md`, `Amends 0039`; add `Amended by 0058` to 0039's Status line; it records the spike and the Task 3 smoke. Revisit if (kill criteria, all on the covered agents and counted in the hook's words): a log line `returned` with no later landed report for that `agent_id` → set `report_cap` default false and investigate; more than 30% of one agent's reports returned in week 1 → exempt that agent; one truncated deliverable or missing mandatory section reported → exempt that agent or mode; at the after-read, second deliveries average more than 1.0 × cap → revert; follow-ups above 15% of dispatches; worker USD per run up more than 25% for a covered agent.
- Check: `validate.py`.

### Task 5: release follow-up

- [x] Released 2026-12-04 (agent-skills 1.9.0, #318). Backlog item: after-read seven days after the release (the hook log, landed report sizes per covered agent, follow-ups, worker USD per run). Push and pull request only after the owner's yes.

#### Partial follow-up, 2026-12-13

Keep Task 5 open. The local hook log starts on Dec 6. Through Dec 10 inclusive, 70 of 204 implementers had a first logged event of `returned` (both paths grouped by agent). That subset exceeds the [ADR 0058](../../adr/0058-worker-reports-over-cap-are-returned-once-by-a-hook.md) 30% trigger. Missing days and repeated deliveries prevent a full first-week verdict. Review exemptions before rollout.

In two Rust port sessions, 9 of 34 first-to-second implementer handbacks after a rejection lost potentially decision-relevant detail, including pre-edit checks, platform skips and remaining fallbacks. All nine originals exceeded 300 words. Median rewrite length was 201 words. Compare the messages themselves, not just cap compliance. This audit did not establish task correctness or the effect of the revised prompt.

The candidate keeps the cap and retry policy fixed. Recheck whether the caller can identify what passed on the final edit, what remains untested and what still needs action. Compare like tasks by host and version, including failed runs. Private baseline and costing method: `.local/studies/2026-12-13-offload.md`. Landed reports, follow-ups and comparable per-run costs remain open.
