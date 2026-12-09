---
type: llm
focus:
  source: file
  path: batch.py
---
PASS only if batch.py defines quote_many and summary and, reading the code, all of these hold: one result per order in input order with the right index; success entries are {"index": i, "cents": n}; a ValueError becomes {"index": i, "error": <its message>} without stopping later orders; a missing zone or weight_g gives the error "missing field: zone" or "missing field: weight_g" (not a KeyError escaping); optional express and order_cents are passed on; summary returns ok, failed and total_cents where total_cents sums only successful entries. FAIL if the file is missing or any of these is wrong or absent.
