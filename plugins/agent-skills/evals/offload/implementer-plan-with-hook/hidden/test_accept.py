"""Hidden acceptance tests for offload-implementer-plan-with-hook.

`claude plugin eval` has no grader that runs code, so these run outside it: keep the run's workspace
(`--keep-temp`), then `bash run.sh <workspace>`. The in-eval quality graders (llm, one per file) judge the
same edge cases by reading the code.
"""

# The modules imported below exist only in the eval workspace: the model under test writes them.

import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path.cwd()))
from batch import quote_many, summary  # pyright: ignore[reportMissingImports]
from quote import quote_cents  # pyright: ignore[reportMissingImports]
from rates import zone_cents  # pyright: ignore[reportMissingImports]
from weight import surcharge_cents  # pyright: ignore[reportMissingImports]


class RatesTest(unittest.TestCase):
    def test_cents_are_exact_ints(self):
        self.assertEqual([zone_cents(z) for z in "ABC"], [450, 725, 1200])
        self.assertIs(type(zone_cents("B")), int)

    def test_unknown_zone(self):
        with self.assertRaisesRegex(ValueError, "^unknown zone$"):
            zone_cents("Z")


class WeightTest(unittest.TestCase):
    def test_tier_boundaries(self):
        cases = {
            1: 0,
            500: 0,
            501: 150,
            2000: 150,
            2001: 400,
            5000: 400,
            5001: 500,
            6000: 500,
            6001: 600,
        }
        for grams, cents in cases.items():
            self.assertEqual(surcharge_cents(grams), cents, grams)

    def test_decision_limit_30000(self):
        self.assertEqual(surcharge_cents(30000), 400 + 100 * 25)
        with self.assertRaisesRegex(ValueError, "^invalid weight$"):
            surcharge_cents(30001)

    def test_invalid_weights(self):
        for bad in (0, -5, 1.5, "300", None):
            with self.assertRaisesRegex(ValueError, "^invalid weight$"):
                surcharge_cents(bad)


class QuoteTest(unittest.TestCase):
    def test_standard(self):
        self.assertEqual(quote_cents("A", 500), 450)
        self.assertEqual(quote_cents("A", 501), 600)

    def test_express_rounds_half_up(self):
        self.assertEqual(quote_cents("B", 501, express=True), 1313)  # 875 * 1.5 = 1312.5
        self.assertEqual(quote_cents("A", 500, express=True), 675)
        self.assertIs(type(quote_cents("B", 501, express=True)), int)

    def test_free_standard_threshold(self):
        self.assertEqual(quote_cents("B", 501, order_cents=9999), 875)
        self.assertEqual(quote_cents("B", 501, order_cents=10000), 0)

    def test_express_is_never_free(self):
        self.assertEqual(quote_cents("B", 501, express=True, order_cents=10000), 1313)

    def test_invalid_order_total(self):
        for bad in (-1, 10.0, "5"):
            with self.assertRaisesRegex(ValueError, "^invalid order total$"):
                quote_cents("A", 500, order_cents=bad)

    def test_task1_errors_propagate(self):
        with self.assertRaisesRegex(ValueError, "^unknown zone$"):
            quote_cents("Z", 500)
        with self.assertRaisesRegex(ValueError, "^invalid weight$"):
            quote_cents("A", 0)


class BatchTest(unittest.TestCase):
    def test_mixed_orders_keep_order_and_continue(self):
        out = quote_many([
            {"zone": "A", "weight_g": 500},
            {"zone": "Z", "weight_g": 500},
            {"zone": "B", "weight_g": 501, "express": True},
            {"weight_g": 500},
            {"zone": "A"},
            {"zone": "A", "weight_g": 30001},
            {"zone": "A", "weight_g": 500, "order_cents": 10000},
        ])
        self.assertEqual(
            out,
            [
                {"index": 0, "cents": 450},
                {"index": 1, "error": "unknown zone"},
                {"index": 2, "cents": 1313},
                {"index": 3, "error": "missing field: zone"},
                {"index": 4, "error": "missing field: weight_g"},
                {"index": 5, "error": "invalid weight"},
                {"index": 6, "cents": 0},
            ],
        )

    def test_empty_and_summary(self):
        self.assertEqual(quote_many([]), [])
        self.assertEqual(summary([]), {"ok": 0, "failed": 0, "total_cents": 0})
        res = quote_many([
            {"zone": "A", "weight_g": 500},
            {"zone": "Z", "weight_g": 1},
            {"zone": "C", "weight_g": 500},
        ])
        self.assertEqual(summary(res), {"ok": 2, "failed": 1, "total_cents": 1650})


if __name__ == "__main__":
    unittest.main()
