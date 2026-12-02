# Memory seamless, stage 3 remainder: sibling updates

Status: done, closed 2026-12-02 without building the tasks: the demand check found no need · Date: 2026-11-28 · Parent: [seamless plan](../2026-11-17-memory-seamless.md), stage 3

**Goal:** when a note joins a synthesis part, its siblings in that part are kept in step: they gain a link to it, its evidence where it confirms them, and a contradiction pair where it disputes them, never a rewritten claim; one undo per step.

**Why it waits.** The owner accepted a reduced stage 3 on 2026-11-27: the attachment path shipped (`mem synthesis integrate`, `mem-integrate`, since 0.22.0 also a `mem-auto` step) and sibling updates were deferred until notes need them. No source measures the error rate of sibling updates (seamless plan, A-MEM row), so the step is built only against real demand. The build history, rulings and limits of the shipped part are in the [stage 3 task plan](2026-11-26-memory-seamless-stage-3-integration.md).

## Demand check (replaces the trigger, owner 2026-12-02)

The old trigger, 20 unattached notes on covered topics, has not fired and is unlikely to: the automatic run attaches or sets aside each candidate. Since 2026-11-28 it ran 5 times on the owner's store and placed no note; on 2026-12-02 one candidate is left. The existing store already holds the evidence: 364 of 394 knowledge notes carry a `part_of`, 95 parts hold two or more notes, about 359 sibling pairs.

1. List the pairs from `part_of` (read-only).
2. A small model labels each pair: confirms, extends, contradicts, nothing. Include seeded pairs with a known label as controls, because an earlier reference audit found 10 and 15 wrong in 100 with Haiku and 3 of 19 flagged with Sonnet (seamless plan).
3. The main model verifies every "contradicts" and a sample of the other labels against the notes.
4. Report to the owner. Build the tasks below if verified contradictions or missing confirmations are common enough to matter (the threshold is written here before the run); otherwise close the stage.

Fixed before the run (2026-12-02; the owner authorized it, cap 3 USD, estimate 1.5 USD):

- **Material**: all 359 pairs (100 already link each other, 259 do not), the claim and the claim section of each note, plus 24 seeded controls: 8 contradictions, 8 paraphrases (confirms), 8 pairs of different syntheses (nothing). Judge: Haiku, read-only, labels hidden, controls shuffled among the pairs.
- **The run counts** when at least 20 of 24 controls and 7 of 8 contradiction controls are right; otherwise it repeats once with Sonnet inside the same cap, and after that the answer is "not established".
- **Build the tasks below** when either holds: 5 or more verified contradictions that no note records as disputed; or 26 or more unlinked pairs (10% of 259) labelled "confirms", with at least 80% of a random sample of 20 of them verified.
- **Otherwise close the stage.** Any verified contradiction goes to curation either way.

### Result (2026-12-02)

| Measure | Result | Threshold |
|---|---|---|
| Controls right | 23 of 24; contradictions 8 of 8 | 20 of 24 and 7 of 8: the run counts |
| Verified contradictions | 0: the one flagged pair is reconciled in its own note ("the two notes do not conflict") | 5 |
| Unlinked pairs labelled "confirms" | 5 of 259; none verified, the count alone is below the threshold | 26 |
| Labels of the 359 pairs | nothing 251, extends 95, confirms 11, contradicts 1, no label 1 (read by hand: unrelated) | — |

Cost 0.27 USD (Haiku). The main model read the flagged pair, the unlabelled one, the 5 unlinked confirmations and 18 other pairs; none was a contradiction. Limits: the contradiction controls were blatant rewrites, so a subtle contradiction can be missed, and pairs of notes in different parts were not compared.

Reopen when the owner meets two notes of one part that contradict each other.

## Tasks (not built)

- [ ] **`mem note link A B`** (old Task 3): a logged, undoable link between two notes; `mem-integrate` records both handles in its group. Check: link, undo and `mem check` tests; the group lists A and B.
- [ ] **Note-handle sources and contradiction pairs** (old Task 4): a note handle may be the `source` of a confirm or dispute mark (resolved at write time and in `mem check`, since `notes` validators hold no store root); contradiction pairs are a frontmatter handle list like `distinct_from`, written through the logged note edit (pre-mortem amendments 4 and 5). Check: `mem check` passes on such notes; a dangling handle after a rename is reported.
- [ ] **Sibling session in `mem-integrate`**: a third read-only session proposes sibling verbs per attached note; Python turns them into fixed commands (the `plan_commands` pattern, old Task 5) and applies them as one group per synthesis inside the same budget, intent and retry rules as stage 5. Check: fake-session tests for each verb, refusal of anything outside the fixed commands, undo.
- [ ] **Trial, then enable**: a store copy with seeded notes that confirm, extend and contradict a sibling (seed label `contradicts-sibling`, restored from old Task 8). Kill on any changed claim, any wrong pair or link, or an unbacked evidence line. Enable in `mem-auto` only after it passes, under the owner's USD cap.

## Out of scope here

Automatic web contrast in `mem-auto` is a separate owner decision (seamless plan, stage 5 rule: widening what the web session reaches comes first, and the owner sets how far note claims may go to a web search).
