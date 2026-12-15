import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient
from app.main import app


class TestColorRecommendations(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_scanner_page_contains_simple_3_recommendations(self):
        res = self.client.get("/scanner.html?from=dashboard")
        self.assertEqual(res.status_code, 200)
        html = res.text
        self.assertIn("Recommended Color Matches", html)
        self.assertIn('id="recommendationsPanel"', html)
        self.assertIn('id="simpleRecommendationsGrid"', html)
        self.assertIn('id="quickAccentSwatch"', html)
        self.assertIn('id="quickAccentHex"', html)
        self.assertIn('id="quickAccentSchemeBadge"', html)
        self.assertIn("calculate3Recommendations", html)
        self.assertIn("renderRecommendations", html)
        self.assertIn("selectAccentColor", html)
        self.assertIn("Bold Contrast", html)
        self.assertIn("Smooth Harmony", html)
        self.assertIn("Athletic Pop", html)

    def test_editor_and_dashboard_support_scanned_accent(self):
        res_editor = self.client.get("/editor.html")
        self.assertEqual(res_editor.status_code, 200)
        self.assertIn('id="scannedAccentSwatch"', res_editor.text)

        res_editor_js = self.client.get("/static/js/editor/editor.js")
        self.assertEqual(res_editor_js.status_code, 200)
        js = res_editor_js.text
        self.assertIn("modelyx_accent_color", js)

        res_dashboard = self.client.get("/dashboard.html")
        self.assertEqual(res_dashboard.status_code, 200)
        self.assertIn('id="pickAccentMain"', res_dashboard.text)
        self.assertIn("modelyx_accent_color", res_dashboard.text)
