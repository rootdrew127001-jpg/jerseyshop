import time
import socket
import logging
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker, declarative_base
from app.core.config import DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME

logger = logging.getLogger(__name__)

def test_tcp_connection(host: str, port: int, timeout: float = 0.5) -> bool:
    try:
        with socket.create_connection((host, int(port)), timeout=timeout):
            return True
    except Exception:
        return False

def resolve_active_db_host() -> str:
    candidates = []
    if DB_HOST:
        candidates.append(DB_HOST)
    for h in ["db", "127.0.0.1", "localhost"]:
        if h not in candidates:
            candidates.append(h)

    for host in candidates:
        if test_tcp_connection(host, int(DB_PORT)):
            logger.info(f"[DB RESILIENCE] Active MySQL server verified at {host}:{DB_PORT}")
            return host

    return DB_HOST or "db"

ACTIVE_DB_HOST = resolve_active_db_host()

def create_database_if_not_exists(max_retries: int = 15, delay: float = 1.0):
    global ACTIVE_DB_HOST
    for attempt in range(1, max_retries + 1):
        try:
            ACTIVE_DB_HOST = resolve_active_db_host()
            engine_root = create_engine(
                f"mysql+pymysql://{DB_USER}:{DB_PASSWORD}@{ACTIVE_DB_HOST}:{DB_PORT}",
                echo=False,
                pool_pre_ping=True
            )
            with engine_root.connect() as conn:
                conn.execute(text(f"CREATE DATABASE IF NOT EXISTS `{DB_NAME}`"))
            engine_root.dispose()
            return
        except Exception as ex:
            if attempt < max_retries:
                time.sleep(delay)
            else:
                logger.error(f"Could not connect to MySQL after {max_retries} attempts: {ex}")

create_database_if_not_exists()

DATABASE_URL = f"mysql+pymysql://{DB_USER}:{DB_PASSWORD}@{ACTIVE_DB_HOST}:{DB_PORT}/{DB_NAME}"

engine = create_engine(DATABASE_URL, pool_pre_ping=True, pool_recycle=3600)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

ORDER_COLUMN_DEFINITIONS = {
    "shipping_fee": "FLOAT DEFAULT 0",
    "shipping_name": "VARCHAR(100) NULL",
    "shipping_phone": "VARCHAR(20) NULL",
    "shipping_address": "VARCHAR(255) NULL",
    "shipping_city": "VARCHAR(100) NULL",
    "shipping_state": "VARCHAR(100) NULL",
    "shipping_zip": "VARCHAR(20) NULL",
    "shipping_country": "VARCHAR(100) NULL",
    "latitude": "DECIMAL(10,8) NULL",
    "longitude": "DECIMAL(11,8) NULL",
    "delivery_notes": "TEXT NULL",
    "order_type": "VARCHAR(20) DEFAULT 'single'",
    "subtotal": "FLOAT DEFAULT 0",
    "discount_amount": "FLOAT DEFAULT 0",
    "roster_data": "LONGTEXT NULL",
    "pricing_breakdown": "LONGTEXT NULL",
    "is_deleted": "INT DEFAULT 0",
    "deleted_at": "DATETIME NULL",
    "deleted_by": "VARCHAR(100) NULL",
    "shipped_at": "DATETIME NULL",
    "received_at": "DATETIME NULL",
    "auto_completed": "INT DEFAULT 0",
    "cancelled_by_role": "VARCHAR(50) NULL",
    "payment_method": "VARCHAR(50) DEFAULT 'PayPal'",
    "fabric_type": "VARCHAR(50) DEFAULT 'Dri-FIT'",
    "fabric_deducted": "INT DEFAULT 0",
}

USER_COLUMN_DEFINITIONS = {
    "is_active": "INT DEFAULT 1 NULL",
    "latitude": "DECIMAL(10,8) NULL",
    "longitude": "DECIMAL(11,8) NULL",
    "terms_accepted": "INT DEFAULT 0",
    "terms_accepted_at": "DATETIME NULL",
    "avatar": "LONGTEXT NULL",
}

def ensure_order_shipping_columns():
    inspector = inspect(engine)
    if inspector.has_table("orders"):
        existing_columns = {column["name"] for column in inspector.get_columns("orders")}
        missing_columns = [
            (name, definition)
            for name, definition in ORDER_COLUMN_DEFINITIONS.items()
            if name not in existing_columns
        ]
        if missing_columns:
            with engine.begin() as conn:
                for name, definition in missing_columns:
                    conn.execute(text(f"ALTER TABLE orders ADD COLUMN {name} {definition}"))

    if inspector.has_table("users"):
        existing_user_cols = {column["name"] for column in inspector.get_columns("users")}
        missing_user_cols = [
            (name, definition)
            for name, definition in USER_COLUMN_DEFINITIONS.items()
            if name not in existing_user_cols
        ]
        if missing_user_cols:
            with engine.begin() as conn:
                for name, definition in missing_user_cols:
                    conn.execute(text(f"ALTER TABLE users ADD COLUMN {name} {definition}"))

def ensure_chat_tables():
    from app.models.models import ChatConversation, ChatMessage, ChatCannedResponse
    ChatConversation.__table__.create(bind=engine, checkfirst=True)
    ChatMessage.__table__.create(bind=engine, checkfirst=True)
    ChatCannedResponse.__table__.create(bind=engine, checkfirst=True)

    inspector = inspect(engine)
    if inspector.has_table("chat_conversations"):
        conv_cols = {col["name"] for col in inspector.get_columns("chat_conversations")}
        if "referenced_order_id" not in conv_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE chat_conversations ADD COLUMN referenced_order_id INT NULL"))

    if inspector.has_table("chat_messages"):
        msg_cols = {col["name"] for col in inspector.get_columns("chat_messages")}
        if "order_id" not in msg_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE chat_messages ADD COLUMN order_id INT NULL"))

def ensure_fabric_stock_table():
    from app.models.models import FabricStock
    FabricStock.__table__.create(bind=engine, checkfirst=True)
    inspector = inspect(engine)
    if inspector.has_table("fabric_stocks"):
        cols = {col["name"] for col in inspector.get_columns("fabric_stocks")}
        missing = [
            (col_name, col_def)
            for col_name, col_def in [
                ("description", "VARCHAR(255) NULL"),
                ("stock_qty", "INT NOT NULL DEFAULT 0"),
                ("low_stock_threshold", "INT NOT NULL DEFAULT 15"),
                ("is_active", "INT NOT NULL DEFAULT 1"),
            ]
            if col_name not in cols
        ]
        if missing:
            with engine.begin() as conn:
                for col_name, col_def in missing:
                    conn.execute(text(f"ALTER TABLE fabric_stocks ADD COLUMN {col_name} {col_def}"))

def ensure_design_draft_table():
    from app.models.models import DesignDraft
    DesignDraft.__table__.create(bind=engine, checkfirst=True)
    inspector = inspect(engine)
    if inspector.has_table("design_drafts"):
        cols = {col["name"] for col in inspector.get_columns("design_drafts")}
        missing = [
            (col_name, col_def)
            for col_name, col_def in [
                ("product_type", "VARCHAR(20) NOT NULL DEFAULT 'full'"),
                ("gender", "VARCHAR(20) NULL DEFAULT 'male'"),
                ("jersey_type", "VARCHAR(20) NULL DEFAULT 'sleeveless'"),
                ("fabric_type", "VARCHAR(50) NULL DEFAULT 'Dri-FIT'"),
                ("preview_image", "LONGTEXT NULL"),
                ("updated_at", "DATETIME NULL"),
            ]
            if col_name not in cols
        ]
        if missing:
            with engine.begin() as conn:
                for col_name, col_def in missing:
                    conn.execute(text(f"ALTER TABLE design_drafts ADD COLUMN {col_name} {col_def}"))

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
