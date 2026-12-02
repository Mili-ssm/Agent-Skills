# 0045 Plugins are listed in the Claude directory from main

Status: accepted · Date: 2026-12-02 · Amends 0026, 0027

## Context

The owner wants the plugins in the official stores, Claude first and Codex later, with automatic updates (owner, 2026-12-02). Facts read on 2026-12-02; the directory pages are undated:

| Fact | Source |
|---|---|
| The directory takes submissions from any paid plan; `claude-plugins-official` takes none through that portal | claude.com/docs/directory/publish; code.claude.com/docs/en/plugins/publish.md |
| It reads only the plugin folder; a README of 40 words and a `LICENSE` or a manifest `license` must be there | claude.com/docs/plugins/pre-submission-checklist |
| An empty ref follows the default branch; a tag stays on its commit until someone changes it and publishes again | claude.com/docs/plugins/submit |
| Auto-publish puts a passing version live; a held or failed version waits for a reviewer | same |
| Variables, command substitution and calls to other files in a hook script are "held for a reviewer" | pre-submission checklist |
| Software that collects data or connects to a remote service needs a privacy policy link | support.claude.com/en/articles/13145358 (read through a summary) |

Not documented: whether review admits mods, whether a held finding already cleared holds the next version, and how synced plugins update on Desktop.

## Decision

1. **Channel**: the directory, one submission per plugin folder, following `main` (empty ref) with "Publish new versions automatically" on. The owner submits from their account.
2. **License**: each `plugin.json` states `MIT`; the single root `LICENSE` of ADR 0027 stays.
3. **Privacy**: one `PRIVACY.md` at the root, linked from every plugin README. It joins the public paths of ADR 0026, because the listings link to it.
4. The `mili-ssm` marketplace stays the channel that always works.

## Alternatives

| Option | Rejected because |
|---|---|
| Follow a tag per plugin | Each release would need a manual change and publish |
| A `LICENSE` copy per plugin | The manifest field meets the rule without copies |
| A privacy text per plugin | Four copies of the common part drift |

## Consequences

- A merge to `main` that raises a version reaches directory users once the scan passes; `main` already holds only releases.
- A change to what a plugin sends, stores or reads updates `PRIVACY.md` in the same change.
- The hook scripts of `agent-skills` and `memory` are expected to be held, which may delay their updates.

## Revisit if

Review rejects mods; held findings stop every `agent-skills` update; or the directory reads files outside the plugin folder.
