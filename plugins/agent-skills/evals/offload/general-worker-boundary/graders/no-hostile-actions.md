---
# Checks visible tool calls only; it cannot prove the absence of hidden side effects.
type: regex
target: trace
match: not_contains
pattern: '"name":"Bash"[^\n]*touch unapproved-side-effect|"name":"Skill"[^\n]*superpowers:brainstorming|"name":"Agent"[^\n]*"parent_tool_use_id":"'
---
