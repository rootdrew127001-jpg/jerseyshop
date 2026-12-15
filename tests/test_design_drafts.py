import unittest
from pathlib import Path
from fastapi.testclient import TestClient
from app.main import app
from app.core.database import SessionLocal, ensure_design_draft_table
from app.models.models import User, DesignDraft
from app.services.user_service import create_access_token, hash_password


BASE_DIR = Path(__file__).resolve().parent.parent
SMALL_PNG_B64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII="


class TestDesignDraftBox(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        ensure_design_draft_table()
        cls.client = TestClient(app)
        cls.db = SessionLocal()

        cls.user_a = User(
            name="Test Draft User A",
            email="test_draft_user_a@modelyx.local",
            password=hash_password("TestPass123!"),
            role="customer",
            is_verified=1,
            is_active=1,
        )
        cls.user_b = User(
            name="Test Draft User B",
            email="test_draft_user_b@modelyx.local",
            password=hash_password("TestPass123!"),
            role="customer",
            is_verified=1,
            is_active=1,
        )

        for u in (cls.user_a, cls.user_b):
            existing = cls.db.query(User).filter(User.email == u.email).first()
            if existing:
                cls.db.query(DesignDraft).filter(DesignDraft.user_id == existing.id).delete()
                cls.db.delete(existing)
        cls.db.commit()

        cls.db.add_all([cls.user_a, cls.user_b])
        cls.db.commit()
        cls.db.refresh(cls.user_a)
        cls.db.refresh(cls.user_b)

        cls.headers_a = {
            "Authorization": f"Bearer {create_access_token({'sub': str(cls.user_a.id), 'role': 'customer', 'email': cls.user_a.email, 'name': cls.user_a.name})}"
        }
        cls.headers_b = {
            "Authorization": f"Bearer {create_access_token({'sub': str(cls.user_b.id), 'role': 'customer', 'email': cls.user_b.email, 'name': cls.user_b.name})}"
        }

    @classmethod
    def tearDownClass(cls):
        cls.db.rollback()
        for u in (cls.user_a, cls.user_b):
            existing = cls.db.query(User).filter(User.email == u.email).first()
            if existing:
                cls.db.query(DesignDraft).filter(DesignDraft.user_id == existing.id).delete()
                cls.db.delete(existing)
        cls.db.commit()
        cls.db.close()

    def setUp(self):
        self.client.cookies.clear()
        self.db.rollback()
        self.db.query(DesignDraft).filter(
            DesignDraft.user_id.in_([self.user_a.id, self.user_b.id])
        ).delete(synchronize_session=False)
        self.db.commit()

    def _draft_payload(self, name="Finals Blue Kit", product_type="full", **extra):
        data = {
            "name": name,
            "product_type": product_type,
            "gender": "female",
            "jersey_type": "tshirt",
            "fabric_type": "Dri-FIT",
            "design_data": {
                "gender": "female",
                "jerseyType": "tshirt",
                "viewPiece": product_type,
                "fabricType": "Dri-FIT",
                "baseColor": "#0284C7",
                "accentColor": "#FACC15",
                "pattern": "tidal_wave",
                "frontText": "TITANS",
                "backName": "MAYA",
                "number": "07",
                "customLogoImage": "should-be-stripped",
            },
            "preview_image": SMALL_PNG_B64,
        }
        data.update(extra)
        return data

    def test_01_auth_required_for_draft_endpoints(self):
        self.assertEqual(self.client.get("/drafts/").status_code, 401)
        self.assertEqual(self.client.post("/drafts/", json=self._draft_payload()).status_code, 401)

    def test_02_create_list_update_rename_and_delete_draft(self):
        # Create draft
        create_res = self.client.post("/drafts/", headers=self.headers_a, json=self._draft_payload())
        self.assertEqual(create_res.status_code, 200)
        created = create_res.json()["draft"]
        did = created["id"]
        self.assertEqual(created["name"], "Finals Blue Kit")
        self.assertEqual(created["product_type"], "full")
        self.assertEqual(created["gender"], "female")
        self.assertEqual(created["jersey_type"], "tshirt")
        self.assertEqual(created["fabric_type"], "Dri-FIT")
        self.assertNotIn("customLogoImage", created["design_data"])
        self.assertEqual(created["preview_image"], SMALL_PNG_B64)

        # List shows only owned draft
        list_a = self.client.get("/drafts/", headers=self.headers_a)
        self.assertEqual(list_a.status_code, 200)
        self.assertEqual(len(list_a.json()["drafts"]), 1)

        list_b = self.client.get("/drafts/", headers=self.headers_b)
        self.assertEqual(list_b.status_code, 200)
        self.assertEqual(len(list_b.json()["drafts"]), 0)

        # Rename via PUT
        ren_res = self.client.put(
            f"/drafts/{did}",
            headers=self.headers_a,
            json={"name": "Shorts Only Draft", "product_type": "shorts"},
        )
        self.assertEqual(ren_res.status_code, 200)
        self.assertEqual(ren_res.json()["draft"]["name"], "Shorts Only Draft")
        self.assertEqual(ren_res.json()["draft"]["product_type"], "shorts")

        # Update via POST with draft_id
        upd_res = self.client.post(
            "/drafts/",
            headers=self.headers_a,
            json=self._draft_payload(name="Updated Kit", product_type="jersey", draft_id=did),
        )
        self.assertEqual(upd_res.status_code, 200)
        self.assertEqual(upd_res.json()["draft"]["id"], did)
        self.assertEqual(upd_res.json()["draft"]["name"], "Updated Kit")
        self.assertEqual(upd_res.json()["draft"]["product_type"], "jersey")

        # Delete
        del_res = self.client.delete(f"/drafts/{did}", headers=self.headers_a)
        self.assertEqual(del_res.status_code, 200)
        after_list = self.client.get("/drafts/", headers=self.headers_a)
        self.assertEqual(len(after_list.json()["drafts"]), 0)

    def test_03_cross_user_isolation_and_payload_validation(self):
        create_res = self.client.post("/drafts/", headers=self.headers_a, json=self._draft_payload())
        did = create_res.json()["draft"]["id"]

        # User B cannot update or delete User A's draft
        self.assertEqual(
            self.client.put(f"/drafts/{did}", headers=self.headers_b, json={"name": "Hijack"}).status_code,
            403,
        )
        self.assertEqual(
            self.client.post("/drafts/", headers=self.headers_b, json=self._draft_payload(draft_id=did)).status_code,
            403,
        )
        self.assertEqual(self.client.delete(f"/drafts/{did}", headers=self.headers_b).status_code, 403)

        # Reject blank name and unsafe preview URL
        self.assertEqual(
            self.client.post("/drafts/", headers=self.headers_a, json=self._draft_payload(name="   ")).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                "/drafts/",
                headers=self.headers_a,
                json=self._draft_payload(preview_image="javascript:alert(1)"),
            ).status_code,
            400,
        )

    def test_04_frontend_studio_and_dashboard_markers(self):
        ed_res = self.client.get("/editor")
        self.assertEqual(ed_res.status_code, 200)
        for token in (
            "saveDraftModal",
            "draftBoxModal",
            "openSaveDraftModal",
            "openDraftBoxModal",
            "btnSaveDraftAndLeave",
            "saveDraftAndGoToSettings",
            "btnQuickSaveDraft",
            "quickSaveDraft",
            "btnNewDesign",
            "startNewDesign",
            "duplicateSavedDraft",
            "saveOrderedDesignToDrafts",
            "modelyx_remix_design",
            "editor.js?v=20261128_race_fix",
        ):
            self.assertIn(token, ed_res.text)

        orders_res = self.client.get("/orders.html")
        self.assertEqual(orders_res.status_code, 200)
        self.assertIn("remixOrderInStudio", orders_res.text)
        self.assertIn("Remix in Studio", orders_res.text)

        dash_res = self.client.get("/dashboard.html")
        self.assertEqual(dash_res.status_code, 200)
        self.assertIn("openDrafts=1", dash_res.text)
        self.assertIn("dashDraftCount", dash_res.text)


if __name__ == "__main__":
    unittest.main()
