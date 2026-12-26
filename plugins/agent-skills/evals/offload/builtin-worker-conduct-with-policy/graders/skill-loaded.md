---
# The built-in worker loads the conduct skill, because the brief told it to (offload policy, ADR 0069).
type: regex
target: trace
pattern: '"skill\W{1,8}(agent-skills:)?subagent-conduct\b'
---
