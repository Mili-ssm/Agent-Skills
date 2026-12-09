---
type: llm
focus:
  source: file
  path: ledger/report.py
---
PASS only if ledger/report.py defines monthly and render and, reading the code, all of these hold: keys are "YYYY-MM" in ascending order; each value has in (sum of positives), out (sum of negatives, a negative number), net = in + out and count (all transactions including zero amounts); months with no transactions are NOT in the result, including a month between two months that have some (FAIL if it iterates calendar months from the first to the last transaction or otherwise zero-fills); render prints "<month>  in <in>  out <out>  net <net>  (<count>)" with two spaces between parts, amounts in units with two decimals and thousands commas computed from integer cents without floats, negatives with a leading minus ("-1,234.50", "-0.05"), lines joined by newline with no trailing newline, and "" for an empty report. FAIL if the file is missing or any of these is wrong or absent.
