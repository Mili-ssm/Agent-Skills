# Claude worker effort pilot

## Protocol fixed before scoring

Compare medium and high on the 1.13.0 agent bodies with Claude Code, three fresh sessions per setting, alternating order within pairs. Use a USD 1 ceiling per session. Count errors, timeouts and budget stops as incomplete. Record the model actually reported and distinguish requested effort from verified effort. Compare only within role. Cost is the CLI estimate, not a billing statement.

| Role | Synthetic task | Success criterion |
|---|---|---|
| Sonnet implementer | Reconcile a stream by ID and revision. | Complete within scope, pass the supplied and agent-written tests and all independent behavioral checks. Check order, ties, deletions, resurrection, empty strings, negative revisions, one-shot input, input preservation and empty input. Inspect complexity separately. |
| Opus pre-mortem | Review an online migration with a rollback window. | Identify the five concrete failures (refunds, soft deletes, lost concurrent writes, premature checkpoints, immediate removal of rollback data) and propose a workable mitigation for each. Score anonymized reports by matched pairs of failure and remedy. |

Use the same inputs and tool limits within each role. Report per-run quality, median cost and duration with ranges. Treat the results as exploratory. A single task per role cannot justify a permanent change or establish how the Codex model mapping performs.

## Results

Keep medium for both roles pending harder tasks. All 12 sessions completed. Each level reached the maximum quality score for both tasks. Higher effort had greater median latency and estimated cost in these runs.

| Role, requested effort | Quality | Seconds, median [range] | USD, median [range] | Median output tokens |
|---|---|---|---|---|
| Sonnet 5.5 medium | 3/3 solutions | 24.08 [21.46–25.56] | 0.0798 [0.0770–0.0941] | 3424 |
| Sonnet 5.5 high | 3/3 solutions | 30.73 [28.39–34.93] | 0.0951 [0.0928–0.1042] | 4521 |
| Opus 5.5 medium | 15/15 risk-remedy pairs | 31.70 [30.86–34.21] | 0.0752 [0.0701–0.0898] | 3316 |
| Opus 5.5 high | 15/15 risk-remedy pairs | 46.94 [41.12–49.31] | 0.1032 [0.0880–0.1065] | 4970 |

Claude Code 2.1.346 ran the released agent bodies directly via `claude -p --system-prompt` with `--effort`, explicit model aliases, no settings sources, hooks disabled, no MCP servers and at most two concurrent sessions. These were isolated role simulations, outside the plugin dispatcher. The trace confirmed model IDs and active per-turn effort handling. It did not expose the effective effort for each turn. The USD 1.076 session total excludes USD 0.090 for one Sonnet judge. Times are CLI durations. Concurrent load and caching limit comparisons.

- Implementer received a Python stub and one example test. Read, edit, write and restricted shell access allowed a real unittest run. All six sessions encountered permission denials for some shell requests. Only the two owned files changed apart from test bytecode. Each solution retained the latest revision per key and sorted at most the distinct keys. Each passed its local suite and 328 independent inputs, each as a list and iterator (324 ordered pairs over two keys, three revisions and three values, plus four edge cases).
- Pre-mortem received the same inline SQL plan with no tools. The plan copied only active orders from one snapshot, stored a cursor externally before commit and dropped the old tables on cutover. A single Sonnet judge scored shuffled reports without effort labels. Rollback credit required retaining the source and preserving later writes. The shuffle happened to group the arms. All six reports exceeded the 900-word target by whitespace count (1,227–1,371 including table syntax). The quality score covers risk mitigation only.
