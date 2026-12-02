# Task 5 report: estimate and plan prompts in English

## Commands
- Before code (tests updated first): `claude plugin test plugins/tool-fold` -> 206 pass, 20 fail (old Spanish prompts vs new English assertions).
- After code and test fixes: `claude plugin test plugins/tool-fold` -> 226 pass, 0 fail (221 before + 5 new tests).
- `claude plugin validate plugins/tool-fold 2>&1 | grep -c 'error TS'` -> 0.

## Prompts changed (all English now)
- hooks/estimates.tsx: HEAD_OVERDUE, HEAD_BLIND, HEAD_PROGRESS, TRAILER, first-ask intro (minutes only; minutes + keywords). Markers `minutes: N`, `keywords:` "exactly as written". Tags `<task> <stated_duration> <similar_tasks> <elapsed> <percent> <progress> <previous_estimate>`.
- hooks/plan.tsx: askPlan (language rule: sample first, "titles and criteria are in ${name}", markers exactly as written, English examples without language mention; tags `<task> <total_duration> <similar_tasks>`), askDone (`evidence:` / `done: yes|no` / `none`, "Quote a call verbatim ... never translate it", tags `<mission> <current_step> <next_step> <activity> <calls> <agent_says> <thinking>`), askReplan (language rule as askPlan; tags `<mission> <done_steps> <current_step> <pending_steps> <history>`; labels planned/actual/split/running/left; `none`), similarLine "real steps:".
- hooks/agent-progress.ts: ESTIMATE_SYSTEM, estimateInput (Mission, Elapsed time, Reference, Done, History, In progress, Your previous estimate), thinking string passed to askDone ("thinking for X (no tools)").
- hooks/waiting.tsx: MESSAGE_ETA_PROMPT, tag `<message>`.
- hooks/format.ts (feeds prompts only): progressText (`Tasks:`, `- running (…)`, `Now: thinking for … (no tools)`), activityLine/activitySummary (`since the start: … reads, edits, created, commands, tests`).

## Tests
Helpers `tests/helpers/plan.ts`, `waiting.ts` route on the new tags and reply in English markers. Pinned both spellings stay in parser tests (plan-model, terms, reestimate, plan-replan M3). New: askPlan/askReplan language-rule tests (setting-free: English default, and sample before data), askDone verbatim rule, first-ask prompt test, message-ETA prompt assertions, German-title test (plan-cards: no hint, `ceiling` check at 5 min). Rewritten absence assertions: `<previous_step>`/calendar (plan-model), dead `<anteriores>` (waiting-estimate, now "every Haiku call is the minutes ask").

## Notes
- No function feeding both prompt and card was changed (card labels in cards.tsx untouched).
- Left for later: the debug log line of `logPlanCheck` (`terminado=sí evidencia=`) is Spanish and pinned by plan-replan tests; README lines 38 and 132 still name `pensando…` and `listo cuando`.

## Fix round (tests only)
- plan-model askDone guards now forbid minutes/elapsed/planned in the prompt; waiting-estimate asserts 2 calls and the listed similar run; mocks switched to English markers (Spanish kept in terms, reestimate, waiting-card loop case, plan-model parser tests); plan-replan language test uses try/finally; plan-cards German test uses a positive control and a hinted plan.
- 226 pass, 0 error TS.
