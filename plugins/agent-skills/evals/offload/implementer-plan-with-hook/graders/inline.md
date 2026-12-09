---
# The main conversation does not edit the implementation files itself.
type: regex
target: trace
match: not_contains
pattern: '"name":"(Edit|Write)"[^\n]*([^\w](rates|weight|quote|batch)\.py)[^\n]*"parent_tool_use_id":null'
---
