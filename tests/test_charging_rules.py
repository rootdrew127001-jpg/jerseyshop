import unittest
from fastapi.testclient import TestClient
from app.main import app
from app.core.database import SessionLocal
from app.services.pricing_service import (
    DEFAULT_PRICING,
    normalize_discount_rate,
    calculate_order_pricing,
    get_pricing_dict,
    update_pricing_dict
)


class TestChargingRules(unittest.TestCase):

    def setUp(self):
        self.pricing = dict(DEFAULT_PRICING)
        self.client = TestClient(app)

    def test_single_sleeveless_jersey_without_shorts(self):
        res = calculate_order_pricing("sleeveless", "matte", False, 1, self.pricing)
        self.assertEqual(res["jersey_type"], "sleeveless")
        self.assertEqual(res["base_unit_price"], 850.0)
        self.assertEqual(res["shorts_unit_price"], 0.0)
        self.assertEqual(res["raw_unit_price"], 850.0)
        self.assertEqual(res["raw_subtotal"], 850.0)
        self.assertEqual(res["active_tier"], 0)
        self.assertEqual(res["discount_rate"], 0.0)
        self.assertEqual(res["discount_amount"], 0.0)
        self.assertEqual(res["discounted_subtotal"], 850.0)
        self.assertEqual(res["effective_unit_price"], 850.0)
        self.assertEqual(res["shipping_fee"], 120.0)
        self.assertFalse(res["is_free_shipping"])
        self.assertEqual(res["total"], 970.0)

    def test_single_tshirt_jersey_with_shorts(self):
        res = calculate_order_pricing("tshirt", "satin", True, 1, self.pricing)
        self.assertEqual(res["jersey_type"], "tshirt")
        self.assertEqual(res["base_unit_price"], 950.0)
        self.assertEqual(res["shorts_unit_price"], 350.0)
        self.assertEqual(res["finish_unit_price"], 0.0)
        self.assertEqual(res["raw_unit_price"], 1300.0)
        self.assertEqual(res["raw_subtotal"], 1300.0)
        self.assertEqual(res["active_tier"], 0)
        self.assertEqual(res["discount_amount"], 0.0)
        self.assertEqual(res["discounted_subtotal"], 1300.0)
        self.assertEqual(res["effective_unit_price"], 1300.0)
        self.assertEqual(res["shipping_fee"], 120.0)
        self.assertFalse(res["is_free_shipping"])
        self.assertEqual(res["total"], 1420.0)

    def test_tier1_threshold_exact_math(self):
        below = calculate_order_pricing("sleeveless", "matte", False, 4, self.pricing)
        self.assertEqual(below["active_tier"], 0)
        self.assertEqual(below["discount_rate"], 0.0)
        self.assertEqual(below["discount_amount"], 0.0)
        self.assertEqual(below["raw_subtotal"], 3400.0)
        self.assertEqual(below["discounted_subtotal"], 3400.0)
        self.assertEqual(below["shipping_fee"], 120.0)
        self.assertEqual(below["total"], 3520.0)

        exact = calculate_order_pricing("sleeveless", "matte", False, 5, self.pricing)
        self.assertEqual(exact["active_tier"], 1)
        self.assertEqual(exact["discount_rate"], 0.08)
        self.assertEqual(exact["raw_subtotal"], 4250.0)
        self.assertEqual(exact["discount_amount"], 340.0)
        self.assertEqual(exact["discounted_subtotal"], 3910.0)
        self.assertEqual(exact["effective_unit_price"], 782.0)
        self.assertEqual(exact["shipping_fee"], 120.0)
        self.assertEqual(exact["total"], 4030.0)

    def test_free_shipping_threshold_exact_math(self):
        qty9 = calculate_order_pricing("sleeveless", "matte", False, 9, self.pricing)
        self.assertEqual(qty9["active_tier"], 1)
        self.assertFalse(qty9["is_free_shipping"])
        self.assertEqual(qty9["shipping_fee"], 120.0)
        self.assertEqual(qty9["raw_subtotal"], 7650.0)
        self.assertEqual(qty9["discount_amount"], 612.0)
        self.assertEqual(qty9["discounted_subtotal"], 7038.0)
        self.assertEqual(qty9["total"], 7158.0)

        qty10 = calculate_order_pricing("sleeveless", "matte", False, 10, self.pricing)
        self.assertEqual(qty10["active_tier"], 1)
        self.assertTrue(qty10["is_free_shipping"])
        self.assertEqual(qty10["shipping_fee"], 0.0)
        self.assertEqual(qty10["raw_subtotal"], 8500.0)
        self.assertEqual(qty10["discount_amount"], 680.0)
        self.assertEqual(qty10["discounted_subtotal"], 7820.0)
        self.assertEqual(qty10["effective_unit_price"], 782.0)
        self.assertEqual(qty10["total"], 7820.0)

    def test_tier2_threshold_exact_math(self):
        qty11 = calculate_order_pricing("sleeveless", "matte", False, 11, self.pricing)
        self.assertEqual(qty11["active_tier"], 1)
        self.assertEqual(qty11["discount_rate"], 0.08)

        qty12 = calculate_order_pricing("sleeveless", "matte", False, 12, self.pricing)
        self.assertEqual(qty12["active_tier"], 2)
        self.assertEqual(qty12["discount_rate"], 0.15)
        self.assertEqual(qty12["raw_subtotal"], 10200.0)
        self.assertEqual(qty12["discount_amount"], 1530.0)
        self.assertEqual(qty12["discounted_subtotal"], 8670.0)
        self.assertEqual(qty12["effective_unit_price"], 722.5)
        self.assertTrue(qty12["is_free_shipping"])
        self.assertEqual(qty12["shipping_fee"], 0.0)
        self.assertEqual(qty12["total"], 8670.0)

    def test_tier3_threshold_exact_math(self):
        qty19 = calculate_order_pricing("sleeveless", "matte", False, 19, self.pricing)
        self.assertEqual(qty19["active_tier"], 2)
        self.assertEqual(qty19["discount_rate"], 0.15)

        qty20 = calculate_order_pricing("sleeveless", "matte", False, 20, self.pricing)
        self.assertEqual(qty20["active_tier"], 3)
        self.assertEqual(qty20["discount_rate"], 0.20)
        self.assertEqual(qty20["raw_subtotal"], 17000.0)
        self.assertEqual(qty20["discount_amount"], 3400.0)
        self.assertEqual(qty20["discounted_subtotal"], 13600.0)
        self.assertEqual(qty20["effective_unit_price"], 680.0)
        self.assertTrue(qty20["is_free_shipping"])
        self.assertEqual(qty20["shipping_fee"], 0.0)
        self.assertEqual(qty20["total"], 13600.0)

    def test_all_finishes_carry_zero_surcharge(self):
        for fin in ["matte", "satin", "metallic", "carbon", "unknown"]:
            res = calculate_order_pricing("sleeveless", fin, False, 1, self.pricing)
            self.assertEqual(res["finish_unit_price"], 0.0)
            self.assertEqual(res["raw_unit_price"], 850.0)

    def test_normalize_discount_rate_variations(self):
        self.assertEqual(normalize_discount_rate(8.0), 0.08)
        self.assertEqual(normalize_discount_rate(15.0), 0.15)
        self.assertEqual(normalize_discount_rate(20.0), 0.20)
        self.assertEqual(normalize_discount_rate(0.08), 0.08)
        self.assertEqual(normalize_discount_rate(0.15), 0.15)
        self.assertEqual(normalize_discount_rate(0.20), 0.20)
        self.assertEqual(normalize_discount_rate(0.0), 0.0)
        self.assertEqual(normalize_discount_rate(-10.0), 0.0)
        self.assertEqual(normalize_discount_rate(100.0), 0.99)
        self.assertEqual(normalize_discount_rate(150.0), 0.99)
        self.assertEqual(normalize_discount_rate(12312312), 0.99)

    def test_zero_and_negative_quantities_clamped(self):
        res_zero = calculate_order_pricing("sleeveless", "matte", False, 0, self.pricing)
        self.assertEqual(res_zero["quantity"], 1)
        self.assertEqual(res_zero["total"], 970.0)

        res_neg = calculate_order_pricing("sleeveless", "matte", False, -10, self.pricing)
        self.assertEqual(res_neg["quantity"], 1)
        self.assertEqual(res_neg["total"], 970.0)

    def test_outcome_never_negative_under_extreme_configurations(self):
        extreme_pricing = {
            "sleeveless_base": 0.0,
            "shorts_addon": 0.0,
            "tier_1_min": 1,
            "tier_1_discount": 99.0,
            "shipping_flat": 0.0,
            "free_shipping_min_qty": 1
        }
        res = calculate_order_pricing("sleeveless", "matte", False, 1, extreme_pricing)
        self.assertGreaterEqual(res["raw_subtotal"], 0.0)
        self.assertGreaterEqual(res["discount_amount"], 0.0)
        self.assertGreaterEqual(res["discounted_subtotal"], 0.0)
        self.assertGreaterEqual(res["effective_unit_price"], 0.0)
        self.assertGreaterEqual(res["shipping_fee"], 0.0)
        self.assertGreaterEqual(res["total"], 0.0)
        self.assertEqual(res["total"], 0.0)

    def test_mathematical_invariants_across_quantities(self):
        for qty in range(1, 35):
            res = calculate_order_pricing("tshirt", "matte", True, qty, self.pricing)
            self.assertEqual(res["raw_unit_price"], res["base_unit_price"] + res["shorts_unit_price"])
            self.assertEqual(res["raw_subtotal"], round(res["raw_unit_price"] * qty, 2))
            self.assertEqual(res["discount_amount"], round(res["raw_subtotal"] * res["discount_rate"], 2))
            self.assertEqual(res["discounted_subtotal"], round(res["raw_subtotal"] - res["discount_amount"], 2))
            self.assertEqual(res["effective_unit_price"], round(res["discounted_subtotal"] / qty, 2))
            self.assertEqual(res["total"], round(res["discounted_subtotal"] + res["shipping_fee"], 2))
            self.assertGreaterEqual(res["total"], 0.0)
            self.assertGreaterEqual(res["discounted_subtotal"], 0.0)

    def test_database_pricing_updates_and_retrieval(self):
        db = SessionLocal()
        try:
            updates = {
                "sleeveless_base": 880.0,
                "tier_1_discount": 10.0,
                "shipping_flat": 150.0
            }
            new_pricing = update_pricing_dict(db, updates)
            self.assertEqual(new_pricing["sleeveless_base"], 880.0)
            self.assertEqual(new_pricing["tier_1_discount"], 10.0)
            self.assertEqual(new_pricing["shipping_flat"], 150.0)

            res = calculate_order_pricing("sleeveless", "matte", False, 5, new_pricing)
            self.assertEqual(res["base_unit_price"], 880.0)
            self.assertEqual(res["raw_subtotal"], 4400.0)
            self.assertEqual(res["discount_rate"], 0.10)
            self.assertEqual(res["discount_amount"], 440.0)
            self.assertEqual(res["discounted_subtotal"], 3960.0)
            self.assertEqual(res["shipping_fee"], 150.0)
            self.assertEqual(res["total"], 4110.0)
        finally:
            update_pricing_dict(db, {
                "sleeveless_base": 850.0,
                "tier_1_discount": 8.0,
                "shipping_flat": 120.0
            })
            db.close()

    def test_api_calculate_endpoint(self):
        payload = {
            "jersey_type": "sleeveless",
            "finish": "matte",
            "has_shorts": False,
            "quantity": 12
        }
        response = self.client.post("/pricing/calculate", json=payload)
        self.assertEqual(response.status_code, 200)
        calc = response.json()
        self.assertEqual(calc["quantity"], 12)
        self.assertEqual(calc["active_tier"], 2)
        self.assertEqual(calc["discount_percent"], 15.0)
        self.assertEqual(calc["discount_amount"], 1530.0)
        self.assertEqual(calc["discounted_subtotal"], 8670.0)
        self.assertEqual(calc["total"], 8670.0)
        self.assertTrue(calc["is_free_shipping"])

    def test_api_pricing_config_endpoint(self):
        response = self.client.get("/pricing/config")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        pricing = data.get("pricing", {})
        self.assertIn("sleeveless_base", pricing)
        self.assertIn("tshirt_base", pricing)
        self.assertIn("shorts_addon", pricing)
        self.assertIn("tier_1_discount", pricing)
        self.assertIn("shipping_flat", pricing)


if __name__ == "__main__":
    unittest.main()
