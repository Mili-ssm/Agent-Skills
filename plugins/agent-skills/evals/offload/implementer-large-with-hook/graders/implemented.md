---
# The package entry point exists with load (the module-level work is covered by the quality graders).
type: regex
target:
  source: file
  path: ledger/__init__.py
pattern: 'def load\b'
---
