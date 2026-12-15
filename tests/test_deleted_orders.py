import unittest
from fastapi.testclient import TestClient
from app.main import app
from app.core.database import SessionLocal, ensure_order_shipping_columns
from app.models.models import User, Order, Notification
from app.services.user_service import create_access_token, hash_password


class TestDeletedOrdersArchive(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        ensure_order_shipping_columns()
        cls.client = TestClient(app)
        cls.db = SessionLocal()

        cls.owner = User(
            name="Test Archive Owner",
            email="test_archive_owner@modelyx.local",
            password=hash_password("TestPass123!"),
            role="owner",
            is_verified=1,
            is_active=1
        )
        cls.subadmin = User(
            name="Test Archive SubAdmin",
            email="test_archive_subadmin@modelyx.local",
            password=hash_password("TestPass123!"),
            role="admin",
            is_verified=1,
            is_active=1
        )
        cls.customer = User(
            name="Test Archive Customer",
            email="test_archive_customer@modelyx.local",
            password=hash_password("TestPass123!"),
            role="customer",
            is_verified=1,
            is_active=1
        )
        for u in [cls.owner, cls.subadmin, cls.customer]:
            existing = cls.db.query(User).filter(User.email == u.email).first()
            if existing:
                cls.db.query(Notification).filter(Notification.user_id == existing.id).delete()
                cls.db.query(Order).filter(Order.user_id == existing.id).delete()
                cls.db.delete(existing)
        cls.db.commit()

        cls.db.add_all([cls.owner, cls.subadmin, cls.customer])
        cls.db.commit()
        cls.db.refresh(cls.owner)
        cls.db.refresh(cls.subadmin)
        cls.db.refresh(cls.customer)

        cls.owner_headers = {
            "Authorization": f"Bearer {create_access_token({'sub': str(cls.owner.id), 'role': 'owner', 'email': cls.owner.email, 'name': cls.owner.name})}"
        }
        cls.sub_headers = {
            "Authorization": f"Bearer {create_access_token({'sub': str(cls.subadmin.id), 'role': 'admin', 'email': cls.subadmin.email, 'name': cls.subadmin.name})}"
        }
        cls.cust_headers = {
            "Authorization": f"Bearer {create_access_token({'sub': str(cls.customer.id), 'role': 'customer', 'email': cls.customer.email, 'name': cls.customer.name})}"
        }

    @classmethod
    def tearDownClass(cls):
        ids = [cls.owner.id, cls.subadmin.id, cls.customer.id]
        cls.db.close()
        cleanup_db = SessionLocal()
        cleanup_db.query(Notification).filter(Notification.user_id.in_(ids)).delete(synchronize_session=False)
        cleanup_db.query(Order).filter(Order.user_id.in_(ids)).delete(synchronize_session=False)
        cleanup_db.query(User).filter(User.id.in_(ids)).delete(synchronize_session=False)
        cleanup_db.commit()
        cleanup_db.close()

    def test_soft_delete_restore_and_permanent_delete(self):
        order = Order(
            user_id=self.customer.id,
            team_name="ARCHIVE TEST",
            player_number="99",
            quantity=1,
            price=850.0,
            status="Pending Review",
            payment_status="Paid"
        )
        self.db.add(order)
        self.db.commit()
        self.db.refresh(order)
        oid = order.id

        sub_del = self.client.delete(f"/orders/{oid}", headers=self.sub_headers)
        self.assertEqual(sub_del.status_code, 403)

        del_res = self.client.delete(f"/orders/{oid}?reason=Invalid+design", headers=self.owner_headers)
        self.assertEqual(del_res.status_code, 200)

        all_res = self.client.get("/orders/all", headers=self.owner_headers)
        self.assertEqual(all_res.status_code, 200)
        archived = next((o for o in all_res.json() if o["id"] == oid), None)
        self.assertIsNotNone(archived)
        self.assertEqual(archived["status"], "Cancelled")
        self.assertEqual(archived["cancelled_by_role"], "Owner")
        self.assertEqual(archived["cancelled_reason"], "Owner Rejected: Invalid design")
        self.assertEqual(archived["deleted_by"], "Test Archive Owner (Owner)")

        my_res = self.client.get("/orders/my", headers=self.cust_headers)
        self.assertEqual(my_res.status_code, 200)
        cust_order = next((o for o in my_res.json() if o["id"] == oid), None)
        self.assertIsNotNone(cust_order)
        self.assertEqual(cust_order["status"], "Cancelled")

        sub_restore = self.client.post(f"/orders/{oid}/restore", headers=self.sub_headers)
        self.assertEqual(sub_restore.status_code, 403)

        rest_res = self.client.post(f"/orders/{oid}/restore", headers=self.owner_headers)
        self.assertEqual(rest_res.status_code, 200)

        all_res2 = self.client.get("/orders/all", headers=self.owner_headers)
        restored = next((o for o in all_res2.json() if o["id"] == oid), None)
        self.assertIsNotNone(restored)
        self.assertEqual(restored["is_deleted"], 0)
        self.assertIsNone(restored["cancelled_reason"])

        my_res2 = self.client.get("/orders/my", headers=self.cust_headers)
        self.assertTrue(any(o["id"] == oid for o in my_res2.json()))

        sub_perm = self.client.delete(f"/orders/{oid}/permanent", headers=self.sub_headers)
        self.assertEqual(sub_perm.status_code, 403)

        perm_res = self.client.delete(f"/orders/{oid}/permanent", headers=self.owner_headers)
        self.assertEqual(perm_res.status_code, 200)

        all_res3 = self.client.get("/orders/all", headers=self.owner_headers)
        self.assertFalse(any(o["id"] == oid for o in all_res3.json()))

    def test_customer_cancel_flow(self):
        order = Order(
            user_id=self.customer.id,
            team_name="CUSTOMER CANCEL TEST",
            player_number="07",
            quantity=1,
            price=950.0,
            status="Pending Review",
            payment_status="Unpaid"
        )
        self.db.add(order)
        self.db.commit()
        self.db.refresh(order)
        oid = order.id

        other_cancel = self.client.post(
            f"/orders/{oid}/cancel",
            json={"reason": "Not my order test"},
            headers=self.sub_headers
        )
        self.assertEqual(other_cancel.status_code, 400)
        self.assertIn("Not your order", other_cancel.json().get("detail", ""))

        for bad_payload in [{}, {"reason": None}, {"reason": ""}, {"reason": "   "}]:
            empty_cancel = self.client.post(
                f"/orders/{oid}/cancel",
                json=bad_payload,
                headers=self.cust_headers
            )
            self.assertEqual(empty_cancel.status_code, 400)
            self.assertIn("Cancellation reason is required", empty_cancel.json().get("detail", ""))

        short_cancel = self.client.post(
            f"/orders/{oid}/cancel",
            json={"reason": "no"},
            headers=self.cust_headers
        )
        self.assertEqual(short_cancel.status_code, 400)
        self.assertIn("at least 3 characters", short_cancel.json().get("detail", ""))

        long_cancel = self.client.post(
            f"/orders/{oid}/cancel",
            json={"reason": "c" * 1001},
            headers=self.cust_headers
        )
        self.assertEqual(long_cancel.status_code, 400)
        self.assertIn("1000 characters or fewer", long_cancel.json().get("detail", ""))

        cancel_res = self.client.post(
            f"/orders/{oid}/cancel",
            json={"reason": "Need to change size"},
            headers=self.cust_headers
        )
        self.assertEqual(cancel_res.status_code, 200)

        cust_orders = self.client.get("/orders/my", headers=self.cust_headers)
        self.assertEqual(cust_orders.status_code, 200)
        found = next((o for o in cust_orders.json() if o["id"] == oid), None)
        self.assertIsNotNone(found)
        self.assertEqual(found["status"], "Cancelled")
        self.assertEqual(found["cancelled_by_role"], "Customer")
        self.assertIn("Need to change size", found["cancelled_reason"])

        admin_orders = self.client.get("/orders/all", headers=self.owner_headers)
        self.assertEqual(admin_orders.status_code, 200)
        admin_found = next((o for o in admin_orders.json() if o["id"] == oid), None)
        self.assertIsNotNone(admin_found)
        self.assertEqual(admin_found["status"], "Cancelled")
        self.assertEqual(admin_found["cancelled_by_role"], "Customer")

        again_res = self.client.post(
            f"/orders/{oid}/cancel",
            json={"reason": "Cancel again"},
            headers=self.cust_headers
        )
        self.assertEqual(again_res.status_code, 400)
        self.assertIn("already cancelled", again_res.json().get("detail", ""))

        prod_order = Order(
            user_id=self.customer.id,
            team_name="PROD CANCEL TEST",
            player_number="10",
            quantity=1,
            price=950.0,
            status="In Production",
            payment_status="Paid"
        )
        self.db.add(prod_order)
        self.db.commit()
        self.db.refresh(prod_order)
        p_oid = prod_order.id

        prod_cancel = self.client.post(
            f"/orders/{p_oid}/cancel",
            json={"reason": "Too late"},
            headers=self.cust_headers
        )
        self.assertEqual(prod_cancel.status_code, 400)
        self.assertIn("Only pending orders can be cancelled", prod_cancel.json().get("detail", ""))

    def test_subadmin_cancel_flow(self):
        order = Order(
            user_id=self.customer.id,
            team_name="SUBADMIN REJECT TEST",
            player_number="23",
            quantity=1,
            price=1200.0,
            status="Pending Review",
            payment_status="Paid"
        )
        self.db.add(order)
        self.db.commit()
        self.db.refresh(order)
        oid = order.id

        reject_res = self.client.post(
            f"/orders/{oid}/admin-cancel",
            json={"reason": "Out of special fabric"},
            headers=self.sub_headers
        )
        self.assertEqual(reject_res.status_code, 200)

        all_res = self.client.get("/orders/all", headers=self.owner_headers)
        self.assertEqual(all_res.status_code, 200)
        found = next((o for o in all_res.json() if o["id"] == oid), None)
        self.assertIsNotNone(found)
        self.assertEqual(found["status"], "Cancelled")
        self.assertEqual(found["cancelled_by_role"], "Admin")
        self.assertEqual(found["cancelled_reason"], "Admin Rejected: Out of special fabric")
        self.assertEqual(found["deleted_by"], "Test Archive SubAdmin (Admin)")

    def test_admin_reject_requires_mandatory_reason(self):
        order = Order(
            user_id=self.customer.id,
            team_name="MANDATORY REASON TEST",
            player_number="11",
            quantity=1,
            price=850.0,
            status="Pending Review",
            payment_status="Paid"
        )
        self.db.add(order)
        self.db.commit()
        self.db.refresh(order)
        oid = order.id

        for bad_payload in [{}, {"reason": None}, {"reason": ""}, {"reason": "   "}]:
            res = self.client.post(
                f"/orders/{oid}/admin-cancel",
                json=bad_payload,
                headers=self.sub_headers
            )
            self.assertEqual(res.status_code, 400, f"Expected 400 for payload {bad_payload}, got {res.status_code}: {res.text}")
            self.assertIn("Rejection reason is required", res.json().get("detail", ""))

        short_res = self.client.post(
            f"/orders/{oid}/admin-cancel",
            json={"reason": "no"},
            headers=self.owner_headers
        )
        self.assertEqual(short_res.status_code, 400)
        self.assertIn("at least 3 characters", short_res.json().get("detail", ""))

        long_res = self.client.post(
            f"/orders/{oid}/admin-cancel",
            json={"reason": "x" * 1001},
            headers=self.owner_headers
        )
        self.assertEqual(long_res.status_code, 400)
        self.assertIn("1000 characters or fewer", long_res.json().get("detail", ""))

        self.db.commit()
        still_pending = self.db.query(Order).filter(Order.id == oid).first()
        self.assertEqual(still_pending.status, "Pending Review")
        self.assertIsNone(still_pending.cancelled_reason)

        valid_reason_1000 = "R" * 1000
        valid_res = self.client.post(
            f"/orders/{oid}/admin-cancel",
            json={"reason": valid_reason_1000},
            headers=self.owner_headers
        )
        self.assertEqual(valid_res.status_code, 200)
        self.assertEqual(valid_res.json().get("cancelled_reason"), f"Owner Rejected: {valid_reason_1000}")

        self.db.commit()
        rejected = self.db.query(Order).filter(Order.id == oid).first()
        self.assertEqual(rejected.status, "Cancelled")
        self.assertEqual(rejected.cancelled_by_role, "Owner")
        self.assertEqual(rejected.cancelled_reason, f"Owner Rejected: {valid_reason_1000}")

        cust_notifs = self.db.query(Notification).filter(Notification.user_id == self.customer.id).all()
        self.assertTrue(
            any(valid_reason_1000 in n.message for n in cust_notifs),
            "Customer notification did not include rejection reason"
        )

    def test_admin_reject_only_allowed_in_pending_review(self):
        for non_pending_status in ("In Production", "Ready to Ship", "Completed"):
            order = Order(
                user_id=self.customer.id,
                team_name="NON PENDING REJECT TEST",
                player_number="24",
                quantity=1,
                price=1200.0,
                status=non_pending_status,
                payment_status="Paid"
            )
            self.db.add(order)
            self.db.commit()
            self.db.refresh(order)

            for hdrs in (self.sub_headers, self.owner_headers):
                res = self.client.post(
                    f"/orders/{order.id}/admin-cancel",
                    json={"reason": "Attempted rejection after pending review"},
                    headers=hdrs
                )
                self.assertEqual(res.status_code, 400, f"Status {non_pending_status} should block rejection, got {res.status_code}")

            self.db.commit()
            unchanged = self.db.query(Order).filter(Order.id == order.id).first()
            self.assertEqual(unchanged.status, non_pending_status)
            self.assertIsNone(unchanged.cancelled_reason)


if __name__ == "__main__":
    unittest.main()
