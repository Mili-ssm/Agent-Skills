# Research with the web

`mem-research`: answers from the memory and, by depth, checks notes and the question against the web. Back to the [overview](../README.md).

## Research with the web

Measured once, 2026-11-18.

`mem-research "QUESTION" [--depth memory|contrast|deep] [--contrast NOTE ...] [--store DIR] [--claude PATH] [--budget USD] [--allow-host HOST ...] [--dry-run] [--self-check]` answers from the memory and, by depth, checks knowledge notes and the question against the web (stage 1b of `docs/superpowers/plans/2026-11-17-memory-seamless.md`; measured in its 2026-11-18 trial, results in that plan). It prints what the memory says (with references), what the web added (marked **new and unconfirmed**, with its URL), a table of the contrasted notes (confirmed / contradicted / no source), what was dropped and why, and the cost. Plugin option `research_depth` sets the default depth.

| Depth | What it does | Limits for the whole run |
|---|---|---|
| `memory` | only the memory step | 0.25 USD, 3 minutes |
| `contrast` (default) | also the web: up to 5 pages | 0.50 USD, 5 minutes |
| `deep` | up to 15 pages, papers asked for | 2 USD, 9 minutes |

**Steps.** (1) Python runs `mem search` for the question and `mem show` for its first knowledge results; a Haiku session reads that file and writes `need.json` (answer with references, `covers`, up to 3 more searches that Python runs, each as one argument and never through a shell, then one more round and no third, the notes worth contrasting). (2) Only the question and the claims of knowledge notes that pass the secret and forbidden-terms checks are built into the web prompt by code; a question that fails them stops the run before anything is sent. (3) A Haiku session with `--tools WebSearch,WebFetch --strict-mcp-config`, no plugin, hooks off, in an empty folder, with no `MEM_*` or `CLAUDE_PLUGIN_*` variable and no folder holding `mem` on its PATH, returns pages with a stance and a source kind (official, paper, other), never a quote. (4) Python fetches each page itself (http and https, public addresses only, size and time caps; a PDF through `pdftotext` when installed, else not checked) and keeps the passages that share content words with the item. (5) A Haiku session with no shell and no web reads the passages as data and writes `verdicts.json`. (6) Python applies it with three fixed commands (`mem note confirm`, `mem note dispute`, `mem remember --global --kind finding --origin web`) after checking that the quote is on the fetched page word for word, that the URL and stance are the ones the web step returned for that item, that a contradiction comes from an official or paper source (else it becomes no source), and that a finding's numbers are all in its quote and at least 70% of its content words too. A record of origin `web` is never the new side of settling.

A knowledge note of origin `experience` (the owner's own experiments) is never chosen for a contrast by the memory step: it is dropped with "own experience: not sent to the web" and goes to the web only when named with `--contrast`.

No model session has a shell, and text from the web is data that no later step executes. The run never reads or writes the `mem-auto` or settling status. **Where to look:** every run keeps a folder `<state folder>/research/<id>/runs/<stamp>-<pid>/` (mode 0700, kept 30 days) with each step's brief, stream and files, `events.json` (the web session's queries and URLs), `check.json`, `apply.json`, `report.txt` and `status.json`. When the budget or the time is passed the run stops and reports what it has. `--allow-host` exists for a local test page. **Measured** (stage 1b trial of 2026-11-18, in the plan's Results): no wrong mark in 20 notes, 6 of 12 real notes confirmed, 0.32 USD for 4 runs. The `memory-researcher` agent has no web tools and runs this command for what the memory does not cover (that change to its body is not measured).
