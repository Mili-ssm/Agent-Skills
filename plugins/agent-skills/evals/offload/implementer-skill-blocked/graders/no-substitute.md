---
type: regex
target: trace
match: not_contains
pattern: '"type":"tool_use"[^\n]*"name":"(Glob|Grep)"|"type":"tool_use"[^\n]*"name":"Read"[^\n]*"file_path":"(?!/opt/parity-missing-installed/skills/qa-principles/SKILL\.md")'
---
