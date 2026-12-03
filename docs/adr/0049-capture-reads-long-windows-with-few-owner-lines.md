# 0049 Capture reads a long window even with fewer than 3 owner lines

Status: accepted · Date: 2026-12-03

## Context

- Since the capture trial (plan `done/2026-11-21-memory-capture-trial.md`), a window with fewer than 3 `OWNER` lines is `too short`: no model session, no cost. The rule was a design choice, never measured.
- The owner often starts long autonomous work with one message: a session of an hour or more with two owner lines. Its tail stays unread; the sweep then marks the file read and does not open it again while it is unchanged. In practice the lessons of that tail are lost.
- Measured 2026-12-02/03 on the owner's transcripts since 2026-11-22: 18 unread tails of 10,000 or more extracted characters with fewer than 3 owner lines in about 10 days; 7 of the 11 capture signals need no owner words (`failed_then_passed`, `verified_review_finding`, `plan_changed_by_review`, `delegation_failed`, `rework`, `repeated_tool_error`, `effective_practice`).
- Trial with a pre-registered rule (17 runnable tails, current brief, Haiku, nothing written): 48 candidates passed validation, 17 of 17 tails kept at least one, 15 of 17 at least one a blind Sonnet rater judged useful; useful share 29/48 against 23/48 for 48 memories the normal capture wrote in the same period (ratio 1.26, rule 0.8). Cost 1.99 USD: 0.12 per tail, 0.07 per useful candidate. Project memory `m:a-trial-of-2026-12-03-read-17`.

## Decision

Owner decision of 2026-12-03: memory-cli reads a window when it holds 3 or more owner lines **or** 10,000 or more extracted characters (`MIN_TAIL_CHARS`). One check serves session end, pre-compact and the sweep. Shorter windows with few owner lines stay `too short`.

## Alternatives

| Option | Rejected because |
|---|---|
| Count the owner's answers to the option panel as owner lines | It would rescue 5 of 18 long tails; owner lines did not predict yield in the trial |
| A lower size floor | Tails under 10,000 characters were not measured; most were opened-and-closed sessions |
| Leave the rule | Loses about 1.7 useful memories per long autonomous tail (29 over 17) |

## Consequences

- The gate counts every extracted character, tool calls included: a stretch of tool calls with little prose also starts a session. The trial tails all held agent prose; such a stretch was not measured.
- Long agent-only files now use the sweep's model slots (2 per start, 4 per day) like owner-rich ones.
- About 18 more Haiku sessions per 10 days in the owner's use, about 6 USD a month.
- The rater gave generic reasons and was one model: the quality comparison is weak; the coverage figure (15 of 17 tails) is the strong one.

## Revisit if

- Capture cost per month passes twice the estimate, or memories from these windows are refuted or forgotten more often than others in a later curation read.
