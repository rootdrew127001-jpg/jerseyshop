from pydantic import BaseModel, EmailStr
from typing import Any, Optional, List, Any
from datetime import datetime


class RegisterRequest(BaseModel):
    name: str
    email: EmailStr
    password: str
    role: Optional[str] = "customer"
    phone: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    zip_code: Optional[str] = None
    country: Optional[str] = None

class AdminRegisterRequest(BaseModel):
    name: Optional[str] = "Admin"
    email: Optional[str] = None
    password: Optional[str] = None
    phone: Optional[str] = None
    admin_key: Optional[str] = None

class LoginRequest(BaseModel):
    email: str
    password: str

class TokenResponse(BaseModel):
    access_token: str
    token_type: str
    role: str
    name: str
    email: Optional[str] = None
    is_verified: Optional[int] = 0
    has_shipping_setup: Optional[bool] = True
    shipping: Optional[dict] = None


class RosterItem(BaseModel):
    player_name: Optional[str] = None
    player_number: Optional[str] = None
    size: str = "M"
    notes: Optional[str] = None


class OrderCreate(BaseModel):
    team_name: Optional[str] = None
    player_number: Optional[str] = None
    base_color: Optional[str] = None
    accent_color: Optional[str] = None
    pattern: Optional[str] = None
    fabric_type: Optional[str] = "Dri-FIT"
    order_type: Optional[str] = "single"
    jersey_type: Optional[str] = "sleeveless"
    finish: Optional[str] = "matte"
    has_shorts: Optional[bool] = False
    outfit_piece: Optional[str] = "full"
    size: Optional[str] = "M"
    quantity: Optional[int] = 1
    price: Optional[float] = 0.0
    subtotal: Optional[float] = 0.0
    discount_amount: Optional[float] = 0.0
    roster: Optional[List[RosterItem]] = None
    shipping_fee: Optional[float] = 0.0
    shipping_name: Optional[str] = None
    shipping_phone: Optional[str] = None
    shipping_address: Optional[str] = None
    shipping_city: Optional[str] = None
    shipping_state: Optional[str] = None
    shipping_zip: Optional[str] = None
    shipping_country: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    delivery_notes: Optional[str] = None
    notes: Optional[str] = None

class UserInfo(BaseModel):
    id: int
    name: str
    email: str

    class Config:
        from_attributes = True
        
class OrderResponse(BaseModel):
    id: int
    user_id: int
    user: Optional[UserInfo] = None
    team_name: Optional[str]
    player_number: Optional[str]
    base_color: Optional[str]
    accent_color: Optional[str]
    pattern: Optional[str]
    fabric_type: Optional[str] = "Dri-FIT"
    order_type: Optional[str] = "single"
    quantity: int
    price: float
    subtotal: Optional[float] = 0.0
    discount_amount: Optional[float] = 0.0
    roster_data: Optional[str] = None
    pricing_breakdown: Optional[str] = None
    shipping_fee: Optional[float] = 0.0
    shipping_name: Optional[str] = None
    shipping_phone: Optional[str] = None
    shipping_address: Optional[str] = None
    shipping_city: Optional[str] = None
    shipping_state: Optional[str] = None
    shipping_zip: Optional[str] = None
    shipping_country: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    delivery_notes: Optional[str] = None
    status: str
    notes: Optional[str] = None
    created_at: datetime
    payment_method: Optional[str] = "PayPal"
    payment_status: Optional[str] = "Unpaid"
    paypal_order_id: Optional[str] = None
    cancelled_reason: Optional[str] = None
    is_deleted: Optional[int] = 0
    deleted_at: Optional[datetime] = None
    deleted_by: Optional[str] = None
    shipped_at: Optional[datetime] = None
    received_at: Optional[datetime] = None
    auto_completed: Optional[int] = 0
    cancelled_by_role: Optional[str] = None

    class Config:
        from_attributes = True


class AIRequest(BaseModel):
    prompt: Optional[str] = None
    team_name: Optional[str] = None
    history: Optional[list] = None
    current_design: Optional[dict] = None
    
class CancelOrderRequest(BaseModel):
    reason: Optional[str] = None


class FabricStockUpdate(BaseModel):
    stock_qty: Optional[int] = None
    low_stock_threshold: Optional[int] = None
    is_active: Optional[int] = None
    delta: Optional[int] = None


class DesignDraftCreate(BaseModel):
    draft_id: Optional[int] = None
    name: str
    product_type: Optional[str] = "full"
    gender: Optional[str] = "male"
    jersey_type: Optional[str] = "sleeveless"
    fabric_type: Optional[str] = "Dri-FIT"
    design_data: Any
    preview_image: Optional[str] = None


class DesignDraftUpdate(BaseModel):
    name: Optional[str] = None
    product_type: Optional[str] = None
    gender: Optional[str] = None
    jersey_type: Optional[str] = None
    fabric_type: Optional[str] = None
    design_data: Optional[Any] = None
    preview_image: Optional[str] = None

class NotificationResponse(BaseModel):
    id: int
    title: str
    message: str
    is_read: int
    created_at: datetime

    class Config:
        from_attributes = True
