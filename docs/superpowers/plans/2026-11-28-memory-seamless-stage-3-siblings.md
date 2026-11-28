# Memory seamless, stage 3 remainder: sibling updates

Status: waiting for its trigger (checked 2026-11-28: 0 of 20 unattached notes on covered topics, no contradicting pair reported) · Date: 2026-11-28 · Parent: [seamless plan](2026-11-17-memory-seamless.md), stage 3

**Goal:** when a note joins a synthesis part, its siblings in that part are kept in step: they gain a link to it, its evidence where it confirms them, and a contradiction pair where it disputes them, never a rewritten claim; one undo per step.

**Why it waits.** The owner accepted a reduced stage 3 on 2026-11-27: the attachment path shipped (`mem synthesis integrate`, `mem-integrate`, since 0.22.0 also a `mem-auto` step) and sibling updates were deferred until notes need them. No source measures the error rate of sibling updates (seamless plan, A-MEM row), so the step is built only against real demand. The build history, rulings and limits of the shipped part are in the [stage 3 task plan](done/2026-11-26-memory-seamless-stage-3-integration.md).

## Trigger (reopen when either holds)

| Condition | How to check |
|---|---|
| 20 or more unattached notes on covered topics | `mem synthesis integrate --candidates` (count the `notes` of every entry) or `mem curate --notes` |
| The owner meets two notes of one part that contradict each other with no pair in the queue | owner report |

Until then the automatic run keeps attaching notes, so the count can stay low; a re-check belongs to any session that touches `mem-integrate` or the backlog row.

## Tasks (outcomes; detail them when the trigger fires)

- [ ] **`mem note link A B`** (old Task 3): a logged, undoable link between two notes; `mem-integrate` records both handles in its group. Check: link, undo and `mem check` tests; the group lists A and B.
- [ ] **Note-handle sources and contradiction pairs** (old Task 4): a note handle may be the `source` of a confirm or dispute mark (resolved at write time and in `mem check`, since `notes` validators hold no store root); contradiction pairs are a frontmatter handle list like `distinct_from`, written through the logged note edit (pre-mortem amendments 4 and 5). Check: `mem check` passes on such notes; a dangling handle after a rename is reported.
- [ ] **Sibling session in `mem-integrate`**: a third read-only session proposes sibling verbs per attached note; Python turns them into fixed commands (the `plan_commands` pattern, old Task 5) and applies them as one group per synthesis inside the same budget, intent and retry rules as stage 5. Check: fake-session tests for each verb, refusal of anything outside the fixed commands, undo.
- [ ] **Trial, then enable**: a store copy with seeded notes that confirm, extend and contradict a sibling (seed label `contradicts-sibling`, restored from old Task 8). Kill on any changed claim, any wrong pair or link, or an unbacked evidence line. Enable in `mem-auto` only after it passes, under the owner's USD cap.

## Out of scope here

Automatic web contrast in `mem-auto` is a separate owner decision (seamless plan, stage 5 rule: widening what the web session reaches comes first, and the owner sets how far note claims may go to a web search).
