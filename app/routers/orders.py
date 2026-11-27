from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from app.core.database import get_db
from app.schemas.schemas import CancelOrderRequest, OrderCreate, OrderResponse
from app.services import order_service
from app.routers.deps import get_current_user, require_admin, require_owner

router = APIRouter(prefix="/orders", tags=["Orders"])

@router.post("/", response_model=OrderResponse)
def create_order(
    payload: OrderCreate,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    order, error = order_service.place_order(db, current_user["id"], payload)
    if error:
        raise HTTPException(status_code=400, detail=error)
    return order

@router.get("/my", response_model=List[OrderResponse])
def my_orders(
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    return order_service.get_my_orders(db, current_user["id"])

@router.get("/all", response_model=List[OrderResponse])
def all_orders(
    db: Session = Depends(get_db),
    current_user = Depends(require_admin)
):
    return order_service.get_all_orders(db)

ALLOWED_ORDER_STATUSES = ("Pending Review", "In Production", "Ready to Ship")

@router.post("/{order_id}/confirm-received")
def confirm_received(
    order_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    order, error = order_service.confirm_order_received(db, order_id, current_user["id"])
    if error:
        raise HTTPException(status_code=400, detail=error)
    return {"message": "Order receipt confirmed successfully", "order_id": order_id, "status": "Completed"}

@router.patch("/{order_id}/status")
def update_status(
    order_id: int,
    status: str,
    db: Session = Depends(get_db),
    current_user = Depends(require_admin)
):
    if status == "Completed":
        raise HTTPException(
            status_code=400,
            detail="Orders cannot be marked Completed by admins. The customer must confirm receipt, or the 5-day grace period will automatically complete it."
        )
    if status not in ALLOWED_ORDER_STATUSES:
        raise HTTPException(status_code=400, detail="Invalid order status")
    order = order_service.update_status(db, order_id, status)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    return {"message": "Status updated", "order_id": order_id, "status": status}

@router.delete("/{order_id}")
def delete_order(
    order_id: int,
    reason: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user = Depends(require_owner)
):
    actor_name = current_user.get("name") or current_user.get("email") or "Store Owner"
    result = order_service.remove_order(db, order_id, actor_name=actor_name, reason=reason, actor_id=current_user.get("id"))
    if not result:
        raise HTTPException(status_code=404, detail="Order not found")
    return {"message": "Order cancelled", "order_id": order_id}

@router.post("/{order_id}/restore")
def restore_order(
    order_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(require_owner)
):
    order, error = order_service.restore_order(db, order_id)
    if error:
        status_code = 404 if error == "Order not found" else 400
        raise HTTPException(status_code=status_code, detail=error)
    return {"message": "Order restored", "order_id": order_id}

@router.delete("/{order_id}/permanent")
def permanent_delete_order(
    order_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(require_owner)
):
    result = order_service.permanent_delete_order(db, order_id)
    if not result:
        raise HTTPException(status_code=404, detail="Order not found")
    return {"message": "Order permanently deleted"}



@router.post("/{order_id}/cancel")
def cancel_order(
    order_id: int,
    payload: CancelOrderRequest,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    order, error = order_service.cancel_order_by_customer(
        db, order_id, current_user["id"], payload.reason
    )
    if error:
        status_code = 404 if error == "Order not found" else 400
        raise HTTPException(status_code=status_code, detail=error)
    return {
        "message": "Order cancelled",
        "order_id": order.id,
        "cancelled_reason": order.cancelled_reason,
    }

@router.post("/{order_id}/admin-cancel")
def admin_cancel_order(
    order_id: int,
    payload: CancelOrderRequest,
    db: Session = Depends(get_db),
    current_user = Depends(require_admin)
):
    if not payload.reason or not payload.reason.strip():
        raise HTTPException(status_code=400, detail="Rejection reason is required")
    order, error = order_service.cancel_order_by_admin(
        db, order_id, current_user["id"], payload.reason
    )
    if error:
        status_code = 404 if error == "Order not found" else 400
        raise HTTPException(status_code=status_code, detail=error)
    return {
        "message": "Order rejected by admin",
        "order_id": order.id,
        "cancelled_reason": order.cancelled_reason,
    }