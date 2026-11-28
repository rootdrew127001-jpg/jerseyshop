import json
from typing import Any, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.core.database import get_db, ensure_design_draft_table
from app.models.models import DesignDraft
from app.routers.deps import get_current_user
from app.schemas.schemas import DesignDraftCreate, DesignDraftUpdate

router = APIRouter(prefix="/drafts", tags=["Design Drafts"])

MAX_DRAFTS_PER_USER = 50
ALLOWED_PREVIEW_PREFIXES = (
    "data:image/png;base64,",
    "data:image/jpeg;base64,",
    "data:image/webp;base64,",
)


def _normalize_piece(raw: Optional[str]) -> str:
    val = (raw or "full").strip().lower()
    if "short" in val:
        return "shorts"
    if "jersey" in val or "top" in val:
        return "jersey"
    return "full"


def _normalize_gender(raw: Optional[str]) -> str:
    return "female" if (raw or "").strip().lower() == "female" else "male"


def _normalize_jersey_type(raw: Optional[str]) -> str:
    return "tshirt" if "tshirt" in (raw or "").strip().lower() else "sleeveless"


def _sanitize_preview_image(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    img = str(raw).strip()
    if not img:
        return None
    if not img.startswith(ALLOWED_PREVIEW_PREFIXES):
        raise HTTPException(status_code=400, detail="Invalid preview image format")
    if len(img) > 1_500_000:
        raise HTTPException(status_code=400, detail="Preview thumbnail is too large")
    return img


def _normalize_design_data(raw: Any) -> str:
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
        except Exception:
            raise HTTPException(status_code=400, detail="design_data must be valid JSON")
    elif isinstance(raw, dict):
        parsed = dict(raw)
    else:
        raise HTTPException(status_code=400, detail="design_data must be an object")

    if not isinstance(parsed, dict):
        raise HTTPException(status_code=400, detail="design_data must be a JSON object")

    parsed.pop("customLogoImage", None)
    serialized = json.dumps(parsed)
    if len(serialized) > 200_000:
        raise HTTPException(status_code=400, detail="design_data payload is too large")
    return serialized


def _serialize_draft(row: DesignDraft) -> dict:
    try:
        parsed_design = json.loads(row.design_data) if row.design_data else {}
    except Exception:
        parsed_design = {}
    return {
        "id": row.id,
        "user_id": row.user_id,
        "name": row.name,
        "product_type": row.product_type or "full",
        "gender": row.gender or "male",
        "jersey_type": row.jersey_type or "sleeveless",
        "fabric_type": row.fabric_type or "Dri-FIT",
        "design_data": parsed_design,
        "preview_image": row.preview_image,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else (row.created_at.isoformat() if row.created_at else None),
    }


@router.get("/")
def list_my_drafts(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    ensure_design_draft_table()
    rows = (
        db.query(DesignDraft)
        .filter(DesignDraft.user_id == current_user["id"])
        .order_by(DesignDraft.updated_at.desc(), DesignDraft.id.desc())
        .all()
    )
    return {"success": True, "drafts": [_serialize_draft(r) for r in rows]}


@router.post("/")
def save_draft(
    payload: DesignDraftCreate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    ensure_design_draft_table()
    clean_name = (payload.name or "").strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Draft name is required")
    if len(clean_name) > 120:
        clean_name = clean_name[:120]

    serialized_design = _normalize_design_data(payload.design_data)
    preview_img = _sanitize_preview_image(payload.preview_image)
    product_type = _normalize_piece(payload.product_type)
    gender = _normalize_gender(payload.gender)
    jersey_type = _normalize_jersey_type(payload.jersey_type)
    fabric_type = ((payload.fabric_type or "Dri-FIT").strip() or "Dri-FIT")[:50]

    if payload.draft_id:
        existing = db.query(DesignDraft).filter(DesignDraft.id == payload.draft_id).first()
        if not existing:
            raise HTTPException(status_code=404, detail="Draft not found")
        if existing.user_id != current_user["id"]:
            raise HTTPException(status_code=403, detail="Not authorized to modify this draft")
        existing.name = clean_name
        existing.product_type = product_type
        existing.gender = gender
        existing.jersey_type = jersey_type
        existing.fabric_type = fabric_type
        existing.design_data = serialized_design
        if preview_img is not None:
            existing.preview_image = preview_img
        db.commit()
        db.refresh(existing)
        return {"success": True, "message": "Draft updated", "draft": _serialize_draft(existing)}

    existing_count = db.query(DesignDraft).filter(DesignDraft.user_id == current_user["id"]).count()
    if existing_count >= MAX_DRAFTS_PER_USER:
        raise HTTPException(
            status_code=400,
            detail=f"Maximum {MAX_DRAFTS_PER_USER} saved drafts reached. Delete an older draft first.",
        )

    draft = DesignDraft(
        user_id=current_user["id"],
        name=clean_name,
        product_type=product_type,
        gender=gender,
        jersey_type=jersey_type,
        fabric_type=fabric_type,
        design_data=serialized_design,
        preview_image=preview_img,
    )
    db.add(draft)
    db.commit()
    db.refresh(draft)
    return {"success": True, "message": "Draft saved to Draft Box", "draft": _serialize_draft(draft)}


@router.put("/{draft_id}")
def update_draft(
    draft_id: int,
    payload: DesignDraftUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    ensure_design_draft_table()
    draft = db.query(DesignDraft).filter(DesignDraft.id == draft_id).first()
    if not draft:
        raise HTTPException(status_code=404, detail="Draft not found")
    if draft.user_id != current_user["id"]:
        raise HTTPException(status_code=403, detail="Not authorized to modify this draft")

    if payload.name is not None:
        clean_name = payload.name.strip()
        if not clean_name:
            raise HTTPException(status_code=400, detail="Draft name cannot be empty")
        draft.name = clean_name[:120]
    if payload.product_type is not None:
        draft.product_type = _normalize_piece(payload.product_type)
    if payload.gender is not None:
        draft.gender = _normalize_gender(payload.gender)
    if payload.jersey_type is not None:
        draft.jersey_type = _normalize_jersey_type(payload.jersey_type)
    if payload.fabric_type is not None:
        draft.fabric_type = (payload.fabric_type.strip() or "Dri-FIT")[:50]
    if payload.design_data is not None:
        draft.design_data = _normalize_design_data(payload.design_data)
    if payload.preview_image is not None:
        draft.preview_image = _sanitize_preview_image(payload.preview_image)

    db.commit()
    db.refresh(draft)
    return {"success": True, "message": "Draft updated", "draft": _serialize_draft(draft)}


@router.delete("/{draft_id}")
def delete_draft(
    draft_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    ensure_design_draft_table()
    draft = db.query(DesignDraft).filter(DesignDraft.id == draft_id).first()
    if not draft:
        raise HTTPException(status_code=404, detail="Draft not found")
    if draft.user_id != current_user["id"]:
        raise HTTPException(status_code=403, detail="Not authorized to delete this draft")

    db.delete(draft)
    db.commit()
    return {"success": True, "message": "Draft deleted", "draft_id": draft_id}
