# Nested package checkouts

Optional checkouts of separate repositories, for developing them beside Agent-Skills. Nothing in this repository reads them: a fresh clone builds and passes its checks without them.

| Folder | Repository | Purpose |
|---|---|---|
| `memory-cli/` | [Mili-ssm/memory-cli](https://github.com/Mili-ssm/memory-cli) | The standalone `mem` engine ([ADR 0043](../docs/adr/0043-the-memory-engine-ships-as-the-memory-cli-package.md)) |

## Local development versus end-user install

| Need | Do |
|---|---|
| Develop the CLI | `git clone https://github.com/Mili-ssm/memory-cli.git packages/memory-cli`; it is its own Git repository (ignored here), so commit and push from inside it. VS Code lists it in Source Control through `git.repositoryScanMaxDepth` in `.vscode/settings.json` (reload the window after cloning) |
| Install it as a user | `uv tool install memory-cli` once it is on PyPI; until then `uv tool install ./packages/memory-cli` |
| Try a candidate without touching your active install | `uv run --directory packages/memory-cli mem --help` (runs from the checkout's own environment) |

Until the plugin switches to the installed CLI (plan task 5), `plugins/memory/engine/` keeps a frozen copy: new engine features land in `memory-cli`, and critical fixes go to both copies.
