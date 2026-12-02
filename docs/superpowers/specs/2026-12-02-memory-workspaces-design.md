# Memory workspaces: parent and child folders share memories

Status: decisions accepted in [ADR 0047](../../adr/0047-memories-of-parent-folders-load-by-position.md) (2026-12-02; the details marked proposed are not ruled), not built · Date: 2026-12-02 · Owner request 2026-12-02 · Amends D1, D10 and D24 of the [memory design](2026-11-17-memory-plugin-design.md)

A session in one folder should also get the memories of the folders above it and, where useful, below it, for monorepos and folders that hold several repositories. Proposal: **parents load by position, without setup; children only where the parent declares them**, in the way uv lists workspace members. Parents hold few, general memories that apply to the child; children hold many that mostly do not apply to the parent.

Engine work goes to the `memory-cli` repository (ADR 0043); this repository changes the skill, the hook text and the user docs.

## Request and how it was read

| Part | Source | Type |
|---|---|---|
| Load the memories of parent folders and/or child folders automatically | Owner | Functional, requirement |
| Fit monorepos "and things like that" | Owner, as an example | Suggestion: the other layouts below are inferred |
| Think of how uv does it | Owner | Suggestion (a means) |
| Parents load seamlessly, children by declaration in the TOML, so they can be browsed if wanted | Owner, 2026-12-02, first asked as a question, then confirmed | Decided; a project opts out with `parents = false` |
| At the root, members are only counted at session start; their memories appear when searching | Owner, 2026-12-02 | Decided |
| Siblings are searched only with `--workspace` | Owner, 2026-12-02 | Decided |

## Today: one project scope, found by git

Observed with memory-cli 0.2.1 on 2026-12-02 (`memories/locations.py`, `project_root`): the project is `MEM_PROJECT`, else the main worktree of the git repository that holds the current folder. Its memories are in `<root>/.memory/`. Each command resolves it again from its own folder, and the engine assumes one project plus one global scope. Below, *git root* is the repository's folder and *root* alone, or *parent* and *member*, refer to a workspace: the root is the folder whose `workspace.toml` lists members.

| Layout | Session in | Project today | Gap |
|---|---|---|---|
| Monorepo, one git repository | A package | The repository root | Parent works by accident; packages cannot have their own memories, so all share one list |
| Repository nested in another (for example `packages/memory-cli/` in this one, a separate git checkout) | The inner repository | The inner repository | The outer project's memories are not seen, and the reverse |
| Folder without git that holds several repositories | The outer folder | None (`mem remember` refuses) | No project memory at all |
| Linked worktree | The worktree | The main worktree | None: shared on purpose |
| Submodule | The submodule | The submodule's folder | As a nested repository |

## What uv does, and what is taken from it

Sources: [workspaces](https://docs.astral.sh/uv/concepts/projects/workspaces/), [configuration files](https://docs.astral.sh/uv/concepts/configuration-files/), read 2026-12-02; rows marked *observed* were run on uv 0.11.19 in a throwaway workspace.

| uv | Here |
|---|---|
| The root declares `members` and `exclude` globs; `exclude` wins | Same |
| From a member's subfolder, uv finds the member as the project and the root as the workspace (*observed*) | Same for members that are folders of one repository |
| A project under a root that does not list it, or excludes it, is independent (*observed*) | Same downwards: a parent never sees a child it does not list. Not taken upwards: a child sees its parents without being listed |
| The root is itself a member | Same |
| A `.git` inside a listed member does not cut it off (*observed*, member `a` after `git init`) | Same: needed for nested repositories |
| One lockfile for all members | Not taken: each member keeps its own `.memory/`, so a memory keeps its place and a member can leave |
| `--package` selects a member | Existing `--project <name>` covers a look at one member |
| Where the upward search stops: not stated in the pages read | Own rule below |

Claude Code gives the loading direction: [it reads instruction files](https://code.claude.com/docs/en/memory) of every ancestor at launch, and those of subfolders only on demand. Parent content is small and applies to the child; child content is large and mostly does not apply to the parent.

## Proposed behavior

### Declaration (children only)

`<root>/.memory/workspace.toml`, created by `mem workspace init` (TOML: `tomllib` is in the standard library, so no new dependency):

```toml
[workspace]
members = ["packages/*", "services/api"]
exclude = ["packages/legacy"]
```

A project that should not load its parents says so in its own file: `parents = false` at the top level. Being inside `.memory/`, the file is local by default and shared only where a project commits its memories (D6).

### Resolution

1. **Starting folder**: `MEM_PROJECT` if set; else the current folder, mapped to the same path in the main worktree when it is in a linked one (a submodule keeps its own folder).
2. **Project**: `MEM_PROJECT` or the git root, as today, with two additions. A listed member that holds the starting folder is the project (so a package of a one-repository monorepo can have its own `.memory/`). Outside git, the nearest folder above with a `workspace.toml` is the project.
3. **Parents**: every folder above the project that has a `.memory/`, nearest first, unless the project says `parents = false` (the walk then stops there). Each ancestor is mapped through its own main worktree and deduplicated by resolved path. The walk stops before the resolved home folder; outside home there are no parents.
4. **Children**: the members the project's own `workspace.toml` lists, for a session in that project. Not recursive: a child's own members are not added.
5. **Limits**: a `.memory/` that is a link or belongs to another user is skipped. Each parent has a file cap and all parents share a time budget (proposed: 100 ms); over it the parent is skipped and one line says so, because the hook kills the whole text at 4 s. Members must resolve inside the root: `..`, absolute paths and links that leave it are refused, and a glob never descends into `.git`, `.venv` or `node_modules`.
6. A broken or unreadable `workspace.toml` is reported in one line and fails closed: no members and no parents. `mem workspace init` excludes `.memory/` from git before creating it (`ensure_excluded` returns early once the folder exists).

### What is loaded

| Session in | Session start | `mem search` | `mem remember` writes to (stage 2) |
|---|---|---|---|
| A folder with parents | Its own counts, and lessons of its own and of its parents | Own, parents, global | The project; `--parent` writes to the nearest parent |
| A root with declared members | As above, plus one line with each member's name and memory count | Own, parents, every member (labelled `project: <member>`), global | The root |
| Neither | As today | As today | As today |

- **Siblings** (other members of the root that lists the project) are searched only with `--workspace`.
- **Nearest first**: search prints own, then parents, then members, then global, and hides no record because another one disagrees. An exact handle (`mem show m:…`) held in several scopes opens the nearest, as today.
- **One budget**: lessons of parents compete inside the existing `RULES_LIMIT` (3,200 characters). Today `rules.choose` puts the best `PROJECT_FIRST` project lessons first and ranks all the rest together; parents come in as a separate input to `choose` and never in that first group, because the session start text has a kill criterion (median 4,500 characters; 4,206 on 2026-11-26, memory plan).
- **Scope question when writing** gains a step: true only here → project; true in the other folders under the parent → `--parent`; true anywhere and free of business data → `--global`. In doubt, the project.

### Rules that must not weaken

| Rule | Why |
|---|---|
| A project and any ancestor it loads count as one project when a general lesson needs two (`GLOBAL_MIN_PROJECTS`); so do a root and its declared members | A parent lesson seen in a child and recorded again there is an echo, not independent evidence. Without this an echo can become an established global lesson |
| A parent record is never written from a child except by `mem remember --parent` (stage 2): `confirm`, `forget`, `merge`, `curate` and the background passes keep the project and global scopes only, and refuse a parent handle with the folder it belongs to | `_memory_scopes` and `curate --done` act on every scope they are given |
| Capture knows the parents' claims (listed unhandled as `(parent)` in `recorded.txt`) and drops an echo | Today it compares against the project and global only |
| A parent lesson that git tracks, or whose git check fails, never loads as a rule; it can appear in search, marked `from repository`. A project's own tracked lessons keep loading as today, marked | A parent is a folder the session did not open, so its trust is lower than the project's; `tracked_memories` fails open (a failed check means untracked), and search rows carry no mark today |
| Parent and member memories tracked by git stay marked `from repository`, per member | A cloned repository's author is not the reader |
| Memories in an umbrella folder reach every project below it until that project sets `parents = false`: `mem remember --parent` says which folder it writes to | The owner must see when a memory will be shown in other repositories |
| A child's memories never reach a parent or a sibling by position | An umbrella folder can hold unrelated clients' repositories, and a cloned repository can bring its own memories |
| The business-term check of global writes is unchanged | A workspace is still project scope |
| Curation, capture and corroboration keep working on one folder at a time | Merging across members would move records between owners |

## Trusting a repository (owner decision 2026-12-02)

The owner asked whether the memories of a synced git repository could be trusted once, in memory's global configuration, so that its lessons do load. Today (owner ruling of 2026-11-24, the light version): a project's tracked memories load without the owner's mark and labelled `(from repository)`; a parent's tracked lessons never load as rules (ADR 0047 point 4). Trust would lift the second limit for chosen repositories. It belongs with stage 1b, because stage 1 loads no rules.

| Point | Proposal |
|---|---|
| Where | `trusted` in the user's config folder, one entry per line, read by `config.config_lines`. Never inside a repository: a repository cannot trust itself |
| Commands | `mem trust add [PATH]`, `remove`, `list`. `add` refuses without a terminal, because an agent that reads a hostile file could be told to run it; the owner runs it by hand |
| What an entry names | The main worktree's resolved path and its `origin` URL. When the URL changes, trust lapses and one line says so |
| What it allows | Tracked lessons of that folder may load as rules in a child. Labelled `(from trusted repository)` |
| What it does not change | Standing, quarantine, triage, the secret and symlink checks, the limits. `owner_confirmed` in a tracked file still does not count |
| Residual risk | Whoever can push to the trusted repository can add a lesson that loads. Pinning a commit would close it, at the cost of confirming again after every pull; not proposed for a repository the owner syncs alone |

Ruled by the owner on 2026-12-02: the shape above, path plus `origin` URL, for parent folders only. Not taken: pinning a commit, and lifting the rule for the project's own tracked memories. Not built: it comes with stage 1b.

## Alternatives

| Option | Why not |
|---|---|
| Children load by position too | It joins unrelated projects under one umbrella folder, and a descendant scan costs time at every session start |
| Both directions need a declaration (the first version of this design) | Safer, but the useful and cheap direction then needs setup. Cost of the choice: memories written in an umbrella folder reach every project below it, until that project says `parents = false` |
| Leave the feature out | Today a session in a nested repository sees nothing of the outer project |
| One store at the root, with a `paths` field on each memory | Good inside one git repository and needs no new folders, but does not reach nested repositories; can be added later for path-scoped memories |
| Each member names its parent (`extends`) | Several files to keep aligned, and the root cannot list its members without a scan |
| Read the members from `uv`, `pnpm`, `cargo` workspace files | Tied to each ecosystem and silent about non-code folders; could later propose `members` in `mem workspace init` |

## What would change

| Area | Change |
|---|---|
| `memories/locations.py` | Resolution above, returning project, parents and members; the one place every command asks |
| A parent resolver beside `commands/common.py` `_memory_folders` | Used only by search, show, `mem rules` and session start. `_memory_folders` and `_memory_scopes` stay two-way: `mem rules` unpacks two, `curate` indexes by scope, and writers act on each |
| `memories/model.py` | `Memory` gains its origin folder; its scope stays `project`, because the symlink guards depend on it |
| `commands/hooks.py` `session_index`; `memories/rules.py` `choose` | Parents as a separate input, never in the `PROJECT_FIRST` group, never counted as due or worse; member line at the root |
| `session/handoff.py` `_project_root` (nearest `.git`), `syntheses/project.py` `worktree` (the linked worktree's own top level) | Two more ways to find a root; decide for each whether it follows the new resolution or stays per working tree on purpose |
| `entry/capture.py` (takes the project from `MEM_PROJECT`), `corroborate/run.py` (sets it), `memories/sightings.py` `projects` | Sighting key of the declaring root for a declared member, derived from `MEM_PROJECT` too |
| Background passes (settle, integrate, corroborate, auto-curation) | Not read for this design; inventory before planning |
| This repository | `skills/memory/SKILL.md` scope question, `plugins/memory/docs/`, hook tests |

Existing stores need no migration, but a project below a folder with memories starts to see them on upgrade. On the owner's machine no registered project is inside another (`mem projects list`, 2026-12-02); a session in `packages/memory-cli/` would start to see this repository's memories.

## Suggested stages

Each ends with its own check and is useful without the next. Order (owner, 2026-12-02): after the memory kill read, which passed the same day, and parents before children.

1. **Parents in search and show only**, with `parents = false` (the only key read from `workspace.toml`), the capture echo drop and the counting rule, so a parent claim is not recorded again as new. Check: every layout in the table of today's scope resolves as described, including worktrees and submodules; output is identical for a project without parents; no test or real run writes to a parent folder; an echo test records nothing and counts no sighting; a tracked parent record shows its mark; search time with parents stays within the gate of the stage 1 plan (60 ms over the baseline at p95).
1b. **Parents at session start**, after the start-text limit is ruled on (task 8 of the effect measurement): the median is already 4,640 characters against the 4,500 limit. Check: `session-index` p95 under 400 ms over 60 runs in a child, and the median grows by at most 150 characters.
2. **Write**: `mem remember --parent` and the skill's scope question.
3. **Children**: `workspace.toml`, `mem workspace init|show`, members in search, the count line, `--workspace`, the counting rule. Only when the owner has a monorepo that needs it.

Stage 1 plan: [memory parents, stage 1](../plans/done/2026-12-02-memory-parents-stage-1.md).

Kill criteria (proposed): stop and revert when any write, curation mark or capture changes a parent folder, when an echo becomes a child record or a global whose projects are ancestor and child, or when a tracked parent record shows unmarked; parents leave the session start when it misses its stage 1b checks. After two weeks, fewer than 20 searches in projects with parents means "no evidence", and stage 2 does not start. The usage log gains the scope and project key of each memory returned.
