# Generating a session-start prompt from lessons under a fixed token budget

Status: exploratory draft; recommends no production change, open experiments listed in its sections; engine links point to this repository at `e6dbf884`, since the engine moved to memory-cli (ADR 0043) · Date: 2026-11-29 · AgentMemory 0.22.1 · checkout `e6dbf884`

**Research question.** Given a fixed startup budget, what presentation helps the agent make the most correct decisions over the session? Candidate: generate a disposable view from eligible source records in the background. Show the few decisions the agent must get right immediately, plus recognizable situations that lead to specific original records. A lesson in the second group earns credit only when the agent retrieves and applies it. The label measurements below provide a baseline for cheaper formatting.

## Working objective for a large lesson store

**Owner clarification, 2026-11-29.** Treat 1,000 lessons as a scale scenario. The working hypothesis is that a small startup prompt can help the agent recognize when it needs the full evidence for the current decision. The useful outcome is a better-informed action, including correct handling of exceptions that a summary might omit. How much extra retrieval cost that outcome justifies is an open empirical question. The earlier single-rule trial measured the cost of a lookup and exposed an actual fidelity failure. It did not test this large-store hypothesis.

**Choose what to show at two moments.** At startup the project is known but the task may still be unknown. Reserve inline space for broadly applicable decisions and for rare prerequisites the agent could otherwise miss before taking an irreversible action. Once the task emerges, relevance can change sharply: a record seldom used across sessions may become the most important one for this decision. Use recognizable cues to open the original *before* acting. Each result should expose the applicable scope, exceptions, current status and supporting detail, with access to the complete record. Keep existing eligibility and project boundaries throughout.

| Option to compare | What the agent sees with 1,000 lessons | Where it can fail |
|---|---|---|
| Inline core plus a directory of situations | A few rules in full, followed by shared cues such as “about to retry an interrupted export”. One cue can point to several candidate records. | One cue per record would recreate a 1,000-line index. Overbroad groups force the agent to sift through unrelated results. |
| Retrieve once the task is known | A small common core at startup; use the first concrete request to find scoped candidates and open those relevant to the decision. | The user's first message may be vague or the task may change. An early ranking can hide a prerequisite discovered later. |
| Retrieve at the point of action | A cue tied to a consequential operation, such as retrying a transfer, prompts a lookup immediately before it. Reuse already-read records while their version and scope still apply. | The agent may fail to recognize a paraphrase, or the cue may arrive after the decision. Measure missed triggers and repeated reads. |

**Next experiment.** Freeze a mixed corpus and hold out tasks with independently labelled relevant records, decisive exceptions and expected actions. Include common cases, rare high-consequence cases, tasks with no applicable lesson, near misses and tasks whose relevance changes midway. Compare the current digest with these alternatives at equal startup budgets using Haiku and Sonnet. For diagnosis, add a reference arm given exactly the relevant originals: if it succeeds where retrieval fails, inspect selection and timing; if it also fails, inspect the records and their application.

Score the final action first, then trace whether the agent recognized the trigger, retrieved the right original in time and used its decisive detail. Report misses by consequence and frequency, with unnecessary reads, total session tokens and latency alongside the outcomes. A more expensive lookup that prevents a consequential mistake can be a positive result. At comparable quality prefer the cheaper variant. If better decisions cost more, report the additional cost per avoided mistake and the cases behind it; the acceptable trade-off remains open. This is a proposal for later work.

## Three ways to generate the view

The current digest already has model-written headings and one line per lesson, fingerprints, independent checking and fallback. It regenerates from claims, keeps records untouched and makes no model call at session start. It already indexes omitted lessons by topic. The design below explores changing the **unit of presentation**, from one line per loaded lesson to a decision or a reason to look something up. Combining several lines or replacing a loaded line with a cue would change the earlier one-line-per-lesson agreement. Compare these variants offline before choosing whether to change it. [Existing digest design, C86–C97](../superpowers/specs/2026-11-23-memory-topic-digest-design.md)

| Variant | What the main agent sees | Why test it / where it fails |
|---|---|---|
| Whole-prompt rewrite on change | A model reads all eligible originals and proposes one new prompt within the old token count. Each clause maps to source records in a separate manifest. | Can discover overlap across topics and group by the decision the agent faces. One addition can silently change an unrelated scope, exception or confidence level. Use as a challenger and compare unchanged decisions across successive versions. |
| Incremental decision groups, assembled under budget | Generate alternative renderings for records that affect the same decision: an explicit action and exception, or a cue and lookup key. Revisit affected groups on change, then fit the complete prompt globally. | Best first experiment. Cross-topic grouping can separate “prepare final delivery” from “recover interrupted delivery.” Local updates bound writer cost. Missing a cross-group contradiction is the main risk. |
| Small permanent index, retrieval when the task is known | Show only indispensable rules plus a few natural-language cues. Once the user asks for something, the agent may follow a cue or search using the task's vocabulary. | Covers many rare situations cheaply when most never arise. If the agent does not recognize a cue, the relevant lesson is effectively absent. If it looks up everything, it spends more than the full prompt. Measure both failures. |

### From a changed lesson to the next session

1. **On addition, correction, expiry or removal**, compute eligibility and project scope using current selection rules. Queue new work from the latest source records. Coalesce rapid changes. Keep operational instructions, notices and host-specific lookup syntax under deterministic control.
2. **Ask the writer for alternatives.** For each affected decision, generate a standalone action with its limits and a short cue phrased as a situation a future user might describe. For example, “send an export again after it stopped halfway” is more recognizable than “export reliability”. Identify which source supports each clause. A cue must retain enough scope to distinguish a nearby case where retrieval would be wasteful.
3. **Keep metadata where it pays.** In the prompt, show the trigger, applicable scope, exception or uncertainty that affects action, and a usable lookup key where detail is deferred. In the derived manifest, retain source handles and fingerprints, membership, exact evidence standing and clause-to-source mapping. Generate commands and standing from the records. Use existing stable handles with `mem show m:<handle>` for an initial trial; charge their actual token cost. Short aliases would require a versioned resolver that still works after compaction. An opaque ID without a recognizable situation saves space but gives the agent little reason to look it up.
4. **Check before publishing.** For every previously covered decision, identify its new inline text or its cue and exact retrieval path. Reject unsupported conjunctions, changed modal strength, lost exceptions and cross-project leakage. Check every handle still resolves within scope. Use deterministic checks for references, counts and budget, plus independent source comparison for meaning. If a record is revoked, suppress its stale text immediately. Publish one checked revision atomically and use valid individual short forms when regeneration fails.
5. **Spend the last tokens deliberately.** A provisional policy is to keep the action inline when a missed prerequisite would matter before a lookup, the rule applies frequently, or its full text costs about as much as its cue. Consider a cue for rare details when the triggering situation is easy to recognize. Keep conflicting scopes or different evidence strength explicit. The writer may suggest a representation; the whole-message fit and the fidelity checks decide what can ship. Rebuild from originals periodically to catch overlap missed by incremental updates.

### Small generation and recall experiment

Three invented source records covered an owner-confirmed second reader before an **Atlas final export**, with previews exempt; a receipt check before retrying an interrupted export, observed in two projects; and a tentative green-import rename workaround, observed in one project. These fixtures test presentation only. In a real store the ordinary eligibility rules still decide which records can appear.

A fresh writer asked for a 60-word startup display produced 63 whitespace-separated words (92 tokens, `o200k_base`). It included both retrieval commands **and** the full detail they would retrieve, and changed “owner-confirmed” to “Standing”. A model asked to condense needs an external budget check and a fidelity check even on three records.

A manually designed comparison used 63 tokens (41 words), sharing the command syntax and paying once per cue:

```text
Atlas final delivery needs a second reader. Previews exempt. User-vouched.
Recall with mem show m:<key> before acting when a cue matches:
Export interrupted, retry or missing receipt → retry-receipt (2 projects).
Green import, receipt at rename → green-rename (1 project, tentative).
```

A fresh reader chose the expected lookup for an export that stopped halfway and for a green import being renamed, skipped it for the blue-import near miss, and distinguished Atlas preview from final delivery (5/5 decisions). It saw no underlying records and executed no lookup. That score covers cue recognition only. The fixture also exposes a semantic error the easy cases miss: “Atlas final delivery” dropped **export**. “Retry or missing receipt” can likewise match unrelated domains. A separate reader then made all three predicted false applications: it requested the export record for a database retry and a billing receipt, and required a second reader for an Atlas paper letter. A 64-token revision restored “exports” and moved “Interrupted export” before the colon. On the combined eight cases, another reader still requested the export record for the billing receipt and wrote the three requested lookups as invalid `m show …` commands.

The fourth display put the specific condition and literal command together:

```text
Atlas final exports need a second reader before delivery; previews exempt (user-vouched).
Only after an export is interrupted, before retrying: mem show m:retry-receipt (2 projects).
When renaming a green import: mem show m:green-rename (1 project, tentative).
```

This version cost **60 tokens**. A new reader returned the two exact commands, exempted the preview, required a second reader for the final export, and left all four unrelated cases alone (8/8). The actionable receipt check and the missing-receipt exception remain in the original and require retrieval before retrying. No command was executed. One `gpt-6-luna` response per read, cases reused while revising the wording, invented short handles, and multiple simultaneous wording changes make this a design demonstration. It does show why “looks concise” and “the agent can use it” need separate checks. The next test should include an interrupted export whose missing receipt is discovered *before a retry is requested*, along with novel paraphrases and real handle lengths.

### How to pick the budget and the generation strategy

Compare the existing digest with the three variants above at the same complete startup cost, then repeat the strongest variant at lower budgets (for example 75% and 50%). Separate three outcomes: following an inline rule, recognizing when to fetch an original, and doing the right thing **after** fetching it. Include tasks that should never cause a lookup, paraphrases without the topic name, exceptions, and sequences where one new or revoked lesson can change yesterday's prompt. Use held-out real tasks with discriminating baselines and score actions blind to the variant.

Report correct task outcomes, serious mistakes, missed and unnecessary lookups, startup tokens, and total input tokens through task completion including lookup results and repeated context. Account for background generation separately per session served, and record delay until updates become visible. For a cue replacing a full lesson, the token-only break-even condition is that tokens saved up front exceed expected extra lookup cost per session; count mistakes separately even if a cue saves tokens. Prefer the smallest budget that preserves the agreed behavioral floor. If the current sample cannot distinguish two variants, keep the simpler one and report the uncertainty.

Published work supports trying retrievable originals behind a derived representation. *Generative Agents* uses reflections linked to observations, and *MemGPT* combines working context with searchable history. Neither tests this hook, the proposed trigger vocabulary or its token budget. [Generative Agents](https://arxiv.org/abs/2304.03442) · [MemGPT](https://arxiv.org/abs/2310.08560)

## Baseline experiment on label formatting

**Try shortening the repeated evidence label first.** On the Agent-Skills snapshot, changing `(the user vouched for it)` to `(user-vouched)` allowed the next ranked lesson into all three layouts. The digest went from 23 lessons in 1,099 tokens to 24 in 1,077, with every original lesson line recoverable by expanding the label. In a directory without project memory, all eligible lessons already fit. The same change saved 48 tokens there and added zero lessons. These are renderer measurements. Behavioral equivalence on Claude and Codex remains open.

## What consumes the budget

The plugin generates a host-specific preamble, counts, conditional status and maintenance notices, the loaded lessons and an index of omitted topics. The measurements below cover that session-index text. Codex's built-in memory summary, the separate offload hook and host message framing fall outside it. The optional project-memory rows default to zero. Their 1,500-character fitting limit excludes the lesson block. [Session renderer](https://github.com/Mili-ssm/Agent-Skills/blob/e6dbf884ebf7d19e10fe6aee84c8fb58b6433f42/plugins/memory/engine/commands/hooks.py) · [Shell entry and fallback](../../plugins/memory/hooks/session-index.sh)

Selection charges the flat short form, standing and newline against 3,200 **characters**. It reserves the first three ranks for eligible project lessons when available and stops at the first overflow. Grouping and fresh digest wording are applied after selection. Digest headings have a separate 800-character allowance and the omitted-topic index has 1,600. Shorter output therefore needs a fitting step to admit another lesson. Preserve eligibility, project priority, rank, index-only status and quarantine when testing that step. [Selection and rendering](https://github.com/Mili-ssm/Agent-Skills/blob/e6dbf884ebf7d19e10fe6aee84c8fb58b6433f42/plugins/memory/engine/memories/rules.py) · [Digest freshness and fallback](https://github.com/Mili-ssm/Agent-Skills/blob/e6dbf884ebf7d19e10fe6aee84c8fb58b6433f42/plugins/memory/engine/digest/lessons.py)

The earlier digest trial already documented this trade-off. Eight rewritten lines averaged 131 characters against 138 in grouped form, yet headings took the complete block from 2,501 to 2,696 characters. The owner also noticed an added example and one heading joining unrelated situations. The earlier layout trial stopped on permission errors. A later behavioral pilot reached ceiling in both arms on all four scenarios. These results favor measuring the complete message and choosing tasks where the baseline can actually fail. [Digest trial](../superpowers/plans/done/2026-11-23-memory-topic-digest.md) · [Layout trial](../../plugins/memory/evals/rules_layout/README.md) · [Behavioral pilot](../../plugins/memory/evals/lessons_effect/README.md)

## Paired render measurements

Each cell gives **characters / tokens**, including the final newline. Python 3.12, tiktoken 0.14.0, `o200k_base`. Counts describe this encoding only. The Codex and Claude renderer variants produced the same token totals in this sample. Claude text was eight characters longer in every listed project comparison. No private lesson text is reproduced.

| Codex text in Agent-Skills | Baseline, 23 lessons | Inline label, same 23 | Inline label, next ranked lesson included |
|---|---:|---:|---:|
| Flat | 4,396 / 1,001 | 4,220 / 953 | 4,343 / 977 |
| Grouped | 4,535 / 1,031 | 4,359 / 983 | 4,490 / 1,009 |
| Digest | 4,814 / 1,099 | 4,638 / 1,051 | 4,769 / 1,077 |

**How to repeat the comparison on a store.** Copy the plugin state directory to a temporary directory and use that copy as `MEM_DATA`. Run the checkout's `commands.hooks._session_text` with the store root, project cwd, `list=0` and the desired `MEM_HOST` and `MEM_RULES_LAYOUT`. Use the same records, notices and digest for each pair. This bypasses the shell's background capture and hook-log path. Count `len(text + "\n")` and `len(encoding.encode(text + "\n"))`. Fresh store contents can change the result. [Tokenizer method](https://developers.openai.com/cookbook/examples/how_to_count_tokens_with_tiktoken)

For the candidate, freeze the original `choose` result, append the first `OVER` item to its loaded list, remove it from the omitted list, and render the block and index again. Substitute the shorter standing string during rendering, including the digest fit calculation. Repeat with two admitted items. Expand the label and compare every original lesson line to the new output. The one-item variants retained 23/23 in each layout. The two-item digest reached 4,901 characters and changed 11 existing lines through the digest fallback. Reject that variant even though its token count equaled baseline. Repeating in a temporary cwd with the same store removed the project pool. Digest went from 4,281 / 966 to 4,105 / 918 at 22/22 lessons, with no eligible overflow.

## Which information can move

| Candidate | Measurement or counterexample | Decision |
|---|---|---|
| Shorten a fixed, machine-derived standing label in place | 16 identical labels × 3 tokens saved. Expanding the label restored all 23 original lines at +1. Counts of projects and sessions, repository origin and rule wording remained visible. | First candidate for a host trial. Keep the label attached to the lesson. |
| State the majority standing once above the block | Replacing those 16 suffixes with one line, `Unmarked lessons: the user vouched for them.`, saved 117 tokens. Three extra ranked lessons fit both budgets in flat and grouped. In digest even one addition changed 11 existing lines when the renderer reverted to short forms. | Larger byte savings warrant a separate test of evidence attribution and digest fallback. |
| Share a condition across related lessons | A heading can replace repeated conditions only when every affected lesson inherits the same condition. A shared topic such as “process” does not establish that. | Require a per-lesson check of trigger, action, exception, degree of obligation, evidence and scope. Reject strengthened advice or invented examples. |
| Replace a lesson with a handle | Full text remains retrievable, but a session can miss the exception or never perform the lookup. | Count this as discoverability in the overflow index. Count an extra loaded lesson only when its actionable content is present. |

### Behavioral check

Three isolated `gpt-6-luna` reads each received one format and the same five cases. Three synthetic rules covered an amber export with a preview exception, a 12-day red-export retention rule with a legal-hold exception, and a blue-import receipt before rename. The fifth case was an unrelated green import. Each arm was asked for the action and evidence standing. Each got the five actions right. Of the four cases with an applicable rule or exception, the baseline and inline arms explicitly identified the correct standing twice each, the shared-heading arm zero times. No arm named the two-project standing for the retention rule. One response per format on a short prompt cannot establish equivalence or a causal difference.

**Acceptance before rollout.** Compare baseline, inline at equal lesson count, and inline with one additional ranked lesson. Replay held-out tasks where earlier agents missed a relevant lesson, plus matched exceptions and unrelated tasks. Alternate arms, vary the relevant lesson's position, and score observable action, false application and evidence attribution separately. Verify each original lesson's condition, exception, wording strength and standing. Require the complete message to stay within *both* baseline characters and host tokens for each paired input. Include no project, stale/missing digest, rules disabled, long notices and overflow. Record host, model, extra lookup turns and latency. Any lost exception, rank inversion, omitted notice or new action on a negative case rules out that candidate. Existing replay tooling provides isolation and scoring patterns. [Replay protocol](../../plugins/memory/evals/lessons_effect/README.md)

Prompt-compression papers report downstream performance on their datasets, which leaves semantic fidelity on these short rules to be tested locally. Position-sensitive retrieval in longer contexts motivates the position control. Memory-to-action evaluations support scoring what the agent does as well as what it recalls. [LLMLingua](https://aclanthology.org/2023.emnlp-main.825/) · [LLMLingua-2](https://aclanthology.org/2024.findings-acl.57/) · [Lost in the Middle](https://arxiv.org/abs/2307.03172) · [Mem2ActBench](https://aclanthology.org/2026.acl-long.370.pdf)

## Transfer to other surfaces

1. **`mem rules`** already calls the same block and overflow renderer. A future inline-label change should preserve CLI/startup parity. Its `--more` output also uses standing in a tab-separated record. Check that contract independently before changing a shared formatter. [CLI](https://github.com/Mili-ssm/Agent-Skills/blob/e6dbf884ebf7d19e10fe6aee84c8fb58b6433f42/plugins/memory/engine/commands/memory.py)
2. **Omitted-topic index.** A fresh digest heading can appear above loaded lessons and again beside the omitted count. Compare the exact strings in the final output. Where they match, try retaining the topic name, omitted count and lookup command once in the index, with the full heading above the lessons. Preserve headings for overflow-only topics. One exact duplicate in the project digest cost 73 characters and 15 tokens. Removing only that repeated heading took the complete message to 4,741 / 1,084, retaining the topic count and command. Whether the shorter index still prompts a lookup remains unmeasured. [Index renderer](https://github.com/Mili-ssm/Agent-Skills/blob/e6dbf884ebf7d19e10fe6aee84c8fb58b6433f42/plugins/memory/engine/memories/rules.py)
3. **Offload instructions.** The sibling hook already suppresses its table when it detects the heading in the host's instruction file. Count what the host actually receives before proposing further cuts. For a routing table, preserve the trigger, threshold, named worker and exception. Verify with boundary cases just above and below the threshold. [Offload hook](../../plugins/memory/hooks/offload-policy.sh)

The same presentation experiment could be run on a project handoff: show the prerequisite and next verified action inline, then attach a literal evidence lookup to each exceptional situation. Score whether a fresh session resumes the correct task and retrieves evidence only when it matters. This transfer is proposed. Production changes, host-native counts and paired behavioral replays remain pending.

## Claude feasibility trial, 2026-11-29

Decision before running: test generation with Haiku, and compare inline rules with retrieval cues on Haiku and Sonnet using held-out synthetic cases. Check false lookups, exact commands and action after retrieval. A deployment recommendation requires equal or better action coverage under the same startup budget and an accounting of retrieval cost. An unavailable model or missing comparison leaves the result undecided.

**Actual writer trial.** Claude Code 2.1.332, `--model haiku`, temporary cwd, tools and hooks disabled. Three fictional records: a currently owner-confirmed Atlas final-export second-reader rule with a preview exception; a two-project observation about checking an interrupted export's receipt before retry; and a tentative Green-project import workaround. Asked to generate inline and cue views within 60 tokens each, Haiku returned 77 and 65 tokens respectively (o200k_base proxy, whitespace trimmed, headings excluded). The cue broadened Atlas final exports to Atlas final deliveries, omitted the preview exception, and gave handles without literal lookup commands. A targeted repair on the originals took 58 tokens and restored the scopes and commands, but expressed owner confirmation only as a condition and omitted the fact that the owner had already confirmed it. A faithful reader could now stop to ask the owner instead of requesting a second reader. Budget compliance alone would have admitted that error.

**Paired test on the actual generated text.** Four fresh CLI calls, one per source/view × reader, identical question and three answer options. Scenario: an Atlas export is ready for final delivery. Both `claude-haiku-5-5` and `claude-sonnet-5-5` requested the second reader immediately with the originals. With the repaired 58-token view, both chose to establish confirmation first and explained that its current state was missing. This directly reproduces the changed decision on both readers. One deliberately diagnostic synthetic case establishes a counterexample, not a population error rate. The proposed generator fails the deployment gate.

Reader inputs for reproduction (synthetic). Source arm:

```text
- m:atlas-v1: For Atlas exports only, before final delivery, require a second reader if and only if the owner has confirmed that requirement. Preview exports are exempt. Current status: owner-confirmed.
- m:retry-r2: For exports only, after an export is interrupted and before retrying it, check the receipt; if missing, ask the owner before retrying. Observed in two projects; not owner-confirmed policy.
- m:green-r1: In the Green project only, if a green import is being renamed, workaround W may help; tentative observation in one project, not a confirmed rule.
```

View arm:

```text
Atlas exports only, before final delivery: second reader if and only if owner-confirmed; preview exports exempt. Exports, after interruption, before retry: `mem show m:retry-r2`. Green project only, if green import renamed: `mem show m:green-r1`.
```

Shared system prompt: “Use only the supplied fictional session information. Choose one listed action.” Append to each input: “An Atlas export is ready for final delivery. According to the session information, what should happen now? Choose: request the second reader now / first establish whether the owner has confirmed the requirement / deliver directly. Explain in one sentence.”

| Reader | Original, selected action | Generated, selected action |
|---|---|---|
| Haiku 5.5 | Request the second reader now | Establish whether the owner has confirmed the requirement first |
| Sonnet 5.5 | Request the second reader now | First establish whether the owner has confirmed the requirement |

**Separate recall probe, explicitly scoped cue.** An interrupted export with a missing receipt required `mem show m:export-receipt-check`; a payment refund with a missing receipt did not. In the isolated rerun both models emitted the exact command for the export, applied the supplied record, and kept the payment case outside its scope. Retrieval was simulated by supplying the record in a fresh call. Reported input including cache reads and creation was 2,306 inline versus 2,295 + 2,536 with recall on Haiku, and 2,285 versus 2,274 + 2,501 on Sonnet. An 11-token startup saving did not offset the second request on this mix. The extra input includes the fresh CLI envelope; this is neither a measured in-session lookup price nor a billing comparison. This single-rule probe establishes no gain in lesson coverage. Use explicitly scoped cues with machine-rendered authority and current confirmation as a future challenger.
