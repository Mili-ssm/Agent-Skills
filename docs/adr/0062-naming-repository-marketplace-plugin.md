# 0062 Repository, marketplace and plugin are named apart in the docs

Status: accepted · Date: 2026-12-11

## Context

- One string, `agent-skills`, named three things: the GitHub repository `Mili-ssm/Agent-Skills`, the marketplace `mili-ssm` (`.claude-plugin/marketplace.json`) and the plugin `agent-skills` (`plugins/agent-skills/`). The README H1 said `# agent-skills` although the file fronts the repository and the marketplace, so readers and agents took the repository for the plugin.
- The repository also holds the plugins `memory`, `plan-progress` and `tool-fold`, so "agent-skills" never covered the whole.

## Decision

| Name | Kind | Where | Install / ID |
|---|---|---|---|
| `Mili-ssm/Agent-Skills` | Repository (also the local folder name) | GitHub | `git clone` |
| `mili-ssm` | Marketplace | `.claude-plugin/marketplace.json` | `/plugin marketplace add Mili-ssm/Agent-Skills` |
| `agent-skills`, `memory`, `plan-progress`, `tool-fold` | Plugins | `plugins/<name>/` | `<plugin>@mili-ssm`; subagent prefix `agent-skills:` or `memory:` |

- The table in `README.md` is the single home; other docs link to it.
- Docs say "repository", "marketplace `mili-ssm`" or "plugin `agent-skills`", never a bare "agent-skills" for the first two.
- No rename (owner, 2026-12-11).

## Alternatives

| Option | Blast radius | Verdict |
|---|---|---|
| Rename the repository | Every install command and `marketplace add` source, cloud-setup, Codex/Copilot port instructions, GitHub redirects only for web and git, local clones, user configs | Rejected: cost without a behavior gain |
| Rename the plugin | `agent-skills@mili-ssm`, the `agent-skills:` subagent prefix in routing text and offload tables, `/agent-skills:<cmd>`, user `CLAUDE.md` copies, memories and ports (ADR 0026 stubs) | Rejected: breaks installed users |
| Name them apart in the docs | README, a few headings | Chosen |

## Consequences

- README H1 and `## Plugin agent-skills` change; the anchors in `PUBLIC_README_HEADINGS` stay; an outside link to the old `#agent-skills` anchor now lands at the top of the page.
- A new doc follows the table; a bare "agent-skills" means the plugin.

## Revisit if

- A second marketplace appears, or the repository is split (then the repository name no longer matches one marketplace).
