import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient
from app.main import app
from app.core.config import get_all_admin_accounts
from app.core.database import SessionLocal, ensure_order_shipping_columns
from app.models.models import User, Order, Notification
from app.services.user_service import hash_password

def run_role_verification():
    print("=" * 65)
    print("STARTING END-TO-END ROLE & ACCESS CONTROL VERIFICATION")
    print("=" * 65)

    ensure_order_shipping_columns()
    client = TestClient(app)
    db = SessionLocal()

    admin_acc = get_all_admin_accounts()[0]
    owner_email = admin_acc["email"]
    owner_password = admin_acc["passwords"][0]

    print(f"\n[TEST 1] STORE OWNER AUTHENTICATION & FULL PRIVILEGES ({owner_email})")
    owner_res = client.post("/auth/login", json={
        "email": owner_email,
        "password": owner_password
    })
    assert owner_res.status_code == 200, f"Owner login failed: {owner_res.text}"
    owner_data = owner_res.json()
    owner_token = owner_data["access_token"]
    owner_role = owner_data["role"]
    print(f"  ✓ Owner login succeeded (Email: {owner_email}, Role: '{owner_role}')")
    assert owner_role == "owner", f"Expected role 'owner', got '{owner_role}'"

    owner_headers = {"Authorization": f"Bearer {owner_token}"}

    # Verify Owner can access admin endpoints
    adm_me_res = client.get("/auth/admin/me", headers=owner_headers)
    assert adm_me_res.status_code == 200
    print("  ✓ Owner authenticated on /auth/admin/me (Status: 200)")

    # Verify Owner can view staff
    staff_res = client.get("/admin/staff", headers=owner_headers)
    assert staff_res.status_code == 200
    print("  ✓ Owner can view Staff & Sub-Admins list (Status: 200)")

    # -------------------------------------------------------------
    # 2. TEST OWNER CREATING A SUB-ADMIN (STAFF)
    # -------------------------------------------------------------
    print("\n[TEST 2] OWNER CREATING A SUB-ADMIN OPERATOR")
    # Clean previous test staff if exists
    existing_staff = db.query(User).filter(User.email == "staff_test_e2e@modelyx.com").first()
    if existing_staff:
        db.query(Notification).filter(Notification.user_id == existing_staff.id).delete(synchronize_session=False)
        db.delete(existing_staff)
        db.commit()

    create_staff_res = client.post("/admin/staff", headers=owner_headers, json={
        "name": "Sarah Staff",
        "email": "staff_test_e2e@modelyx.com",
        "phone": "+639171234567",
        "password": "SarahPassword2026!"
    })
    assert create_staff_res.status_code == 201, f"Failed to create sub-admin: {create_staff_res.text}"
    subadmin_id = create_staff_res.json()["id"]
    print(f"  ✓ Sub-Admin created: Sarah Staff (#{subadmin_id}) with strong password policy")

    # -------------------------------------------------------------
    # 3. TEST SUB-ADMIN LOGIN & SCOPED PRIVILEGES
    # -------------------------------------------------------------
    print("\n[TEST 3] SUB-ADMIN (STAFF) OPERATIONAL ACCESS & BARRIERS")
    staff_login_res = client.post("/auth/login", json={
        "email": "staff_test_e2e@modelyx.com",
        "password": "SarahPassword2026!"
    })
    assert staff_login_res.status_code == 200, f"Sub-Admin login failed: {staff_login_res.text}"
    staff_token = staff_login_res.json()["access_token"]
    staff_role = staff_login_res.json()["role"]
    staff_headers = {"Authorization": f"Bearer {staff_token}"}
    print(f"  ✓ Sub-Admin login succeeded (Role: '{staff_role}')")
    assert staff_role == "admin"

    # Sub-Admin can view orders
    orders_res = client.get("/orders/all", headers=staff_headers)
    assert orders_res.status_code == 200
    print("  ✓ Sub-Admin can access Orders Pipeline (/orders/all)")

    # BARRIER 1: Sub-Admin CANNOT manage staff
    blocked_staff = client.get("/admin/staff", headers=staff_headers)
    assert blocked_staff.status_code == 403, f"Expected 403, got {blocked_staff.status_code}"
    print(f"  ✓ Sub-Admin BLOCKED from /admin/staff (Status: 403 - {blocked_staff.json()['detail']})")

    # BARRIER 2: Sub-Admin CANNOT delete orders permanently
    dummy_order = Order(
        user_id=existing_staff.id if existing_staff else 1,
        team_name="Security Test FC",
        price=1500.0,
        status="Pending Review",
        payment_status="Paid"
    )
    db.add(dummy_order)
    db.commit()
    db.refresh(dummy_order)

    # Sub-Admin CAN reject a Pending Review order
    pending_order = Order(
        user_id=existing_staff.id if existing_staff else 1,
        team_name="Security Pending FC",
        price=1500.0,
        status="Pending Review",
        payment_status="Paid"
    )
    db.add(pending_order)
    db.commit()
    db.refresh(pending_order)

    cancel_res = client.post(f"/orders/{pending_order.id}/admin-cancel", headers=staff_headers, json={
        "reason": "Cancelled by operator due to low stock"
    })
    assert cancel_res.status_code == 200
    print(f"  ✓ Sub-Admin successfully rejected Pending Review Order #{pending_order.id}")

    # Sub-Admin CAN advance order status (once In Production, rejection is blocked)
    update_res = client.patch(f"/orders/{dummy_order.id}/status?status=In Production", headers=staff_headers)
    assert update_res.status_code == 200
    print(f"  ✓ Sub-Admin successfully advanced Order #{dummy_order.id} status to 'In Production'")

    locked_cancel = client.post(f"/orders/{dummy_order.id}/admin-cancel", headers=staff_headers, json={
        "reason": "Too late to reject after production started"
    })
    assert locked_cancel.status_code == 400
    print(f"  ✓ Order #{dummy_order.id} blocked from rejection after 'In Production' (Status: 400)")

    # Sub-Admin CANNOT permanently delete order
    del_res = client.delete(f"/orders/{dummy_order.id}", headers=staff_headers)
    assert del_res.status_code == 403
    print(f"  ✓ Sub-Admin BLOCKED from deleting order permanently (Status: 403 - {del_res.json()['detail']})")

    # -------------------------------------------------------------
    # 4. TEST SUB-ADMIN SUSPENSION & REACTIVATION
    # -------------------------------------------------------------
    print("\n[TEST 4] SUB-ADMIN SUSPENSION LIFECYCLE")
    # Owner suspends subadmin
    suspend_res = client.patch(f"/admin/staff/{subadmin_id}/status", headers=owner_headers, json={"is_active": 0})
    assert suspend_res.status_code == 200
    print("  ✓ Owner suspended Sub-Admin account")

    # Suspended subadmin login fails
    susp_login = client.post("/auth/login", json={
        "email": "staff_test_e2e@modelyx.com",
        "password": "SarahPassword2026!"
    })
    assert susp_login.status_code == 401
    print(f"  ✓ Suspended Sub-Admin login BLOCKED (Status: 401 - '{susp_login.json()['detail']}')")

    # Owner reactivates subadmin
    react_res = client.patch(f"/admin/staff/{subadmin_id}/status", headers=owner_headers, json={"is_active": 1})
    assert react_res.status_code == 200
    print("  ✓ Owner reactivated Sub-Admin account")

    # Reactivated subadmin login succeeds
    react_login = client.post("/auth/login", json={
        "email": "staff_test_e2e@modelyx.com",
        "password": "SarahPassword2026!"
    })
    assert react_login.status_code == 200
    print("  ✓ Reactivated Sub-Admin login succeeded")

    # -------------------------------------------------------------
    # 5. TEST CUSTOMER (USER) ACCOUNT
    # -------------------------------------------------------------
    print("\n[TEST 5] CUSTOMER (USER) AUTHENTICATION & BOUNDARIES")
    # Customer logs in
    cust_login_res = client.post("/auth/login", json={
        "email": "customer@modelyx.com",
        "password": "customer123"
    })
    assert cust_login_res.status_code == 200
    cust_data = cust_login_res.json()
    cust_token = cust_data["access_token"]
    cust_role = cust_data["role"]
    cust_headers = {"Authorization": f"Bearer {cust_token}"}
    print(f"  ✓ Customer login succeeded (Email: customer@modelyx.com, Role: '{cust_role}')")
    assert cust_role == "customer"

    # Customer can access personal profile
    prof_res = client.get("/auth/profile", headers=cust_headers)
    assert prof_res.status_code == 200
    print("  ✓ Customer can view personal profile (/auth/profile)")

    # Customer can access personal orders
    my_orders_res = client.get("/orders/my", headers=cust_headers)
    assert my_orders_res.status_code == 200
    print("  ✓ Customer can view personal orders (/orders/my)")

    # Customer is BLOCKED from admin area
    blocked_adm = client.get("/auth/admin/me", headers=cust_headers)
    assert blocked_adm.status_code == 403
    print("  ✓ Customer BLOCKED from Admin portal (/auth/admin/me - Status: 403)")

    # Customer is BLOCKED from all orders
    blocked_all_orders = client.get("/orders/all", headers=cust_headers)
    assert blocked_all_orders.status_code == 403
    print("  ✓ Customer BLOCKED from viewing all orders (/orders/all - Status: 403)")

    # Customer is BLOCKED from staff management
    blocked_staff_mgmt = client.get("/admin/staff", headers=cust_headers)
    assert blocked_staff_mgmt.status_code == 403
    print("  ✓ Customer BLOCKED from Staff Management (/admin/staff - Status: 403)")

    # Clean up dummy orders
    db.delete(pending_order)
    db.delete(dummy_order)
    # Clean up test staff
    db.query(Notification).filter(Notification.user_id == subadmin_id).delete(synchronize_session=False)
    staff_user = db.query(User).filter(User.id == subadmin_id).first()
    if staff_user:
        db.delete(staff_user)
    db.commit()
    db.close()

    print("\n" + "=" * 65)
    print("ALL 5 END-TO-END ROLE & PERMISSION TESTS PASSED PERFECTLY!")
    print("=" * 65)

if __name__ == "__main__":
    run_role_verification()

