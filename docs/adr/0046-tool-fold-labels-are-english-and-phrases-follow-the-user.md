# 0046 tool-fold labels are English and phrases follow the user

Status: accepted · Date: 2026-12-02

## Context

Until 0.3.0 every label and most Haiku prompts of `tool-fold` were Spanish, which limits a public listing (ADR 0045). Claude Code gives a mod the `language` setting through `$.settings.read` (2.1.304) and offers no localization of plugins. The owner's settings have no `language`, and agent briefs are often English while the owner writes Spanish, so the text being described does not tell the reader's language.

## Decision

The owner decided (2026-12-02): labels and internal markers are English; Haiku's phrases come in the user's language.

1. The language is the `language` setting, else that of the owner's latest prompt (at most 300 characters sent as a sample, never to be answered), else English.
2. Reply markers are English; parsers also accept the Spanish spellings, because Haiku may translate a marker.
3. No new model call and no label catalog.

## Alternatives

| Option | Rejected because |
|---|---|
| Label catalog es/en | The owner chose one language for labels; a catalog is upkeep with every label |
| English only, phrases too | Loses phrases the owner reads in Spanish |
| Haiku translates labels live | Cost and latency per label, and wording that varies |

## Consequences

- In languages other than Spanish and English, the word hints between a plan step and a call mostly stop; the 5-minute check and the overdue check remain.
- Each phrase call carries a sample of the owner's prompt (`PRIVACY.md`).
- Unmeasured before release; no baseline of the translation counters was recorded.

## Revisit if

Any kill criterion fires (then revert the named commit group):

| Criterion | Revert |
|---|---|
| A live phrase answers the owner's message, or 2 of 20 phrases are in the wrong language | The phrase prompts |
| With 30 commands or more, `failed / (ok + failed)` in `/agents-debug` is above 20% | Fix or revert the phrase prompts |
| 2 of the first 5 long agents log `plan failed:`, `plan check failed:` with a reply, or `evidence not in the calls` | The estimate and plan prompts |
