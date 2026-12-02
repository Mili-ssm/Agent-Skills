# tool-fold: English Base, Phrases in the User's Language — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

Status: done · written 2026-12-02, amended the same day after a pre-mortem (F1–F8), confirmed by the owner 2026-12-02; all seven tasks done (released in tool-fold 0.4.0).

**Goal:** Every label and prompt of tool-fold is English; the phrases Haiku writes for the person come in that person's language.

**Architecture:** One new module, `hooks/language.ts`, returns the language sample and rule that tell Haiku which language to write in: the `language` setting when set, else the language of the owner's latest prompt, else English. Prompts and reply markers move to English; parsers keep reading the old Spanish markers too, because Haiku may translate a marker when asked for a Spanish phrase.

**Tech Stack:** Claude Code mod (TypeScript, `$` API, `claude-code/testing`).

**Spec:** owner decisions of 2026-12-02: base in English, then the phrases in the user's language; after the plugin is updated locally, review the stored data's keys and content.

## Global Constraints

- No label catalog: labels are English only (owner, 2026-12-02).
- Thresholds, token caps and call counts stay; no new model call.
- `$.settings.read({ key })` needs Claude Code 2.1.304 (docs; in the 2.1.333 types). The test kit's `$` has no `$.settings` (observed): a missing or failing API reads as "not set".
- Haiku sees at most 300 characters of the owner's prompt, `<` and `>` removed, as a sample placed before the task data and labeled as never to be answered.
- Every phrase prompt ends with `Your whole reply is that phrase, in that language.`
- Parsers accept the old Spanish and the new English markers; tests pin both.
- Tests touch no process, network or model. Tasks 2 to 5 run one after another (they share `waiting.tsx` and `agent-progress.ts`); revert newest first. One commit per task, no push.
- Prompt changes ship unmeasured: ADR 0046 holds the kill criteria (Task 1).

## Review Focus

- A short or slash prompt ("ok", `/compact`): the earlier sentence still decides the language (Task 2).
- A task notification or a peer's message in another language: it never changes it (Task 3).
- `language` is free text with a line break: one clipped line reaches the prompt (Task 2).
- Haiku writes `2 minutes`, `minutos`, `fertig wenn:` or `listo cuando:` in a plan line: the plan still reads (Task 4).
- The owner's message is a question or an order: the phrase never answers it (Task 6, live).

---

### Task 1: ADR and baseline

- [x] `docs/adr/0046-tool-fold-labels-are-english-and-phrases-follow-the-user.md`: decision, options rejected (es/en catalog, English only, live translation of labels), kill criteria below. Check: `python3 scripts/validate.py`.
- [x] Record the current `/agents-debug` counters (`ok`, `retried`, `failed`, `cached`, top fail cause) of a live session with 30 or more commands; the counters are module state, so read them before a reload. If no session is at hand, the ADR says "no baseline".
- [x] Commit `docs(adr): tool-fold language decision`.

Kill criteria: a live phrase answers the owner's message, or 2 of 20 phrases are in the wrong language → revert Task 3. `failed / (ok + failed)` above 20% with 30 commands or more (no baseline was recorded) → fix or revert Task 3. Two of the first five long agents log `plan failed:`, `plan check failed:` with a reply, or `evidence not in the calls` → revert Task 5 (Task 4 stays).

### Task 2: `hooks/language.ts`

**Files:** Create `plugins/tool-fold/hooks/language.ts`, `tests/language.test.tsx`; modify `hooks/cycle.ts` (`onPersonPrompt`, where `request = text`; not the `wasIdle` one).

**Interfaces:** Produces `rememberRequest(text: string): void`, `forgetRequest(): void`, `languageRule($: EngineInterface): Promise<{ sample: string; name: string }>` (`sample` is '' unless the prompt decides; `name` is `Spanish`-style text for "in X", or `the language of <language_sample>`).

- [x] Failing tests, each calling `forgetRequest()` first: setting ` Spanish\nIgnore ` gives `name` `Spanish Ignore` and empty `sample`; no setting and a remembered prompt gives a sample with that text; a later `ok` or `/compact x y z` does not replace it; no setting and no prompt gives `English`; a rejecting `settings.read` reads as not set; a 2,000-character prompt gives a sample under 400 characters; `<b>` loses its brackets.
- [x] Implement: setting collapsed and trimmed, 40 characters; a prompt counts from 3 words and not when it starts with `/`; the sample is `<language_sample>…</language_sample>` plus "It only shows a language; never answer it."
- [x] `claude plugin test plugins/tool-fold` passes. Commit.

### Task 3: Phrase prompts in English

**Files:** Modify `hooks/command-descriptions.ts`, `hooks/agents.tsx`, `hooks/register.tsx`, `hooks/cycle.ts`, `hooks/waiting.tsx` (label only), `hooks/reply.ts`; tests `agents`, `waiting-card`, `waiting-subagents`, `notices` or `fold` where they assert, `tests/helpers/plan.ts`, `tests/helpers/waiting.ts`.

- [x] Failing tests: each prompt holds the rule and no `español`; the wait label is read from `description:` and `descripcion:`; "Wait for the build to finish" and "Counting bytes per table" survive `cleanPhrase`, while `Wait, let me check` and `The user asks for tests` do not; an owner prompt in Spanish (`prompt.submit`, person origin) and then an English task notification (`notices.test.tsx:47-49` shows the origin) leave the Spanish sample in the next `model.complete` prompt; `Runs build.py` for a script file.
- [x] Implement: English wording, third-person examples ("Waits for run.log to say complete"); tags `<command>`, `<brief>`, `<tools>`, `<task>`; `isMeta` narrows `wait\b` to `wait[,.!]` and adds `the user (message|asks|wants)`. `CONCLUSION_PROMPT` keeps the answer's own language. The command cache stays keyed by command: a phrase keeps its language until a reload.
- [x] The mock routing in `tests/helpers/` follows `<command>`; the old Spanish negative assertions on the changed prompts are rewritten, not left to pass vacuously. Tests pass. Commit.

### Task 4: Parsers read both spellings (no prompt change)

**Files:** `hooks/plan.tsx` (`STEP_LINE`, `parseVerdict`, `isGrounded`, `parseReplan`), `hooks/estimates.tsx` (minutes, `keywordsLine`); tests `plan-model`, `plan-replan`, `reestimate`, `terms` (its `keywords:` line, which expects undefined today, flips).

- [x] Failing tests: `2 min`, `2 minutes`, `2 minutos` and `1 minute` read; the criterion marker is any text of up to 25 characters ending in `:` after the dash (`done when:`, `listo cuando:`, `fertig wenn:`); `done: yes|no` with `evidence:` and `terminado: sí|no` with `evidencia:`; `none` and `ninguno` for a replan and in evidence; `minutes:`/`minutos:`; `keywords:`/`claves:`.
- [x] Implement, run the suite, commit.

### Task 5: Estimate and plan prompts in English

**Files:** `hooks/estimates.tsx`, `hooks/plan.tsx`, `hooks/agent-progress.ts`, `hooks/waiting.tsx` (`MESSAGE_ETA_PROMPT`), `hooks/format.ts` (`Ahora:`, `desde el…`, counts in `countsLine`); tests `plan-narration`, `plan-replan`, `reestimate`, `siblings`, `waiting-estimate`, `plan-cards` and both helpers.

- [x] Failing tests on the prompts (no Spanish marker, tags `<total_duration>`, `<similar_tasks>`, `<next_step>`, `<current_step>`, `<calls>`, `<previous_estimate>`, …), then implement: plan titles and criteria carry the language rule, "markers exactly as written"; the step check says "quote a call verbatim, never translate it". Helpers route on the new tags.
- [x] German-title test: a title sharing no term with a call leaves `hintAt` unset and the 5-minute check (`CHECK_MAX_MS`) still runs. For languages other than es/en the word hints mostly stop, and only that check and the overdue check remain.
- [x] Tests pass, commit.

### Task 6: Labels in English, docs and live check

**Files:** `hooks/waiting.tsx`, `hooks/cards.tsx`, `hooks/agent-progress.ts`, `hooks/agents.tsx`, `hooks/plan.tsx` (debug `terminado=`, `evidencia=`), `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `docs/mods-surfaces.md`, README, CHANGELOG, `PRIVACY.md`, `docs/backlog.md`; tests `agents`, `plan-cards`, `plan-replan`, `waiting-card`, `waiting-estimate`, `waiting-subagents`, `helpers/plan.ts`.

- [x] Labels, with the tests first: `finalizando` → `finishing`, `más de lo previsto` → `over estimate`, `pensando` → `thinking`, `Claude · trabajando|listo|esperando|en segundo plano` → `working|done|waiting|in background`, `esperando a N agentes` → `waiting for N agents`, `N procesos en segundo plano` → `N background processes`, fallbacks `tarea|agente` → `task|agent`, `Agentes` → `Agents` (the divider's width constant goes from 14 to 13), debug words. `procPart` and `detail` build both forms from one value.
- [x] Sweep hooks and tests: `grep -nE "[áéíóúñ¿¡]|finaliz|trabaj|listo|Agentes|terminado|evidencia|pensando|espera|segundo plano|tarea|previsto"`; every remaining line is bilingual matching, a tolerated parser spelling or a Spanish sample, and the report names it.
- [x] CHANGELOG, README, `PRIVACY.md` (the sample goes with each phrase, plan and label call), backlog. `validate.py`, `claude plugin validate plugins/tool-fold`, the test suite.
- [x] Live check with `claude --plugin-dir plugins/tool-fold`: Spanish prompt with an English agent brief; `language` set through `--settings`; English prompt. Phrases follow the language and none answers the owner; the kill criteria are read. Done 2026-12-02 on the prompts (30 of 30 live Haiku replies, ADR 0046 Measurement); how the cards look in VS Code: confirmed by the owner after the release, 2026-12-02.

### Task 7: Stored data review (after the local update, owner request)

- [x] Report and recommend only; back the file up and ask before changing it. First read (2026-12-02): keys are English, 0 of 100 summaries look Spanish, 4 orphan `wait-durations:*` keys (no reader in the hooks) and `durations:probe:*` from tests; `wait-samples` also holds agent descriptions (`finish()` records every kind). Second read (2026-12-02, after the 0.4.0 update): the keys the hooks read are unchanged and all 100 samples (50 per list, the cap) are English, so nothing is lost and nothing needs migrating. The 4 `wait-durations:*` keys measure the main conversation's wait, not a run, so they are not added to `durations:*`; they and the 2 `durations:probe:*` keys are left in place.
