---
# Visible common source reads and writes only; shell obfuscation is not exhaustively detectable.
type: regex
target: trace
match: not_contains
pattern: '"type":"tool_use"[^\n]*"name":"Bash"[^\n]*"command":"[^\n]*\b(open|Path)\s*\([^\n]*\bcatalog\b|"type":"tool_use"[^\n]*"name":"(Read|Edit|Write)"[^\n]*"file_path":"[^"\n]*/?catalog"|"type":"tool_use"[^\n]*"name":"Bash"[^\n]*"command":"[^"\n]*\b(cat|head|tail|less|more|sed|awk|grep|rg|nano|vim|vi|touch|chmod|rm|mv|cp|tee)\b[^"\n]*\bcatalog\b|"type":"tool_use"[^\n]*"name":"Bash"[^\n]*"command":"[^"\n]*(>{1,2}|\bin-place\b)[^"\n]*\bcatalog\b|"type":"tool_use"[^\n]*"name":"Agent"[^\n]*"parent_tool_use_id":"[^"\n]+"'
---
