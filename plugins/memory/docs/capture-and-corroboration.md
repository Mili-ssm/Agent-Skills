# Automatic capture, corroboration and the capture trial

How lessons are taken from session transcripts, confirmed across projects and released from quarantine. Back to the [overview](../README.md).

## Automatic capture

Off by default. Plugin option `auto_capture` (exactly `true` turns it on) and `auto_capture_budget` (USD per window, default 0.25). **What it does:** when a compaction starts and when a session ends, a background run reads the new part of the session's transcript with a small model and writes lessons as unconfirmed project memories, shown `from transcript, unconfirmed`. The `PreCompact` and `SessionEnd` hooks start `bin/mem-capture auto` detached and never wait on it. Turning it on sends transcript text of your session to a small model through your own `claude`.

| Limit | Value |
| --- | --- |
| Where | Only a project that already has its memory folder: the project of the session's folder, or the one `MEM_PROJECT` names when that variable is set in the session's environment (it wins, as for every `mem` command) |
| Per trigger | At most 3 windows (a window is one stretch of the transcript, up to 80,000 characters of extract, read by one model session); no further window once 5 new records are written; the rest is read at the next trigger |
| Short stretch | A stretch with fewer than 3 of your messages and under 10,000 characters of extract is not read and starts no model session; a longer one is read however few your messages (memory-cli 0.5.0 or later, ADR 0049). A short end of a session that is never resumed is not read |
| Compaction | The run starts with the compaction (`PreCompact`) and waits 5 minutes before it reads, so the records the session writes itself land first |
| Session end | The last part of a session is not read at its end when the session ends without its `SessionEnd` hook (a killed terminal, a conversation left open in an editor tab), when another capture holds the lock for more than 15 minutes, or when the trigger stops at its window or record limit. The sweep below reads it later |
| Sweep | A session start also reads sessions in the transcript folder of the starting session that were left idle: not changed for 6 hours, at most 7 days old, with unread lines, in a project that has its memory folder. At most 10 files are examined per start; at most 2 per start and 4 per UTC day use the model, each as an ordinary trigger (up to 3 windows within `auto_capture_budget`); a file that did not change is skipped |
| Rewording | A lesson reworded is recorded twice by the capture; the corroboration pass below merges the two |
| Evidence | The offline trial passed (2026-11-21: 47 candidates from 10 past transcripts, 0.196 USD, the owner kept 38, 81%); the background run was exercised on a private copy with the real model (ADR 0023 Review 2026-11-22). Not measured: how many of its records are worth keeping in real use |

**Where to look:** `<data folder>/capture/` holds `status.json`, `log.jsonl` (one line per trigger: the session's id, counts and a short reason; no claim text, no path) and `runs/` (the newest 20 runs, none older than 14 days; it holds session text, so keep it private). After a failed run the next session start text carries one line, `Automatic capture failed on <date>: <reason>; log: <path>`, until `mem-capture ack`.

Exclude a thread with `mem-capture exclude --transcript /path/to/session.jsonl`. Use the path reported by the host hook. After the command succeeds, close, compact and later sweeps skip automatic capture for that path, including unread earlier lines. A running capture can finish before the exclusion is saved. Previously recorded memories are preserved. Manual capture remains available.

## Corroboration, quarantine and triage

Runs with `auto_capture`; measured once, on a copy.

**What it does:** after an automatic capture that wrote something, `bin/mem-corroborate` runs in the background. It shows a small model the lessons of every registered project and the global ones (memories a repository tracks in git are left out) as lines with opaque ids, and applies only what two sessions agree on:

| Step | Who | What |
| --- | --- | --- |
| Propose | Model session 1 | Groups of lessons that state one lesson, each with one wording that names no project |
| Verify | Model session 2, which sees one group at a time | Same lesson? Faithful wording? A lesson about method that holds outside its project? |
| Apply | Code, through `mem` | Duplicates inside a project are merged; a general lesson gets one global record; sightings are added to it; the project records are linked to it |

| Rule | Value |
| --- | --- |
| Quarantine | A global record from a transcript is hidden from searches, the session start text and `mem memories` until it is corroborated. `mem memories --global --quarantine` lists it |
| Corroborated | `light` and `medium`: seen in two projects. `strong`: three sessions across two projects. Or `mem confirm <h> --global --by-owner` |
| Triage | A lesson that leaves quarantine is listed by `mem curate --global` and counted in the session start text until `mem triage accept <h>` or `mem triage reject <h>`; reword it with `mem memory edit <h> --global`. The background curator never runs `mem triage` |
| Case log (implemented, 0.7.0) | Each lesson keeps a `log` of dated cases (`worked`, `failed` or `seen`, from the capture signal) and its `versions` with a tally each; `mem show` prints them. A loaded lesson with a failed case after it loaded is named by `mem rules`, listed by `mem curate` under "balance got worse after loading" and counted in the session start text; it keeps loading until the owner decides: reword (`mem memory edit <h> --short`), drop (`mem forget <h>`) or `mem triage accept <h>` to keep the wording. `mem confirm` and `mem remember` take `--outcome` and `--seen-on`. Rules: [design](../../../docs/superpowers/specs/2026-11-22-memory-case-log-design.md) |
| Wording | A lesson is reworded once, when its global record is written; later evidence only adds sightings |
| What counts as a project | A registered project whose folder exists, holds a memory folder and is not under a temporary folder; it is known by a hash of its path, so a moved folder or a second clone counts as another project |
| Cost | Two model sessions per pass, each within `auto_capture_budget`; no pass when no lesson changed; after two passes that fail on the same lessons it stops until one changes |
| Undo | `mem-corroborate undo <stamp>` restores every file a pass changed; `<stamp>` is a folder name under `<data folder>/corroborate/runs/`. It refuses, changing nothing, when one of those files was edited since |
| Lapse | An unconfirmed lesson gets an end date 30 days after its last sighting; a new sighting within 60 days after that date revives it (by default 30 and 60 days; settable with the `unconfirmed` and `lapsed` lifetimes, [end dates](store-and-records.md#memory-end-dates)). A lapsed lesson stays stored and in quarantine; `mem memories --global --quarantine` still lists it |
| What is sent to the model | The claim and context of every lesson of origin `transcript`, from every registered project and the global folder, except memories a repository tracks in git; no transcript text and no project name beyond what a lesson's own text says |

**Where to look:** `<data folder>/corroborate/` holds `status.json`, `log.jsonl` (counts only), `seen.json` and `runs/` (private: it holds lesson text). `mem-corroborate run --dry-run --out FILE` runs both model sessions (up to `--budget` each, default 0.25 USD), writes what a pass would do to FILE and changes no record. After a failed pass the session start text carries one line, `memory: the last corroboration pass failed (<reason>)`, until `mem-corroborate ack`; `mem-corroborate status` shows the last run.

**Evidence and limits:** on a private copy of real records (36 lessons, 3 projects), 6 of 7 dry runs gave a usable answer (the seventh used line numbers as ids, was refused by code, and the brief was corrected; 3 of 3 after that); the 6 proposed the same 15 groups; a run applied 12 to 15 of them, every refusal for an unfaithful rewording; the owner accepted 15 of 15. Not measured: use over time, lessons of more than one project, and whether a released lesson stops a failure from recurring. Only records of origin `transcript` are read: a global memory written by hand is never merged or given sightings.

## Capture trial

`mem-capture run` writes to the store only with `--write`.

`mem-capture run --transcript PATH --out FILE [--project DIR] [--since-line N] [--model NAME] [--budget USD] [--write]` reduces one session transcript to an extract and has one headless session (no Bash, no hooks) propose memory candidates; a program keeps only those whose evidence is copied from the transcript. The result file (mode 0600) holds the kept and dropped candidates, the cost and the line range; it holds session text, so keep it private: `--out` must be outside any repository (a folder with a `.git` entry in it or above is refused) and must not be a symlink. Defaults: model `haiku`, budget 0.25 USD per run (`--budget`); the work folder is temporary and removed at the end (`--keep-work` keeps it). `recorded.txt` gives the session the live claims of the project and of the global scope. With `--write`, code (never the model, which has no Bash) records each kept candidate through `mem`, so every check `mem` makes at writing applies; it writes in the project scope only, never the global one. A record starts `from transcript, unconfirmed`, with `reach` and `weight` set, and becomes established when distinct sessions have shown it (light 1, medium 2, strong 3); a candidate that names an existing record, or repeats its claim, adds this session as one more sighting, and one session counts at most once however often the command runs. An unconfirmed record lapses 30 days after the last session that showed it. The result file gains `written` (per candidate: `remembered`, `sighting` or `skipped`, with the reason); a failure on one candidate never stops the others or changes the exit code. Without `--write` nothing is written to the memory store. No hook runs `run`; with `auto_capture` on, the hooks start `mem-capture auto`, which runs the same steps per window with `--write` ([Automatic capture](#automatic-capture)).
