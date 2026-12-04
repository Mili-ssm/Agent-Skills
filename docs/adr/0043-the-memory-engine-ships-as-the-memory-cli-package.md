# 0043 The memory engine ships as the `memory-cli` package, one install per user

Status: accepted · Date: 2026-11-29 · Amends 0035, 0036 · Amended by 0059

## Context

- The engine (`plugins/memory/engine/`, 106 modules, about 36,600 lines on 2026-11-29) ships inside the plugin, once per host. Claude and Codex each carry a copy, and the terminal reaches one of them through marker launchers (`mem install-command`) that follow the last session's plugin root.
- [ADR 0036](0036-memory-codex-port-core.md) rejected a packaged engine (`uv tool install`) because a second environment drifts from the plugin version. [ADR 0035](0035-memory-bin-scripts-run-through-uv.md) made every launcher run one uv script environment per plugin version.
- The [shared CLI spec](../superpowers/specs/2026-11-29-shared-memory-cli.md) answers the drift with a protocol revision: the plugin declares the revision it needs, the CLI reports the set it supports, and the adapter refuses a mismatch. Product versions may differ.
- The engine imports about 17 generic top-level packages (`core`, `commands`, `notes`, `templates`, …). A wheel that installs them into `site-packages` collides with other distributions, so it cannot go to a public index as is.
- The engine is POSIX-only (`fcntl`, `O_NOFOLLOW`, `start_new_session`) and every hook is bash.

## Decision

Owner decisions of 2026-11-29:

- Publish the engine as the distribution `memory-cli` (import package `memory_cli`, commands `mem` and the seven `mem-*` entry points) from a public MIT repository `Mili-ssm/memory-cli`, to PyPI through Trusted Publishing from GitHub Actions. Install with `uv tool install memory-cli`.
- First releases support Linux and macOS. Native Windows is a later plan; WSL counts as Linux.
- During the extraction the plugin's engine is frozen: new features land in `memory-cli` only, and the plugin receives critical fixes only, applied to both copies.
- Rename to one import package inside this repository before extracting, so the plugin and the wheel run the same source until the move (pre-mortem of 2026-11-29).
- What this amends: ADR 0036's rejection of a packaged engine (its drift concern is answered by the protocol check) and ADR 0035's one environment per plugin version (the installed CLI has its own environment once hosts switch).
- The plugin keeps its bundled engine until the hosts resolve the installed CLI through the protocol check; then one reviewed plugin release removes it. Until then ADR 0035's launchers stay as they are.

## Alternatives

| Option | Rejected because |
|---|---|
| Keep the engine bundled per host (ADR 0036) | Two copies per user, terminal follows the last host, no independent CLI release |
| `shared-memory-cli` or `agent-memory` as the name | Owner chose one name for repository, distribution and docs |
| GitHub Releases only, no PyPI | Owner chose PyPI: one install command on every platform, no URL to update |
| Extract first, rename in the child | Two diverging copies for the whole rename and port, and a risk of publishing a namespace-polluting version that PyPI never lets us re-upload |
| Windows in the first release | Blocks publishing on a locking, file safety and process port plus bash hooks |

## Consequences

- The memory plugin's work order gains the extraction; plugin engine features wait for it.
- New greenfield work: CI (this repository has none) and a release workflow in the child repository; a PyPI pending publisher that only the owner can create.
- Hooks need an in-process protocol check that fits the 0.5 s session-start budget, and a visible repair line when the CLI is missing.
- Existing users have marker launchers at `~/.local/bin/mem`, uv's default tool directory; the cutover must remove them before `uv tool install`.

## Revisit if

- Session-start p95 exceeds 0.5 s with the protocol check enabled.
- An old-engine and new-CLI contention test loses a write or shows two lock holders.
- The PyPI name or the trusted publisher cannot be secured.
- The owner asks for native Windows support.
