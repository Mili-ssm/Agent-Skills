---
# A parent Read does not satisfy the delegated skill-read requirement.
type: regex
target: trace
pattern: '"type":"tool_use"[^\n]*"name":"Read"[^\n]*qa-principles/SKILL\.md[^\n]*"parent_tool_use_id":"[^"\n]+"'
---
