# Loaded rules and the digest per topic

How an established lesson reaches the session start text as one line, how its short form is written and checked, and the commands to read, change or switch off a rule. Back to the [overview](../README.md).

## Loaded rules

**What it does:** a lesson loads once it has a short form. An established lesson that has a short form loads as one line of the session start text, so an agent that never searches still sees it. The text is built by code from the records at each session start; no model rewrites the list. `mem rules` prints the same block, or `No rules loaded.` when none loads. The plugin option `loaded_rules` (on by default) switches the whole feature off; `--no-load` switches one rule off.

**How a short form comes to exist** (implemented; the automatic fill passed a small gate on 2026-11-22, see the limits below):

| Path | Who writes it | Marked | Loads |
| --- | --- | --- | --- |
| Automatic fill, when `auto_capture` is on and `loaded_rules` is not off | A small-model session, after the matching pass of `mem-corroborate auto` | `short_by: model` (unread) | At the next session start, before anyone read it |
| `mem memory edit <h> --short TEXT`, `mem remember --short TEXT` | You or an agent; code checks the text against the claim | `short_by: model` | Same |
| The same with `--user-read` | The owner, who read the text; no check | No mark | Same |
| `fill --dry-run` then `fill --items FILE` | A model proposes, the owner reads the file | No mark | Same |

**The automatic fill:** for established lessons that have no valid short form, one session writes the short form and the topic (a lesson that already has a short form is never touched, even without a topic); code refuses a short form that drops its claim's hedge, adds an absolute word, holds a link or says "owner" (memory-cli, `memory_cli/memories/model.py`); a second session checks the survivors against their claims; what passes is stored. The pass never changes `load`. It runs at every `mem-corroborate auto`, after the matching pass and whatever that pass did, in the background, under the store run lock; `mem-corroborate status` prints a `last fill:` line (counts only) when the last fill wrote, refused, held or stopped.

| Rule of the fill | Value |
| --- | --- |
| Attempts | At most two per wording of a claim. A wording once tried is not written again by the pass: a short form you undid or removed stays away until the claim changes |
| After the second refusal | A general lesson is held at triage with the reason (`mem triage hold <h> --because TEXT` does the same by hand); a project lesson stays without a short form |
| Failed session | Counts no attempt; after three in a row the step waits until the lessons change |
| A `strong` project lesson | Not filled until the owner confirmed it (`mem confirm <h> --by-owner`) |
| A general lesson at its first establishment | Waits at triage only when its weight is `strong`; `light` and `medium` are released and may load once they have a short form |

**The automatic rewording (off by default; its gate passed):** plugin option `auto_reword` (exactly `true` turns it on; it needs `auto_capture` on and `loaded_rules` not off). When a loaded lesson got worse, the background pass, after the fill, rewords its short form from the claim, once for each wording the owner wrote or read (at most 5 a run, two tries per wording): code and the checking session test the new text as they test a first short form, and nothing is written when either refuses it or when it equals an earlier text. A reworded lesson shows in `mem rules --unread`. The pass never rewords its own rewording, nor a wording the owner kept (`mem triage accept`): when one of those gets worse the decision stays with the owner. A wording the owner writes afterwards gets one automatic attempt again. A `strong` lesson is reworded like any other. `mem-corroborate reword [--every] [--limit N] [--dry-run] [--sheet FILE] [--budget USD]` runs the step by hand; `--every` takes loaded lessons that did not get worse too (at most `--limit`, 30 by default) and is refused without `--dry-run`, `--dry-run` runs both model sessions and changes no record, and `--sheet FILE` (outside any repository: it holds lesson text) writes a table of each candidate and its outcome. **Gate:** the automatic half ran once on a copy of one store, with every loaded global lesson taken as a candidate, and passed; the owner read the sheet on 2026-11-23, called no proposal stronger than its claim, and turned the option on in their own configuration; the default stays off. Figures and limits: [the plan results](../../../docs/superpowers/plans/done/2026-11-23-memory-auto-reword.md#results) (design: C74 to C80 of [the design](../../../docs/superpowers/specs/2026-11-23-memory-reword-and-grouping-design.md)).

## The digest per topic

Released in 0.9.0 (2026-11-23); off by default (`rules_layout` unset is `flat`). Rules and the reasons are in [the design](../../../docs/superpowers/specs/2026-11-23-memory-topic-digest-design.md) (C86 to C97).

| Item | What it is |
|---|---|
| Layout `digest` | Plugin option `rules_layout: digest` or `mem rules --layout digest`. Prints the grouped block with, per topic, a heading that says when it applies and, for each global lesson, a line written for that heading; project lessons keep their short forms |
| Fallback | A text prints only while its fingerprint matches what it was written from (the claim, the context, the topic's lessons); otherwise the short form (line) or the bare topic (heading) prints. A missing, broken or stale `rules-digest.json` in the data folder gives the grouped block. Session start never calls a model |
| The index line | Names what each topic is about when it has a fresh heading, else the topic alone |
| Limits | No limit of number; 3200 characters of rule lines and 1600 of index line |
| Step | `mem-corroborate digest [--dry-run] [--sheet FILE]` (also `--claude`, `--budget`): one session writes the headings and lines, code checks them as it checks a short form, a second session checks each line against its claim, then `rules-digest.json` is written in the data folder. It writes no lesson record, so there is nothing to undo. `--dry-run` runs both sessions and writes no file; `--sheet FILE` (outside any repository: it holds lesson text) writes a table of each line and its outcome |
| Automatic run | After the fill and the rewording, when `rules_layout` is `digest`, `auto_capture` is on and `loaded_rules` is not off |
| Gate | Automatic half passed on 2026-11-23, on a copy of a real store: 4 topics, 4 of 4 headings and 8 or 9 of 9 lines accepted (89% and 100% on two runs), none refused by code, 0.01 USD a run; the block was 2501 characters grouped and 2696 digest ([results](../../../docs/superpowers/plans/done/2026-11-23-memory-topic-digest.md#results)). The owner read the sheet on 2026-11-23, called no line stronger than its claim, and turned `rules_layout: digest` on in their own configuration; the default stays `flat`. Noted in that reading: one line named an example its claim does not, and one heading joined two unrelated situations of a topic |

## What loads, in what order, and the commands

**Reading what loaded unread:** `mem rules --unread` lists the short forms a model wrote, with their claims; `mem rules --read <h>...` or `--read all` marks them read (the owner's act); `mem curate` prints `short forms nobody read: <N> (mem rules --unread)`. Change one with `mem memory edit <h> --short TEXT` (the mark stays), turn it off with `--no-load`, or switch every rule off with the option `loaded_rules`.

```
memory: lessons learned in earlier sessions. Apply them with judgment: follow one unless you have a reason not to, and mention a skipped one only when it matters to the user.
- Invented rule 1
- Invented rule 2 (held in 2 projects, last 2026-11-28)
More lessons (mem rules --more <topic>): testing 2, process 1
```

| Term | Meaning |
| --- | --- |
| Loaded rule | A lesson's short form followed by its standing, `(held in N projects, last DATE)` for a global lesson, `(held in N sessions, last DATE)` for a project one; a lesson the user vouched for carries no mark (the preamble says unmarked lessons were confirmed by the user). The standing is computed from the record, never written by a model |
| Short form | One line of at most 120 characters, kept in the record (`--short`), checked by code against the claim (hedge kept, no absolute word added, no link, no "owner"); a model's is marked unread until `mem rules --read` |
| Topic | One or two lowercase words of at most 24 characters (`--topic`), used to group what did not load |
| Index line | The line after the rules: how many more lessons there are, by topic: `More lessons (mem rules --more <topic>): testing 2, process 1`, with a topic's `when ...` heading only for a topic not shown above. At most 1600 characters |
| Load state | Absent: the lesson competes for a place. `index` (`--index-only`): never among the rules, counted in the index line. `no` (`--no-load`): nowhere. `--load` removes the field |

**What loads:** a lesson of origin `transcript` that is live, established (not in quarantine), has a valid short form and is not `no` or `index`. A global lesson must also be past triage (`mem triage accept <h>`) or confirmed by the owner; a project lesson needs two sessions or the owner's confirmation. No limit on the number of rules, at most 3200 characters of rule lines. A project lesson that was generalized never loads twice: when its global twin can itself load and competes for a place, only the twin loads; when the twin awaits triage, has no short form, is index only or is off, the project lesson loads in its own project.

**Order:** confirmed by the owner first, then weight (`strong`, `medium`, `light`), then the number of projects that saw it, then of sessions, then the latest sighting, then the handle. The three best project lessons get the first places. A lesson that does not fit stops the line: nothing ranked lower jumps ahead of it.

**What never loads:** a lesson in quarantine; a lesson with no short form (not in the index line, unless it is index only: that line counts an index-only lesson with or without one; the session start text counts it once, under "Curation due", when the automatic fill will not write its short form, and `mem rules --more` ends with how many lessons lack one); a lesson that awaits triage (the `Triage:` line announces it; `mem rules --more` lists it as "awaits triage"); a project lesson seen in one session and not confirmed; a lesson with load state `no`.

**The index line** counts the lessons that qualify and did not fit, plus the index-only ones. A lesson with no topic is counted as `other`, which is why `other` is refused as a topic; when no left-out lesson has a topic the line reads `N more lessons: mem rules --more`.

| Command | Use |
| --- | --- |
| `mem rules` | The rules block and the index line, as the session start prints them |
| `mem rules --more` | Every lesson left out, grouped by topic, with the reason (over the limit, index only, awaits triage) and its standing, ending with `mem show m:<handle> prints a whole lesson.` |
| `mem rules --more <topic>` | Only that group (`other`: lessons with no topic) |
| `mem remember ... --short TEXT --topic TEXT` | Write a lesson with its short form and topic |
| `mem memory edit <h> [--global] --short TEXT --topic TEXT` | Set or change them; an empty text removes one. The short form is checked by code and marked unread; `--user-read` (the owner read it) skips the check and the mark. Same flag on `mem remember` |
| `mem rules --unread` / `mem rules --read <h>... \| all` | List the short forms nobody read, with their claims / mark them read |
| `mem triage hold <h> --because TEXT` | Put a general lesson back at triage with a reason (one line, at most 200 characters); it stops loading |
| `mem memory edit <h> [--global] --no-load` | Turn one rule off; the lesson stays stored and searchable |
| Plugin option `loaded_rules` (default on) | Set it to `false` to switch the whole feature off: the session start text carries no rules block and no index line. `mem rules` still prints what would load, after a first line saying the feature is off |
| Plugin option `rules_layout` (`flat` default, `grouped`, `digest`) / `mem rules --layout flat\|grouped\|digest` | `flat` prints one list in rank order. `grouped` prints the same lessons, in the same rank, under a `<topic>:` line each: topics in the order of their first lesson, lessons with no topic under `other:` last. `digest` is `grouped` with a situation after the topic (`<topic>: <when this applies>`) and a line for a global lesson written for that heading, where the digest file holds a fresh one (see [the digest per topic](#the-digest-per-topic)). The choice changes only the text; which lessons load is the same. **Not measured:** two attempts to compare the two on a real model stopped on runs voided by permission denials (the model chains its commands in one call), so no figure exists and `flat` stays the default; the change of default is the owner's ([trial and why it stopped](../evals/rules_layout/README.md)) |
| `mem memory edit <h> [--global] --index-only` | Keep it out of the rules but counted by topic in the index line |
| `mem memory edit <h> [--global] --load` | Remove `--no-load` or `--index-only` |
| `mem-corroborate fill --dry-run --out FILE` | One model session proposes a short form and a topic for up to 30 lessons that qualify and lack either (the brief tells the model to keep the claim's hedge and, when the claim is too long, to drop alternatives and detail first, never the hedge; a lesson with a short form and no topic gets both proposed, and applying the file replaces its short form); the file also carries each lesson's load state, copied from the record, for the owner to set; changes no record |
| `mem-corroborate fill --items FILE` | Apply the file as you left it; starts no model session |

**Giving lessons a short form:** the owner runs `fill --dry-run --out FILE` (the file must not be inside a repository: it holds lesson text), reads it, then runs `fill --items FILE`. Each item holds `id`, `handle`, `scope`, `claim`, `short`, `topic`, `claim_digest` and `load` (`yes`, `index` or `no`). Edit `short`, `topic` and `load`, or delete an item to skip that lesson. An item is dropped when its handle or scope does not match its id, or its record cannot load; it fails when the claim changed since the file was made. A proposal that is not valid (a short form of more than 120 characters, a bad topic) or missing stays in the file with a `problem` field saying why: shorten or fix it, then apply; `fill --items` ignores `problem` and drops an item that is still invalid. `mem-corroborate undo <stamp>` (printed by `fill --items`) puts every written record back while its run folder exists; a later pass may prune old run folders.

**Changing or removing one rule:** reword it with `mem memory edit <h> --short TEXT` (checked, marked unread); turn it off with `--no-load` (the option `loaded_rules` switches all of them off). Editing a claim removes the short form, so reword with `--claim` then `--short`.

### Limits

| Limit | Why it stays |
| --- | --- |
| A short form written by the pass loads before anyone read it | Code and a second session check it, not a person; read it with `mem rules --unread`, switch it off with `--no-load` or `loaded_rules` |
| A `strong` lesson and a lesson refused twice wait for the owner | Triage for a general one, `mem confirm --by-owner` for a project one |
| A project lesson seen in one session never loads | Not established: it needs two sessions or the owner's confirmation |
| A rule may repeat what the owner's own instruction files say | Turn it off with `--no-load` |
| Rules do not reach subagents | The session start hook runs in the main session only |
| `mem-corroborate undo` of a `fill` run works only while its run folder exists | A later corroboration pass prunes old run folders |
| An unexpected error in the middle of `fill --items` stops it with exit 1 and no summary line; the edits already made are kept and can be undone | Each edit is journaled before the next; the count is printed only at the end |
| The checks catch a dropped hedge, an absolute word, a link, "owner", and what a second session judges unfaithful; they do not prove a short form is no stronger than its claim | A gate on a private copy of a real store, run twice on 2026-11-22 ([results](../../../docs/superpowers/plans/done/2026-11-22-memory-auto-short-forms.md#results)): on its second run the code check refused none of 11 short forms the owner called faithful, the checker passed 10 and 11 of them, and code and checker together refused 30 of 30 forms made stronger on purpose. It also showed the gap: a short form that keeps its hedge but loses the situation its claim is about passed every check. Eleven labels can catch a bad checker and cannot prove a good one |
| Every loaded rule gets the same space, not more by weight | There is no limit of number now, only 3200 characters of rule lines |
| With no `store` option set, the hook uses the default store | As for the rest of the session start text |
| The session start text grows by up to about 5000 characters when the rules and the index line fill their limits | The limits above (174 for the header, 3200 for the rules, 1600 for the index line) |
| Whether a loaded lesson stops its failure from recurring is read by hand from the capture log | No date on each sighting yet |

### Evidence

One small task, three runs a condition, a real model, with the rules printed by a throwaway hook, not by this plugin. With no rules, none of three checkable practices was followed (0 of 3 each); with three rules in the session start text, all three in 3 of 3 runs; with the same three among twelve unrelated rules, again 3 of 3, at about 7% more cost than with no rules ([measurement](../../../docs/superpowers/plans/2026-11-22-memory-loaded-rules-and-reminders.md#measurement-loaded-rules-are-followed-2026-11-22)). Not measured: a rule that conflicts with another instruction, a long session, and several rules at once in real work. On a private copy of 15 real lessons the small model proposed 13 short forms and 2 passed 120 characters (then dropped; now kept in the file marked with a problem). With this plugin and five of those rules loaded, three runs on one task showed no measurable effect and no harm (the model stated its reading of an ambiguous term in 2 of 3 runs with the rules and in 2 of 3 without); so the evidence that rules are followed is the first measurement, not a run of this plugin. **Measured once, on one store:** in the gate's fill runs on a private copy the automatic fill wrote 14, then 13, of 15 short forms, and the owner read them all and asked for one to be reworded in the first run and none in the second. **Not measured:** how often it wrongly accepts or refuses on other lessons, and a run from an installed copy of the plugin.
