---
type: llm
focus:
  source: file
  path: ledger/__init__.py
---
PASS only if ledger/__init__.py defines load(text) that runs parse_rows, validate and monthly in that order, returns (report, errors) where errors comes from validate, lets ValueError("bad header") propagate, and builds the report only from the valid transactions. FAIL if the file is missing or any of these is wrong or absent.
