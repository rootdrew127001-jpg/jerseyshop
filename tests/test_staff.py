import sys
import os
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient
from app.main import app
from app.core.database import SessionLocal, ensure_order_shipping_columns
from app.models.models import User, Order
from app.services.user_service import hash_password, validate_password_strength

class TestStaffManagement(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        ensure_order_shipping_columns()
        cls.client = TestClient(app)
        cls.db = SessionLocal()

        # Seed Owner
        cls.owner_email = "owner_test@modelyx.com"
        cls.owner_password = "OwnerPassword123"
        cls.owner = cls.db.query(User).filter(User.email == cls.owner_email).first()
        if not cls.owner:
            cls.owner = User(
                name="Test Store Owner",
                email=cls.owner_email,
                password=hash_password(cls.owner_password),
                role="owner",
                is_verified=1,
                is_active=1
            )
            cls.db.add(cls.owner)
            cls.db.commit()
            cls.db.refresh(cls.owner)
        else:
            cls.owner.role = "owner"
            cls.owner.is_active = 1
            cls.owner.password = hash_password(cls.owner_password)
            cls.db.commit()

        # Clean existing test staff
        from app.models.models import Notification
        sub_users = cls.db.query(User).filter(User.email.like("subadmin_%@modelyx.com")).all()
        for su in sub_users:
            cls.db.query(Notification).filter(Notification.user_id == su.id).delete(synchronize_session=False)
            cls.db.delete(su)
        cls.db.commit()

    @classmethod
    def tearDownClass(cls):
        cls.db.close()

    def get_owner_token(self):
        res = self.client.post("/auth/login", json={
            "email": self.owner_email,
            "password": self.owner_password
        })
        self.assertEqual(res.status_code, 200, f"Owner login failed: {res.text}")
        return res.json()["access_token"]

    def test_01_password_strength_criteria(self):
        # Short password
        err = validate_password_strength("Ab1")
        self.assertIsNotNone(err)
        self.assertIn("at least 8 characters", err)

        # No uppercase
        err = validate_password_strength("password123")
        self.assertIsNotNone(err)
        self.assertIn("uppercase", err)

        # No number
        err = validate_password_strength("PasswordOnly")
        self.assertIsNotNone(err)
        self.assertIn("number", err)

        # Valid strong password
        err = validate_password_strength("StrongPass123")
        self.assertIsNone(err)

    def test_02_create_subadmin_by_owner(self):
        token = self.get_owner_token()
        headers = {"Authorization": f"Bearer {token}"}

        # Attempt weak password creation -> Should fail
        res = self.client.post("/admin/staff", headers=headers, json={
            "name": "Weak Staff",
            "email": "subadmin_weak@modelyx.com",
            "password": "weak"
        })
        self.assertEqual(res.status_code, 400)
        self.assertIn("at least 8 characters", res.json()["detail"])

        # Create valid sub-admin
        res = self.client.post("/admin/staff", headers=headers, json={
            "name": "Alex Operator",
            "email": "subadmin_alex@modelyx.com",
            "phone": "+639123456789",
            "password": "AlexStaff123"
        })
        self.assertEqual(res.status_code, 201)
        data = res.json()
        self.assertEqual(data["email"], "subadmin_alex@modelyx.com")
        self.assertEqual(data["role"], "admin")
        self.assertEqual(data["is_active"], 1)

    def test_03_subadmin_login_and_permission_barrier(self):
        # Subadmin logs in
        res = self.client.post("/auth/login", json={
            "email": "subadmin_alex@modelyx.com",
            "password": "AlexStaff123"
        })
        self.assertEqual(res.status_code, 200)
        sub_token = res.json()["access_token"]
        sub_headers = {"Authorization": f"Bearer {sub_token}"}

        # Subadmin attempts to access staff management -> Must be blocked (403 Forbidden)
        res_blocked = self.client.get("/admin/staff", headers=sub_headers)
        self.assertEqual(res_blocked.status_code, 403)
        self.assertIn("Store Owner", res_blocked.json()["detail"])

        # Subadmin attempts to create another staff member -> Must be blocked (403 Forbidden)
        res_create_blocked = self.client.post("/admin/staff", headers=sub_headers, json={
            "name": "Rogue Staff",
            "email": "subadmin_rogue@modelyx.com",
            "password": "RoguePass123"
        })
        self.assertEqual(res_create_blocked.status_code, 403)

    def test_04_owner_change_subadmin_password(self):
        token = self.get_owner_token()
        headers = {"Authorization": f"Bearer {token}"}

        alex = self.db.query(User).filter(User.email == "subadmin_alex@modelyx.com").first()
        self.assertIsNotNone(alex)

        # Update password with weak password -> fails
        res_weak = self.client.patch(f"/admin/staff/{alex.id}/password", headers=headers, json={
            "password": "weak"
        })
        self.assertEqual(res_weak.status_code, 400)

        # Update password with strong password -> succeeds
        res_strong = self.client.patch(f"/admin/staff/{alex.id}/password", headers=headers, json={
            "password": "NewAlexPassword2026"
        })
        self.assertEqual(res_strong.status_code, 200)

        # Login with old password -> fails (401 Unauthorized)
        res_old = self.client.post("/auth/login", json={
            "email": "subadmin_alex@modelyx.com",
            "password": "AlexStaff123"
        })
        self.assertEqual(res_old.status_code, 401)

        # Login with new password -> succeeds
        res_new = self.client.post("/auth/login", json={
            "email": "subadmin_alex@modelyx.com",
            "password": "NewAlexPassword2026"
        })
        self.assertEqual(res_new.status_code, 200, f"New pass login failed: {res_new.text}")

    def test_05_owner_suspend_and_reactivate_subadmin(self):
        token = self.get_owner_token()
        headers = {"Authorization": f"Bearer {token}"}

        alex = self.db.query(User).filter(User.email == "subadmin_alex@modelyx.com").first()
        self.assertIsNotNone(alex)

        # Suspend account
        res_suspend = self.client.patch(f"/admin/staff/{alex.id}/status", headers=headers, json={
            "is_active": 0
        })
        self.assertEqual(res_suspend.status_code, 200)
        self.assertEqual(res_suspend.json()["is_active"], 0)

        # Suspended staff login attempt -> Blocked (401 with suspended detail)
        res_login_suspended = self.client.post("/auth/login", json={
            "email": "subadmin_alex@modelyx.com",
            "password": "NewAlexPassword2026"
        })
        self.assertEqual(res_login_suspended.status_code, 401)
        self.assertIn("suspended", res_login_suspended.json()["detail"].lower())

        # Reactivate account
        res_reactivate = self.client.patch(f"/admin/staff/{alex.id}/status", headers=headers, json={
            "is_active": 1
        })
        self.assertEqual(res_reactivate.status_code, 200)
        self.assertEqual(res_reactivate.json()["is_active"], 1)

        # Reactivated staff login attempt -> Succeeds
        res_login_active = self.client.post("/auth/login", json={
            "email": "subadmin_alex@modelyx.com",
            "password": "NewAlexPassword2026"
        })
        self.assertEqual(res_login_active.status_code, 200, f"Reactivated login failed: {res_login_active.text}")

    def test_06_subadmin_operational_scope_orders(self):
        # Create a test customer order
        cust = self.db.query(User).filter(User.email == "test_customer_orders@modelyx.com").first()
        if not cust:
            cust = User(name="Test Customer", email="test_customer_orders@modelyx.com", password=hash_password("Customer123"), role="customer", is_verified=1)
            self.db.add(cust)
            self.db.commit()
            self.db.refresh(cust)

        order = Order(
            user_id=cust.id,
            team_name="Cyber Knights",
            player_number="07",
            base_color="#1E3A5F",
            accent_color="#FACC15",
            status="Pending Review",
            payment_status="Paid"
        )
        self.db.add(order)
        self.db.commit()
        self.db.refresh(order)

        # Subadmin logs in
        res = self.client.post("/auth/login", json={
            "email": "subadmin_alex@modelyx.com",
            "password": "NewAlexPassword2026"
        })
        self.assertEqual(res.status_code, 200, f"Subadmin login failed in test_06: {res.text}")
        sub_token = res.json()["access_token"]
        sub_headers = {"Authorization": f"Bearer {sub_token}"}

        # 1. Subadmin can reject a Pending Review order (with mandatory reason)
        pending_order = Order(
            user_id=cust.id,
            team_name="Cyber Knights Pending",
            player_number="08",
            base_color="#1E3A5F",
            accent_color="#FACC15",
            status="Pending Review",
            payment_status="Paid"
        )
        self.db.add(pending_order)
        self.db.commit()
        self.db.refresh(pending_order)

        res_cancel = self.client.post(f"/orders/{pending_order.id}/admin-cancel", headers=sub_headers, json={
            "reason": "Cancelled by operator due to fabric shortage"
        })
        self.assertEqual(res_cancel.status_code, 200)

        # 2. Subadmin can advance order status, and once advanced, rejection is locked
        res_status = self.client.patch(f"/orders/{order.id}/status?status=In Production", headers=sub_headers)
        self.assertEqual(res_status.status_code, 200)

        res_locked = self.client.post(f"/orders/{order.id}/admin-cancel", headers=sub_headers, json={
            "reason": "Should fail because order is in production"
        })
        self.assertEqual(res_locked.status_code, 400)
        self.assertIn("Pending Review", res_locked.json().get("detail", ""))

        res_ready = self.client.patch(f"/orders/{order.id}/status?status=Ready to Ship", headers=sub_headers)
        self.assertEqual(res_ready.status_code, 200)
        self.assertEqual(res_ready.json().get("status"), "Ready to Ship")

        res_bad_status = self.client.patch(f"/orders/{order.id}/status?status=InvalidStage", headers=sub_headers)
        self.assertEqual(res_bad_status.status_code, 400)

        # 3. Subadmin CANNOT permanently delete order (403 Forbidden)
        res_delete = self.client.delete(f"/orders/{order.id}", headers=sub_headers)
        self.assertEqual(res_delete.status_code, 403)
        self.assertIn("Store Owner", res_delete.json()["detail"])

    def test_07_subadmin_cannot_update_pricing(self):
        res_sub = self.client.post("/auth/login", json={
            "email": "subadmin_alex@modelyx.com",
            "password": "NewAlexPassword2026"
        })
        self.assertEqual(res_sub.status_code, 200, f"Subadmin login failed in test_07: {res_sub.text}")
        sub_headers = {"Authorization": f"Bearer {res_sub.json()['access_token']}"}

        res_cfg = self.client.get("/pricing/config")
        self.assertEqual(res_cfg.status_code, 200)
        orig_pricing = res_cfg.json()["pricing"]

        res_sub_put = self.client.put("/pricing/admin", headers=sub_headers, json=orig_pricing)
        self.assertEqual(res_sub_put.status_code, 403)
        self.assertIn("Store Owner", res_sub_put.json()["detail"])

        owner_headers = {"Authorization": f"Bearer {self.get_owner_token()}"}
        res_owner_put = self.client.put("/pricing/admin", headers=owner_headers, json=orig_pricing)
        self.assertEqual(res_owner_put.status_code, 200, f"Owner pricing update failed: {res_owner_put.text}")
        self.assertTrue(res_owner_put.json().get("success"))

if __name__ == "__main__":
    unittest.main()
