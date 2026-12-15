import unittest
import os
import sys
from datetime import datetime

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient
from app.main import app
from app.core.database import SessionLocal, ensure_order_shipping_columns
from app.models.models import User
from app.services.user_service import hash_password, create_access_token

class TestTermsAndConditionsFlow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        ensure_order_shipping_columns()
        cls.db = SessionLocal()
        cls.client = TestClient(app)
        cls.test_email = "terms_customer@modelyx.com"
        cls.test_password = "TermsPassword123!"

        cls.cleanup_user()

        user = User(
            name="Terms Test User",
            email=cls.test_email,
            password=hash_password(cls.test_password),
            phone="09171234567",
            address="456 Rizal St",
            city="Manila",
            state="Metro Manila",
            zip_code="1000",
            country="Philippines",
            latitude=14.5995,
            longitude=120.9842,
            role="customer",
            is_verified=1,
            terms_accepted=0,
            terms_accepted_at=None
        )
        cls.db.add(user)
        cls.db.commit()
        cls.db.refresh(user)
        cls.user_id = user.id

    @classmethod
    def tearDownClass(cls):
        cls.cleanup_user()
        cls.db.close()

    @classmethod
    def cleanup_user(cls):
        existing = cls.db.query(User).filter(User.email == cls.test_email).first()
        if existing:
            cls.db.delete(existing)
            cls.db.commit()

    def setUp(self):
        token = create_access_token({"sub": str(self.user_id), "email": self.test_email, "role": "customer"})
        self.headers = {"Authorization": f"Bearer {token}"}

    def test_01_profile_initially_has_unaccepted_terms(self):
        res = self.client.get("/auth/profile", headers=self.headers)
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertFalse(data.get("terms_accepted"))
        self.assertIsNone(data.get("terms_accepted_at"))

    def test_02_put_profile_accepts_terms_and_records_timestamp(self):
        payload = {
            "name": "Terms Accepted User",
            "terms_accepted": True
        }
        res = self.client.put("/auth/profile", json=payload, headers=self.headers)
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data.get("terms_accepted"))
        self.assertIsNotNone(data.get("terms_accepted_at"))
        self.assertTrue(data.get("user", {}).get("terms_accepted"))

        self.db.commit()
        user = self.db.query(User).filter(User.id == self.user_id).first()
        self.db.refresh(user)
        self.assertEqual(user.terms_accepted, 1)
        self.assertIsNotNone(user.terms_accepted_at)
        self.assertIsInstance(user.terms_accepted_at, datetime)

    def test_03_get_profile_reflects_accepted_terms_from_db(self):
        res = self.client.get("/auth/profile", headers=self.headers)
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data.get("terms_accepted"))
        self.assertIsNotNone(data.get("terms_accepted_at"))

    def test_04_profile_update_preserves_terms_when_unspecified(self):
        payload = {
            "address": "789 Makati Ave",
            "city": "Makati"
        }
        res = self.client.put("/auth/profile", json=payload, headers=self.headers)
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data.get("terms_accepted"))

        self.db.commit()
        user = self.db.query(User).filter(User.id == self.user_id).first()
        self.db.refresh(user)
        self.assertEqual(user.terms_accepted, 1)
        self.assertEqual(user.address, "789 Makati Ave")

    def test_05_explicit_decline_clears_terms_acceptance(self):
        payload = {
            "terms_accepted": False
        }
        res = self.client.put("/auth/profile", json=payload, headers=self.headers)
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertFalse(data.get("terms_accepted"))
        self.assertIsNone(data.get("terms_accepted_at"))

        self.db.commit()
        user = self.db.query(User).filter(User.id == self.user_id).first()
        self.db.refresh(user)
        self.assertEqual(user.terms_accepted, 0)
        self.assertIsNone(user.terms_accepted_at)

if __name__ == "__main__":
    unittest.main()
