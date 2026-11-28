import json
from datetime import datetime, timezone, timedelta
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload
from app.models.models import Order, OrderItem
from app.schemas.schemas import OrderCreate
from app.services import notification_service, pricing_service

def _reserve_fabric_stock(db: Session, fabric_identifier: str, qty: int):
    """Lock and deduct stock_qty from the chosen fabric. Returns (fabric, error)."""
    needed = max(int(qty or 1), 1)
    fabric = pricing_service.resolve_fabric_row(db, fabric_identifier or "Dri-FIT", for_update=True)
    if not fabric:
        return None, f"Selected fabric '{fabric_identifier}' is not available."
    if not int(fabric.is_active if fabric.is_active is not None else 1):
        return None, f"{fabric.name} is currently out of stock."
    available = max(int(fabric.stock_qty or 0), 0)
    if available < needed:
        return None, f"Insufficient {fabric.name} stock: requested {needed}, only {available} available."
    fabric.stock_qty = available - needed
    return fabric, None


def _restore_order_fabric_stock(db: Session, order: Order):
    """Restore reserved fabric stock once when an unfulfilled order is cancelled or removed."""
    if not order or int(getattr(order, "fabric_deducted", 0) or 0) != 1:
        return
    qty = max(int(order.quantity or 0), 0)
    fabric = pricing_service.resolve_fabric_row(db, order.fabric_type or "Dri-FIT", for_update=True)
    if fabric and qty > 0:
        fabric.stock_qty = max(int(fabric.stock_qty or 0), 0) + qty
    order.fabric_deducted = 0


def place_order(db: Session, user_id: int, payload: OrderCreate):
    pricing = pricing_service.get_pricing_dict(db)
    
    roster_list = payload.roster or []
    is_team_order = payload.order_type == "team" or len(roster_list) > 1
    order_type = "team" if is_team_order else "single"
    
    qty = len(roster_list) if (is_team_order and len(roster_list) > 0) else max(int(payload.quantity or 1), 1)
    
    reserved_fabric, stock_error = _reserve_fabric_stock(db, payload.fabric_type or "Dri-FIT", qty)
    if stock_error:
        db.rollback()
        return None, stock_error

    piece = (getattr(payload, 'outfit_piece', None) or ('shorts' if payload.jersey_type == 'shorts' else ('full' if payload.has_shorts else 'jersey'))).lower()
    breakdown = pricing_service.calculate_order_pricing(
        jersey_type=payload.jersey_type or "sleeveless",
        finish=payload.finish or "matte",
        has_shorts=bool(payload.has_shorts),
        quantity=qty,
        pricing=pricing,
        outfit_piece=piece
    )
    breakdown["fabric_type"] = reserved_fabric.name
    
    roster_json = json.dumps([item.dict() for item in roster_list]) if roster_list else None
    breakdown_json = json.dumps(breakdown)
    
    first_player_name = roster_list[0].player_name if roster_list and roster_list[0].player_name else payload.team_name
    first_player_number = roster_list[0].player_number if roster_list and roster_list[0].player_number else payload.player_number

    order = Order(
        user_id=user_id,
        team_name=payload.team_name or first_player_name or "TEAM",
        player_number=first_player_number or "00",
        base_color=payload.base_color,
        accent_color=payload.accent_color,
        pattern=payload.pattern,
        fabric_type=reserved_fabric.name,
        fabric_deducted=1,
        order_type=order_type,
        quantity=qty,
        price=breakdown["total"],
        subtotal=breakdown["raw_subtotal"],
        discount_amount=breakdown["discount_amount"],
        roster_data=roster_json,
        pricing_breakdown=breakdown_json,
        shipping_fee=breakdown["shipping_fee"],
        shipping_name=payload.shipping_name,
        shipping_phone=payload.shipping_phone,
        shipping_address=payload.shipping_address,
        shipping_city=payload.shipping_city,
        shipping_state=payload.shipping_state,
        shipping_zip=payload.shipping_zip,
        shipping_country=payload.shipping_country,
        latitude=payload.latitude,
        longitude=payload.longitude,
        delivery_notes=payload.delivery_notes,
        notes=payload.notes,
        status="Pending Review"
    )
    db.add(order)
    db.flush()

    effective_unit_price = breakdown["effective_unit_price"]
    if roster_list:
        for item in roster_list:
            order_item = OrderItem(
                order_id=order.id,
                player_name=item.player_name or "",
                player_number=item.player_number or "",
                size=item.size or "M",
                item_price=effective_unit_price,
                notes=item.notes or ""
            )
            db.add(order_item)
    else:
        single_item = OrderItem(
            order_id=order.id,
            player_name=payload.team_name or "",
            player_number=payload.player_number or "",
            size=payload.size or "M",
            item_price=effective_unit_price,
            notes=""
        )
        db.add(single_item)
    db.commit()
    db.refresh(order)

    return order, None

def apply_auto_completion(db: Session):
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    cutoff = now - timedelta(days=5)
    expired_orders = db.query(Order).filter(
        Order.status == "Ready to Ship",
        Order.shipped_at.isnot(None),
        Order.shipped_at <= cutoff,
        or_(Order.is_deleted == 0, Order.is_deleted.is_(None))
    ).all()
    if not expired_orders:
        return 0
    from app.models.models import User
    admins = db.query(User).filter(User.role == 'owner').all()
    for order in expired_orders:
        order.status = "Completed"
        order.received_at = now
        order.auto_completed = 1
        if order.payment_status == "Pending COD":
            order.payment_status = "Paid"
        notification_service.create_notification(
            db, order.user_id,
            "Order Automatically Completed",
            f"Order #{order.id} ({order.team_name} #{order.player_number}) was automatically marked as Completed after the 5-day delivery grace period."
        )
        for admin in admins:
            notification_service.create_notification(
                db, admin.id,
                "Order Auto-Completed (5-Day Grace Period)",
                f"Order #{order.id} ({order.team_name} #{order.player_number}) was automatically marked as Completed after 5 days in Ready to Ship."
            )
    db.commit()
    return len(expired_orders)

def confirm_order_received(db: Session, order_id: int, user_id: int):
    order = db.query(Order).filter(
        Order.id == order_id,
        Order.user_id == user_id,
        or_(Order.is_deleted == 0, Order.is_deleted.is_(None))
    ).first()
    if not order:
        return None, "Order not found"
    if order.status == "Completed":
        return order, None
    if order.status != "Ready to Ship":
        return None, f"Cannot confirm receipt for order in '{order.status}' stage. Order must be 'Ready to Ship'."
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    order.status = "Completed"
    order.received_at = now
    order.auto_completed = 0
    if order.payment_status == "Pending COD":
        order.payment_status = "Paid"
    db.commit()
    db.refresh(order)
    notification_service.create_notification(
        db, user_id,
        "Order Completed",
        f"Thank you! You confirmed receipt of Order #{order.id} ({order.team_name} #{order.player_number})."
    )
    from app.models.models import User
    admins = db.query(User).filter(User.role == 'owner').all()
    for admin in admins:
        notification_service.create_notification(
            db, admin.id,
            "Order Confirmed by Customer",
            f"Customer confirmed receipt for Order #{order.id} ({order.team_name} #{order.player_number}). Order is now Completed."
        )
    return order, None

def get_my_orders(db: Session, user_id: int):
    apply_auto_completion(db)
    return (
        db.query(Order)
        .options(joinedload(Order.user))
        .filter(Order.user_id == user_id, or_(Order.is_deleted == 0, Order.is_deleted.is_(None)))
        .all()
    )

def get_all_orders(db: Session):
    apply_auto_completion(db)
    return db.query(Order).options(joinedload(Order.user)).all()

def get_order_by_id(db: Session, order_id: int):
    return db.query(Order).options(joinedload(Order.user)).filter(Order.id == order_id).first()

def update_status(db: Session, order_id: int, status: str):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        return None
    previous_status = order.status
    order.status = status
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    if status == "Ready to Ship" and (previous_status != "Ready to Ship" or not order.shipped_at):
        order.shipped_at = now
    elif status != "Ready to Ship" and status != "Completed":
        order.shipped_at = None
    db.commit()
    db.refresh(order)
    return order

def remove_order(db: Session, order_id: int, actor_name: str = "Admin", reason: str = None, actor_id: int = None):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        return None
    resolved_actor = actor_name
    actor_role = "Admin"
    if actor_id:
        from app.models.models import User
        actor_user = db.query(User).filter(User.id == actor_id).first()
        if actor_user:
            if actor_user.role == "owner":
                actor_role = "Owner"
            if actor_user.name:
                resolved_actor = f"{actor_user.name} ({actor_role})"
    elif "owner" in actor_name.lower():
        actor_role = "Owner"
    previous_status = order.status
    if previous_status != "Completed":
        _restore_order_fabric_stock(db, order)
    order.status = "Cancelled"
    order.is_deleted = 0
    order.cancelled_by_role = actor_role
    order.deleted_at = datetime.now(timezone.utc).replace(tzinfo=None)
    order.deleted_by = resolved_actor or actor_role
    if reason and reason.strip():
        order.cancelled_reason = f"{actor_role} Rejected: {reason.strip()}"
    elif not order.cancelled_reason:
        order.cancelled_reason = f"Removed / Rejected by {actor_role}"
    db.commit()
    db.refresh(order)
    return order

def _order_tracks_fabric_stock(order: Order) -> bool:
    """Return True if this order participated in transactional fabric stock tracking."""
    if not order or not order.pricing_breakdown:
        return False
    try:
        bd = json.loads(order.pricing_breakdown) if isinstance(order.pricing_breakdown, str) else order.pricing_breakdown
        return isinstance(bd, dict) and "fabric_type" in bd
    except Exception:
        return False

def restore_order(db: Session, order_id: int):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        return None, "Order not found"
    if order.status == "Cancelled" and int(getattr(order, "fabric_deducted", 0) or 0) == 0 and _order_tracks_fabric_stock(order):
        reserved_fabric, stock_error = _reserve_fabric_stock(
            db, order.fabric_type or "Dri-FIT", max(int(order.quantity or 1), 1)
        )
        if stock_error:
            db.rollback()
            return None, f"Cannot restore order: {stock_error}"
        order.fabric_type = reserved_fabric.name
        order.fabric_deducted = 1
    order.status = "Pending Review"
    order.is_deleted = 0
    order.cancelled_by_role = None
    order.deleted_at = None
    order.deleted_by = None
    if order.cancelled_reason and (
        order.cancelled_reason.startswith("Admin Rejected:")
        or order.cancelled_reason.startswith("Owner Rejected:")
        or order.cancelled_reason == "Removed / Rejected by Admin"
        or order.cancelled_reason == "Removed / Rejected by Owner"
    ):
        order.cancelled_reason = None
    db.commit()
    db.refresh(order)
    return order, None

def permanent_delete_order(db: Session, order_id: int):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        return None
    if order.status != "Completed":
        _restore_order_fabric_stock(db, order)
    db.delete(order)
    db.commit()
    return True

def cancel_order_by_customer(db: Session, order_id: int, user_id: int, reason: str = None):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        return None, "Order not found"
    if order.user_id != user_id:
        return None, "Not your order"
    if order.status == "Cancelled":
        return None, "Order already cancelled"
    if order.status != "Pending Review":
        return None, "Only pending orders can be cancelled"

    clean_reason = (reason or "").strip()
    if not clean_reason:
        return None, "Cancellation reason is required"
    if len(clean_reason) < 3:
        return None, "Cancellation reason must be at least 3 characters"
    if len(clean_reason) > 1000:
        return None, "Cancellation reason must be 1000 characters or fewer"

    _restore_order_fabric_stock(db, order)
    order.status = "Cancelled"
    order.is_deleted = 0
    order.deleted_at = datetime.now(timezone.utc).replace(tzinfo=None)
    order.cancelled_by_role = "Customer"
    order.cancelled_reason = clean_reason if clean_reason.startswith("Customer:") else f"Customer: {clean_reason}"
    db.commit()
    db.refresh(order)

    notification_service.create_notification(
        db, user_id,
        "Order Cancelled",
        f"Your order #{order.id} ({order.team_name} #{order.player_number}) has been cancelled."
    )

    from app.models.models import User
    admins = db.query(User).filter(User.role == 'owner').all()
    for admin in admins:
        notification_service.create_notification(
            db, admin.id,
            "Order Cancelled by Customer",
            f"Order #{order.id} ({order.team_name} #{order.player_number}) was cancelled by customer. Reason: {order.cancelled_reason}"
        )

    return order, None

def cancel_order_by_admin(db: Session, order_id: int, admin_id: int, reason: str = None):
    clean_reason = (reason or "").strip()
    if not clean_reason:
        return None, "Rejection reason is required"
    if len(clean_reason) < 3:
        return None, "Rejection reason must be at least 3 characters"
    if len(clean_reason) > 1000:
        return None, "Rejection reason must be 1000 characters or fewer"

    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        return None, "Order not found"
    if order.status == "Completed":
        return None, "Completed orders cannot be cancelled"
    if order.status == "Cancelled":
        return None, "Order already cancelled"
    if order.status != "Pending Review":
        return None, f"Only 'Pending Review' orders can be rejected. This order is already '{order.status}'."

    _restore_order_fabric_stock(db, order)
    order.status = "Cancelled"
    order.is_deleted = 0
    order.deleted_at = datetime.now(timezone.utc).replace(tzinfo=None)
    from app.models.models import User
    admin_user = db.query(User).filter(User.id == admin_id).first()
    actor_role = "Owner" if (admin_user and admin_user.role == "owner") else "Admin"
    actor_display = f"{admin_user.name} ({actor_role})" if (admin_user and admin_user.name) else actor_role
    order.cancelled_by_role = actor_role
    order.deleted_by = actor_display
    if clean_reason.startswith("Admin:") or clean_reason.startswith("Admin Rejected:") or clean_reason.startswith("Owner:") or clean_reason.startswith("Owner Rejected:") or clean_reason.startswith("Cancelled by"):
        order.cancelled_reason = clean_reason
    else:
        order.cancelled_reason = f"{actor_role} Rejected: {clean_reason}"
    db.commit()
    db.refresh(order)

    notification_service.create_notification(
        db, order.user_id,
        f"Order Rejected by {actor_role}",
        f"Your order #{order.id} ({order.team_name} #{order.player_number}) was rejected. Reason: {order.cancelled_reason}"
    )

    notification_service.create_notification(
        db, admin_id,
        "Order Rejected",
        f"You rejected order #{order.id} ({order.team_name} #{order.player_number}). Reason: {order.cancelled_reason}"
    )

    return order, None
