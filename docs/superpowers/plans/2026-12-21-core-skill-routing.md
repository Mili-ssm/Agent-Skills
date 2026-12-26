# Core skills for Codex

Status: in progress · 3.1.0 release preparation and personal pilot. Keep the existing installation and full tables as the control.

The owner requires personal preferences and custom rules to stay visible, even with some overlap. Replace only the repository's recommended pasted procedures with a short list of core skills and their triggers. Preserve proactive delegation, explicit authorization boundaries and review gates. Compare with [ADR 0019](../../adr/0019-superpowers-supplies-the-plan-loop-and-this-plugin-the-agents.md).

- [x] Measure parent tool traffic and identify costly reads in local December traces. Report character counts separately from token usage.
- [x] Provide the opt-in Codex index and skills for delegation, routing, plan execution and review. Verify source coverage, generated output, size and repository checks.
- [x] Compare plugin basics, everyday CLI and advanced CLI needs in Memory. Keep curation, research and synthesis specialized. A three-way split is a proposal.
- [x] Build an isolated plugin with a four-skill SessionStart index. Check exact output, disabled mode, discovery and delivery separately.
- [x] Audit the three personal workflow sections for policies lost by replacing the tables.
- [x] Check delivery of the reuse instructions in the isolated CLI with simulated responses and a trust override. Measure historical repeated skill reads, post-delegation overlap and reviewer dispatches separately.
- [ ] Check normal hook trust before rollout. Before switching defaults, compare legacy, index alone and index with a short SessionStart reminder in fresh host traces. Check trigger misses and false positives, worker reports, parent rereads, total usage and task results. Retain the control if critical delegation or review degrades.

## Current priority

Keep both `workflow-routing` and `delegation` complete. Load each independently when needed and reuse its full text across turns, tasks and dispatches. After compaction, a surviving index or summary alone calls for one fresh read at next use. The rule is a prompt instruction. The startup hook cannot enforce a read count.

Before rollout, count actual full reads per skill and context segment in a model trial. Expect zero for an unrelated small read, one per applicable skill over repeated tasks, zero additional reads after compaction with full text retained and one on next use with only a summary. Verify reviewer dispatch and returned evidence after a change, including a small edit. A skill path in the request only proves discovery. Defer Memory restructuring and other lower priorities.

The initial isolated trial is complete. The owner selected personal profile C for a two-day observational pilot on 2026-12-21. Keep shipped defaults unchanged. No paid model trials.

## Baseline and comparison

On 2026-12-21 the two Codex blocks each matched exactly once in the local assembled AGENTS.md. Replacing just those bodies in memory with one index reduced 36,449 bytes to 19,633. The separate hook index is 495 bytes. Neither check measures live token savings or dispatch behavior.

On 2026-12-21, 14 local Codex parent traces (Dec 5–18, exact project root, non-object source, at least 200,000 bytes) held 2,030 tool outputs. Of those, 150 had at least 5,000 characters, accounting for 1,437,061 of 3,238,304 characters. Count the length of Python `str(output)` on function and custom tool results. Joining by call ID, 44 large calls mentioned `SKILL.md` in their input (526,854 output characters including other operations). This cannot isolate skill cost. Check overlapping reads as well as identical commands.

Build a disposable candidate with `python3 scripts/core_skill_profile.py --plugin /tmp/core-skills-trial` using an absent destination. The output contains [core-skills.md](../../../user-config/core-skills.codex.md) and a copy of the Codex plugin under `agent-skills/` with all four core skills. Omitting `--plugin` produces only the index and three standalone skills, for use with an existing plan-loop.

Use the copied plugin as the only Agent-Skills installation in a disposable profile. Preserve role definitions, personal text and the Memory table. Replace only the two Agent-Skills blocks with the index once. For B write `false` on the first line of the isolated `$XDG_CONFIG_HOME/agent-skills/offload_policy`. For C leave that file absent to deliver the [four-skill index](../../../user-config/core-skills-hook.codex.md) through the copied startup hook. Discard the trial profile to roll back.

Before live trials verify discovery, unavailable-skill reporting and unchanged personal text. Exercise a known range in a long file, a project done-criteria check, a small inline read, a long check, research, a plan task, a change requiring review and a pre-push review without pushing. Compare parent input growth and total parent plus child usage separately. Stop rollout on missed mandatory reviews or dispatches.

## Memory boundaries under consideration

Keep [memory](../../../plugins/memory/skills/memory/SKILL.md) as the everyday CLI entry point for search, show and remember, including safe scope and evidence rules. Move `move`, `promote`, `restore` and diagnostic procedures to an advanced CLI skill, linked from the everyday one. A plugin guide should route to roles, explain hooks and cover missing roles. It should defer to existing curation, research-wave and synthesis skills for their workflows. Test whether a linked advanced reference is cheaper than an additional skill before changing discovery.

## Personal workflow audit

The local replacement preserved all three sections byte for byte. Keep them in the personal template.

- **From request to result** covers evidence, requirement classification, reopening decisions and measured performance. Routing only selects a method.
- **Living plan** includes tracker reuse, handwritten task sizing, rereading and requesting confirmation only for the plan. The repeated code-plan trigger keeps the confirmation preference intelligible.
- **Documentation and closing** requires documentation skills even on the first small edit, plus specific README coverage and reporting conventions. Removing this would expose small edits to the general routing exemption.

The index maps references to Offload policy and Routing to their corresponding skills. Keep the Memory-specific rules separate. The Codex port and the installed plan-loop both name `operator` for verification.

## Startup probe, 2026-12-21

One fresh Codex CLI 0.179.0-alpha.5.1 session per variant used only the local trial marketplace, isolated home directories, prompt `test` and a loopback mock Responses endpoint. The disposable runs bypassed hook trust for the copied script. They do not establish normal trust, activation by a model or behavior in VS Code. Only the Agent-Skills instruction blocks were supplied, without personal text or Memory.

| Variant | Initial input text, characters | Core hook deliveries |
|---|---:|---:|
| A, shipped plugin and both pasted tables, hook off | 41,767 | 0 |
| B, trial plugin and short instructions, hook off | 25,209 | 0 |
| C, same as B with the core hook enabled | 25,695 | 1 |

Sum the lengths of text fields in the first request's `input[].content[]`. This excludes tool schemas and other request fields. Both short variants listed each core SKILL.md path once and omitted the old table. The hook added 486 characters. A used a different temporary path length. Treat A versus C as a bundled comparison, without extrapolating to tokens or total cost. The next trial needs actual model decisions and the same personal context across arms.


## Historical baseline for the priority checks

The same 14 parent traces predate the new skills. Treat the following as separate measures.

- **Skill reuse.** Compare each tool output with local Agent-Skills and Superpowers SKILL.md files. Require at least four matching lines and at least 80% of all stripped lines of 50+ characters. Reset the per-session seen set at compaction. Of 16 substantial matches, 15 were first appearances and one repeated docs-principles within a segment. Partial reads and older versions can escape detection.
- **After delegation.** Join direct children by parent thread ID. For 356 of 374 child completion events the parent returned tool output within five minutes. The first three outputs per window totaled a median 2,752.5 characters and p90 of 8,416. Windows may overlap. Only 279 had lines of 60+ characters on both sides. No exact stripped line matched earlier child output in these windows. Different ranges, escaped output and formatting can hide rereads. Completion approximates handback and does not establish cause.
- **Review.** Eight parents requested skeptical-reviewer via 44 explicit spawn calls. Neither counts of requests nor session presence establish coverage. Determine which actions required review and verify delivery before judging compliance.

## Personal pilot evaluation

The personal trial started 2026-12-21 12:23:33 Europe/Madrid. The template stayed unchanged. Only its rendered Agent-Skills blocks were replaced. Codex listed all four enabled skills. At activation the enabled hook was marked modified and needed owner review. Count C only where the actual four-skill startup message is present. A plugin update can restore the full table, so exclude contaminated sessions. The personal pilot has a local backup and guarded rollback.

Startup and installation checks are complete apart from normal hook approval and delivery. On 2026-12-23 measure behavior from routine local sessions recorded since activation. Do not trigger extra trials. Include new parent sessions with the trial instructions, distinguish confirmed hook delivery from index-only runs and exclude setup and evaluation. Group repeated reads by parent, skill and compaction segment. Inspect partial reads separately. Treat missing evidence as unknown.

| Opportunity | Check |
|---|---|
| Small known-range lookup | No unnecessary workflow or worker |
| First substantial task, then another dispatch | Full applicable procedures once, matching roles and independent worker contexts |
| First relevant action after compaction | Reload only if full guidance was lost |
| Worker handback | Count briefs, notices, follow-ups, reports and repeated source ranges. Separate necessary verification |
| Project change, process closure or covered Git operation | Match required review to completed report and disposition before the boundary. Account for unchanged diffs and bounded fix rounds |

Report denominators, exceptions and unobserved cases. Separate parent context growth from cumulative usage including children and cached input. Do not equate requests to successful delegation. Without comparable tasks, describe the sample only. If a mandatory review or dispatch is missed, pause expansion and diagnose the trace before recommending a change.
