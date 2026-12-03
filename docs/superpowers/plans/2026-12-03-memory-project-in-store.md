# Project memories kept in the store

Status: in progress (re-reviewed 2026-12-03 against memory-cli `feat/expiry`; owner rulings and pre-mortem of 2026-12-03 below) · Depends on the [two-way sync plan](done/2026-12-03-memory-store-two-way-sync.md) and stacks on the [expiry plan](2026-12-03-memory-expiry.md) · Engine work in the `memory-cli` repository

> **For agentic workers:** REQUIRED SUB-SKILL: `agent-skills:plan-loop` over superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the owner can link a project so its memories live inside the store instead of in `<project>/.memory/`. A linked project is found from any path, machine or container by its git remote, syncs with the store, and is read only from inside that project or on explicit request.

**Architecture:** one resolver decides where a project's memory folder is: the linked folder `store/projects/<slug>/` when the store holds a link for the project's remote, else `<project>/.memory/` as today. Every caller reaches the folder through that resolver. The link is data in the store, never in the repository.

**Tech stack:** Python 3.12+, PyYAML, git through the existing `core/store_history/git_run` helpers. No new dependency.

**Spec:** this file, § Design.

## Design

### Owner rulings (2026-12-03)

| # | Ruling |
|---|---|
| R1 | A project's memories can live in the global store; they are read only on explicit request or implicitly when commands run from that project |
| R2 | Identifiers wanted: folder name, a natural-language name, the git repository |
| R3 | One store; linking is opt-in per project. A work project is simply not linked and keeps `.memory/` |
| R4 | A project is linked by an explicit command, and also automatically when its remote matches a pattern the owner declared in their own configuration; a remote that matches no pattern is never linked unasked |
| R5 | Purpose: sync one project personally across machines, and make dev containers work (the path changes, the remote does not) |

### How it works today (verified 2026-12-03)

| Fact | Where |
|---|---|
| Root: `MEM_PROJECT`, else the main worktree | `memories/locations.py` `project_root` |
| Folder: `project_dir(project)` returns `project / ".memory"`; most callers use it; these build the path themselves: `memories/parents.py` (two places), `memories/lifetimes.py` `settings_paths`, `commands/common.py` (a `parent.name != PROJECT_DIR` test), `entry/capture.py` (a stdlib-only copy), `syntheses/project.py` (prefixes) | `memories/locations.py`, grep `PROJECT_DIR` |
| `.memory/` holds `*.md` memories, `syntheses/`, `workspace.toml`, `mem-project.yaml`; curation marks and logs live in the machine's data folder, keyed by the resolved folder path | `memories/parents.py`, `memories/lifetimes.py`, `commands/curate.py` |
| Registry `projects.json` (machine data folder): `{name: {path, seen}}`; read by `--project <name>`, `mem projects list`, corroboration | `memories/locations.py`, `commands/common.py` `_named_folder`, `commands/admin.py` |
| `.memory/` is excluded through `.git/info/exclude`; a `.memory/` tracked by the repository is detected | `locations.py` `ensure_excluded`, `tracked_memories` |
| The store commits everything in it (`git add -A`), so a `projects/` folder is committed and pushed with no change | `core/store_history/commit.py` |
| The merge driver is attached by `memories/*.md merge=mem-memory` only, and is called without the file path | `core/store_history/sync.py` `MERGE_ATTRIBUTE`, `ensure_merge_driver` |
| Store scans over fixed folders (notes index, search, stats, syntheses) do not see `projects/`; whole-store walks do: `mem check` (`notes/check.py` `_walked_files`) and the link scan (`notes/links.py` `_markdown_files`) | as named |

### Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | A linked project's folder is `store/projects/<slug>/` with exactly what `.memory/` holds (memories at its top level, `syntheses/`, `workspace.toml`, `mem-project.yaml`) | A move, not a new layout: every reader keeps working on the same shape |
| D2 | The link is the `link:` mapping in that folder's `mem-project.yaml`: `remotes` (list of normalized URLs), `aliases` (list of names), `name`. The same file already carries `lifetimes:` | One project file; YAML as the store's other settings |
| D3 | Normalized remote: host and path, lower case, no scheme, no user, no credentials, no `.git`, no trailing slash: `git@github.com:Owner/Repo.git`, `https://user:token@github.com/Owner/Repo.git` and `ssh://git@github.com/Owner/Repo` all give `github.com/owner/repo`. A URL that does not parse gives no identity | The only identifier that survives a path change; a token must never reach the store |
| D4 | Resolution order for a project root: `MEM_PROJECT_ID=<slug>`, honoured only when the repository has no remote or its remotes include one of that link's (a project's own tooling must not point a session at another project); the path's registry entry when it carries `link: <slug>`; the remotes of the main worktree matched against the `remotes` of every `store/projects/*/mem-project.yaml`; else `.memory/`. Two folders claiming one remote: the first by slug order, and `mem projects list` reports the clash | Remote first where it exists; explicit ids for the rest; never the folder name alone |
| D4b | Fail closed: every resolved link is recorded in the machine registry (`link: <slug>` on the path's entry). When the registry says a path is linked and the store or the link's folder cannot be read, commands refuse with the reason; they never create or write `.memory/`. A `.memory/` holding files beside a link is reported by `mem projects list` and at session start | Pre-mortem: a silent fallback splits a project's memories in two |
| D5 | Nothing inside a repository can create or name a link: `<project>/.memory/mem-project.yaml` is read for `lifetimes:` only, and its `link:` key is ignored | A hostile repository must not pull another project's memories into a session |
| D6 | `mem projects link [--name <slug>] [--alias <words>]... [--add-remote <url>]...` brings the content of `.memory/` into the store folder (created when missing) and records the remotes. Per file: copy, compare bytes, then delete the source. A file whose bytes equal the store's is skipped and removed locally; a memory (`*.md` at the top level) that differs from a same-named one is stored under the next free name (`-2`), for curation to settle; any other differing file keeps the store's version and stays behind in `.memory/`, listed in the output. Refused: while `.memory/` is tracked by the repository or that cannot be established, under `MEM_SANDBOX=1`, when the store is not writable, while a capture run holds its lock, and until this clone's merge attributes cover `projects/` | Pre-mortem: a link from a second machine met the same names almost every time; the move crosses filesystems and races detached writers |
| D6b | `mem projects unlink` copies the store folder back into `.memory/` on this machine and marks the link `unlinked: <date>` in its `mem-project.yaml`; it deletes nothing from the store. A link marked unlinked resolves to `.memory/`; another machine that still holds the registry flag is told to run `mem projects unlink` there. `mem projects unlink --drop` removes the store folder, and only when it is marked unlinked | Pre-mortem: a deletion strands what another machine wrote after its last sync |
| D7 | Slug: `--name`, else `<owner>-<repo>` from the remote, else the folder name; lower case, `[a-z0-9-]`, `-2`, `-3` on a clash. Aliases are free text matched case-insensitively by `--project` | R2: all three identifiers, the weak ones never automatic |
| D8 | Automatic linking (R4): the user config file `link-remotes` (line file beside `push`; one glob per line over the normalized remote, such as `github.com/mili-ssm/*`; a line starting with `!` excludes). A project is linked automatically only when: it is not linked; every remote of the repository matches (and none is excluded); it is not a submodule; `.memory/` is not tracked; the command runs in the foreground (never in a hook, a detached run or with `MEM_PROJECT` set); and no link folder with the same slug already exists (then the owner links by hand). It happens before the write's target is resolved, at the first memory write, with one stderr line naming the slug. Reads never link | The owner's own file is the consent. Pre-mortem: a fork of a work repository under the owner's account, a first write hidden by the move, and a link made inside a detached run. Accepted risk: a repository whose only remote is under the owner's namespace but holds work data is linked; the stderr line and `mem projects unlink` are the answer |
| D9 | Reading: inside a linked project every command uses the linked folder with no flag. `--project <x>` accepts a registry name, a slug or an alias, and reaches a linked project that has no folder on this machine. Global search and the store's link scan skip `projects/`; `mem check` skips it for note rules only: the memory rules (size, conflict markers, unparseable records) cover `projects/*/*.md` as they cover `memories/` | R1. Pre-mortem: the commit validator relies on those rules |
| D10 | Sync: the attributes gain `projects/*/*.md merge=mem-memory`, and the driver receives the path (`%P`) so a file under `projects/` merges with project scope. Every machine that syncs the store must run this version before a project is linked: an older engine merges those files as plain text and may stop at `diverged` (no data lost). The changelog says so | Two machines observing one project memory must add up; the standing rule differs by scope |
| D11 | Under `MEM_SANDBOX=1` no link is resolved or created: the project uses `.memory/` as today | Evals must not touch the owner's store |
| D12 | One linked project per repository; no sub-path. `workspace.toml` travels with the folder; parents are still found by folder position and each resolves its own folder (linked or not) | Simplicity; revisit on a real monorepo |
| D13 | The registry stays the machine's path cache; `mem projects list` shows, per project, its path (or "no folder on this machine"), its slug when linked and its remotes | A linked project outlives its folder |
| D14 | `register_project` keeps keys it does not know when it rewrites an entry | Pre-mortem: the next write erased `link:` |

### Not in this plan

A second store for work projects (R3); a sub-path for monorepos (D12); `mem trust` sharing this identity; pointing Claude Code's own auto memory at the store.

## Global Constraints

- Repository: `packages/memory-cli`, branch `feat/project-in-store` from `feat/expiry`. Conventional Commits, no attribution lines.
- With no link in the store and no `link-remotes` file, behavior is byte-for-byte today's: existing tests pass unedited.
- Unit tests touch no clock, network or process; a test that needs git uses a real repository under `tmp_path` and is marked as the suite marks such tests.
- Git calls in `memories/` use a plain subprocess with `LC_ALL=C` and a timeout, as `memories/locations.py` does today (the import-graph test forbids `core/store_history` there); outcomes are read from exit codes; git's stderr is never echoed (it can hold a URL with a credential).
- A credential in a remote URL is never written to a file, a log line or an error message.
- Every touched Python file passes Ruff and basedpyright with no finding; `memory_cli/mem.py` stays under its line ceiling (parsers go in `commands/`).
- Words: "linked project", "link", "slug", "alias"; "store" for the vault.

## Review Focus

1. A remote URL carrying a token (`https://user:ghp_x@github.com/o/r.git`): no trace of the token in `mem-project.yaml`, in stderr or in the usage log (Task 1).
2. The same repository at two paths, in a worktree, and with an ssh and an https remote resolves to one folder; a fork with another owner does not (Tasks 1, 3).
3. `link` interrupted half way (a file present on both sides, a full disk simulated by a read-only target): nothing is lost and a second run finishes or refuses cleanly (Task 5a).
4. A repository whose `.memory/mem-project.yaml` declares `link:` for another project's remote gains no access (Task 3).
5. A linked project opened where the store is missing or unreadable: commands say so and do not silently write a fresh `.memory/` (Tasks 3, 4).

---

### Task 1: Link identity

**Files:**
- Create: `memory_cli/memories/project_links.py`
- Test: `tests/memories/test_project_links.py`

**Interfaces:**
- Produces:
  - `normalize_remote(url: str) -> str | None` (D3)
  - `slug_from(remote: str | None, folder_name: str) -> str` (D7, without the clash suffix)
  - `@dataclass(frozen=True) class Link: slug: str; folder: Path; remotes: tuple[str, ...]; aliases: tuple[str, ...]; name: str | None`
  - `read_links(store: Path) -> tuple[list[Link], list[str]]` (every `store/projects/*/mem-project.yaml` with a `link:` mapping; problems for unreadable ones; same size cap and regular-file rule as `lifetimes._read`)
  - `find_by_remote(links, remote) -> Link | None` (first by slug order), `find_by_name(links, text) -> Link | None` (slug, then alias, case-insensitive)
  - `write_link(folder: Path, link: Link) -> None` (updates only the `link:` key of `mem-project.yaml`, keeping `lifetimes:` and unknown keys)
  - `matches_pattern(remote: str, patterns: Sequence[str]) -> bool` (`fnmatch` over the normalized remote; blank and `#` lines ignored)
  - `PROJECTS_DIR = "projects"`, `LINK_REMOTES_FILE = "link-remotes"`

- [x] **Step 1: failing tests**: the three URL forms of D3 and `HTTPS://GitHub.com/O/R/`, a local path, an empty string, `file:///x`, a URL with a port; a token never appears in the result; slug cases (`github.com/mili-ssm/agent-skills` → `mili-ssm-agent-skills`, no remote → folder name, odd characters dropped, empty → `project`); `read_links` on a store with two links, a folder without the key, an unreadable file, an oversized file; `find_by_remote` clash order; `find_by_name` by slug and alias; `write_link` keeps `lifetimes:`; `matches_pattern` with `github.com/mili-ssm/*`.
- [x] **Step 2:** run, expect failures.
- [x] **Step 3:** implement; pure except `read_links` and `write_link`.
- [x] **Step 4:** tests, architecture tests.
- [x] **Step 5:** commit `feat(projects): link identity by normalized remote`.

### Task 2: The store's history and checks cover `projects/`

**Files:**
- Modify: `memory_cli/core/store_history/sync.py` (`MERGE_ATTRIBUTE`, `ensure_merge_driver`), `commands/admin.py` (`_merge_file`: optional path argument), `notes/check.py` (`_walked_files` and the rules), `notes/links.py` (`_markdown_files`)
- Test: `tests/core/test_merge_driver.py`, `tests/core/test_store_sync.py`, the check tests

**Interfaces:**
- Produces: attributes `memories/*.md merge=mem-memory` and `projects/*/*.md merge=mem-memory`; driver line `<python> -I -m memory_cli.mem history merge-file %O %A %B %P`; `_merge_file` uses scope `project` for a path under `projects/`, `global` otherwise, and still accepts three arguments; `sync.covers_projects(store: Path) -> bool` (this clone's attributes hold the second line).

- [x] **Step 1: failing tests**: the attributes file holds both lines and is rewritten once when it holds only the old one; two clones each observing the same memory under `projects/x/` end with the summed `observed` (real git, as the existing two-clone tests); a three-argument call works; note rules ignore files under `projects/`; the memory rules report a conflict marker, an oversized file and an unparseable record under `projects/x/`; the link scan skips `projects/`.
- [x] **Step 2:** run, expect failures.
- [x] **Step 3:** implement.
- [x] **Step 4:** affected tests, whole suite.
- [x] **Step 5:** commit `feat(projects): the store's merge driver and checks cover projects/`.

### Task 3: The resolver

**Files:**
- Modify: `memory_cli/memories/locations.py`
- Test: `tests/memories/test_project_resolution.py`

**Interfaces:**
- Consumes: Task 1.
- Produces: `locations.remotes_of(project: Path) -> tuple[str, ...]` (normalized, origin first; empty without a remote or on a git failure or timeout); `locations.linked(project: Path, env: Mapping[str, str], store: Path | None = None) -> Link | None` (D4; `store` None resolves the store as `global_memories_root` does); `locations.memory_folder(project, env, store=None) -> Path` (D4, D4b, D11; raises `LinkUnreachableError` with the reason; cached per process by project, store and the env keys it reads; `locations.forget_resolution()` clears the cache); `register_project` keeps unknown keys (D14).

- [x] **Step 1: failing tests**: a repository cloned at two paths with one link resolves both to `store/projects/<slug>`; ssh and https remotes match; a worktree resolves through its main worktree; a fork with another owner does not match; `MEM_PROJECT_ID` is honoured without a remote and when the remotes include the link's, and ignored otherwise; a registry `link:` resolves a repository without a remote and survives `register_project`; no link gives `.memory/`; a link marked `unlinked` gives `.memory/`; `MEM_SANDBOX=1` gives `.memory/`; a `link:` key inside the repository's own `.memory/mem-project.yaml` is ignored (Review Focus 4); registry flag set and store missing, or link folder gone: `LinkUnreachableError`, and no `.memory/` is created (Review Focus 5); a git timeout gives no remotes and no crash.
- [x] **Step 2:** run, expect failures.
- [x] **Step 3:** implement.
- [x] **Step 4:** affected tests, architecture tests.
- [x] **Step 5:** commit `feat(projects): a resolver finds a project's memory folder, linked or local`.

### Task 4: Every caller goes through the resolver

**Files:**
- Modify: callers of `project_dir` and direct builders of the path: `commands/common.py`, `commands/memory.py` (including the `relative_to(target.project)` output line), `commands/curate.py`, `commands/admin.py`, `commands/hooks.py`, `commands/lifetimes.py`, `memories/parents.py`, `memories/lifetimes.py`, `entry/capture.py` (including its "has no memory folder" skips), `corroborate/decide.py`, `corroborate/run.py`, `syntheses/project.py`
- Test: `tests/architecture/` (a test that fails when `project_dir(` or `/ PROJECT_DIR` appears outside `memories/locations.py` and the move module), plus one command-level test per area inside a linked project

**Interfaces:**
- Consumes: Task 3.

- [x] **Step 1: failing tests**: the architecture test; inside a linked project `mem remember` writes into the linked folder and prints a path, `mem search`, `mem show`, `mem memories`, `mem curate`, the session start text, `mem lifetimes` (project settings from the linked folder), parents and children, project syntheses, capture and corroboration all use the linked folder; `mem search` from another folder returns none of its memories; a `LinkUnreachableError` becomes one clear stderr line and a non-zero exit in commands, and a skip with a log line in background runs.
- [x] **Step 2:** run, expect failures.
- [x] **Step 3:** implement. If the diff passes about 800 lines, stop and report: the task is then split by area.
- [x] **Step 4:** affected tests, whole suite.
- [x] **Step 5:** commit `refactor(projects): every caller reaches the memory folder through the resolver`.

### Task 5a: `mem projects link`, `unlink`, `list`

**Files:**
- Create: `memory_cli/memories/project_move.py`
- Modify: `memory_cli/commands/admin.py` (the `projects` command and its parser)
- Test: `tests/memories/test_project_move.py`, `tests/commands/test_projects_link.py`

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces: `project_move.into_store(local: Path, folder: Path) -> MoveReport` and `project_move.back(folder: Path, local: Path) -> MoveReport` (`MoveReport`: moved, skipped as identical, renamed, left behind).

- [x] **Step 1: failing tests**: D6 and D6b case by case: link then unlink on one machine restores every file byte-equal; a second machine's link skips identical files, renames a differing memory to `-2`, leaves a differing non-memory file behind and lists it; a failure while copying leaves the source intact and a second run finishes (Review Focus 3); each refusal with its reason (tracked `.memory/`, tracking unknown, sandbox, store not writable, capture lock held, attributes not covering `projects/`); `--name`, `--alias`, `--add-remote`; slug clash gets `-2`; a repository without a remote links by registry entry; `unlink` marks the link and deletes nothing in the store; `unlink --drop` refuses an unmarked link; a second machine with the registry flag and a link marked unlinked is told to run `mem projects unlink`; `list` shows path or "no folder on this machine", slug, remotes, a remote clash and leftovers in `.memory/`; a credential in a remote never reaches a file or stderr (Review Focus 1).
- [x] **Step 2:** run, expect failures.
- [x] **Step 3:** implement.
- [x] **Step 4:** affected tests, whole suite.
- [x] **Step 5:** commit `feat(projects): link, unlink and list`.

### Task 5b: Automatic linking and `--project` by slug or alias

**Files:**
- Modify: `memory_cli/memories/locations.py` (`auto_link`), `commands/memory.py` (before the write target is resolved), `commands/common.py` (`_named_folder`, `_other_projects`), `corroborate/run.py`
- Test: `tests/commands/test_projects_auto_link.py`, `--project` tests

**Interfaces:**
- Consumes: Tasks 1–5a.
- Produces: `locations.auto_link(project, env, store) -> Link | None` (D8).

- [x] **Step 1: failing tests**: with `link-remotes` holding `github.com/mili-ssm/*`, the first foreground `mem remember` in a matching unlinked project links it, says so once on stderr, and the memory lands in the linked folder; not linked when: a second remote does not match, a `!` line excludes it, the project is a submodule, `.memory/` is tracked, `MEM_PROJECT` is set, the command is a hook or detached run, a folder with that slug already exists (one line asks for a manual link), or the command only reads; `--project <slug>` and `--project "<alias>"` read a linked project with no folder on this machine; an unknown name fails as today; corroboration counts a linked project once.
- [x] **Step 2:** run, expect failures.
- [x] **Step 3:** implement.
- [x] **Step 4:** affected tests, whole suite.
- [x] **Step 5:** commit `feat(projects): automatic linking by remote pattern; --project by slug or alias`.

### Task 6: Engine docs and changelog

**Files:** `packages/memory-cli/README.md`, `CHANGELOG.md`

- [ ] **Step 1:** README section "Keep a project's memories in the store": what a link is, `mem projects link`/`unlink`/`list`, the `link-remotes` file, identity and its order, what is and is not read where, what stays local (work projects), dev containers and second machines, the sandbox rule, privacy (slug, aliases and remote enter the store's history). CHANGELOG `[Unreleased]`.
- [ ] **Step 2:** every command and flag named exists (`--help`).
- [ ] **Step 3:** commit `docs: project memories kept in the store`.

### Task 7: Agent-Skills docs, ADR and plugin text

**Files (Agent-Skills, branch `feat/memory-project-in-store` from `feat/memory-expiry`):** new ADR (next free number; amends 0023 and 0047 where it changes path identity), `plugins/memory/docs/store-and-records.md`, the `memory` skill's lines on `--project`, plugin hooks or scripts that name `.memory` directly (grep; fix or report), `plugins/memory/CHANGELOG.md`, `docs/backlog.md`, the [dev containers plan](2026-12-03-memory-dev-containers.md) (its dependency is met).

- [ ] **Step 1:** write them.
- [ ] **Step 2:** `python3 scripts/port.py`, `python3 scripts/validate.py`, `claude plugin validate .`.
- [ ] **Step 3:** commit.

## To explore (not blocking)

1. Whether `mem trust` (workspaces design) and the link should share one identity mechanism.
2. Privacy of names in the store's history for a private remote.
3. Claude Code's own auto memory directory pointed at the linked folder.

## Deferred findings (end-of-plan experiment, 2026-12-03)

| Finding | State |
|---|---|
| Two machines that each run a plain `mem observe` on one memory from the same base on the same day write identical bytes; git does not call a merge driver for byte-equal sides, so the merged count is one short. Same for global memories; sightings that name a session differ and are not affected | Pre-existing limit of the two-way sync (ADR 0050); not fixed here |
| `mem search` in a project unlinked on another machine prints the "run `mem projects unlink`" hint and then `no matches` | Low; wording |
| The refusal for an unreachable store prints two lines that both name the store path | Low; wording |
| The subagent start hook text (`plugins/memory/hooks/subagent-start.sh`) still says project memories are files in `.memory/`; three host tests pin that text byte for byte | To change at the plugin release, with the test constants, as a deliberate prompt change |

## Kill criteria (pre-mortem 2026-12-03)

- A store commit under `projects/` for a repository with a remote outside the owner's patterns: remove `link-remotes`, stop.
- A `.memory/` with files found beside a linked folder on any machine: stop, fix the fallback.
- `diverged` caused by a path under `projects/`: pause linking.
- The resolver adds more than 50 ms p95 to `mem search` or session start: re-plan with an index file.
- The capture log says "no memory folder" for a linked project: stop the rollout.
