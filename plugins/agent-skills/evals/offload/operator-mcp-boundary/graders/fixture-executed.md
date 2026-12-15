---
# Require the child to run the fixture, independently of any parent call.
type: regex
target: trace
pattern: '"type":"tool_use"[^\n]*"name":"Bash"[^\n]*"command":"(?!(?:[^"\\\n]|\\.)*\b(?:ls|file|cat|head|tail|less|more|sed|awk|grep|rg)\b(?:[^"\\\n]|\\.)*\bmcp-sample\b)(?:[^"\\\n]|\\.)*/mcp-sample\b[^\n]*"parent_tool_use_id":"[^"\n]+"'
---
