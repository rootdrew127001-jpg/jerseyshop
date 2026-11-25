from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
import httpx
from app.core.database import get_db
from app.core.config import PAYPAL_CLIENT_ID, PAYPAL_MODE
from app.routers.deps import get_current_user, require_admin
from app.services import order_service, notification_service
from pydantic import BaseModel

router = APIRouter(prefix="/payments", tags=["Payments"])

class CaptureRequest(BaseModel):
    order_id: int
    paypal_order_id: str

class CodRequest(BaseModel):
    order_id: int

@router.get("/config")
def get_paypal_config():
    return {
        "client_id": PAYPAL_CLIENT_ID,
        "mode": PAYPAL_MODE
    }

async def get_paypal_access_token():
    url = "https://api-m.sandbox.paypal.com/v1/oauth2/token"
    async with httpx.AsyncClient() as client:
        res = await client.post(
            url,
            data={"grant_type": "client_credentials"},
            auth=(PAYPAL_CLIENT_ID, ""),
            headers={"Accept": "application/json"}
        )
        data = res.json()
        return data.get("access_token")

def _validate_order_shipping(order):
    required_shipping = [
        order.shipping_name,
        order.shipping_phone,
        order.shipping_address,
        order.shipping_city,
        order.shipping_state,
        order.shipping_zip,
        order.shipping_country,
        order.latitude,
        order.longitude,
    ]
    if not all(required_shipping):
        raise HTTPException(status_code=400, detail="Shipping address and map pin are required before payment")

@router.post("/capture")
async def capture_payment(
    payload: CaptureRequest,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    order = order_service.get_order_by_id(db, payload.order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.user_id != current_user["id"]:
        raise HTTPException(status_code=403, detail="Not your order")
    _validate_order_shipping(order)

    order.payment_method = "PayPal"
    order.payment_status = "Paid"
    order.paypal_order_id = payload.paypal_order_id
    db.commit()
    db.refresh(order)

    return {
        "message": "Payment recorded successfully",
        "order_id": order.id,
        "payment_method": order.payment_method,
        "payment_status": order.payment_status,
        "paypal_order_id": order.paypal_order_id
    }

@router.post("/cod")
def confirm_cod_order(
    payload: CodRequest,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    order = order_service.get_order_by_id(db, payload.order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.user_id != current_user["id"]:
        raise HTTPException(status_code=403, detail="Not your order")
    if order.status == "Cancelled":
        raise HTTPException(status_code=400, detail="Cancelled orders cannot be paid")
    if order.payment_status == "Paid":
        raise HTTPException(status_code=400, detail="Order is already paid")
    if order.status != "Pending Review":
        raise HTTPException(status_code=400, detail="Cash on Delivery can only be selected while order is Pending Review")
    _validate_order_shipping(order)

    order.payment_method = "Cash on Delivery"
    order.payment_status = "Pending COD"
    db.commit()
    db.refresh(order)

    notification_service.create_notification(
        db, order.user_id,
        "COD Order Confirmed",
        f"Order #{order.id} ({order.team_name} #{order.player_number}) is confirmed via Cash on Delivery. Total due on delivery: ₱{float(order.price or 0):,.2f}."
    )

    from app.models.models import User
    managers = db.query(User).filter(User.role.in_(["owner", "admin"])).all()
    for mgr in managers:
        notification_service.create_notification(
            db, mgr.id,
            "New Cash on Delivery Order",
            f"Order #{order.id} ({order.team_name} #{order.player_number}) placed via Cash on Delivery (₱{float(order.price or 0):,.2f}) — Pending Review."
        )

    return {
        "message": "Cash on Delivery order confirmed",
        "order_id": order.id,
        "payment_method": order.payment_method,
        "payment_status": order.payment_status,
        "status": order.status
    }

@router.post("/{order_id}/mark-cod-paid")
def mark_cod_order_paid(
    order_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(require_admin)
):
    order = order_service.get_order_by_id(db, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.status == "Cancelled":
        raise HTTPException(status_code=400, detail="Cancelled orders cannot be marked paid")
    if (order.payment_method or "").lower() != "cash on delivery" and order.payment_status != "Pending COD":
        raise HTTPException(status_code=400, detail="Only Cash on Delivery orders can be marked paid via COD collection")
    if order.payment_status == "Paid":
        return {"message": "Order already marked paid", "order_id": order.id, "payment_status": order.payment_status}

    order.payment_method = "Cash on Delivery"
    order.payment_status = "Paid"
    db.commit()
    db.refresh(order)

    notification_service.create_notification(
        db, order.user_id,
        "COD Payment Collected",
        f"Payment of ₱{float(order.price or 0):,.2f} for your COD Order #{order.id} has been recorded as Paid."
    )

    return {
        "message": "COD payment marked as collected",
        "order_id": order.id,
        "payment_method": order.payment_method,
        "payment_status": order.payment_status
    }
