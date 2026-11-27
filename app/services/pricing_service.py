import json
from sqlalchemy.orm import Session
from app.models.models import PricingSetting, FabricStock

DEFAULT_FABRICS = [
    {
        "code": "drifit",
        "name": "Dri-FIT",
        "description": "High-performance moisture-wicking athletic knit",
        "stock_qty": 120,
        "low_stock_threshold": 15,
        "is_active": 1,
    },
    {
        "code": "microfiber",
        "name": "Microfiber Polyester",
        "description": "Lightweight ultra-soft smooth pro jersey weave",
        "stock_qty": 95,
        "low_stock_threshold": 15,
        "is_active": 1,
    },
    {
        "code": "mesh",
        "name": "Polyester Mesh",
        "description": "Breathable open-cell aerated pro mesh",
        "stock_qty": 45,
        "low_stock_threshold": 15,
        "is_active": 1,
    },
]

FABRIC_ALIASES = {
    "drifit": "drifit",
    "drifitfabric": "drifit",
    "microfiber": "microfiber",
    "microfiberpolyester": "microfiber",
    "mesh": "mesh",
    "polyestermesh": "mesh",
}

DEFAULT_PRICING = {
    "sleeveless_base": 850.0,
    "tshirt_base": 950.0,
    "shorts_addon": 350.0,
    "shorts_only_base": 500.0,
    "finish_matte": 0.0,
    "finish_satin": 0.0,
    "finish_metallic": 0.0,
    "finish_carbon": 0.0,
    "tier_1_min": 5,
    "tier_1_discount": 8.0,
    "tier_2_min": 12,
    "tier_2_discount": 15.0,
    "tier_3_min": 20,
    "tier_3_discount": 20.0,
    "shipping_flat": 120.0,
    "free_shipping_min_qty": 10
}

PRICING_CATEGORIES = {
    "sleeveless_base": "base",
    "tshirt_base": "base",
    "shorts_addon": "addon",
    "shorts_only_base": "base",
    "finish_matte": "finish",
    "finish_satin": "finish",
    "finish_metallic": "finish",
    "finish_carbon": "finish",
    "tier_1_min": "tiers",
    "tier_1_discount": "tiers",
    "tier_2_min": "tiers",
    "tier_2_discount": "tiers",
    "tier_3_min": "tiers",
    "tier_3_discount": "tiers",
    "shipping_flat": "shipping",
    "free_shipping_min_qty": "shipping"
}

PRICING_DESCRIPTIONS = {
    "sleeveless_base": "Base price for Basketball / Sleeveless tank jersey",
    "tshirt_base": "Base price for T-Shirt jersey with sleeves",
    "shorts_addon": "Additional fee for matching or custom shorts kit",
    "shorts_only_base": "Base price for Shorts Only standalone apparel",
    "finish_matte": "Matte standard finish premium",
    "finish_satin": "Satin finish premium",
    "finish_metallic": "Metallic finish premium",
    "finish_carbon": "Carbon fiber finish premium",
    "tier_1_min": "Tier 1 minimum quantity (e.g. 5 jerseys)",
    "tier_1_discount": "Tier 1 discount percentage (e.g. 8%)",
    "tier_2_min": "Tier 2 minimum quantity (e.g. 12 jerseys)",
    "tier_2_discount": "Tier 2 discount percentage (e.g. 15%)",
    "tier_3_min": "Tier 3 minimum quantity (e.g. 20 jerseys)",
    "tier_3_discount": "Tier 3 discount percentage (e.g. 20%)",
    "shipping_flat": "Standard flat shipping fee",
    "free_shipping_min_qty": "Minimum jersey count to unlock free shipping"
}

def ensure_default_pricing(db: Session):
    try:
        existing_count = db.query(PricingSetting).count()
        if existing_count < len(DEFAULT_PRICING):
            for k, default_val in DEFAULT_PRICING.items():
                found = db.query(PricingSetting).filter(PricingSetting.key_name == k).first()
                if not found:
                    setting = PricingSetting(
                        key_name=k,
                        category=PRICING_CATEGORIES.get(k, "general"),
                        value=str(default_val),
                        description=PRICING_DESCRIPTIONS.get(k, "")
                    )
                    db.add(setting)
            db.commit()
    except Exception:
        db.rollback()

def get_pricing_dict(db: Session) -> dict:
    ensure_default_pricing(db)
    result = dict(DEFAULT_PRICING)
    try:
        rows = db.query(PricingSetting).all()
        for r in rows:
            raw = r.value.strip()
            if "." in raw:
                try:
                    result[r.key_name] = float(raw)
                except ValueError:
                    result[r.key_name] = raw
            else:
                try:
                    result[r.key_name] = int(raw)
                except ValueError:
                    result[r.key_name] = raw
    except Exception:
        pass
    return result

def update_pricing_dict(db: Session, updates: dict) -> dict:
    ensure_default_pricing(db)
    for k, val in updates.items():
        if k in DEFAULT_PRICING:
            if "discount" in k:
                clean_val = max(0.0, min(99.0, float(val or 0.0)))
            elif "min" in k or "qty" in k:
                clean_val = max(1, int(float(val or 1)))
            else:
                clean_val = max(0.0, float(val or 0.0))

            row = db.query(PricingSetting).filter(PricingSetting.key_name == k).first()
            if not row:
                row = PricingSetting(
                    key_name=k,
                    category=PRICING_CATEGORIES.get(k, "general"),
                    value=str(clean_val),
                    description=PRICING_DESCRIPTIONS.get(k, "")
                )
                db.add(row)
            else:
                row.value = str(clean_val)
    db.commit()
    return get_pricing_dict(db)

def normalize_discount_rate(val: float) -> float:
    v = float(val or 0.0)
    if v < 0.0:
        return 0.0
    if v > 1.0:
        return max(0.0, min(0.99, v / 100.0))
    return max(0.0, min(0.99, v))

def calculate_order_pricing(
    jersey_type: str,
    finish: str,
    has_shorts: bool,
    quantity: int,
    pricing: dict,
    outfit_piece: str = "full"
) -> dict:
    qty = max(int(quantity or 1), 1)
    j_type = (jersey_type or "sleeveless").lower().strip()
    fin = (finish or "matte").lower().strip()
    piece = (outfit_piece or "full").lower().strip()

    if piece == "shorts":
        base_unit = 0.0
        shorts_unit = max(0.0, float(pricing.get("shorts_only_base", 500.0)))
        resolved_type = "shorts"
        resolved_has_shorts = True
    elif piece == "jersey":
        if "tshirt" in j_type or ("sleeve" in j_type and "tank" not in j_type and "sleeveless" not in j_type):
            base_unit = max(0.0, float(pricing.get("tshirt_base", 950.0)))
            resolved_type = "tshirt"
        else:
            base_unit = max(0.0, float(pricing.get("sleeveless_base", 850.0)))
            resolved_type = "sleeveless"
        shorts_unit = 0.0
        resolved_has_shorts = False
    else:
        # "full" or default
        if "tshirt" in j_type or ("sleeve" in j_type and "tank" not in j_type and "sleeveless" not in j_type):
            base_unit = max(0.0, float(pricing.get("tshirt_base", 950.0)))
            resolved_type = "tshirt"
        else:
            base_unit = max(0.0, float(pricing.get("sleeveless_base", 850.0)))
            resolved_type = "sleeveless"
        shorts_unit = max(0.0, float(pricing.get("shorts_addon", 350.0))) if has_shorts else 0.0
        resolved_has_shorts = has_shorts
        piece = "full" if has_shorts else "jersey"

    finish_unit = 0.0
    raw_unit_price = max(0.0, base_unit + shorts_unit)
    raw_subtotal = max(0.0, round(raw_unit_price * qty, 2))

    tier_3_min = max(1, int(pricing.get("tier_3_min", 20)))
    tier_3_rate = normalize_discount_rate(pricing.get("tier_3_discount", 20.0))
    tier_2_min = max(1, int(pricing.get("tier_2_min", 12)))
    tier_2_rate = normalize_discount_rate(pricing.get("tier_2_discount", 15.0))
    tier_1_min = max(1, int(pricing.get("tier_1_min", 5)))
    tier_1_rate = normalize_discount_rate(pricing.get("tier_1_discount", 8.0))

    active_tier = 0
    discount_rate = 0.0
    if qty >= tier_3_min:
        active_tier = 3
        discount_rate = tier_3_rate
    elif qty >= tier_2_min:
        active_tier = 2
        discount_rate = tier_2_rate
    elif qty >= tier_1_min:
        active_tier = 1
        discount_rate = tier_1_rate

    discount_amount = max(0.0, min(raw_subtotal, round(raw_subtotal * discount_rate, 2)))
    discounted_subtotal = max(0.0, round(raw_subtotal - discount_amount, 2))
    effective_unit_price = max(0.0, round(discounted_subtotal / qty, 2)) if qty > 0 else 0.0

    free_shipping_min = max(1, int(pricing.get("free_shipping_min_qty", 10)))
    flat_shipping = max(0.0, float(pricing.get("shipping_flat", 120.0)))
    is_free_shipping = qty >= free_shipping_min
    shipping_fee = 0.0 if is_free_shipping else flat_shipping

    total_price = max(0.0, round(discounted_subtotal + shipping_fee, 2))

    return {
        "jersey_type": resolved_type,
        "outfit_piece": piece,
        "base_unit_price": base_unit,
        "finish": fin,
        "finish_unit_price": finish_unit,
        "has_shorts": resolved_has_shorts,
        "shorts_unit_price": shorts_unit,
        "raw_unit_price": raw_unit_price,
        "raw_subtotal": raw_subtotal,
        "quantity": qty,
        "active_tier": active_tier,
        "discount_percent": round(discount_rate * 100.0, 1),
        "discount_rate": discount_rate,
        "discount_amount": discount_amount,
        "discounted_subtotal": discounted_subtotal,
        "effective_unit_price": effective_unit_price,
        "shipping_fee": shipping_fee,
        "is_free_shipping": is_free_shipping,
        "total": total_price,
        "tier_config": {
            "tier_1_min": tier_1_min,
            "tier_1_discount": tier_1_rate * 100.0,
            "tier_2_min": tier_2_min,
            "tier_2_discount": tier_2_rate * 100.0,
            "tier_3_min": tier_3_min,
            "tier_3_discount": tier_3_rate * 100.0,
            "free_shipping_min_qty": free_shipping_min
        }
    }


def ensure_default_fabrics(db: Session):
    """Seed default athletic jersey fabrics into fabric_stocks if missing."""
    try:
        existing_codes = {r.code for r in db.query(FabricStock).all()}
        added = False
        for item in DEFAULT_FABRICS:
            if item["code"] not in existing_codes:
                db.add(FabricStock(**item))
                added = True
        if added:
            db.commit()
    except Exception:
        db.rollback()


def serialize_fabric(row: FabricStock) -> dict:
    """Serialize FabricStock row with computed stock status badge metadata."""
    qty = max(int(row.stock_qty or 0), 0)
    threshold = max(int(row.low_stock_threshold or 15), 1)
    active = bool(int(row.is_active if row.is_active is not None else 1))

    if not active or qty <= 0:
        status_key = "out_of_stock"
        status_label = "Out of Stock" if active and qty <= 0 else "Unavailable"
    elif qty <= threshold:
        status_key = "low_stock"
        status_label = f"Low Stock ({qty} left)"
    else:
        status_key = "in_stock"
        status_label = f"In Stock ({qty} available)"

    return {
        "id": row.id,
        "code": row.code,
        "name": row.name,
        "description": row.description or "",
        "stock_qty": qty,
        "low_stock_threshold": threshold,
        "is_active": active,
        "status": status_key,
        "status_label": status_label,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def resolve_fabric_row(db: Session, identifier: str = "Dri-FIT", for_update: bool = False):
    """Look up a FabricStock row by code or name (case/punctuation insensitive)."""
    ensure_default_fabrics(db)
    raw = (identifier or "drifit").strip()
    norm = "".join(ch for ch in raw.lower() if ch.isalnum())
    canonical_code = FABRIC_ALIASES.get(norm, norm)

    q = db.query(FabricStock)
    if for_update:
        q = q.with_for_update()

    row = q.filter(FabricStock.code == canonical_code).first()
    if row:
        return row

    all_q = db.query(FabricStock)
    if for_update:
        all_q = all_q.with_for_update()
    for candidate in all_q.all():
        cand_norm = "".join(ch for ch in (candidate.name or "").lower() if ch.isalnum())
        if cand_norm == norm or candidate.code.lower() == raw.lower():
            return candidate
    return None


def get_fabrics_list(db: Session) -> list:
    """Return all configured fabrics sorted by ID with availability states."""
    ensure_default_fabrics(db)
    rows = db.query(FabricStock).order_by(FabricStock.id.asc()).all()
    return [serialize_fabric(r) for r in rows]


def update_fabric_stock(db: Session, fabric_id: int, updates: dict):
    """Update stock count, low-stock threshold, or active flag for a fabric."""
    ensure_default_fabrics(db)
    row = db.query(FabricStock).filter(FabricStock.id == fabric_id).with_for_update().first()
    if not row:
        return None, "Fabric not found"

    if updates.get("delta") is not None:
        new_qty = max(0, int(row.stock_qty or 0) + int(updates["delta"]))
        row.stock_qty = new_qty
    elif updates.get("stock_qty") is not None:
        val = int(updates["stock_qty"])
        if val < 0:
            return None, "Stock quantity cannot be negative"
        row.stock_qty = val

    if updates.get("low_stock_threshold") is not None:
        thresh = int(updates["low_stock_threshold"])
        if thresh < 1:
            return None, "Low stock threshold must be at least 1"
        row.low_stock_threshold = thresh

    if updates.get("is_active") is not None:
        row.is_active = 1 if int(updates["is_active"]) else 0

    db.commit()
    db.refresh(row)
    return serialize_fabric(row), None
