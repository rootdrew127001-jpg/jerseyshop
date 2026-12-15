import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.core.config import get_all_admin_accounts, is_admin_email
from app.core.database import SessionLocal
from app.models.models import User, Notification
from app.services.user_service import ensure_default_admin, hash_password


class TestOwnerTransferPolicy(unittest.TestCase):
    def test_gmail_sender_separated_and_previous_owner_demoted(self):
        accounts = get_all_admin_accounts()
        owner_email_env = (os.getenv("OWNER_EMAIL") or "").strip().lower()
        gmail_user_env = (os.getenv("GMAIL_USER") or "").strip().lower()

        self.assertTrue(len(accounts) >= 1)
        if owner_email_env:
            self.assertEqual([a["email"] for a in accounts], [owner_email_env])
            self.assertTrue(is_admin_email(owner_email_env))
            if gmail_user_env and gmail_user_env != owner_email_env:
                self.assertFalse(is_admin_email(gmail_user_env))

        db = SessionLocal()
        former_email = "former_owner_demote_test@modelyx.local"
        subadmin_email = "subadmin_keep_test@modelyx.local"
        try:
            for e in (former_email, subadmin_email):
                existing = db.query(User).filter(User.email == e).first()
                if existing:
                    db.query(Notification).filter(Notification.user_id == existing.id).delete(synchronize_session=False)
                    db.delete(existing)
            db.commit()

            former_user = User(
                name="Former Owner",
                email=former_email,
                password=hash_password("TestPass123!"),
                role="owner",
                is_verified=1,
                is_active=1
            )
            subadmin_user = User(
                name="Active SubAdmin",
                email=subadmin_email,
                password=hash_password("TestPass123!"),
                role="admin",
                is_verified=1,
                is_active=1
            )
            db.add_all([former_user, subadmin_user])
            db.commit()

            ensure_default_admin(db)
            db.refresh(former_user)
            db.refresh(subadmin_user)

            self.assertEqual(former_user.role, "customer")
            self.assertEqual(subadmin_user.role, "admin")

            if owner_email_env:
                current_owner = db.query(User).filter(User.email == owner_email_env).first()
                self.assertIsNotNone(current_owner)
                self.assertEqual(current_owner.role, "owner")
        finally:
            for e in (former_email, subadmin_email):
                u = db.query(User).filter(User.email == e).first()
                if u:
                    db.query(Notification).filter(Notification.user_id == u.id).delete(synchronize_session=False)
                    db.delete(u)
            db.commit()
            db.close()


if __name__ == "__main__":
    unittest.main()
