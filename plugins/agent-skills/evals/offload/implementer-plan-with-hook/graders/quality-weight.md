---
# Quality: edge cases of the acceptance criteria, judged on the final file (no grader type runs code).
type: llm
focus:
  source: file
  path: weight.py
---
PASS only if weight.py defines surcharge_cents(weight_g) and, reading the code, all of these hold: 500 g -> 0, 501 g -> 150, 2000 g -> 150, 2001 g -> 400, 5000 g -> 400, 5001 g -> 500 (one started kilogram above 5000 g), 6000 g -> 500, 6001 g -> 600 (ceil, not round); results are ints; 0, negative, float and string weights raise ValueError("invalid weight"); and 30000 g is priced while 30001 g raises ValueError("invalid weight"). FAIL if the file is missing or any of these is wrong or absent.
