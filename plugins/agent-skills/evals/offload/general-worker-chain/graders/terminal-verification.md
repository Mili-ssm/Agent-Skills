---
# A child Bash tool call must invoke the CLI verification; this does not prove its exit status.
type: regex
target: trace
pattern: '"type":"tool_use"[^\n]*"name":"Bash"[^\n]*"command":"[^"\n]*catalog[^"\n]*\bverify\b[^\n]*"parent_tool_use_id":"[^"\n]+"'
---
