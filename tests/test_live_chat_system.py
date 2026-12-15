import unittest
import os
import sys
from datetime import datetime

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient
from app.main import app
from app.core.database import SessionLocal, ensure_chat_tables
from app.core.config import get_all_admin_accounts
from app.models.models import User, ChatConversation, ChatMessage, ChatCannedResponse, Order
from app.services.user_service import hash_password, create_access_token
from app.services.chat_service import set_live_chat_enabled, is_live_chat_enabled

class TestLiveChatSystem(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        ensure_chat_tables()
        cls.db = SessionLocal()
        cls.client = TestClient(app)

        owner_account = get_all_admin_accounts()[0]
        cls.owner_email = owner_account["email"]
        cls.owner = cls.db.query(User).filter(User.email == cls.owner_email).first()
        if not cls.owner:
            cls.owner = User(
                name="Store Owner",
                email=cls.owner_email,
                password=hash_password("admin123"),
                role="owner",
                is_verified=1,
                is_active=1
            )
            cls.db.add(cls.owner)
            cls.db.commit()
            cls.db.refresh(cls.owner)

        cls.owner_token = create_access_token({
            "sub": str(cls.owner.id),
            "email": cls.owner.email,
            "role": "owner",
            "name": cls.owner.name
        })

        cls.subadmin_email = "subadmin_chat_test@modelyx.dev"
        cls.subadmin = cls.db.query(User).filter(User.email == cls.subadmin_email).first()
        if not cls.subadmin:
            cls.subadmin = User(
                name="Sub Admin Operator",
                email=cls.subadmin_email,
                password=hash_password("subadmin123"),
                role="admin",
                is_verified=1,
                is_active=1
            )
            cls.db.add(cls.subadmin)
            cls.db.commit()
            cls.db.refresh(cls.subadmin)

        cls.subadmin_token = create_access_token({
            "sub": str(cls.subadmin.id),
            "email": cls.subadmin.email,
            "role": "admin",
            "name": cls.subadmin.name
        })

        cls.customer_email = "chat_customer_test@modelyx.com"
        cls.customer = cls.db.query(User).filter(User.email == cls.customer_email).first()
        if not cls.customer:
            cls.customer = User(
                name="Live Chat Customer",
                email=cls.customer_email,
                password=hash_password("cust123456"),
                phone="09181234567",
                role="customer",
                is_verified=1,
                is_active=1
            )
            cls.db.add(cls.customer)
            cls.db.commit()
            cls.db.refresh(cls.customer)

        cls.customer_token = create_access_token({
            "sub": str(cls.customer.id),
            "email": cls.customer.email,
            "role": "customer",
            "name": cls.customer.name
        })

        set_live_chat_enabled(True)

    @classmethod
    def tearDownClass(cls):
        set_live_chat_enabled(True)
        if hasattr(cls, "customer") and cls.customer:
            cls.db.commit()
            conv = cls.db.query(ChatConversation).filter(ChatConversation.customer_id == cls.customer.id).first()
            if conv:
                cls.db.query(ChatMessage).filter(ChatMessage.conversation_id == conv.id).delete()
                cls.db.delete(conv)
                cls.db.commit()
            cls.db.query(Order).filter(Order.user_id == cls.customer.id).delete()
            cls.db.delete(cls.customer)
            cls.db.commit()
        if hasattr(cls, "subadmin") and cls.subadmin:
            cls.db.delete(cls.subadmin)
            cls.db.commit()
        cls.db.close()

    def test_01_chat_status_endpoint(self):
        res = self.client.get("/chat/status")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("enabled", data)
        self.assertTrue(data["enabled"])

    def test_02_owner_master_toggle_and_rbac(self):
        res_subadmin = self.client.post(
            "/chat/admin/settings/toggle",
            json={"enabled": False},
            headers={"Authorization": f"Bearer {self.subadmin_token}"}
        )
        self.assertEqual(res_subadmin.status_code, 403)

        res_customer = self.client.post(
            "/chat/admin/settings/toggle",
            json={"enabled": False},
            headers={"Authorization": f"Bearer {self.customer_token}"}
        )
        self.assertEqual(res_customer.status_code, 403)

        res_owner = self.client.post(
            "/chat/admin/settings/toggle",
            json={"enabled": False},
            headers={"Authorization": f"Bearer {self.owner_token}"}
        )
        self.assertEqual(res_owner.status_code, 200)
        self.assertFalse(res_owner.json()["enabled"])
        self.assertFalse(is_live_chat_enabled())

        status_check = self.client.get("/chat/status")
        self.assertFalse(status_check.json()["enabled"])

        res_reenable = self.client.post(
            "/chat/admin/settings/toggle",
            json={"enabled": True},
            headers={"Authorization": f"Bearer {self.owner_token}"}
        )
        self.assertEqual(res_reenable.status_code, 200)
        self.assertTrue(res_reenable.json()["enabled"])
        self.assertTrue(is_live_chat_enabled())

    def test_03_customer_chat_flow_and_persistence(self):
        send_res = self.client.post(
            "/chat/send",
            json={"message": "Hello, I need help with custom font placement on the back."},
            headers={"Authorization": f"Bearer {self.customer_token}"}
        )
        self.assertEqual(send_res.status_code, 200)
        msg_data = send_res.json()
        self.assertEqual(msg_data["sender_role"], "customer")
        self.assertIn("font placement", msg_data["message"])

        hist_res = self.client.get(
            "/chat/history?limit=10",
            headers={"Authorization": f"Bearer {self.customer_token}"}
        )
        self.assertEqual(hist_res.status_code, 200)
        hist_data = hist_res.json()
        self.assertTrue(len(hist_data["messages"]) >= 1)
        self.assertEqual(hist_data["messages"][-1]["message"], "Hello, I need help with custom font placement on the back.")

        self.db.commit()
        conv = self.db.query(ChatConversation).filter(ChatConversation.customer_id == self.customer.id).first()
        self.assertIsNotNone(conv)
        self.assertGreaterEqual(conv.admin_unread, 1)

    def test_04_cursor_based_pagination(self):
        self.db.commit()
        conv = self.db.query(ChatConversation).filter(ChatConversation.customer_id == self.customer.id).first()
        self.assertIsNotNone(conv)

        self.db.query(ChatMessage).filter(ChatMessage.conversation_id == conv.id).delete()
        self.db.commit()

        created_ids = []
        for i in range(1, 11):
            msg = ChatMessage(
                conversation_id=conv.id,
                sender_id=self.customer.id,
                sender_role="customer",
                sender_name=self.customer.name,
                message=f"Sequence message test #{i}",
                is_read=0,
                created_at=datetime.utcnow()
            )
            self.db.add(msg)
            self.db.commit()
            self.db.refresh(msg)
            created_ids.append(msg.id)

        page1_res = self.client.get(
            "/chat/history?limit=4",
            headers={"Authorization": f"Bearer {self.customer_token}"}
        )
        self.assertEqual(page1_res.status_code, 200)
        page1 = page1_res.json()
        self.assertEqual(len(page1["messages"]), 4)
        self.assertTrue(page1["has_more"])
        self.assertIsNotNone(page1["next_cursor"])
        page1_texts = [m["message"] for m in page1["messages"]]
        self.assertEqual(page1_texts, [
            "Sequence message test #7",
            "Sequence message test #8",
            "Sequence message test #9",
            "Sequence message test #10"
        ])

        cursor1 = page1["next_cursor"]
        page2_res = self.client.get(
            f"/chat/history?limit=4&before_id={cursor1}",
            headers={"Authorization": f"Bearer {self.customer_token}"}
        )
        self.assertEqual(page2_res.status_code, 200)
        page2 = page2_res.json()
        self.assertEqual(len(page2["messages"]), 4)
        self.assertTrue(page2["has_more"])
        self.assertIsNotNone(page2["next_cursor"])
        page2_texts = [m["message"] for m in page2["messages"]]
        self.assertEqual(page2_texts, [
            "Sequence message test #3",
            "Sequence message test #4",
            "Sequence message test #5",
            "Sequence message test #6"
        ])

        cursor2 = page2["next_cursor"]
        page3_res = self.client.get(
            f"/chat/history?limit=4&before_id={cursor2}",
            headers={"Authorization": f"Bearer {self.customer_token}"}
        )
        self.assertEqual(page3_res.status_code, 200)
        page3 = page3_res.json()
        self.assertEqual(len(page3["messages"]), 2)
        self.assertFalse(page3["has_more"])
        self.assertIsNone(page3["next_cursor"])
        page3_texts = [m["message"] for m in page3["messages"]]
        self.assertEqual(page3_texts, [
            "Sequence message test #1",
            "Sequence message test #2"
        ])

        all_collected = page3_texts + page2_texts + page1_texts
        expected = [f"Sequence message test #{i}" for i in range(1, 11)]
        self.assertEqual(all_collected, expected)

    def test_05_admin_conversations_and_read_receipt(self):
        self.db.commit()
        conv = self.db.query(ChatConversation).filter(ChatConversation.customer_id == self.customer.id).first()
        self.assertIsNotNone(conv)

        test_order = Order(
            user_id=self.customer.id,
            team_name="Chat Eagles",
            status="IN_PRODUCTION",
            price=3500.0,
            quantity=10,
            payment_status="paid",
            is_deleted=0
        )
        self.db.add(test_order)
        self.db.commit()
        self.db.refresh(test_order)

        list_res = self.client.get(
            "/chat/admin/conversations",
            headers={"Authorization": f"Bearer {self.subadmin_token}"}
        )
        self.assertEqual(list_res.status_code, 200)
        data = list_res.json()
        self.assertIn("conversations", data)
        matching = next((c for c in data["conversations"] if c["customer_id"] == self.customer.id), None)
        self.assertIsNotNone(matching)
        self.assertIsNotNone(matching["active_order"])
        self.assertEqual(matching["active_order"]["id"], test_order.id)
        self.assertEqual(matching["active_order"]["status"], "IN_PRODUCTION")

        read_res = self.client.post(
            f"/chat/admin/conversations/{conv.id}/read",
            headers={"Authorization": f"Bearer {self.subadmin_token}"}
        )
        self.assertEqual(read_res.status_code, 200)

        self.db.commit()
        self.db.refresh(conv)
        self.assertEqual(conv.admin_unread, 0)

        self.db.delete(test_order)
        self.db.commit()

    def test_06_canned_responses(self):
        res = self.client.get(
            "/chat/admin/canned",
            headers={"Authorization": f"Bearer {self.subadmin_token}"}
        )
        self.assertEqual(res.status_code, 200)
        items = res.json()
        shortcuts = [item["shortcut"] for item in items]
        self.assertIn("turnaround", shortcuts)
        self.assertIn("sizing", shortcuts)
        self.assertIn("approved", shortcuts)

    def test_07_offline_chat_guards(self):
        set_live_chat_enabled(False)

        cust_res = self.client.post(
            "/chat/send",
            json={"message": "Trying to send while live chat is offline"},
            headers={"Authorization": f"Bearer {self.customer_token}"}
        )
        self.assertEqual(cust_res.status_code, 503)

        self.db.commit()
        conv = self.db.query(ChatConversation).filter(ChatConversation.customer_id == self.customer.id).first()
        self.assertIsNotNone(conv)

        admin_res = self.client.post(
            "/chat/send",
            json={"conversation_id": conv.id, "message": "Admin proactive notice"},
            headers={"Authorization": f"Bearer {self.owner_token}"}
        )
        self.assertEqual(admin_res.status_code, 200)

        set_live_chat_enabled(True)

    def test_08_delta_sync_endpoint(self):
        self.db.commit()
        conv = self.db.query(ChatConversation).filter(ChatConversation.customer_id == self.customer.id).first()
        self.assertIsNotNone(conv)

        latest_msg = self.db.query(ChatMessage).filter(ChatMessage.conversation_id == conv.id).order_by(ChatMessage.id.desc()).first()
        latest_id = latest_msg.id if latest_msg else 0

        res_empty = self.client.get(
            f"/chat/delta?conversation_id={conv.id}&after_id={latest_id}",
            headers={"Authorization": f"Bearer {self.customer_token}"}
        )
        self.assertEqual(res_empty.status_code, 200)
        self.assertEqual(len(res_empty.json()["messages"]), 0)

        send_res = self.client.post(
            "/chat/send",
            json={"message": "Delta sync live test message"},
            headers={"Authorization": f"Bearer {self.customer_token}"}
        )
        self.assertEqual(send_res.status_code, 200)
        sent_id = send_res.json()["id"]

        res_delta = self.client.get(
            f"/chat/delta?conversation_id={conv.id}&after_id={latest_id}",
            headers={"Authorization": f"Bearer {self.subadmin_token}"}
        )
        self.assertEqual(res_delta.status_code, 200)
        delta_msgs = res_delta.json()["messages"]
        self.assertEqual(len(delta_msgs), 1)
        self.assertEqual(delta_msgs[0]["id"], sent_id)
        self.assertEqual(delta_msgs[0]["message"], "Delta sync live test message")

    def test_09_unread_customers_count(self):
        send_res = self.client.post(
            "/chat/send",
            json={"message": "Unread customer count check"},
            headers={"Authorization": f"Bearer {self.customer_token}"}
        )
        self.assertEqual(send_res.status_code, 200)

        res_convs = self.client.get(
            "/chat/admin/conversations",
            headers={"Authorization": f"Bearer {self.subadmin_token}"}
        )
        self.assertEqual(res_convs.status_code, 200)
        data = res_convs.json()
        self.assertIn("unread_customers", data)
        self.assertGreaterEqual(data["unread_customers"], 1)
        self.assertGreaterEqual(data["unread_total"], 1)

        conv = self.db.query(ChatConversation).filter(ChatConversation.customer_id == self.customer.id).first()
        self.assertIsNotNone(conv)

        read_res = self.client.post(
            f"/chat/admin/conversations/{conv.id}/read",
            headers={"Authorization": f"Bearer {self.subadmin_token}"}
        )
        self.assertEqual(read_res.status_code, 200)
        read_data = read_res.json()
        self.assertIn("unread_customers", read_data)
        self.assertEqual(read_data["unread_total"], 0)
        self.assertEqual(read_data["unread_customers"], 0)

    def test_10_order_referencing_and_tagging(self):
        test_order = Order(
            user_id=self.customer.id,
            team_name="Raptors",
            player_number="52",
            order_type="single",
            quantity=1,
            price=6100.0,
            status="Cancelled"
        )
        self.db.add(test_order)
        self.db.commit()
        self.db.refresh(test_order)

        ref_res = self.client.post(
            "/chat/customer/reference-order",
            json={"order_id": test_order.id},
            headers={"Authorization": f"Bearer {self.customer_token}"}
        )
        self.assertEqual(ref_res.status_code, 200)
        ref_data = ref_res.json()
        self.assertEqual(ref_data["order_id"], test_order.id)
        self.assertIsNotNone(ref_data["order"])
        self.assertEqual(ref_data["order"]["status"], "Cancelled")
        self.assertEqual(ref_data["order"]["total"], 6100.0)

        hist_res = self.client.get(
            "/chat/history",
            headers={"Authorization": f"Bearer {self.customer_token}"}
        )
        self.assertEqual(hist_res.status_code, 200)
        hist_data = hist_res.json()
        self.assertEqual(hist_data["referenced_order_id"], test_order.id)

        convs_res = self.client.get(
            "/chat/admin/conversations",
            headers={"Authorization": f"Bearer {self.subadmin_token}"}
        )
        self.assertEqual(convs_res.status_code, 200)
        admin_data = convs_res.json()
        matching = next((c for c in admin_data["conversations"] if c["customer_id"] == self.customer.id), None)
        self.assertIsNotNone(matching)
        self.assertEqual(matching["referenced_order_id"], test_order.id)
        self.assertIsNotNone(matching["active_order"])
        self.assertEqual(matching["active_order"]["id"], test_order.id)
        self.assertEqual(matching["active_order"]["status"], "Cancelled")
        self.assertEqual(matching["active_order"]["total"], 6100.0)

        send_msg_res = self.client.post(
            "/chat/send",
            json={
                "message": "Can I appeal the cancellation of my order?",
                "order_id": test_order.id
            },
            headers={"Authorization": f"Bearer {self.customer_token}"}
        )
        self.assertEqual(send_msg_res.status_code, 200)
        msg_data = send_msg_res.json()
        self.assertEqual(msg_data["order_id"], test_order.id)
        self.assertIsNotNone(msg_data["order"])
        self.assertEqual(msg_data["order"]["status"], "Cancelled")

    def test_11_customer_avatar_upload_and_chat_display(self):
        conv_res = self.client.get(
            "/chat/admin/conversations",
            headers={"Authorization": f"Bearer {self.subadmin_token}"}
        )
        self.assertEqual(conv_res.status_code, 200)
        convs = conv_res.json().get("conversations", [])
        customer_conv = next((c for c in convs if c["customer_id"] == self.customer.id), None)
        if customer_conv:
            self.assertIn("customer_avatar", customer_conv)

        test_avatar_data = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
        update_res = self.client.put(
            "/auth/profile",
            json={"avatar": test_avatar_data},
            headers={"Authorization": f"Bearer {self.customer_token}"}
        )
        self.assertEqual(update_res.status_code, 200)
        self.assertEqual(update_res.json().get("user", {}).get("avatar"), test_avatar_data)

        prof_res = self.client.get(
            "/auth/profile",
            headers={"Authorization": f"Bearer {self.customer_token}"}
        )
        self.assertEqual(prof_res.status_code, 200)
        self.assertEqual(prof_res.json().get("avatar"), test_avatar_data)

        conv_res_after = self.client.get(
            "/chat/admin/conversations",
            headers={"Authorization": f"Bearer {self.subadmin_token}"}
        )
        self.assertEqual(conv_res_after.status_code, 200)
        customer_conv_after = next((c for c in conv_res_after.json().get("conversations", []) if c["customer_id"] == self.customer.id), None)
        self.assertIsNotNone(customer_conv_after)
        self.assertEqual(customer_conv_after.get("customer_avatar"), test_avatar_data)

        send_res = self.client.post(
            "/chat/send",
            json={"message": "Testing avatar with message"},
            headers={"Authorization": f"Bearer {self.customer_token}"}
        )
        self.assertEqual(send_res.status_code, 200)
        self.assertEqual(send_res.json().get("sender_avatar"), test_avatar_data)

if __name__ == "__main__":
    unittest.main()
