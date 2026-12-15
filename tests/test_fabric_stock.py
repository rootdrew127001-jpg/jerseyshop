import unittest
from fastapi.testclient import TestClient
from app.main import app
from app.core.database import SessionLocal, ensure_order_shipping_columns, ensure_fabric_stock_table
from app.models.models import User, Order, OrderItem, Notification, FabricStock
from app.services import order_service, pricing_service
from app.services.user_service import create_access_token, hash_password


class TestFabricStockAvailability(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        ensure_order_shipping_columns()
        ensure_fabric_stock_table()
        cls.client = TestClient(app)
        cls.db = SessionLocal()
        pricing_service.ensure_default_fabrics(cls.db)

        cls.snapshot = {
            f.code: {
                "stock_qty": f.stock_qty,
                "low_stock_threshold": f.low_stock_threshold,
                "is_active": f.is_active,
            }
            for f in cls.db.query(FabricStock).all()
        }

        cls.owner = User(
            name="Test Fabric Owner",
            email="test_fabric_owner@modelyx.local",
            password=hash_password("TestPass123!"),
            role="owner",
            is_verified=1,
            is_active=1,
        )
        cls.admin = User(
            name="Test Fabric Admin",
            email="test_fabric_admin@modelyx.local",
            password=hash_password("TestPass123!"),
            role="admin",
            is_verified=1,
            is_active=1,
        )
        cls.customer = User(
            name="Test Fabric Customer",
            email="test_fabric_customer@modelyx.local",
            password=hash_password("TestPass123!"),
            role="customer",
            is_verified=1,
            is_active=1,
        )

        for u in [cls.owner, cls.admin, cls.customer]:
            existing = cls.db.query(User).filter(User.email == u.email).first()
            if existing:
                cls.db.query(Notification).filter(Notification.user_id == existing.id).delete()
                cls.db.query(Order).filter(Order.user_id == existing.id).delete()
                cls.db.delete(existing)
        cls.db.commit()

        cls.db.add_all([cls.owner, cls.admin, cls.customer])
        cls.db.commit()
        cls.db.refresh(cls.owner)
        cls.db.refresh(cls.admin)
        cls.db.refresh(cls.customer)

        cls.owner_headers = {
            "Authorization": f"Bearer {create_access_token({'sub': str(cls.owner.id), 'role': 'owner', 'email': cls.owner.email, 'name': cls.owner.name})}"
        }
        cls.admin_headers = {
            "Authorization": f"Bearer {create_access_token({'sub': str(cls.admin.id), 'role': 'admin', 'email': cls.admin.email, 'name': cls.admin.name})}"
        }
        cls.cust_headers = {
            "Authorization": f"Bearer {create_access_token({'sub': str(cls.customer.id), 'role': 'customer', 'email': cls.customer.email, 'name': cls.customer.name})}"
        }

    @classmethod
    def tearDownClass(cls):
        cls.db.rollback()
        for u in [cls.owner, cls.admin, cls.customer]:
            existing = cls.db.query(User).filter(User.email == u.email).first()
            if existing:
                cls.db.query(Notification).filter(Notification.user_id == existing.id).delete()
                cls.db.query(Order).filter(Order.user_id == existing.id).delete()
                cls.db.delete(existing)
        for code, vals in cls.snapshot.items():
            row = cls.db.query(FabricStock).filter(FabricStock.code == code).first()
            if row:
                row.stock_qty = vals["stock_qty"]
                row.low_stock_threshold = vals["low_stock_threshold"]
                row.is_active = vals["is_active"]
        cls.db.commit()
        cls.db.close()

    def setUp(self):
        self.client.cookies.clear()
        self.db.rollback()
        # Reset canonical fabric defaults before each test
        defaults = {"drifit": 120, "microfiber": 95, "mesh": 45}
        for code, qty in defaults.items():
            row = self.db.query(FabricStock).filter(FabricStock.code == code).first()
            if row:
                row.stock_qty = qty
                row.low_stock_threshold = 15
                row.is_active = 1
        self.db.commit()

    def _order_payload(self, fabric_type="Dri-FIT", quantity=1, order_type="single", roster=None):
        return {
            "team_name": "TEST HAWKS",
            "player_number": "11",
            "base_color": "#0284C7",
            "accent_color": "#FACC15",
            "pattern": "stripes",
            "fabric_type": fabric_type,
            "order_type": order_type,
            "jersey_type": "sleeveless",
            "outfit_piece": "full",
            "finish": "matte",
            "has_shorts": True,
            "size": "M",
            "quantity": quantity,
            "roster": roster,
            "shipping_name": "Test Buyer",
            "shipping_phone": "+639121212121",
            "shipping_address": "123 Court St",
            "shipping_city": "Mandaluyong",
            "shipping_state": "Metro Manila",
            "shipping_zip": "1550",
            "shipping_country": "Philippines",
            "latitude": 14.5794,
            "longitude": 121.0359,
        }

    def test_01_public_fabrics_seed_and_status_badges(self):
        res = self.client.get("/pricing/fabrics")
        self.assertEqual(res.status_code, 200)
        fabrics = res.json()["fabrics"]
        codes = {f["code"]: f for f in fabrics}
        self.assertIn("drifit", codes)
        self.assertIn("microfiber", codes)
        self.assertIn("mesh", codes)
        self.assertEqual(codes["drifit"]["status"], "in_stock")
        self.assertEqual(codes["drifit"]["stock_qty"], 120)

        mesh_id = codes["mesh"]["id"]
        upd = self.client.put(
            f"/pricing/admin/fabrics/{mesh_id}",
            headers=self.owner_headers,
            json={"stock_qty": 10, "low_stock_threshold": 15},
        )
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(upd.json()["fabric"]["status"], "low_stock")

        upd2 = self.client.put(
            f"/pricing/admin/fabrics/{mesh_id}",
            headers=self.owner_headers,
            json={"stock_qty": 0},
        )
        self.assertEqual(upd2.status_code, 200)
        self.assertEqual(upd2.json()["fabric"]["status"], "out_of_stock")

    def test_02_owner_only_fabric_admin_endpoints_and_delta_validation(self):
        fabrics = self.client.get("/pricing/fabrics").json()["fabrics"]
        target_id = fabrics[0]["id"]

        res_cust = self.client.put(
            f"/pricing/admin/fabrics/{target_id}",
            headers=self.cust_headers,
            json={"stock_qty": 10},
        )
        self.assertEqual(res_cust.status_code, 403)

        res_admin = self.client.put(
            f"/pricing/admin/fabrics/{target_id}",
            headers=self.admin_headers,
            json={"stock_qty": 10},
        )
        self.assertEqual(res_admin.status_code, 403)

        res_neg = self.client.put(
            f"/pricing/admin/fabrics/{target_id}",
            headers=self.owner_headers,
            json={"stock_qty": -5},
        )
        self.assertEqual(res_neg.status_code, 400)

        res_delta = self.client.put(
            f"/pricing/admin/fabrics/{target_id}",
            headers=self.owner_headers,
            json={"delta": 10},
        )
        self.assertEqual(res_delta.status_code, 200)
        self.assertEqual(res_delta.json()["fabric"]["stock_qty"], 130)

        res_404 = self.client.put(
            "/pricing/admin/fabrics/999999",
            headers=self.owner_headers,
            json={"stock_qty": 5},
        )
        self.assertEqual(res_404.status_code, 404)

    def test_03_single_and_team_order_deduction_and_insufficient_block(self):
        # Single order qty 3 on Dri-FIT (120 -> 117)
        res1 = self.client.post(
            "/orders/",
            headers=self.cust_headers,
            json=self._order_payload(fabric_type="Dri-FIT", quantity=3),
        )
        self.assertEqual(res1.status_code, 200)
        o1 = res1.json()
        self.assertEqual(o1["fabric_type"], "Dri-FIT")

        self.db.rollback()
        self.db.expire_all()
        df = self.db.query(FabricStock).filter(FabricStock.code == "drifit").first()
        self.assertEqual(df.stock_qty, 117)

        # Team order with 5 roster entries on Microfiber Polyester (95 -> 90)
        roster = [
            {"player_name": f"P{i}", "player_number": f"0{i}", "size": "M", "notes": ""}
            for i in range(1, 6)
        ]
        res2 = self.client.post(
            "/orders/",
            headers=self.cust_headers,
            json=self._order_payload(fabric_type="Microfiber Polyester", quantity=1, order_type="team", roster=roster),
        )
        self.assertEqual(res2.status_code, 200)
        self.db.rollback()
        self.db.expire_all()
        mf = self.db.query(FabricStock).filter(FabricStock.code == "microfiber").first()
        self.assertEqual(mf.stock_qty, 90)

        # Exceed remaining stock on Polyester Mesh (45 available, ask for 46 -> 400)
        before_count = self.db.query(Order).filter(Order.user_id == self.customer.id).count()
        res_fail = self.client.post(
            "/orders/",
            headers=self.cust_headers,
            json=self._order_payload(fabric_type="Polyester Mesh", quantity=46),
        )
        self.assertEqual(res_fail.status_code, 400)
        self.assertIn("Insufficient Polyester Mesh stock", res_fail.json()["detail"])
        self.db.rollback()
        after_count = self.db.query(Order).filter(Order.user_id == self.customer.id).count()
        self.assertEqual(before_count, after_count)
        mesh = self.db.query(FabricStock).filter(FabricStock.code == "mesh").first()
        self.assertEqual(mesh.stock_qty, 45)

    def test_04_inactive_fabric_cannot_be_ordered(self):
        mesh = self.db.query(FabricStock).filter(FabricStock.code == "mesh").first()
        self.client.put(
            f"/pricing/admin/fabrics/{mesh.id}",
            headers=self.owner_headers,
            json={"is_active": 0},
        )
        res = self.client.post(
            "/orders/",
            headers=self.cust_headers,
            json=self._order_payload(fabric_type="Polyester Mesh", quantity=1),
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("out of stock", res.json()["detail"].lower())

    def test_05_cancel_reject_restore_and_idempotency(self):
        # Create order of 10 kits on Polyester Mesh (45 -> 35)
        res = self.client.post(
            "/orders/",
            headers=self.cust_headers,
            json=self._order_payload(fabric_type="Polyester Mesh", quantity=10),
        )
        self.assertEqual(res.status_code, 200)
        oid = res.json()["id"]

        self.db.rollback()
        self.db.expire_all()
        mesh = self.db.query(FabricStock).filter(FabricStock.code == "mesh").first()
        self.assertEqual(mesh.stock_qty, 35)

        # Customer cancels -> restored once (35 -> 45)
        res_cancel = self.client.post(
            f"/orders/{oid}/cancel",
            headers=self.cust_headers,
            json={"reason": "Changed design concept"},
        )
        self.assertEqual(res_cancel.status_code, 200)
        self.db.rollback()
        self.db.expire_all()
        mesh = self.db.query(FabricStock).filter(FabricStock.code == "mesh").first()
        order_row = self.db.query(Order).filter(Order.id == oid).first()
        self.assertEqual(mesh.stock_qty, 45)
        self.assertEqual(order_row.fabric_deducted, 0)

        # Permanent delete on already-cancelled order must NOT double-restore
        res_perm = self.client.delete(f"/orders/{oid}/permanent", headers=self.owner_headers)
        self.assertEqual(res_perm.status_code, 200)
        self.db.rollback()
        self.db.expire_all()
        mesh = self.db.query(FabricStock).filter(FabricStock.code == "mesh").first()
        self.assertEqual(mesh.stock_qty, 45)

        # Admin rejection restores stock, and restore re-deducts or blocks if exhausted
        res2 = self.client.post(
            "/orders/",
            headers=self.cust_headers,
            json=self._order_payload(fabric_type="Polyester Mesh", quantity=10),
        )
        self.assertEqual(res2.status_code, 200)
        oid2 = res2.json()["id"]

        res_rej = self.client.post(
            f"/orders/{oid2}/admin-cancel",
            headers=self.admin_headers,
            json={"reason": "Roster details incomplete"},
        )
        self.assertEqual(res_rej.status_code, 200)
        self.db.rollback()
        self.db.expire_all()
        mesh = self.db.query(FabricStock).filter(FabricStock.code == "mesh").first()
        self.assertEqual(mesh.stock_qty, 45)

        # Drain mesh down to 5 so restore (needs 10) fails with 400
        self.client.put(
            f"/pricing/admin/fabrics/{mesh.id}",
            headers=self.owner_headers,
            json={"stock_qty": 5},
        )
        res_restore_fail = self.client.post(f"/orders/{oid2}/restore", headers=self.owner_headers)
        self.assertEqual(res_restore_fail.status_code, 400)

        # Refill to 20 -> restore succeeds and re-deducts 10 -> 10
        self.client.put(
            f"/pricing/admin/fabrics/{mesh.id}",
            headers=self.owner_headers,
            json={"stock_qty": 20},
        )
        res_restore_ok = self.client.post(f"/orders/{oid2}/restore", headers=self.owner_headers)
        self.assertEqual(res_restore_ok.status_code, 200)
        self.db.rollback()
        self.db.expire_all()
        mesh = self.db.query(FabricStock).filter(FabricStock.code == "mesh").first()
        order2 = self.db.query(Order).filter(Order.id == oid2).first()
        self.assertEqual(mesh.stock_qty, 10)
        self.assertEqual(order2.fabric_deducted, 1)


if __name__ == "__main__":
    unittest.main()
