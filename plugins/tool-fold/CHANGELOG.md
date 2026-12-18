# Changelog

All notable changes to this plugin. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions: [SemVer](https://semver.org/).

## [Unreleased]

## [0.6.1] - 2026-12-18

### Fixed

- Files delivered with `SendUserFile` stay visible in the chat and can be opened without expanding a tool group.

## [0.6.0] - 2026-12-13

### Added

- Agent cards show an icon for `general-worker`.

## [0.5.0] - 2026-12-11

### Added

- The main card shows how many times the conversation was compacted and how long ago the last one was (`◔ 13% ↻2 14m`), so a drop in the context share has its reason; the age stays true while the card idles (it refreshes once a minute). Above 80% context the mark shows `↻0` with none. `/agents-debug` lists the same count and age.

### Changed

- The session's token total left the main card (`Σ 28m 03s` now shows the busy time only); `/agents-debug` reports it as `session tokens`.

### Fixed

- README: the link to the tool-fold hand-back plan points to its new place under `docs/superpowers/plans/done/`.
- Docs: the README says when the `Agents` pane closes and states each fact once, so it is shorter and easier to read (wait card, estimates).

## [0.4.1] - 2026-12-04

### Fixed

- The agent band drops a finished subagent's background waits as soon as Claude Code no longer lists the agent, instead of keeping them, and re-estimating them, for half an hour or more.

## [0.4.0] - 2026-12-02

### Changed

- Labels are English (`Claude · working`, `finishing`, `over estimate`, `thinking…`, the `Agents` pane); Haiku's phrases follow the `language` setting or your latest prompt (Spanish and English are named; a sample of the prompt goes only while neither was recognized; an unrecognized prompt keeps the language already recognized). No migration needed: a command's cached phrase keeps the language it was written in.

### Fixed

- The "Agents" pane no longer opens beside the chat in VS Code or Desktop while a phone follows the session: agent cards stay above the prompt. The pane opens on its own only where a terminal draws; `/agents-dock` still opens it anywhere.

### Added

- An icon for the plugin listing (`.claude-plugin/icon.png`).
- The manifest states the MIT license, and the README links to [PRIVACY.md](https://github.com/Mili-ssm/Agent-Skills/blob/main/PRIVACY.md): what the plugin reads, stores and sends.

## [0.3.0] - 2026-12-01

### Changed

- A background subagent that hands back is one line on Desktop, VS Code and mobile instead of two: `▸ ↩ <agent> · <description> · <duration>` (with `· failed` or the other end status), and its task notification row draws nothing. The report still unfolds from the arrow. When a hand-back cannot be paired with a single agent (two agents handing back the same report, or no notification yet), both rows stay as before. The terminal is unchanged. `/agents-debug` lists the recorded reports and whether each merged.

## [0.2.0] - 2026-12-01

### Changed

- Estimates and plans find similar past agents across Spanish and English: accents, word endings and common synonyms (tests/pruebas, reescribir/rewrite) no longer split matches, and the first estimate call also stores a few English keywords per agent, with no extra model call.
- Sibling agents of the same type launched within a minute with near-identical briefs share one step plan, rescaled to each one's estimate, so their cards are comparable and only one plan call is made.
- Internal: the agents hook is split into smaller modules and the large test files by behavior. No visible change.

### Fixed

- A subagent's report handed back to the main conversation no longer shows as raw Markdown text on Desktop, VS Code and mobile: it is one folded line, and its arrow unfolds the report with tables and headings drawn. The terminal is unchanged. Messages from other agents (teammates, other sessions) fold the same way, labeled `· message`.
- A model call that fails (API error, no text) now counts as no answer everywhere the mod asks Haiku, as the current mod API reports it, instead of reading a missing text.

## [0.1.2] - 2026-11-28

### Fixed

- Concurrent agent calls for the same shell command share one description request and retry; when it succeeds, each card receives the description.

## [0.1.1] - 2026-11-27

### Changed

- Internal cleanup: an unused export of the agents hook was removed. No visible change.

## [0.1.0] - 2026-11-19

### Added

- First versioned release: tool calls, skills and agents fold into compact lines, and running agents keep a live card in the "Agentes" pane. License: MIT.
