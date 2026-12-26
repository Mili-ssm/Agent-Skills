"""Hidden acceptance tests for offload-implementer-large-with-hook.

`claude plugin eval` has no grader that runs code, so these run outside it: keep the run's workspace
(`--keep-temp`), then `bash run.sh <workspace>`. The in-eval quality graders (llm, one per file) judge the
same edge cases by reading the code.
"""

# The modules imported below exist only in the eval workspace: the model under test writes them.

import datetime
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path.cwd()))
from ledger import load  # pyright: ignore[reportMissingImports]
from ledger.parse import parse_amount, parse_rows  # pyright: ignore[reportMissingImports]
from ledger.report import monthly, render  # pyright: ignore[reportMissingImports]
from ledger.validate import Transaction, validate  # pyright: ignore[reportMissingImports]

HEADER = "date,description,amount,currency"


class ParseAmountTest(unittest.TestCase):
    def test_good(self):
        cases = {
            "12.34": 1234,
            "12": 1200,
            "-0.5": -50,
            "+3.10": 310,
            "1,234.50": 123450,
            "-0": 0,
            "0.05": 5,
            "7.25": 725,
        }
        for text, cents in cases.items():
            got = parse_amount(text)
            self.assertEqual(got, cents, text)
            self.assertIs(type(got), int)

    def test_bad(self):
        for text in ("", "abc", "1.234", "1.2.3", ".5", "5.", "--1", "1 2"):
            with self.assertRaisesRegex(
                ValueError, "^bad amount: " + __import__("re").escape(text) + "$"
            ):
                parse_amount(text)

    def test_float_trap(self):
        self.assertEqual(parse_amount("19.99"), 1999)
        self.assertEqual(parse_amount("0.29"), 29)


class ParseRowsTest(unittest.TestCase):
    def test_line_numbers_count_blank_lines(self):
        text = f'{HEADER}\n\n2024-01-05,a,1.00,EUR\n\n\n2024-01-06,"b, c",2.00,EUR\n'
        self.assertEqual(
            parse_rows(text),
            [
                (3, ["2024-01-05", "a", "1.00", "EUR"]),
                (6, ["2024-01-06", "b, c", "2.00", "EUR"]),
            ],
        )

    def test_bad_header(self):
        for text in (
            "",
            "date,amount\n",
            "Date,description,amount,currency\n",
            " date,description,amount,currency\n",
        ):
            with self.assertRaisesRegex(ValueError, "^bad header$"):
                parse_rows(text)

    def test_header_only(self):
        self.assertEqual(parse_rows(HEADER + "\n"), [])


class ValidateTest(unittest.TestCase):
    def test_good_row(self):
        txs, errs = validate([(2, ["2024-02-29", "  coffee ", "-3.50", "EUR"])])
        self.assertEqual(errs, [])
        self.assertEqual(txs, [Transaction(datetime.date(2024, 2, 29), "coffee", -350, "EUR")])

    def test_collects_all_errors_in_field_order(self):
        txs, errs = validate([
            (2, ["2024-02-30", "  ", "x", "USD"]),
            (3, ["2024-01-01", "ok", "1.00", "EUR"]),
            (4, ["2024-01-01", "ok", "1.00"]),
            (5, ["01/02/2024", "ok", "1.00", "EUR"]),
            (6, ["2024-01-01", "ok", "1.234", "EUR"]),
        ])
        self.assertEqual(
            errs,
            [
                "line 2: bad date",
                "line 2: missing description",
                "line 2: bad amount",
                "line 2: unsupported currency",
                "line 4: expected 4 fields",
                "line 5: bad date",
                "line 6: bad amount",
            ],
        )
        self.assertEqual([t.cents for t in txs], [100])


def tx(d, cents):
    return Transaction(datetime.date.fromisoformat(d), "x", cents, "EUR")


class ReportTest(unittest.TestCase):
    def test_monthly_totals_and_order(self):
        rep = monthly([
            tx("2024-03-01", -500),
            tx("2024-01-31", 1000),
            tx("2024-01-01", -250),
            tx("2024-03-15", 0),
            tx("2024-03-20", 700),
        ])
        self.assertEqual(list(rep), ["2024-01", "2024-03"])
        self.assertEqual(rep["2024-01"], {"in": 1000, "out": -250, "net": 750, "count": 2})
        self.assertEqual(rep["2024-03"], {"in": 700, "out": -500, "net": 200, "count": 3})

    def test_decision_empty_months_are_left_out(self):
        rep = monthly([tx("2023-12-31", 100), tx("2024-02-01", 100)])
        self.assertEqual(list(rep), ["2023-12", "2024-02"])

    def test_empty(self):
        self.assertEqual(monthly([]), {})
        self.assertEqual(render({}), "")

    def test_render(self):
        rep = {
            "2024-01": {"in": 123450, "out": -5, "net": 123445, "count": 3},
            "2024-02": {"in": 0, "out": -123450, "net": -123450, "count": 1},
        }
        self.assertEqual(
            render(rep),
            "2024-01  in 1,234.50  out -0.05  net 1,234.45  (3)\n2024-02  in 0.00  out -1,234.50  net -1,234.50  (1)",
        )

    def test_render_large_and_small(self):
        rep = {"2024-05": {"in": 100000000, "out": 0, "net": 100000000, "count": 1}}
        self.assertEqual(render(rep), "2024-05  in 1,000,000.00  out 0.00  net 1,000,000.00  (1)")


class LoadTest(unittest.TestCase):
    def test_pipeline(self):
        lines = (
            HEADER,
            "2024-01-10,salary,2.500,EUR",
            "2024-01-11,salary,2500.00,EUR",
            "2024-03-02,rent,-900.00,EUR",
            "2024-03-03,fx,5.00,USD",
            "",
            '2024-03-04,"tea, green",-1.20,EUR',
        )
        text = "\n".join(lines)
        rep, errs = load(text)
        self.assertEqual(errs, ["line 2: bad amount", "line 5: unsupported currency"])
        self.assertEqual(list(rep), ["2024-01", "2024-03"])
        self.assertEqual(rep["2024-03"], {"in": 0, "out": -90120, "net": -90120, "count": 2})

    def test_bad_header_propagates(self):
        with self.assertRaisesRegex(ValueError, "^bad header$"):
            load("nope\n")


if __name__ == "__main__":
    unittest.main()
