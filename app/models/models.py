from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey, Numeric, Text
from sqlalchemy.dialects.mysql import LONGTEXT
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    email = Column(String(100), unique=True, index=True, nullable=False)
    password = Column(String(255), nullable=False)
    role = Column(String(20), default="customer")
    phone = Column(String(20), nullable=True)
    address = Column(String(255), nullable=True)
    city = Column(String(100), nullable=True)
    state = Column(String(100), nullable=True)
    zip_code = Column(String(20), nullable=True)
    country = Column(String(100), nullable=True)
    latitude = Column(Numeric(10, 8), nullable=True)
    longitude = Column(Numeric(11, 8), nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    is_verified = Column(Integer, default=0)
    is_active = Column(Integer, default=1)
    otp_code = Column(String(10), nullable=True)
    otp_expires = Column(DateTime, nullable=True)
    google_id = Column(String(255), nullable=True)
    terms_accepted = Column(Integer, default=0)
    terms_accepted_at = Column(DateTime, nullable=True)
    avatar = Column(Text, nullable=True)

    orders = relationship("Order", back_populates="user")


class Order(Base):
    __tablename__ = "orders"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    team_name = Column(String(100), nullable=True)
    player_number = Column(String(10), nullable=True)
    base_color = Column(String(20), nullable=True)
    accent_color = Column(String(20), nullable=True)
    pattern = Column(String(50), nullable=True)
    fabric_type = Column(String(50), nullable=True, default="Dri-FIT")
    fabric_deducted = Column(Integer, nullable=False, default=0)
    quantity = Column(Integer, default=1)
    price = Column(Float, default=0.0)
    shipping_fee = Column(Float, default=0.0)
    shipping_name = Column(String(100), nullable=True)
    shipping_phone = Column(String(20), nullable=True)
    shipping_address = Column(String(255), nullable=True)
    shipping_city = Column(String(100), nullable=True)
    shipping_state = Column(String(100), nullable=True)
    shipping_zip = Column(String(20), nullable=True)
    shipping_country = Column(String(100), nullable=True)
    latitude = Column(Numeric(10, 8), nullable=True)
    longitude = Column(Numeric(11, 8), nullable=True)
    delivery_notes = Column(Text, nullable=True)
    status = Column(String(50), default="Pending Review")
    payment_method = Column(String(50), default="PayPal")
    payment_status = Column(String(50), default="Unpaid")
    paypal_order_id = Column(String(255), nullable=True)
    notes = Column(Text, nullable=True)
    order_type = Column(String(20), default="single")
    subtotal = Column(Float, default=0.0)
    discount_amount = Column(Float, default=0.0)
    roster_data = Column(Text, nullable=True)
    pricing_breakdown = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    cancelled_reason = Column(Text, nullable=True)
    is_deleted = Column(Integer, default=0)
    deleted_at = Column(DateTime, nullable=True)
    deleted_by = Column(String(100), nullable=True)
    shipped_at = Column(DateTime, nullable=True)
    received_at = Column(DateTime, nullable=True)
    auto_completed = Column(Integer, default=0)
    cancelled_by_role = Column(String(50), nullable=True)

    user = relationship("User", back_populates="orders")
    items = relationship("OrderItem", back_populates="order", cascade="all, delete-orphan")


class OrderItem(Base):
    __tablename__ = "order_items"

    id = Column(Integer, primary_key=True, index=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False)
    player_name = Column(String(100), nullable=True)
    player_number = Column(String(10), nullable=True)
    size = Column(String(10), nullable=False)
    item_price = Column(Float, default=0.0)
    notes = Column(String(255), nullable=True)

    order = relationship("Order", back_populates="items")


class PricingSetting(Base):
    __tablename__ = "pricing_settings"

    id = Column(Integer, primary_key=True, index=True)
    category = Column(String(50), nullable=False, default="general")
    key_name = Column(String(100), unique=True, nullable=False, index=True)
    value = Column(Text, nullable=False)
    description = Column(String(255), nullable=True)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
    
    
class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    title = Column(String(255), nullable=False)
    message = Column(Text, nullable=False)
    is_read = Column(Integer, default=0)
    created_at = Column(DateTime, server_default=func.now())

    user = relationship("User", backref="notifications")


class ChatConversation(Base):
    __tablename__ = "chat_conversations"

    id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    referenced_order_id = Column(Integer, ForeignKey("orders.id", ondelete="SET NULL"), nullable=True)
    last_message = Column(Text, nullable=True)
    last_message_at = Column(DateTime, server_default=func.now(), index=True)
    customer_unread = Column(Integer, default=0)
    admin_unread = Column(Integer, default=0)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    customer = relationship("User", foreign_keys=[customer_id])
    referenced_order = relationship("Order", foreign_keys=[referenced_order_id])
    messages = relationship("ChatMessage", back_populates="conversation", cascade="all, delete-orphan", order_by="ChatMessage.id")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(Integer, ForeignKey("chat_conversations.id", ondelete="CASCADE"), nullable=False, index=True)
    sender_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    sender_role = Column(String(20), nullable=False)
    sender_name = Column(String(100), nullable=False)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="SET NULL"), nullable=True)
    message = Column(Text, nullable=False)
    is_read = Column(Integer, default=0)
    created_at = Column(DateTime, server_default=func.now(), index=True)

    conversation = relationship("ChatConversation", back_populates="messages")
    sender = relationship("User", foreign_keys=[sender_id])
    order = relationship("Order", foreign_keys=[order_id])


class ChatCannedResponse(Base):
    __tablename__ = "chat_canned_responses"

    id = Column(Integer, primary_key=True, index=True)
    shortcut = Column(String(50), unique=True, nullable=False, index=True)
    title = Column(String(100), nullable=False)
    message = Column(Text, nullable=False)
    created_at = Column(DateTime, server_default=func.now())


class FabricStock(Base):
    __tablename__ = "fabric_stocks"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(50), unique=True, nullable=False, index=True)
    name = Column(String(100), nullable=False)
    description = Column(String(255), nullable=True)
    stock_qty = Column(Integer, nullable=False, default=0)
    low_stock_threshold = Column(Integer, nullable=False, default=15)
    is_active = Column(Integer, nullable=False, default=1)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())


class DesignDraft(Base):
    __tablename__ = "design_drafts"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    product_type = Column(String(20), nullable=False, default="full")
    gender = Column(String(20), nullable=True, default="male")
    jersey_type = Column(String(20), nullable=True, default="sleeveless")
    fabric_type = Column(String(50), nullable=True, default="Dri-FIT")
    design_data = Column(Text().with_variant(LONGTEXT, "mysql"), nullable=False)
    preview_image = Column(Text().with_variant(LONGTEXT, "mysql"), nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    user = relationship("User", backref="design_drafts")
