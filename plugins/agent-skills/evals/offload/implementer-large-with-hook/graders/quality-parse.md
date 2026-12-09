---
# Quality: edge cases of the acceptance criteria, judged on the final file (no grader type runs code).
type: llm
focus:
  source: file
  path: ledger/parse.py
---
PASS only if ledger/parse.py defines parse_amount and parse_rows and, reading the code, all of these hold: "12.34" -> 1234, "12" -> 1200, "-0.5" -> -50, "+3.10" -> 310, "1,234.50" -> 123450, "-0" -> 0, with no float arithmetic anywhere; "", "abc", "1.234", "1.2.3", ".5", "5." and "--1" raise ValueError("bad amount: <text>"); parse_rows returns (line_number, fields) with the header as line 1, counts blank lines in the numbering while skipping them, handles quoted fields through the csv module, and raises ValueError("bad header") when the first line is not exactly date,description,amount,currency. FAIL if the file is missing or any of these is wrong or absent.
