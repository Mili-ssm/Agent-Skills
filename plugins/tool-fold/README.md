# tool-fold

Opt-in mod of the [`mili-ssm` marketplace](https://github.com/Mili-ssm/Agent-Skills/blob/main/README.md), installed apart from `agent-skills` (ADR 0011). It makes offloading to Haiku/Sonnet visible (ADR 0010) and keeps tool output out of the way until asked for.

## What it shows

### Chat rows

- Tools, skills and agents in the chat: each call one line (`▸ ● Bash Run the e2e suite`; skills by name), a run of them one group line (`▸ ● qa-review · implementer · Bash  <Haiku summary>`).
- When an agent ends it leaves the pane, its chat row shows the folded card and one dim line at the bottom of the chat says it ended (`✓ implementer · sonnet-5-5 · 8m 51s · … · 26 calls · 26 commands`).
- A subagent's report handed back to the main conversation drops the engine's framing paragraph:
  - Terminal: the engine keeps its row (ctrl+o reads it).
  - Desktop, VS Code and mobile (they draw every row expanded): one folded line (`▸ ↩ skeptical-reviewer · reported back`) whose arrow unfolds the report drawn as Markdown (tables, headings).
  - A background agent's task notification (`✓ "Review task 2" · completed · 81s`) merges into that line once both are in: `▸ ↩ skeptical-reviewer · Review task 2 · 1m 21s` (`· failed` or the other status when it did not complete), and the notification row draws nothing. Both rows stay as the engine draws them when the report cannot be paired with one agent (two agents with the same report, a notification that never arrived). `/agents-debug` lists each recorded report and whether it merged. The terminal keeps both rows.
- Another agent's message (a teammate, another session) folds the same way off the terminal, as `▸ ↩ <name> · message`.

### Where agent cards draw

- On a terminal running agents live in an "Agents" pane, as one borderless card each; `/agents-dock` opens it anywhere (beside the chat, or above the prompt in a narrow VS Code panel).
- On Desktop, VS Code and mobile running agents draw as cards in the band above the prompt, and no pane opens on its own unless a terminal also draws the session (Desktop does not tell the mod when its docked pane is closed; VS Code's pane title bar cannot be removed).
- Where the pane is placed on VS Code (`/agents-dock`) the band yields. `/agents-dock` still opens it beside the chat.
- Where the "Agents" pane is up (not on Desktop, which never reports its close) the band draws no cards, and the pane title counts the cards it shows.
- `/agents-debug` reports what the band and the pane see, the session's compactions (`compactions: 2 · last 14m ago`) and its tokens (`session tokens: 7.0M`).

### Agent card

Shows: mission, model, task progress or a Haiku `≈%` estimate (after any call, at most every 30 s).

| Line | Content |
|---|---|
| 1 | An icon by type (`◆` main agent, `⌕` read/explore, `✎` writers, `▶` runners, `◇` other), the bold name, the model (its `●` colored by family: opus purple, sonnet blue, haiku teal, fable gold, other dim) with the elapsed time dim after it (`● opus-5-5 · 1m 12s`) and, at the right, the key datum (`≈60% · ~3 min` or `3/7`; empty with no estimate) |
| 2 | A thin progress line (an Svg like plan-progress's, a glyph line on the terminal; none without an estimate) |
| 3 | One dim line with the live call (the model's own description, else Haiku's) or the mission |

- A subagent parked on its background process swaps its type icon for `◷`.
- Colors follow the state: running orange, waiting blue, completed green, failed or stopped red.
- Every card with a `≈%` of more than 5% adds the time left (elapsed × (1 − p) / p): `≈60% · ~3 min`, `<1 min`, `~1 h 5 min`.
- A running agent with no call in progress 10 s after its last call ended shows `◐ thinking… 1m 20s` instead of that call. Once per such episode a planned run may check on the next tick (1 min after the last check), and the check's `<thinking>` says `thinking for 1m 20s (no tools)`.
- Order in the pane and the band: the main card first in its own group, then a dim `── Agents N ───` line (count right after the word), then the subagents' cards. The pane title (`Agents · N`) counts subagents only.
- A card goes when the last wait's notification says it ended: an agent that ends well or a wait that `completed` lingers 5 s in green at `100%`; a failed one goes at once. A new turn only switches the label.
- A background agent stays running (and waited on) through turns where the engine lists it `waiting` on its own work, and its own background command counts as its wait even when the Bash result says it ends with the final response. `/agents-debug` lists each run's id, status and background flag.

### Main agent card (`◆ Claude`)

The main card is the whole request's card (it absorbed `usage-band`, ADR 0016): the header time runs from the owner's prompt across turns and waits and stops when Claude is idle (nothing open, no agent working).

| State | Card |
|---|---|
| Working | `◆ Claude · working` (orange, no estimate, empty track) |
| Waiting on background work, idle or not (a `Bash` that answered a `backgroundTaskId`, a `Monitor`, a background agent) | `◆ Claude · waiting` (bold, blue; `Claude · in background` while a main turn runs, same card and place). The "Agents" pane and the Desktop band list it first, ahead of every other agent |
| Idle | `◆ Claude · done` (grey line, `✓`), **kept until the owner's next prompt** |

- Waiting card content: the main model; what it waits on as the mission; at the right `≈%` (elapsed over the estimate, held at 99% until done, then `≈99% · over estimate` in place of the time left; only 15 s after the estimate, within that grace it keeps the % and the time left). Never while it waits on an agent, whose own card carries it.
- Line 3 is Haiku's phrase for what Claude does (`▸ Revisando los hooks`, at most one call every 30 s after new calls; the latest call's label or the prompt until the first lands, the process label while waiting) and, once done, the conclusion of the last answer (`✓ …`, one call per idle moment). A miss leaves the previous text.
- Line 4: `◔ 13% ↻2 14m    10 calls · 2 skills · ●● 3 agents          Σ 28m 03s`:
  - Context share first, its icon filling by quarters and colored softly green `#5f9e6e` under 50% used, amber `#c49a3c` to 80%, red `#c0605a` above.
  - Then, dim, `↻2 14m`: how many times the main conversation was compacted this session and how long ago the last one was, in whole minutes (`<1m`, `14m`, `1h 02m`; it moves only when the card redraws). Nothing shows before the first compaction, except `↻0` while the context is above 80%. A compaction of a subagent, a skipped one and a precompute do not count.
  - Then a gap and the dim counts of the whole request, one dot per model family the agents used.
  - The session's busy time, from the second second on, at the far right: `space-between` on the Svg surfaces, spaces on the terminal (one line, same order). The session's tokens are in `/agents-debug`.
- No model call is a turn sample.

### Wait card

The main agent's waits are one card for all of them.

- Detail examples: `bash · in background` (the label stays in the mission, never repeated), `waiting for check-runner · bash in background`, `waiting for 2 agents`, `2 background processes`; plugin prefixes stripped.
- Elapsed since the earliest wait. Estimate, progress and icon from the process whose estimated end is latest, none when only agents are waited on.
- What it waits on reads as the call's `description`, else, once at launch, Haiku's plain phrase of at most 8 words for the command (language: see [Haiku phrases](#haiku-phrases-for-commands)).
- Cost: each wait costs one estimate call (plus one for a missing label), and one per turn end.
- With no estimate the card draws the empty track only.
- A subagent's card waiting on its process uses that process's estimate. An agent that ends its turn with open waits records no sample.

### Estimates

**At launch** (a wait, main's or a subagent's, and an agent's spawn), one Haiku call receives the text (description, command or brief, and a stated duration if one parses) together with the similar past runs (up to five by word overlap, with their durations, or `none`) and answers `minutes: N`, read strictly; its answer is the estimate.

**Until it answers**, the card shows the best deterministic value:

1. A stated duration (`sleep 290`, "Wait 5 minutes", "2–3 horas" → midpoint, read without a model).
2. Else the median of similar finished runs: the last 50 `{ summary, durationMs, at }` kept across sessions in `$.store`; similar means a word overlap (Jaccard over words of 3+ letters, stopwords out) of 0.5.
3. Else none.

Finished runs under 20 s teach nothing.

**Icon** (one dim character before the right datum; says what Haiku saw): `✦` a stated duration, `⟲` similar runs, `?` neither.

**Claude's own last message** overrides it when it states a duration ("unas 2–3 horas" → 150 min): read once by Haiku when the turn ends and applied to the waits that turn started, `✦`.

**Re-estimates**:

- Haiku is asked for the minutes that REMAIN (`minutes: N`); the total is elapsed + remaining. They run from the clock tick (never a draw), at most every 30 s per item.
- When: at 50% and 80% of the current estimate and every tenth of it (5 to 20 min) after that (not for a stated or message estimate), and, once past the estimate, in an overdue wording (answers there only lengthen).
- An agent's ask also sees its task list and recent calls, and a percent only when it is real (task list or Haiku's `≈%`). A wait's ask never gets one, only the elapsed time.
- A progress answer counts only if it differs 20% or more from the current total, blended 50/50 with it.
- The percent never goes down when an estimate changes (it runs from the percent shown then to 99% at the new end).
- An answer older than the latest ask is dropped.
- `/agents-debug` lists variant, Haiku's remaining and the total.

### Subagent background shells

- A subagent's background shell (an owned wait) ends when the subagent, parked on it (`backgroundWakesOwner`), is woken: the message that starts its turn names the task (`<task-id>`).
- A shell that dies with the subagent's final response (`backgroundEndsWithFinalResponse`) makes no wait.
- Safety net, for an owned wait whose agent has ended, with no sample recorded: the main loop gets a notification naming it; or it outlives max(2 × estimate, estimate + 10 min).
- A rule that dropped it when a main turn ended after the agent completed was removed: a subagent completing while its command runs is the normal case.

### Step plans for long agents

Long agents show steps instead of a percent (`hooks/plan.tsx`, switched by `PLAN_ENABLED`; deleting the file and its call sites removes it). The agent's own task list wins over the plan, and waits and the Claude card never get one. `REPLAN_ENABLED` (`plan.tsx`) turns off the replan alone.

**Building the plan**

- When an agent's first estimate is over `PLAN_MIN_MS` (5 min), one Haiku call splits the work into 3 to 6 steps with minutes and a criterion (strict `N. <title> — M min — done when: <criterion>` lines (`listo cuando` is read too), the criterion optional, else no plan and the usual `≈%` card).
- The build asks for criteria a tool call can show (a file edited or created, a command or test run, a report written) and shows Haiku the real steps of similar runs (`real steps: Read 2 · Test 5`).

**Card**

- Reads `<current step, dim, 26 chars, up to 38 when the header has room> 40% · ~8 min` (`99% · finishing` once all are done while it runs).
- No `X/Y` count; the percent is the whole run's, the same value the bar draws.
- The bar is step time over plan time and never goes back.

**Checks** (Haiku only answers whether the current step is done; code owns the time)

- Event-driven triggers, all at least 1 min after the last check:
  - A call whose words match a later step's title or criterion better than the current one's.
  - Thinking after a run of calls.
  - The agent's own text pointing at a later step.
- An `overdue` check once the step is 15 s past its end, backing off 30 s, 1, 2, then 4 min (after a growth the new end plus the grace, at least 75 s away, comes first).
- A 5 min ceiling without any check.
- Cost: one check per event or overdue backoff step, plus at most one replan per advance, Haiku only.

**The check call** (`askDone`, 120 tokens, 15 s)

- Receives: the mission, the current step with its `done when` criterion, the next step, an activity summary (reads, edits, creations, commands, tests since the start and since the step began), the last 8 calls, the agent's last 3 text blocks (`<agent_says>`, 300 chars each, labelled a claim, not proof) and the thinking state. No minutes, previous step or calendar.
- Answers evidence first, then the verdict: `evidence: <quote or none>` and `done: yes|no` (`evidencia:` and `terminado: sí|no` are read too).
- A `yes` advances exactly one step and only if calls were added since the last check and the evidence shares a word with the calls (`none` or an announced plan is downgraded to `no`). A fast following step is caught by the next check, 1 min later.
- An overdue check that does not advance (a `no`, an ungrounded or call-less `yes`, a timeout or an error) lengthens the step in code to end `max(1 min, half the time already in the step)` after now, so the time left never sits at `~1 min`; the percent never goes back.
- A finished step fixes its real time and the steps still to run are scaled by real over estimated time, 1 to 3: it only lengthens what remains.

**Replan** (`askReplan`, 400 tokens, 15 s)

- Runs after an advance (not within 2 min of the previous one) and only when a step follows the new current one; a separate Haiku call rewrites the steps after the current one: titles, criteria and the split.
- Its minutes are a split, scaled to the old pending sum, so the total and the percent do not jump. `ninguno` keeps the plan; the plan has at most 8 steps.
- The answer applies only if no later check moved the plan since (`seq`, `done`).
- An advance that lands while a replan is in flight gets one more replan once it ends. Overdue checks never replan.

**Samples**: a planned run that ends well (`done`) while on its last step stores `steps: { title, estMs, ms }[]` in its `agent-samples` entry (older entries without it stay valid; malformed ones lose only that field).

**Debug**: `/agents-debug` logs each plan build and check.

### Haiku phrases for commands

- **Language**: every phrase, plan and label Haiku writes follows your `language` setting; with none, the language of your latest recognized prompt (Spanish and English are recognized locally and only named; while neither has been recognized, a sample of at most 300 characters, `<` and `>` removed, goes as text never to be answered); with neither, English. Prompts of 1 or 2 words, slash commands and prompts that are not recognized do not change a language already recognized, so a third language after Spanish or English needs the `language` setting; a Spanish prompt that quotes a long English log reads as English until the next prompt.
- After a reload the sample is forgotten until your next prompt (English meanwhile). A command's cached phrase keeps the language it was written in.
- The mod's own labels (`Claude · working`, `finishing`, `over estimate`, `Agents`, ...) are English whatever the setting.
- Words are matched only on natural-language text (a Bash call's description or Haiku's phrase for the command, cached by command text and retried once after ~5 s; if both fail the check is hinted directly, and other tools never hint).
- Haiku's phrase states the command's effect (not the wrapper):
  - A command that runs an interpreter on an inline body (heredoc, `-c`, `-e`) shows `Script: <phrase>` (the tag is display only, the plan matches the bare phrase).
  - One that runs a script file shows `Runs <file>` with no Haiku call.
  - A command over 1500 chars is sent as its first 1000 and last 450.
- `/agents-debug` adds `translations: ok= retried= failed= cached=` and, after any failed try, `tries failed: unanswered:<reason>= cut= filtered= error=`.
- A reply counts as cut only when it reached `maxTokens` plus the 2048 thinking tokens the host adds for current Haiku, or when its own text could have used `maxTokens`. Reason: `output_tokens` counts the thinking, so comparing it with `maxTokens` alone dropped whole one-line answers (14 of 22 translations, 2026-11-06). The same rule serves mission lines, wait labels and group summaries.

### Unverified against a live session

- The cards were not yet seen drawing on Desktop and VS Code (open, [`docs/mods-surfaces.md`](https://github.com/Mili-ssm/Agent-Skills/blob/main/docs/mods-surfaces.md)).
- How the woken turn's text is framed (subagent background shell).
- The notification's `<task-id>`/`<status>` tags are read from its text (open, [`docs/mods-surfaces.md`](https://github.com/Mili-ssm/Agent-Skills/blob/main/docs/mods-surfaces.md)).
- That `session.append` rows with an `agentId` and `door: 'response'` (the source of the agent's text for checks) arrive for subagents; `/agents-debug` check lines carry `said=N` (0 across planned runs means the host sends none).

## Limits and open ideas

### Similarity between tasks

Similar runs, plan hints and sibling plans compare **terms** (`hooks/terms.ts`), still by Jaccard overlap so the thresholds (`0.5` same kind of work, `0.2` listed to Haiku) keep their meaning:

- Terms: lowercase, accents folded, Spanish/English stopwords out, light stemming (plural, gender, common verb and derivation endings), and a bilingual synonym table (`SYNONYM_GROUPS`: tests↔pruebas, reescribir↔rewrite, leer↔read, …). Accepted collisions: casa/caso, data/date, test/tester.
- Keywords: the first estimate call at spawn also asks Haiku for 5–8 English keywords (`keywords:` line), stored with the agent's sample (shell-command waits do not ask for them). Similarity is the higher of the summaries' overlap and, only when both sides have keywords, the keywords' overlap, so keywords can raise a score but never lower it. No extra call.
- Step evidence (`isGrounded`) compares literal words, not terms: with synonyms merged, narration such as "leeré" would count as a Read call.

Decided against or deferred (2026-12-01, evidence in [the plan](https://github.com/Mili-ssm/Agent-Skills/blob/main/docs/superpowers/plans/done/2026-12-01-tool-fold-handback-and-split.md)):

| Option | Status | Why |
|---|---|---|
| Haiku as judge over the top ~5 lexical candidates | rejected | No source shows a small-model judge beating lexical matching on short texts; one more call and its latency per lookup; temperature-0 runs varied up to 15% |
| Character n-grams | deferred | Evidence for short texts is inferred, and they change the thresholds' scale |
| Local embeddings in a child process (`$.process.spawn`: Node + transformers.js with a multilingual model such as multilingual-e5-small, or Ollama), or an external embedding API via `$.http.fetch` (Anthropic has none; e.g. Voyage) | deferred | The mod API (`$.model.complete`, `$.model.classify`) has no embeddings and hooks have no `WebAssembly`. Local: no data leaves the machine, but it needs Node/Ollama on the host, a one-time model download and a warm-up. External: a key, and task text sent out |

### Sibling plans

Sibling agents launched together with near-identical briefs (e.g. 5 issue reviewers, 2026-11-03) got different plans (4 vs 5 steps, different titles and minutes): each spawn made its own Haiku plan call, and `$.model.complete` takes no temperature. Now (`hooks/sibling-plans.ts`) a run about to ask for a plan reuses a sibling's instead when all hold:

- same agent type, spawned within `SIBLING_WINDOW_MS` (60 s);
- briefs scoring ≥ `SIBLING_SIMILARITY_MIN` (0.6) on the similarity above;
- estimates within `SIBLING_ETA_RATIO_MAX` (2×) of each other: steps sized for a much shorter or longer run no longer describe the work.

A sibling's ask still in flight is awaited, not repeated. The steps keep their titles and criteria, with minutes rescaled to the run's own estimate (≥ 1 min each); if the sibling's ask fails, the run asks on its own. `/agents-debug` logs `plan reused from <id>`.

Variation between siblings with different scopes (different issue sets) is expected and not a defect. Trade-off: a shared plan saves calls and makes cards comparable, but hides real differences between briefs; the similarity threshold bounds that.

Open options: (b) cache plans by brief summary across sessions, like `agent-samples`; (c) a fixed skeleton per agent type (read · do · verify · report) with Haiku only filling titles and minutes.

Privacy: [what it reads, stores and sends](https://github.com/Mili-ssm/Agent-Skills/blob/main/PRIVACY.md).

## Install

```bash
claude plugin install tool-fold --marketplace Mili-ssm/Agent-Skills
```

In a cloud environment, list it in `AGENT_SKILLS_MODS` (for example `AGENT_SKILLS_MODS="tool-fold"`): [`scripts/cloud-setup.sh`](https://github.com/Mili-ssm/Agent-Skills/blob/main/scripts/cloud-setup.sh) installs the mods named there. Update it like the other plugins ([Update](https://github.com/Mili-ssm/Agent-Skills/blob/main/README.md#update)).

The mod hooks API may change between Claude Code releases; a failing hook is skipped and never blocks a session (ADR 0011).

## Develop

From the repository root:

```bash
claude plugin validate plugins/tool-fold
claude plugin test plugins/tool-fold
claude --plugin-dir plugins/tool-fold   # once: lays its types and tsconfig (git-ignored)
tsc -p plugins/tool-fold
```

Which surfaces the UI tests mount on: see [Develop](https://github.com/Mili-ssm/Agent-Skills/blob/main/README.md#develop).
