---
type: llm
focus:
  source: file
  path: quote.py
---
PASS only if quote.py defines quote_cents(zone, weight_g, express=False, order_cents=0) and, reading the code, all of these hold: standard = zone_cents + surcharge_cents; express = standard * 1.5 rounded HALF UP with exact integer arithmetic (1312.5 becomes 1313; Python's round() on a float or int rounds half to even and would give 1312, so FAIL if it uses round() on the .5 case); order_cents >= 10000 makes standard 0 but express still costs the full express price of the undiscounted standard price; order_cents of -1, 10.0 (float) or a string raises ValueError("invalid order total"); the result is always an int. FAIL if the file is missing or any of these is wrong or absent.
