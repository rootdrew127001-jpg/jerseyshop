"""
Modelyx Authentication & Authorization Automated Test Suite
Implements and validates the User Acceptance Testing (UAT) specification in docs/user_acceptance_test.md.

Run inside the container:
    docker exec jerseyshop-app python -m unittest tests/test_auth.py
or
    docker exec jerseyshop-app python tests/test_auth.py
"""

import unittest
import requests
import os
import sys

# Ensure repository root is on PYTHONPATH
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.core.database import SessionLocal
from app.models.models import User
from app.services.user_service import hash_password
from app.core import redis as redis_service
from app.core.config import get_all_admin_accounts, is_admin_email


class TestAuthSystem(unittest.TestCase):
    BASE_URL = os.getenv("API_BASE_URL", "http://127.0.0.1:9100")

    @classmethod
    def setUpClass(cls):
        """Ensure test personas are properly seeded in the database before testing."""
        cls.db = SessionLocal()
        cls.customer_email = "customer@modelyx.com"
        cls.customer_initial_pass = "customer123"

        cls.admin1_email = "test_owner_primary@modelyx.com"
        cls.admin1_initial_pass = "password"

        cls.admin2_email = "test_owner_secondary@modelyx.com"
        cls.admin2_initial_pass = "password"

        # Check / Seed Customer
        cust = cls.db.query(User).filter(User.email == cls.customer_email).first()
        if not cust:
            cust = User(
                name="Sample Customer",
                email=cls.customer_email,
                password=hash_password(cls.customer_initial_pass),
                role="customer",
                is_verified=1
            )
            cls.db.add(cust)
        else:
            cust.password = hash_password(cls.customer_initial_pass)
            cust.role = "customer"
            cust.is_verified = 1

        # Check / Seed Admin 1
        adm1 = cls.db.query(User).filter(User.email == cls.admin1_email).first()
        if not adm1:
            adm1 = User(
                name="IBunny dude",
                email=cls.admin1_email,
                password=hash_password(cls.admin1_initial_pass),
                role="owner",
                is_verified=1
            )
            cls.db.add(adm1)
        else:
            adm1.password = hash_password(cls.admin1_initial_pass)
            adm1.role = "owner"
            adm1.is_verified = 1

        # Check / Seed Admin 2
        adm2 = cls.db.query(User).filter(User.email == cls.admin2_email).first()
        if not adm2:
            adm2 = User(
                name="Rootdrew127.0.0.1 (Admin)",
                email=cls.admin2_email,
                password=hash_password(cls.admin2_initial_pass),
                role="owner",
                is_verified=1
            )
            cls.db.add(adm2)
        else:
            adm2.password = hash_password(cls.admin2_initial_pass)
            adm2.role = "owner"
            adm2.is_verified = 1

        cls.db.commit()

    @classmethod
    def tearDownClass(cls):
        """Restore all test credentials back to initial baseline."""
        from app.models.models import Notification
        for email in [cls.admin1_email, cls.admin2_email]:
            u = cls.db.query(User).filter(User.email == email).first()
            if u:
                cls.db.query(Notification).filter(Notification.user_id == u.id).delete(synchronize_session=False)
                cls.db.delete(u)

        cust_u = cls.db.query(User).filter(User.email == cls.customer_email).first()
        if cust_u:
            cust_u.password = hash_password(cls.customer_initial_pass)

        cls.db.commit()
        cls.db.close()

    # =========================================================================
    # Suite 1: Authentication & Role-Based Routing
    # =========================================================================

    def test_uat_auth_01_customer_login(self):
        """UAT-AUTH-01: Standard Customer Login succeeds with role='customer'"""
        payload = {"email": self.customer_email, "password": self.customer_initial_pass}
        res = requests.post(f"{self.BASE_URL}/auth/login", json=payload)
        self.assertEqual(res.status_code, 200, f"Expected 200, got {res.status_code}: {res.text}")
        data = res.json()
        self.assertIn("access_token", data)
        self.assertEqual(data.get("role"), "customer")
        self.assertEqual(data.get("token_type"), "bearer")

    def test_uat_auth_02_primary_admin_login(self):
        """UAT-AUTH-02: Primary Admin Login succeeds and resolves role='owner'"""
        payload = {"email": self.admin1_email, "password": self.admin1_initial_pass}
        res = requests.post(f"{self.BASE_URL}/auth/login", json=payload)
        self.assertEqual(res.status_code, 200, f"Expected 200, got {res.status_code}: {res.text}")
        data = res.json()
        self.assertIn("access_token", data)
        self.assertEqual(data.get("role"), "owner")

    def test_uat_auth_03_multi_sender_admin_login(self):
        """UAT-AUTH-03: Secondary Multi-Sender Admin Login is recognized as Store Owner"""
        payload = {"email": self.admin2_email, "password": self.admin2_initial_pass}
        res = requests.post(f"{self.BASE_URL}/auth/login", json=payload)
        self.assertEqual(res.status_code, 200, f"Expected 200, got {res.status_code}: {res.text}")
        data = res.json()
        self.assertIn("access_token", data)
        self.assertEqual(data.get("role"), "owner")

    def test_uat_auth_04_invalid_password(self):
        """UAT-AUTH-04: Invalid password returns 401 Unauthorized with 'Invalid password'"""
        payload = {"email": self.customer_email, "password": "WrongPassword999!"}
        res = requests.post(f"{self.BASE_URL}/auth/login", json=payload)
        self.assertEqual(res.status_code, 401)
        data = res.json()
        self.assertEqual(data.get("detail"), "Invalid password")

    def test_uat_auth_05_unregistered_user(self):
        """UAT-AUTH-05: Unregistered user returns 401 Unauthorized with 'User not found'"""
        payload = {"email": "completely_unregistered_12345@test.com", "password": "AnyPassword123"}
        res = requests.post(f"{self.BASE_URL}/auth/login", json=payload)
        self.assertEqual(res.status_code, 401)
        data = res.json()
        self.assertEqual(data.get("detail"), "User not found")

    # =========================================================================
    # Suite 2: Password Reset & Account Recovery
    # =========================================================================

    def test_uat_recov_01_through_04_customer_password_reset_and_revocation(self):
        """
        UAT-RECOV-01: Forgot Password OTP dispatch
        UAT-RECOV-02: Password reset submission with valid OTP
        UAT-RECOV-03: Revocation & rejection of old password
        UAT-RECOV-04: Verification of new password login
        """
        new_password = "UpdatedCustSecure789!"

        # Step 1: Request reset OTP
        res_forgot = requests.post(
            f"{self.BASE_URL}/auth/forgot-password",
            json={"email": self.customer_email}
        )
        self.assertEqual(res_forgot.status_code, 200)

        # Step 2: Retrieve OTP from Redis/DB
        otp = redis_service.get_otp(f"reset:{self.customer_email}")
        if not otp:
            user = self.db.query(User).filter(User.email == self.customer_email).first()
            self.db.refresh(user)
            otp = user.otp_code
        self.assertIsNotNone(otp, "OTP was not generated or stored")

        # Step 3: Submit reset password
        res_reset = requests.post(
            f"{self.BASE_URL}/auth/reset-password",
            json={"email": self.customer_email, "otp": otp, "new_password": new_password}
        )
        self.assertEqual(res_reset.status_code, 200)
        reset_data = res_reset.json()
        self.assertIn("access_token", reset_data)

        # Step 4: Verify OLD password is revoked
        res_old_login = requests.post(
            f"{self.BASE_URL}/auth/login",
            json={"email": self.customer_email, "password": self.customer_initial_pass}
        )
        self.assertEqual(res_old_login.status_code, 401, "Old password was NOT revoked!")

        # Step 5: Verify NEW password succeeds
        res_new_login = requests.post(
            f"{self.BASE_URL}/auth/login",
            json={"email": self.customer_email, "password": new_password}
        )
        self.assertEqual(res_new_login.status_code, 200, "New password could not login!")
        self.assertEqual(res_new_login.json().get("role"), "customer")

        # Restore password back to customer_initial_pass
        user = self.db.query(User).filter(User.email == self.customer_email).first()
        user.password = hash_password(self.customer_initial_pass)
        self.db.commit()

    def test_uat_recov_05_admin_password_recovery(self):
        """UAT-RECOV-05: Admin password recovery updates password while preserving owner role"""
        new_admin_pass = "UpdatedAdminSecure555!"

        # Request reset OTP
        res_forgot = requests.post(
            f"{self.BASE_URL}/auth/forgot-password",
            json={"email": self.admin1_email}
        )
        self.assertEqual(res_forgot.status_code, 200)

        otp = redis_service.get_otp(f"reset:{self.admin1_email}")
        if not otp:
            adm = self.db.query(User).filter(User.email == self.admin1_email).first()
            self.db.refresh(adm)
            otp = adm.otp_code

        # Reset password
        res_reset = requests.post(
            f"{self.BASE_URL}/auth/reset-password",
            json={"email": self.admin1_email, "otp": otp, "new_password": new_admin_pass}
        )
        self.assertEqual(res_reset.status_code, 200)
        self.assertEqual(res_reset.json().get("role"), "owner")

        # Login with new password
        res_login = requests.post(
            f"{self.BASE_URL}/auth/login",
            json={"email": self.admin1_email, "password": new_admin_pass}
        )
        self.assertEqual(res_login.status_code, 200)
        self.assertEqual(res_login.json().get("role"), "owner")

        # Restore password back to initial baseline
        adm = self.db.query(User).filter(User.email == self.admin1_email).first()
        adm.password = hash_password(self.admin1_initial_pass)
        self.db.commit()

    # =========================================================================
    # Suite 3: Access Control & Route Guarding
    # =========================================================================

    def test_uat_sec_01_customer_blocked_from_admin_endpoint(self):
        """UAT-SEC-01: Customer token is forbidden from accessing /auth/admin/me (403)"""
        res_login = requests.post(
            f"{self.BASE_URL}/auth/login",
            json={"email": self.customer_email, "password": self.customer_initial_pass}
        )
        cust_token = res_login.json()["access_token"]

        headers = {"Authorization": f"Bearer {cust_token}"}
        res_admin = requests.get(f"{self.BASE_URL}/auth/admin/me", headers=headers)
        self.assertEqual(res_admin.status_code, 403)
        self.assertIn("Admin access required", res_admin.json().get("detail", ""))

    def test_uat_sec_02_admin_allowed_on_admin_endpoint(self):
        """UAT-SEC-02: Store Owner token is successfully authenticated on /auth/admin/me (200)"""
        res_login = requests.post(
            f"{self.BASE_URL}/auth/login",
            json={"email": self.admin1_email, "password": self.admin1_initial_pass}
        )
        admin_token = res_login.json()["access_token"]

        headers = {"Authorization": f"Bearer {admin_token}"}
        res_admin = requests.get(f"{self.BASE_URL}/auth/admin/me", headers=headers)
        self.assertEqual(res_admin.status_code, 200)
        data = res_admin.json()
        self.assertTrue(data.get("authenticated"))
        self.assertEqual(data.get("admin", {}).get("role"), "owner")

    def test_uat_sec_03_unauthenticated_page_or_api_access(self):
        """UAT-SEC-03: Missing authorization headers return 401 Unauthorized"""
        res_me = requests.get(f"{self.BASE_URL}/auth/me")
        self.assertEqual(res_me.status_code, 401)

        res_admin = requests.get(f"{self.BASE_URL}/auth/admin/me")
        self.assertEqual(res_admin.status_code, 401)

    def test_uat_sec_04_logout_session_invalidation(self):
        """UAT-SEC-04: Logout invalidates the active Redis session; token cannot be reused"""
        res_login = requests.post(
            f"{self.BASE_URL}/auth/login",
            json={"email": self.customer_email, "password": self.customer_initial_pass}
        )
        token = res_login.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        # Check token is valid before logout
        res_before = requests.get(f"{self.BASE_URL}/auth/me", headers=headers)
        self.assertEqual(res_before.status_code, 200)

        # Perform logout
        res_logout = requests.post(f"{self.BASE_URL}/auth/logout", headers=headers)
        self.assertEqual(res_logout.status_code, 200)

        # Check token is revoked after logout
        res_after = requests.get(f"{self.BASE_URL}/auth/me", headers=headers)
        self.assertEqual(res_after.status_code, 401, "Revoked session was still accepted!")

    # =========================================================================
    # Suite 4: Developer Mode & Configuration
    # =========================================================================

    def test_uat_dev_04_auth_config_endpoint(self):
        """UAT-DEV-04: /auth/config returns runtime dev_mode boolean status"""
        res = requests.get(f"{self.BASE_URL}/auth/config")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("dev_mode", data)

    # =========================================================================
    # Suite 5: User Profile & Shipping Address Database Persistence
    # =========================================================================

    def test_uat_profile_01_profile_retrieval_and_shipping_check(self):
        """UAT-PROF-01: /auth/profile returns customer profile and has_shipping_setup flag"""
        res_login = requests.post(
            f"{self.BASE_URL}/auth/login",
            json={"email": self.customer_email, "password": self.customer_initial_pass}
        )
        token = res_login.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        res_prof = requests.get(f"{self.BASE_URL}/auth/profile", headers=headers)
        self.assertEqual(res_prof.status_code, 200)
        data = res_prof.json()
        self.assertEqual(data.get("email"), self.customer_email)
        self.assertIn("has_shipping_setup", data)

    def test_uat_profile_02_shipping_address_update_persistence(self):
        """UAT-PROF-02: PUT /auth/profile persists address & coordinates directly into MySQL"""
        res_login = requests.post(
            f"{self.BASE_URL}/auth/login",
            json={"email": self.customer_email, "password": self.customer_initial_pass}
        )
        token = res_login.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        payload = {
            "name": "Sample Customer",
            "phone": "09171234567",
            "address": "123 Katipunan Ave, Barangay Loyola Heights",
            "city": "Quezon City",
            "state": "Metro Manila",
            "zip_code": "1108",
            "country": "Philippines",
            "latitude": 14.63942000,
            "longitude": 121.07721000
        }

        res_update = requests.put(f"{self.BASE_URL}/auth/profile", json=payload, headers=headers)
        self.assertEqual(res_update.status_code, 200)
        data = res_update.json()
        self.assertTrue(data.get("has_shipping_setup"))
        self.assertEqual(data.get("user", {}).get("city"), "Quezon City")

        # Verify in database directly
        user = self.db.query(User).filter(User.email == self.customer_email).first()
        self.db.refresh(user)
        self.assertEqual(user.address, payload["address"])
        self.assertEqual(user.city, payload["city"])
        self.assertEqual(user.zip_code, payload["zip_code"])

    def test_uat_geo_01_address_search(self):
        """UAT-GEO-01: /geo/search returns address suggestions with coordinates"""
        res = requests.get(f"{self.BASE_URL}/geo/search", params={"q": "Quezon City"})
        self.assertEqual(res.status_code, 200)
        results = res.json()
        self.assertIsInstance(results, list)
        if len(results) > 0:
            first = results[0]
            self.assertIn("display_name", first)
            self.assertIn("lat", first)
            self.assertIn("lon", first)


if __name__ == "__main__":
    unittest.main(verbosity=2)
