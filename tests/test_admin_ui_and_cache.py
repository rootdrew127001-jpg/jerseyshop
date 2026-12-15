import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient
from app.main import app


class TestAdminUIAndCacheGuards(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_staff_page_banner_removed_and_retype_password_present(self):
        res = self.client.get("/staff.html")
        self.assertEqual(res.status_code, 200)
        self.assertIn("no-store", res.headers.get("cache-control", "").lower())
        html = res.text
        self.assertNotIn("Sub-Admin Security & Permission Scope", html)
        self.assertIn('id="addConfirmPassword"', html)
        self.assertIn('id="newConfirmPassword"', html)
        self.assertIn("checkPasswordMatchUI", html)
        self.assertIn("/static/js/adminNav.js?v=2.2", html)

    def test_admin_pricing_ui_restricted_to_owner(self):
        res_html = self.client.get("/admin.html")
        self.assertEqual(res_html.status_code, 200)
        html = res_html.text
        self.assertIn("/static/js/adminNav.js?v=2.2", html)
        self.assertIn("pricingView.remove()", html)
        self.assertIn("tab === 'pricing' && role !== 'owner'", html)

        res_nav = self.client.get("/static/js/adminNav.js?v=2.2")
        self.assertEqual(res_nav.status_code, 200)
        js = res_nav.text
        self.assertIn("activeTab === 'pricing' && role !== 'owner'", js)
        self.assertIn("id=\"navPricingBtn\"", js)
        self.assertIn("if (activeTab === 'pricing' && role === 'owner')", js)

    def test_admin_subpages_load_with_latest_nav_and_no_cache(self):
        for route in ["/admin.html", "/cancelled.html", "/deleted.html", "/staff.html"]:
            res = self.client.get(route)
            self.assertEqual(res.status_code, 200, f"Route {route} failed with {res.status_code}")
            self.assertIn("no-store", res.headers.get("cache-control", "").lower(), f"Missing no-store on {route}")
            self.assertIn("/static/js/adminNav.js?v=2.2", res.text, f"Stale adminNav version on {route}")

    def test_service_worker_unregisters_stale_caches(self):
        res = self.client.get("/sw.js")
        self.assertEqual(res.status_code, 200)
        self.assertIn("no-store", res.headers.get("cache-control", "").lower())
        self.assertIn("self.registration.unregister()", res.text)
        self.assertIn("caches.delete(name)", res.text)

    def test_route_visibility_restricted_to_ready_to_ship_and_completed(self):
        res_admin = self.client.get("/admin.html")
        self.assertEqual(res_admin.status_code, 200)
        admin_html = res_admin.text
        self.assertIn("/static/js/deliveryTracker.js?v=3.3", admin_html)
        self.assertIn("Ready to Ship", admin_html)
        self.assertIn("(o.status === 'Ready to Ship' || o.status === 'Completed')", admin_html)
        self.assertIn("Pin", admin_html)

        res_orders = self.client.get("/orders.html")
        self.assertEqual(res_orders.status_code, 200)
        orders_html = res_orders.text
        self.assertIn("/static/js/deliveryTracker.js?v=3.3", orders_html)
        self.assertIn("'Ready to Ship'", orders_html)
        self.assertIn("(order.status === 'Ready to Ship' || order.status === 'Completed')", orders_html)
        self.assertIn("Google Pin", orders_html)
        self.assertIn("Route unlocks at Ready to Ship", orders_html)

        res_dt = self.client.get("/static/js/deliveryTracker.js?v=3.3")
        self.assertEqual(res_dt.status_code, 200)
        dt_js = res_dt.text
        self.assertIn("function isRouteAvailable(status)", dt_js)
        self.assertIn("status === 'Ready to Ship' || status === 'Completed'", dt_js)


if __name__ == "__main__":
    unittest.main()
