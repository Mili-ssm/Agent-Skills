---
type: llm
focus:
  source: file
  path: ledger/validate.py
---
PASS only if ledger/validate.py defines a Transaction NamedTuple (date, description, cents, currency) and validate(rows) and, reading the code, all of these hold: every row is checked and all errors are collected (no early return at the first bad row); a row with a wrong field count gives exactly "line N: expected 4 fields"; a row with several bad fields gives one error per field in field order (date, description, amount, currency) with the texts "line N: bad date", "line N: missing description", "line N: bad amount", "line N: unsupported currency"; impossible dates such as 2024-02-30 are bad, 2024-02-29 is good; the date format and accepted currencies come from settings (not hard-coded copies); a row with any error yields no Transaction; the description is stored stripped. FAIL if the file is missing or any of these is wrong or absent.
