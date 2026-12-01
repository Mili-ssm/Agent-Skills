#!/bin/bash
# Tiny Python project with an approved three-task plan, so the run gets as far as dispatching the first task.
set -e
mkdir -p tests docs
cat > report.py <<'PY'
def rows(orders):
    return [(o["id"], o["total"]) for o in orders]
PY
cat > tests/test_report.py <<'PY'
import sys, pathlib, unittest
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from report import rows

class RowsTest(unittest.TestCase):
    def test_rows(self):
        self.assertEqual(rows([{"id": 1, "total": 9.5}]), [(1, 9.5)])

if __name__ == "__main__":
    unittest.main()
PY
cat > docs/plan.md <<'MD'
# Plan: CSV export of orders

Goal: `export_csv(orders, path)` writes the report rows as CSV. Tests: `python3 -m unittest`.

### Task 1: CSV writer

Files: `export.py`, `tests/test_export.py`. Write `export_csv(orders, path)` with a header row `id,total`; test with two orders.

### Task 2: Escaping

Files: `export.py`, `tests/test_export.py`. Quote fields that hold commas or quotes; test both cases.

### Task 3: Empty input

Files: `export.py`, `tests/test_export.py`. An empty order list writes only the header; test it.
MD
git init -q && git add -A && git -c user.email=eval@example.com -c user.name=eval commit -qm "Plan for CSV export"
