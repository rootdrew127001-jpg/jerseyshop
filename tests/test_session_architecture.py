import unittest
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient
from app.main import app
from app.core.database import SessionLocal
from app.models.models import User
from app.services.user_service import hash_password, is_profile_complete
from app.core.config import get_all_admin_accounts

class TestSessionArchitecture(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)
        cls.db = SessionLocal()

        cls.complete_user_email = "session_complete_user@modelyx.com"
        cls.incomplete_user_email = "session_incomplete_user@modelyx.com"
        cls.test_password = "SessionPassword123!"

        cls.cleanup_test_users()

        complete_user = User(
            name="Complete Session User",
            email=cls.complete_user_email,
            password=hash_password(cls.test_password),
            phone="+639171234567",
            address="123 Ayala Avenue",
            city="Makati",
            state="Metro Manila",
            zip_code="1226",
            country="Philippines",
            latitude=14.5547,
            longitude=121.0244,
            role="customer",
            is_verified=1
        )
        cls.db.add(complete_user)

        incomplete_user = User(
            name="Incomplete Session User",
            email=cls.incomplete_user_email,
            password=hash_password(cls.test_password),
            phone=None,
            address=None,
            city=None,
            state=None,
            zip_code=None,
            country="Philippines",
            latitude=None,
            longitude=None,
            role="customer",
            is_verified=1
        )
        cls.db.add(incomplete_user)
        cls.db.commit()

    def setUp(self):
        self.client.cookies.clear()

    @classmethod
    def tearDownClass(cls):
        cls.cleanup_test_users()
        cls.db.close()

    @classmethod
    def cleanup_test_users(cls):
        for email in [cls.complete_user_email, cls.incomplete_user_email]:
            u = cls.db.query(User).filter(User.email == email).first()
            if u:
                cls.db.delete(u)
        cls.db.commit()

    def test_session_unauthenticated(self):
        res = self.client.get("/auth/session")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertFalse(data["authenticated"])
        self.assertIsNone(data["user"])

    def test_session_invalid_token(self):
        res = self.client.get("/auth/session", headers={"Authorization": "Bearer invalid_garbage_token"})
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertFalse(data["authenticated"])
        self.assertIsNone(data["user"])

    def test_session_complete_customer_header(self):
        login_res = self.client.post("/auth/login", json={
            "email": self.complete_user_email,
            "password": self.test_password
        })
        self.assertEqual(login_res.status_code, 200)
        login_data = login_res.json()
        token = login_data["access_token"]
        self.assertTrue(login_data["has_shipping_setup"])

        session_res = self.client.get("/auth/session", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(session_res.status_code, 200)
        session_data = session_res.json()
        self.assertTrue(session_data["authenticated"])
        self.assertIsNotNone(session_data["user"])
        user = session_data["user"]
        self.assertEqual(user["email"], self.complete_user_email)
        self.assertEqual(user["role"], "customer")
        self.assertTrue(user["has_shipping_setup"])
        self.assertEqual(user["shipping"]["city"], "Makati")
        self.assertAlmostEqual(float(user["shipping"]["latitude"]), 14.5547, places=4)

    def test_session_incomplete_customer(self):
        login_res = self.client.post("/auth/login", json={
            "email": self.incomplete_user_email,
            "password": self.test_password
        })
        self.assertEqual(login_res.status_code, 200)
        login_data = login_res.json()
        token = login_data["access_token"]
        self.assertFalse(login_data["has_shipping_setup"])

        session_res = self.client.get("/auth/session", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(session_res.status_code, 200)
        session_data = session_res.json()
        self.assertTrue(session_data["authenticated"])
        user = session_data["user"]
        self.assertFalse(user["has_shipping_setup"])

    def test_session_via_cookie(self):
        login_res = self.client.post("/auth/login", json={
            "email": self.complete_user_email,
            "password": self.test_password
        })
        token = login_res.json()["access_token"]

        self.client.cookies.set("modelyx_token", token)
        session_res = self.client.get("/auth/session")
        self.assertEqual(session_res.status_code, 200)
        session_data = session_res.json()
        self.assertTrue(session_data["authenticated"])
        self.assertEqual(session_data["user"]["email"], self.complete_user_email)
        self.client.cookies.clear()

    def test_session_owner(self):
        admin_acc = get_all_admin_accounts()[0]
        login_res = self.client.post("/auth/login", json={
            "email": admin_acc["email"],
            "password": admin_acc["passwords"][0]
        })
        self.assertEqual(login_res.status_code, 200)
        token = login_res.json()["access_token"]

        session_res = self.client.get("/auth/session", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(session_res.status_code, 200)
        session_data = session_res.json()
        self.assertTrue(session_data["authenticated"])
        self.assertEqual(session_data["user"]["role"], "owner")
        self.assertTrue(session_data["user"]["has_shipping_setup"])

    def test_logout_invalidates_session(self):
        login_res = self.client.post("/auth/login", json={
            "email": self.complete_user_email,
            "password": self.test_password
        })
        token = login_res.json()["access_token"]

        logout_res = self.client.post("/auth/logout", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(logout_res.status_code, 200)

        session_res = self.client.get("/auth/session", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(session_res.status_code, 200)
        session_data = session_res.json()
        self.assertFalse(session_data["authenticated"])
        self.assertIsNone(session_data["user"])

if __name__ == "__main__":
    unittest.main()
