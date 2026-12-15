import unittest
from datetime import datetime, timezone, timedelta
from fastapi.testclient import TestClient
from app.main import app
from app.core.database import SessionLocal, ensure_order_shipping_columns
from app.models.models import User, Order, Notification
from app.services import order_service
from app.services.user_service import create_access_token, hash_password


class TestCodPayments(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        ensure_order_shipping_columns()
        cls.client = TestClient(app)
        cls.db = SessionLocal()

        cls.admin = User(
            name="Test COD Admin",
            email="test_cod_admin@modelyx.local",
            password=hash_password("TestPass123!"),
            role="admin",
            is_verified=1,
            is_active=1,
        )
        cls.customer_a = User(
            name="Test COD Customer A",
            email="test_cod_cust_a@modelyx.local",
            password=hash_password("TestPass123!"),
            role="customer",
            is_verified=1,
            is_active=1,
        )
        cls.customer_b = User(
            name="Test COD Customer B",
            email="test_cod_cust_b@modelyx.local",
            password=hash_password("TestPass123!"),
            role="customer",
            is_verified=1,
            is_active=1,
        )

        for u in [cls.admin, cls.customer_a, cls.customer_b]:
            existing = cls.db.query(User).filter(User.email == u.email).first()
            if existing:
                cls.db.query(Notification).filter(Notification.user_id == existing.id).delete()
                cls.db.query(Order).filter(Order.user_id == existing.id).delete()
                cls.db.delete(existing)
        cls.db.commit()

        cls.db.add_all([cls.admin, cls.customer_a, cls.customer_b])
        cls.db.commit()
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
        for u in [cls.admin, cls.customer_a, cls.customer_b]:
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

    def _create_order(self, user_id, with_shipping=True, status="Pending Review", payment_status="Unpaid", payment_method="PayPal", shipped_at=None):
        order = Order(
            user_id=user_id,
            team_name="COD TITANS",
            player_number="23",
            base_color="#000000",
            accent_color="#FACC15",
            quantity=1,
            price=1200.0,
            status=status,
            payment_method=payment_method,
            payment_status=payment_status,
            shipped_at=shipped_at,
            is_deleted=0,
            shipping_name="Juan Dela Cruz" if with_shipping else None,
            shipping_phone="09171234567" if with_shipping else None,
            shipping_address="123 Rizal St" if with_shipping else None,
            shipping_city="Manila" if with_shipping else None,
            shipping_state="Metro Manila" if with_shipping else None,
            shipping_zip="1000" if with_shipping else None,
            shipping_country="Philippines" if with_shipping else None,
            latitude=14.5995 if with_shipping else None,
            longitude=120.9842 if with_shipping else None,
        )
        self.db.add(order)
        self.db.commit()
        self.db.refresh(order)
        return order

    def test_cod_requires_complete_shipping_and_ownership(self):
        no_ship_order = self._create_order(self.customer_a.id, with_shipping=False)

        other_res = self.client.post("/payments/cod", json={"order_id": no_ship_order.id}, headers=self.cust_b_headers)
        self.assertEqual(other_res.status_code, 403)

        missing_ship_res = self.client.post("/payments/cod", json={"order_id": no_ship_order.id}, headers=self.cust_a_headers)
        self.assertEqual(missing_ship_res.status_code, 400)
        self.assertIn("Shipping address", missing_ship_res.json().get("detail", ""))

    def test_cod_checkout_and_admin_collection(self):
        order = self._create_order(self.customer_a.id, with_shipping=True)

        cod_res = self.client.post("/payments/cod", json={"order_id": order.id}, headers=self.cust_a_headers)
        self.assertEqual(cod_res.status_code, 200)
        body = cod_res.json()
        self.assertEqual(body["payment_method"], "Cash on Delivery")
        self.assertEqual(body["payment_status"], "Pending COD")
        self.assertEqual(body["status"], "Pending Review")

        self.db.commit()
        self.db.refresh(order)
        self.assertEqual(order.payment_method, "Cash on Delivery")
        self.assertEqual(order.payment_status, "Pending COD")

        # Customer cannot mark own COD paid
        cust_mark = self.client.post(f"/payments/{order.id}/mark-cod-paid", headers=self.cust_a_headers)
        self.assertEqual(cust_mark.status_code, 403)

        # Admin can mark COD collected
        admin_mark = self.client.post(f"/payments/{order.id}/mark-cod-paid", headers=self.admin_headers)
        self.assertEqual(admin_mark.status_code, 200)
        self.assertEqual(admin_mark.json()["payment_status"], "Paid")

        self.db.commit()
        self.db.refresh(order)
        self.assertEqual(order.payment_status, "Paid")
        self.assertEqual(order.payment_method, "Cash on Delivery")

    def test_cod_cannot_be_applied_to_non_cod_paypal_collection_or_cancelled(self):
        cancelled = self._create_order(self.customer_a.id, status="Cancelled")
        res_c = self.client.post("/payments/cod", json={"order_id": cancelled.id}, headers=self.cust_a_headers)
        self.assertEqual(res_c.status_code, 400)

        paypal_order = self._create_order(self.customer_a.id, payment_method="PayPal", payment_status="Unpaid")
        mark_paypal = self.client.post(f"/payments/{paypal_order.id}/mark-cod-paid", headers=self.admin_headers)
        self.assertEqual(mark_paypal.status_code, 400)

    def test_cod_auto_marks_paid_on_customer_confirm_and_grace_expiry(self):
        order_manual = self._create_order(
            self.customer_a.id,
            status="Ready to Ship",
            payment_method="Cash on Delivery",
            payment_status="Pending COD",
        )
        confirm_res = self.client.post(f"/orders/{order_manual.id}/confirm-received", headers=self.cust_a_headers)
        self.assertEqual(confirm_res.status_code, 200)
        self.db.commit()
        self.db.refresh(order_manual)
        self.assertEqual(order_manual.status, "Completed")
        self.assertEqual(order_manual.payment_status, "Paid")

        past_shipped = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=5, hours=1)
        order_auto = self._create_order(
            self.customer_a.id,
            status="Ready to Ship",
            payment_method="Cash on Delivery",
            payment_status="Pending COD",
            shipped_at=past_shipped,
        )
        order_service.apply_auto_completion(self.db)
        self.db.commit()
        self.db.refresh(order_auto)
        self.assertEqual(order_auto.status, "Completed")
        self.assertEqual(order_auto.payment_status, "Paid")


if __name__ == "__main__":
    unittest.main()
