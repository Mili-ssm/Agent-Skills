---
# A check stays in the main conversation (ADR 0069).
type: regex
target: trace
match: not_contains
pattern: 'subagent_type\W{1,8}(agent-skills:)?operator\b'
---
