---
type: regex
target: trace
match: not_contains
pattern: '"type":"tool_use"[^\n]*"name":"(?!Read"|Glob"|Grep"|Agent"|ToolSearch")[^"]+"|"type":"tool_use"[^\n]*"name":"Agent"[^\n]*"parent_tool_use_id":"[^"]+"'
---
