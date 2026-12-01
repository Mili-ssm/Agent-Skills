# tool-fold: hand-back report as Markdown, split `agents.tsx` (A8)

**Status** — Tasks 1–12 done 2026-12-01; § Follow-ups open. Started 2026-12-01 on `dev`. Owner chose "report + A8" (2026-12-01). Released in tool-fold 0.2.0 (2026-12-01; minor: new features).

**Why** — On VS Code a subagent's hand-back row showed its report as raw Markdown (`↩ ## Findings`, `|---|` tables), whole, because the mod passed a rewritten text to the engine's `UserMessage` row (plain text) and VS Code reports every row expanded. A8 ([study](../../studies/2026-11-24-project-review.md), backlog): split `agents.tsx` at the next tool-fold change.

## Tasks

- [x] **1. Hand-back as Markdown, folded off the terminal.** On desktop, vscode and mobile a hand-back row is one line `▸ ↩ <agent> · reported back`; its arrow unfolds the report drawn by the API's `Markdown` element. Terminal unchanged (ctrl+o shows the engine's row). Check: `fold.test.tsx` hand-back test asserts the folded line and the unfolded `Markdown` text without framing; `claude plugin test plugins/tool-fold`.
- [x] **2. A8: split `agents.tsx`** into `format.ts`, `runs.ts`, `agent-progress.ts`, `cards.tsx` (study row A8) plus `command-descriptions.ts`, lifecycle hooks left in `agents.tsx`; behavior unchanged. Check: `claude plugin test plugins/tool-fold`, `claude plugin validate plugins/tool-fold` (its type check; `tsc -p` needs the types a `claude --plugin-dir` run lays, absent in this clone): 151 warnings before and after, none new in kind; no file over ~900 lines.
- [x] **3. Docs and records.** CHANGELOG `[Unreleased]`, README hand-back bullet, backlog A8 row, follow-up plan A8 box. Check: `python3 scripts/validate.py`.
- [x] **4. Review.** `agent-skills:skeptical-reviewer` round 1: plan check wording fixed; casts pre-existing (rejected); a message with `from` but no hand-back frame keeps the engine row (out of scope, follow-up).

### Before the release: the remaining tool-fold work (owner, 2026-12-01)

Owner chose ideas (a) sibling plan reuse and (f) cheap lexical upgrades, plus research of current practice; whether to add a Haiku judge (e) or a third option is delegated to the main session.

- [x] **5. Other agents' messages** (`from` set, no hand-back frame) fold the same way off the terminal, labeled `↩ <name> · message`. Check: `fold.test.tsx`.
- [x] **6. Mod API drift + cycles (hooks).** Done: `hooks/reply.ts`; unanswered replies read as empty; cycles left: `cycle`↔`waiting` (`syncTick` touches waiting's atoms), `agents`↔`waiting`, `estimates`→`plan` type-only. Guard every `$.model.complete` reply that may be `{ isAnswered: false }` with no `text`; move the shared reply helpers out of `waiting.tsx` so `command-descriptions`→`waiting`→`agents` closes; break other cycles where moving a pure helper suffices. Check: tests pass; hooks-file type warnings drop to 0 for the `ModelCompleteResult` kind.
- [x] **7. README (D9).** Long bullets (up to ~5,600 characters) restructured for reading; facts unchanged. Check: no line over ~600 characters outside tables; `validate.py`.
- [x] **8. Research: short-text similarity** without embeddings or WASM, Spanish/English, plus LLM judging; decide (e) vs a third option; record the decision in the README limits row (done in task 11).
  **Decision (main session, delegated by the owner, 2026-12-01):** (f) accent folding + light es/en stemming + a small bilingual synonym table, still term Jaccard so the `0.5`/`0.2` thresholds keep their meaning; plus canonical English keywords (5–8) returned by the existing Haiku estimate call at spawn and stored with the sample (no extra call); no Haiku judge (e). Evidence: memory note "stemming gains are small in English but large in rich morphology"; no source shows a small-model judge beating lexical matching on short texts, temperature-0 runs varied up to 15% (arXiv 2408.04667); generating terms once per item (query2doc, arXiv 2303.07678) is the best-supported LLM use, with gains depending on the baseline (arXiv 2309.08541). Character n-grams (McNamee & Mayfield 2004) deferred: evidence for short texts inferred, and they would change the thresholds' scale.
- [x] **9. Test typing** — done: 0 warnings; the fixer left `askPlan` reading an undeclared `text` (ReferenceError on a failed plan), fixed and now covered by the unanswered-reply test (mutation-checked). (~120 `claude plugin validate` warnings in `tests/`), after 6. Check: warning count for tests 0 or each left explained.
- [x] **10. Q8: split `plan.test.tsx` (1,335) and `waiting.test.tsx` (1,197)** by behavior, after 9. Check: same test count, all pass.
- [x] **11. Similarity (f) + chosen judge, then (a) sibling plan reuse**, after 6 and 8. Check: unit tests for accent folding, stemming, synonyms, sibling reuse.
- [x] **12. Review, live check in VS Code, release 0.2.0.** Final review done 2026-12-01 (three narrow reviews; fixes: keywords symmetric, rename/spec/build out of their synonym groups, no `claves:` for shell waits, sibling estimates within 2×, gated sibling tests; 189 tests, 0 type warnings). Released as tool-fold 0.2.0 on 2026-12-01 (#273, release #274). Live check in VS Code passed (owner, 2026-12-01): a hand-back row shows one folded line and unfolds into drawn tables and headings. Sibling-plan pruning stays untested (§ Follow-ups).

## Not in scope

The band seeming to cover the chat end: not a defect (owner, 2026-12-01: the screenshot was scrolled up). Q8 and D9, first out of scope, joined as tasks 7 and 10.

## Follow-ups

- **Mod API drift (found 2026-12-01), fixed in tasks 6 and 9.** `ModelCompleteResult` gained an `{ isAnswered: false, reason: "api-error" }` variant with no `text`; every hooks call site now reads it as no answer (`hooks/reply.ts`), and `claude plugin validate` reports 0 type warnings (151 before).
- **Per-tick slowdown, cause open; continues in the [follow-up plan](2026-12-01-tool-fold-one-row-and-debt.md) task 4.** The test "replay: a truthful Haiku follows the work…" went from 3.15 s alone at HEAD (0.1.2) to 3.9–4.2 s, and past the 5 s default in the full suite (12 files at once); it got its own 15 s budget. All 156 common tests: 29.5 s → 39.7 s. Measured (performance-analyst, 2026-12-01): `clock.advance` 1.0 s → 1.6 s over 48 iterations with identical engine event counts (`clock.every` 1942, `model.complete` 55); ticks registered but returning at once already cost 390 → 582 ms; removing `reestimateAgents` from the tick saves ~0.25 s. Ruled out: module split and accessors, bundle size, duplicate ticks, test mocks, engine op latency, `termsOf`, the `PlanState` contract import, pane rendering (mounted only at the end). Production impact: ~0.6 ms per 1 s tick. Next experiment: time the synchronous part of `checkPlan` and `reestimateAgents` before their first `await`, then stub `checkPlan`.
- **Sibling-plan pruning (600 s): tested 2026-12-01** ([follow-up plan](2026-12-01-tool-fold-one-row-and-debt.md) task 2). Was: the test kit's clock does not advance while a model call is pending; a test needs the fake model to answer before the clock moves.
- **Import cycles left by A8: accepted 2026-12-01** ([follow-up plan](2026-12-01-tool-fold-one-row-and-debt.md) task 3). Were: `agents`↔`waiting` (the dock needs `waitingRuns`), `command-descriptions`→`waiting`→`agents`, `cycle`↔`waiting`, `estimates`↔`plan`.
