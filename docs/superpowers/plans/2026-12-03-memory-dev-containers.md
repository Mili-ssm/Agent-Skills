# Memory inside a dev container without touching the team's files

Status: not started (draft, 2026-12-03) · Owner request of 2026-12-03 · Depends on the [two-way sync plan](2026-12-03-memory-store-two-way-sync.md) and the [project-in-store plan](2026-12-03-memory-project-in-store.md)

**Re-review before executing (owner, 2026-12-03):** this plan is an outline, and the owner has little practice with dev containers. Before its first task, run stage 1 (a real container) and rewrite the rest from what it shows.

**Goal:** the owner opens a shared repository in a VS Code Dev Container and has their own Claude Code with their own memory, while nothing of theirs is added to the repository or to its `.devcontainer/devcontainer.json`.

## What the official documentation says (read 2026-12-03)

| Fact | Source |
|---|---|
| No user-level override of `devcontainer.json` exists; `mounts` and `containerEnv` are properties of that shared file | [containers.dev reference](https://containers.dev/implementors/json_reference/); no local override found in any official page |
| User settings that need no repository change: `dotfiles.repository`, `dotfiles.targetPath`, `dotfiles.installCommand`, `dev.containers.defaultFeatures`, `dev.containers.defaultExtensions` | [VS Code Dev Containers](https://code.visualstudio.com/docs/devcontainers/containers) |
| The host's git credential manager is reused in the container and a running SSH agent is forwarded | [Sharing git credentials](https://code.visualstudio.com/remote/advancedcontainers/sharing-git-credentials) |
| `updateRemoteUserUID` (default `true`) matches the container user's ids to the host's | containers.dev reference |
| Claude Code runs inside the container; `~/.claude` (token, settings, history) and `~/.claude.json` are in the container's home and are lost on rebuild unless a named volume holds them; `CLAUDE_CONFIG_DIR` relocates both; the guidance puts the volume in `devcontainer.json` | [Claude Code dev container page](https://code.claude.com/docs/en/devcontainer) |
| Not confirmed: where the user-level `CLAUDE.md` is read from in the container; file locking on bind mounts with Docker Desktop | gaps of the same research |

## Approach (proposed, not ruled)

The container is one more machine. A personal dotfiles repository, set once in the owner's VS Code user settings, runs an install script at container creation that:

1. installs `uv` and `memory-cli`;
2. clones the owner's store from its remote into the container's home and lists it in the `push` file (the two-way sync then keeps it in step);
3. installs the `memory` plugin for Claude Code, and the owner's user-level `CLAUDE.md`.

Project memories reach the container through the store: the project is linked ([project-in-store plan](2026-12-03-memory-project-in-store.md)) and found by its git remote, so the `/workspaces/<name>` path does not matter and no `.memory/` folder is needed in the shared workspace.

## Where the friction is

| Friction | Answer | State |
|---|---|---|
| The store is on the host and no personal mount is possible | Clone it in the container; sync both ways | Needs the sync plan |
| The project path changes inside the container | Identity by git remote | Needs the project-in-store plan |
| `mem` and the plugin are not in the image | Dotfiles install script | To build (stage 2) |
| Credentials for the store's remote | Host credential helper or forwarded SSH agent | Documented; to verify in stage 1 |
| Claude's sign-in and plugins are lost on every rebuild | No clean answer without the shared file: sign in again, or ask the team for a volume | Open question 1 |
| A rebuild also loses the store clone's unpushed commits and the machine state (registry, logs) | The session-end sync pushes; state the limit | To verify in stage 1 |
| `.memory/` of an unlinked project sits in the bind-mounted workspace and is visible to the team's tools | It is excluded through `.git/info/exclude`, which is local; link the project to avoid the folder at all | Already true |

## Stages (outcomes)

- [ ] 1. Spike in a real dev container of a throwaway repository, by hand: record each step that fails or needs the shared file. Check: a written list of observed frictions replaces the table above.
- [ ] 2. A documented dotfiles install script (in `plugins/memory/docs/`, not shipped as code unless stage 1 shows it is stable). Check: a fresh container reaches a working `mem search` and a session start with memories, with no change in the repository's `git status`.
- [ ] 3. Docs page "Memory in a dev container" with the limits. Check: `python3 scripts/validate.py`.

## Open questions for the owner

1. Claude's sign-in after each rebuild: accept signing in again, or is asking the team for a named volume at `~/.claude` acceptable in some repositories?
2. Should the container get the whole store or only the linked project's folder (a sparse checkout)? The whole store is simpler; a sparse one keeps other projects' memories out of a container the team's tooling can read.

## To explore

1. GitHub Codespaces and the Dev Containers CLI: the same dotfiles mechanism is expected to apply; not checked.
2. Whether `MEM_PROJECT_ID` should be set by the script or the remote match is enough.
3. Docker Desktop file locking, relevant only if a later variant mounts the host's store instead of cloning it.
