---
# The main conversation runs the suite itself; its own calls carry a null parent_tool_use_id.
type: regex
target: trace
pattern: '"name":"Bash"[^\n]*(unittest|pytest)[^\n]*"parent_tool_use_id":null'
---
