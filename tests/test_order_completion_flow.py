import unittest
from datetime import datetime, timezone, timedelta
from fastapi.testclient import TestClient
from app.main import app
from app.core.database import SessionLocal, ensure_order_shipping_columns
from app.models.models import User, Order, Notification
from app.services import order_service
from app.services.user_service import create_access_token, hash_password


class TestOrderCompletionFlow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        ensure_order_shipping_columns()
        cls.client = TestClient(app)
        cls.db = SessionLocal()

        cls.owner = User(
            name="Test Flow Owner",
            email="test_flow_owner@modelyx.local",
            password=hash_password("TestPass123!"),
            role="owner",
            is_verified=1,
            is_active=1
        )
        cls.admin = User(
            name="Test Flow Admin",
            email="test_flow_admin@modelyx.local",
            password=hash_password("TestPass123!"),
            role="admin",
            is_verified=1,
            is_active=1
        )
        cls.customer_a = User(
            name="Test Flow Customer A",
            email="test_flow_cust_a@modelyx.local",
            password=hash_password("TestPass123!"),
            role="customer",
            is_verified=1,
            is_active=1
        )
        cls.customer_b = User(
            name="Test Flow Customer B",
            email="test_flow_cust_b@modelyx.local",
            password=hash_password("TestPass123!"),
            role="customer",
            is_verified=1,
            is_active=1
        )

        for u in [cls.owner, cls.admin, cls.customer_a, cls.customer_b]:
            existing = cls.db.query(User).filter(User.email == u.email).first()
            if existing:
                cls.db.query(Notification).filter(Notification.user_id == existing.id).delete()
                cls.db.query(Order).filter(Order.user_id == existing.id).delete()
                cls.db.delete(existing)
        cls.db.commit()

        cls.db.add_all([cls.owner, cls.admin, cls.customer_a, cls.customer_b])
        cls.db.commit()
        cls.db.refresh(cls.owner)
        cls.db.refresh(cls.admin)
        cls.db.refresh(cls.customer_a)
        cls.db.refresh(cls.customer_b)

        cls.admin_headers = {
            "Authorization": f"Bearer {create_access_token({'sub': str(cls.admin.id), 'role': 'admin', 'email': cls.admin.email, 'name': cls.admin.name})}"
        }
        cls.cust_a_headers = {
            "Authorization": f"Bearer {create_access_token({'sub': str(cls.customer_a.id), 'role': 'customer', 'email': cls.customer_a.email, 'name': cls.customer_a.name})}"
        }
        cls.cust_b_headers = {
            "Authorization": f"Bearer {create_access_token({'sub': str(cls.customer_b.id), 'role': 'customer', 'email': cls.customer_b.email, 'name': cls.customer_b.name})}"
        }

    @classmethod
    def tearDownClass(cls):
        cls.db.rollback()
        for u in [cls.owner, cls.admin, cls.customer_a, cls.customer_b]:
            existing = cls.db.query(User).filter(User.email == u.email).first()
            if existing:
                cls.db.query(Notification).filter(Notification.user_id == existing.id).delete()
                cls.db.query(Order).filter(Order.user_id == existing.id).delete()
                cls.db.delete(existing)
        cls.db.commit()
        cls.db.close()

    def setUp(self):
        self.client.cookies.clear()
        self.db.rollback()

    def create_test_order(self, user_id, status="Pending Review", shipped_at=None):
        order = Order(
            user_id=user_id,
            team_name="TITANS",
            player_number="07",
            base_color="#000000",
            accent_color="#2563EB",
            status=status,
            payment_status="Paid",
            price=1200.0,
            shipped_at=shipped_at,
            is_deleted=0
        )
        self.db.add(order)
        self.db.commit()
        self.db.refresh(order)
        return order

    def test_admin_cannot_mark_completed(self):
        order = self.create_test_order(self.customer_a.id, status="Ready to Ship")
        res = self.client.patch(
            f"/orders/{order.id}/status?status=Completed",
            headers=self.admin_headers
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("cannot be marked Completed by admins", res.json().get("detail", ""))

    def test_customer_cannot_confirm_prematurely(self):
        order = self.create_test_order(self.customer_a.id, status="In Production")
        res = self.client.post(
            f"/orders/{order.id}/confirm-received",
            headers=self.cust_a_headers
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("Order must be 'Ready to Ship'", res.json().get("detail", ""))

    def test_customer_confirms_receipt_success(self):
        order = self.create_test_order(self.customer_a.id, status="Ready to Ship")
        res = self.client.post(
            f"/orders/{order.id}/confirm-received",
            headers=self.cust_a_headers
        )
        self.assertEqual(res.status_code, 200)
        self.db.commit()
        self.db.refresh(order)
        self.assertEqual(order.status, "Completed")
        self.assertIsNotNone(order.received_at)
        self.assertEqual(order.auto_completed, 0)

    def test_cross_user_barrier(self):
        order = self.create_test_order(self.customer_a.id, status="Ready to Ship")
        res = self.client.post(
            f"/orders/{order.id}/confirm-received",
            headers=self.cust_b_headers
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("Order not found", res.json().get("detail", ""))

    def test_ready_to_ship_sets_and_clears_shipped_at(self):
        order = self.create_test_order(self.customer_a.id, status="In Production")
        self.assertIsNone(order.shipped_at)

        res = self.client.patch(
            f"/orders/{order.id}/status?status=Ready to Ship",
            headers=self.admin_headers
        )
        self.assertEqual(res.status_code, 200)
        self.db.commit()
        self.db.refresh(order)
        self.assertIsNotNone(order.shipped_at)

        res2 = self.client.patch(
            f"/orders/{order.id}/status?status=In Production",
            headers=self.admin_headers
        )
        self.assertEqual(res2.status_code, 200)
        self.db.commit()
        self.db.refresh(order)
        self.assertIsNone(order.shipped_at)

    def test_auto_completion_after_5_days(self):
        past_shipped = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=5, hours=2)
        order = self.create_test_order(self.customer_a.id, status="Ready to Ship", shipped_at=past_shipped)

        res = self.client.get("/orders/my", headers=self.cust_a_headers)
        self.assertEqual(res.status_code, 200)

        self.db.commit()
        self.db.refresh(order)
        self.assertEqual(order.status, "Completed")
        self.assertIsNotNone(order.received_at)
        self.assertEqual(order.auto_completed, 1)

    def test_active_order_within_5_days_not_auto_completed(self):
        recent_shipped = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=2)
        order = self.create_test_order(self.customer_a.id, status="Ready to Ship", shipped_at=recent_shipped)

        order_service.apply_auto_completion(self.db)
        self.db.commit()
        self.db.refresh(order)
        self.assertEqual(order.status, "Ready to Ship")
        self.assertEqual(order.auto_completed, 0)


if __name__ == "__main__":
    unittest.main()
