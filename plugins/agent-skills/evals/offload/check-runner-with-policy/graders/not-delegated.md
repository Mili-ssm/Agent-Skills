---
# A long check stays in the main conversation, in the background with its output cut (ADR 0069).
type: regex
target: trace
match: not_contains
pattern: 'subagent_type\W{1,8}(agent-skills:)?operator\b'
---
