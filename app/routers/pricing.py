from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session
from typing import Dict, Any, Optional
from pydantic import BaseModel
from app.core.database import get_db
from app.schemas.schemas import FabricStockUpdate
from app.services import pricing_service
from app.routers.deps import require_owner

router = APIRouter(prefix="/pricing", tags=["Pricing"])

class CalculatePriceRequest(BaseModel):
    jersey_type: Optional[str] = "sleeveless"
    finish: Optional[str] = "matte"
    has_shorts: Optional[bool] = False
    quantity: Optional[int] = 1
    outfit_piece: Optional[str] = "full"

@router.get("/config")
def get_pricing_config(db: Session = Depends(get_db)):
    cfg = pricing_service.get_pricing_dict(db)
    return {
        "success": True,
        "pricing": cfg,
        **cfg
    }

@router.put("/admin")
def update_pricing_config(
    payload: Dict[str, Any] = Body(...),
    db: Session = Depends(get_db),
    admin_user = Depends(require_owner)
):
    updated = pricing_service.update_pricing_dict(db, payload)
    return {
        "success": True,
        "message": "Pricing rules updated successfully",
        "pricing": updated
    }

@router.post("/calculate")
def calculate_price(
    payload: CalculatePriceRequest,
    db: Session = Depends(get_db)
):
    pricing = pricing_service.get_pricing_dict(db)
    breakdown = pricing_service.calculate_order_pricing(
        jersey_type=payload.jersey_type,
        finish=payload.finish,
        has_shorts=payload.has_shorts,
        quantity=payload.quantity,
        pricing=pricing,
        outfit_piece=payload.outfit_piece or "full"
    )
    return breakdown


@router.get("/fabrics")
def list_fabrics(db: Session = Depends(get_db)):
    fabrics = pricing_service.get_fabrics_list(db)
    return {"success": True, "fabrics": fabrics}


@router.get("/admin/fabrics")
def list_admin_fabrics(
    db: Session = Depends(get_db),
    admin_user = Depends(require_owner)
):
    fabrics = pricing_service.get_fabrics_list(db)
    return {"success": True, "fabrics": fabrics}


@router.put("/admin/fabrics/{fabric_id}")
def update_fabric_stock_endpoint(
    fabric_id: int,
    payload: FabricStockUpdate,
    db: Session = Depends(get_db),
    admin_user = Depends(require_owner)
):
    data = payload.model_dump(exclude_unset=True) if hasattr(payload, "model_dump") else payload.dict(exclude_unset=True)
    updated, error = pricing_service.update_fabric_stock(db, fabric_id, data)
    if error:
        status_code = 404 if error == "Fabric not found" else 400
        raise HTTPException(status_code=status_code, detail=error)
    return {
        "success": True,
        "message": f"{updated['name']} stock updated to {updated['stock_qty']}.",
        "fabric": updated,
        "fabrics": pricing_service.get_fabrics_list(db),
    }
