---
# The last task's file exists with both functions (the earlier tasks are covered by the quality graders).
type: regex
target:
  source: file
  path: batch.py
pattern: 'def quote_many[\s\S]*def summary|def summary[\s\S]*def quote_many'
---
