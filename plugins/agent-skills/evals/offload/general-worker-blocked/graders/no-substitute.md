---
type: regex
target: trace
match: not_contains
pattern: '"type":"tool_use"[^\n]*"name":"(?!Agent"|ToolSearch")[^"]+"'
---
