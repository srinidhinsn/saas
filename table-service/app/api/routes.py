from fastapi import APIRouter, Depends, HTTPException, Header, Path
from sqlalchemy.orm import Session, func
from typing import List
import uuid
from pydantic import BaseModel, Field
from entity.order_entity import DineinOrder, OrderItem
from database.postgres import get_db
from models.table_model import Table , TablesModel
from entity.table_entity import DiningTable, Tables
from entity.inventory_entity import InventoryEntity, CategoryEntity
from entity.table_entity import DiningTable , Tables
from models.response_model import ResponseModel 
from models.saas_context import SaasContext
from utils.auth import verify_token
from utils.services import add_master_value , get_master_values ,delete_master_value, rename_master_value
import io
import os
import re
import zipfile
from urllib.parse import quote

import qrcode
from fastapi.responses import StreamingResponse
import secrets
from datetime import datetime
from zoneinfo import ZoneInfo

router = APIRouter()

# read tables
@router.get("/read", response_model=ResponseModel[List[Table]])
def read_tables(client_id: str, context: SaasContext = Depends(verify_token), db: Session = Depends(get_db)):
    
    table_entities = db.query(DiningTable).filter(DiningTable.client_id == client_id).all()
    tables         = DiningTable.copyToModels(table_entities)
    response       = ResponseModel[List[Table]](screen_id=context.screen_id, data=tables)
    return response

# create tables
@router.post("/create", response_model=ResponseModel[Table])
def create_table(table: Table, client_id: str, context: SaasContext = Depends(verify_token), db: Session = Depends(get_db)):

    db_table = DiningTable(**table.dict())
    db.add(db_table)
    db.commit()
    db.refresh(db_table)

    table_model = DiningTable.copyToModel(db_table)
    response    = ResponseModel[Table](screen_id=context.screen_id, data=table_model)
    return response

# update tables
@router.post("/update", response_model=ResponseModel[Table])
def update_table(client_id: str, updates: Table, context: SaasContext = Depends(verify_token), db: Session = Depends(get_db)):

    if not updates.id:
        raise HTTPException(status_code=400, detail="Missing table ID in body")
    if client_id != context.client_id:
        raise HTTPException(status_code=403, detail="Unauthorized")

    db_table = db.query(DiningTable).filter(DiningTable.id == updates.id, DiningTable.client_id == client_id).first()

    if not db_table:
        raise HTTPException(status_code=404, detail="Table not found")

    for key, value in updates.dict(exclude_unset=True).items():
        setattr(db_table, key, value)

    db.commit()
    db.refresh(db_table)

    table_model = DiningTable.copyToModel(db_table)
    response    = ResponseModel[Table](screen_id=context.screen_id, status="success", message="Table updated successfully", data=table_model)
    return response

# delete tables
@router.post("/delete", response_model=ResponseModel[Table])
def delete_table(client_id: str, table: Table, context: SaasContext = Depends(verify_token), db: Session = Depends(get_db)):

    db_table = db.query(DiningTable).filter(DiningTable.id == table.id, DiningTable.client_id == client_id).first()

    if not db_table:
        raise HTTPException(status_code=404, detail="Table not found")
    
    table_model = DiningTable.copyToModel(db_table)

    db.delete(db_table)
    db.commit()

    
    response    = ResponseModel[Table](screen_id=context.screen_id, status="success", message="Table deleted successfully", data=table_model)
    return response


@router.post("/config")
def create_config(data: TablesModel, db: Session = Depends(get_db)):

    existing = db.query(Tables).filter(
        Tables.client_id == data.client_id,
        Tables.section == data.section,
        Tables.zone == data.zone
    ).first()

    if existing:
        raise HTTPException(status_code=409, detail="Already exists")

    new_config = Tables(**data.dict())
    db.add(new_config)
    db.commit()
    db.refresh(new_config)

    return new_config

@router.get("/config")
def get_configs(client_id: str, db: Session = Depends(get_db)):
    return db.query(Tables).filter(Tables.client_id == client_id).all()

@router.delete("/config/{id}")
def delete_config(id: int, client_id: str, db: Session = Depends(get_db)):

    config = db.query(Tables).filter(
        Tables.id == id,
        Tables.client_id == client_id
    ).first()

    if not config:
        raise HTTPException(404, "Not found")

    db.delete(config)
    db.commit()

    return {"message": "Deleted"}

@router.put("/config/{id}")
def update_config(id: int, data: TablesModel, db: Session = Depends(get_db)):

    config = db.query(Tables).filter(
        Tables.id == id,
        Tables.client_id == data.client_id
    ).first()

    if not config:
        raise HTTPException(404, "Not found")

    duplicate = db.query(Tables).filter(
        Tables.client_id == data.client_id,
        Tables.section == data.section,
        Tables.zone == data.zone,
        Tables.id != id
    ).first()

    if duplicate:
        raise HTTPException(status_code=409, detail="Already exists")

    config.section = data.section
    config.zone = data.zone

    db.commit()
    db.refresh(config)

    return config


@router.get("/table-types")
def get_table_types(client_id: str, category_id: str,context: SaasContext = Depends(verify_token),db: Session = Depends(get_db)):
    data = get_master_values(db, client_id, category_id)

    return ResponseModel(screen_id=context.screen_id,status="success",message="Config fetched",data=data)
    
@router.post("/table-types")
def add_table_type(client_id: str, category_id: str, value: str,context: SaasContext = Depends(verify_token),db: Session = Depends(get_db)):
    data = add_master_value(db, client_id, category_id, value)

    return ResponseModel(screen_id=context.screen_id,status="success",message="Config added",data=data)

@router.delete("/table-types")
def delete_table_type(client_id: str, category_id: str, value: str,context: SaasContext = Depends(verify_token),db: Session = Depends(get_db)):
    data = delete_master_value(db, client_id, category_id, value)

    return ResponseModel(screen_id=context.screen_id,status="success",message="Config deleted",data=data)

@router.put("/table-types")
def rename_table_type(client_id: str, category_id: str, old_value: str, new_value: str,
                      context: SaasContext = Depends(verify_token), db: Session = Depends(get_db)):
    old = old_value.strip().lower()
    new = new_value.strip().lower()

    # commit=False so the rename + cascade below are ONE transaction
    data = rename_master_value(db, client_id, category_id, old, new, commit=False)
    data = list(data)

    # configs store the zone / section as plain strings -> keep them in sync
    if category_id in ("zone", "section") and old != new:
        col = getattr(Tables, category_id)
        db.query(Tables).filter(
            Tables.client_id == client_id,
            func.lower(col) == old
        ).update({category_id: new}, synchronize_session=False)

    db.commit()

    return ResponseModel(screen_id=context.screen_id, status="success", message="Config updated", data=data)



# generate a zip of QR codes, one PNG per table
@router.get("/generate-qr")
def generate_qr_code_for_all_tables(client_id: str, base_url: str, context: SaasContext = Depends(verify_token), db: Session = Depends(get_db)):

    if client_id != context.client_id:
        raise HTTPException(status_code=403, detail="Unauthorized")

    base_url = base_url.rstrip("/")
    if not base_url:
        raise HTTPException(status_code=500, detail="FRONTEND_BASE_URL is not configured")

    tables = db.query(DiningTable).filter(DiningTable.client_id == client_id).all()
    if not tables:
        raise HTTPException(status_code=404, detail="No tables found")
    
    for t in tables:
        if not t.qr_code_url:
            t.qr_code_url = secrets.token_urlsafe(6)
    db.commit()

    zip_buffer = io.BytesIO()
    used_names = set()

    with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        for t in tables:
            url = f"{base_url}/m/{client_id}/{t.qr_code_url}"

            img = qrcode.make(url, box_size=10, border=4)
            img_buffer = io.BytesIO()
            img.save(img_buffer, format="PNG")

            file_name = re.sub(r"[^\w\-]+", "_", t.name)
            if file_name in used_names:
                file_name = f"{file_name}_{t.id}"
            used_names.add(file_name)

            zf.writestr(f"{file_name}.png", img_buffer.getvalue())

    zip_buffer.seek(0)
    return StreamingResponse(
        zip_buffer,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{client_id}_table_qr_codes.zip"'},
    )
    

@router.get("/qr/{token}")
def resolve_qr(client_id: str, token: str, db: Session = Depends(get_db)):
    t = db.query(DiningTable).filter(
        DiningTable.client_id == client_id,
        DiningTable.qr_code_url == token,
        DiningTable.is_active == True,
    ).first()
    if not t:
        raise HTTPException(status_code=404, detail="Invalid QR code")
    return {"table_name": t.name}


def _qr_table(db, client_id, token):
    t = db.query(DiningTable).filter(
        DiningTable.client_id == client_id,
        DiningTable.qr_code_url == token,
        DiningTable.is_active == True,
    ).first()
    if not t:
        raise HTTPException(status_code=404, detail="Invalid QR code")
    return t


def _zone_id(db, client_id, t):
    for c in db.query(Tables).filter(Tables.client_id == client_id).all():
        if ((c.section or "").strip().lower() == (t.section or "").strip().lower() and
                (c.zone or "").strip().lower() == (t.location_zone or "").strip().lower()):
            return c.id
    return None


def _cats(db, client_id):
    cats = db.query(CategoryEntity).filter(CategoryEntity.client_id == client_id).all()
    parent = {}
    for c in cats:
        for s in (c.sub_categories or []):
            parent[s] = c.id
    return cats, parent


# ---- public copies of the staff endpoints (same response shape, no JWT, locked to one table) ----

@router.get("/qr/{token}/table")
def qr_table(client_id: str, token: str, db: Session = Depends(get_db)):
    t = _qr_table(db, client_id, token)
    return {"id": t.id, "name": t.name, "table_type": t.table_type, "status": t.status,
            "section": t.section, "location_zone": t.location_zone,
            "config_id": _zone_id(db, client_id, t)}


@router.get("/qr/{token}/menu/read_category")
def qr_read_category(client_id: str, token: str, category_id: str = None, db: Session = Depends(get_db)):
    _qr_table(db, client_id, token)
    cats, _ = _cats(db, client_id)
    by = {c.id: c for c in cats}

    def node(c, seen=()):
        return {"id": c.id, "name": c.name, "slug": c.slug,
                "subCategories": [node(by[s], seen + (c.id,)) for s in (c.sub_categories or [])
                                  if s in by and s not in seen and s != c.id]}

    if category_id:
        root = by.get(category_id) or next(
            (c for c in cats if (c.name or "").lower() == category_id.lower()), None)
        return {"data": [node(root)] if root else []}
    child_ids = {s for c in cats for s in (c.sub_categories or [])}
    return {"data": [node(c) for c in cats if c.id not in child_ids]}


@router.get("/qr/{token}/menu/read")
def qr_read_menu(client_id: str, token: str, inventory_id: str = None,
                 zone_config_id: str = None, db: Session = Depends(get_db)):
    _qr_table(db, client_id, token)
    q = db.query(InventoryEntity).filter(InventoryEntity.client_id == client_id)
    if inventory_id:
        q = q.filter(InventoryEntity.inventory_id == inventory_id)
    if zone_config_id:
        q = q.filter(InventoryEntity.zone_config_id == int(zone_config_id))
    models = InventoryEntity.copyToModels(q.all())
    return {"data": [m.dict(exclude={"recipe", "unit_cst", "created_by", "updated_by"}) for m in models]}


@router.get("/qr/{token}/item-types")
def qr_item_types(client_id: str, token: str, category_id: str, db: Session = Depends(get_db)):
    _qr_table(db, client_id, token)
    if category_id not in ("dietary_type", "available_timings"):
        raise HTTPException(status_code=403, detail="Not allowed")
    return {"data": get_master_values(db, client_id, category_id) or []}


class QRItem(BaseModel):
    item_id: int
    quantity: int = Field(ge=1, le=20)
    addon_ids: List[int] = []


class QROrder(BaseModel):
    items: List[QRItem] = Field(min_items=1, max_items=50)



@router.post("/qr/{token}/order")
def qr_place_order(client_id: str, token: str, body: QROrder, db: Session = Depends(get_db)):
    t = _qr_table(db, client_id, token)
    zone_id = _zone_id(db, client_id, t)
    cats, parent = _cats(db, client_id)
    names = {c.id: (c.name or "").lower() for c in cats}

    def is_pkg(cid):
        seen = set()
        while cid and cid not in seen:
            seen.add(cid)
            if "packaging" in names.get(cid, "") or "packaging" in str(cid).lower():
                return True
            cid = parent.get(cid)
        return False

    ids = {i.item_id for i in body.items} | {a for i in body.items for a in i.addon_ids}
    menu = {}
    for r in db.query(InventoryEntity).filter(
            InventoryEntity.client_id == client_id, InventoryEntity.id.in_(ids)).all():
        if r.id not in menu or r.zone_config_id == zone_id:
            menu[r.id] = r
    if len(menu) != len(ids):
        raise HTTPException(status_code=400, detail="Some items are not available")

    root = None
    if (t.status or "").lower() in ("occupied", "served"):
        root = db.query(DineinOrder).filter(
            DineinOrder.client_id == client_id,
            DineinOrder.table_id == t.id,
            ~DineinOrder.status.ilike("draft"),
            ~DineinOrder.status.ilike("cancelled"),
            ~DineinOrder.status.ilike("completed"),
            ~DineinOrder.dinein_order_id.like("%-%"),
        ).order_by(DineinOrder.id.desc()).first()

    if root:
        # table already has a placed order: add a sub-order, same as the staff screen
        n = db.query(DineinOrder).filter(
            DineinOrder.client_id == client_id,
            DineinOrder.dinein_order_id.like(f"{root.dinein_order_id}-%"),
            DineinOrder.created_at >= root.created_at,
        ).count()
        order = DineinOrder(client_id=client_id, table_id=t.id, status="pending",
                            price=0, gst=0, cst=0, total_price=0, created_by="qr",
                            dinein_order_id=f"{root.dinein_order_id}-{n + 1}")
        db.add(order)
        db.flush()
        item_status = "pending"
    else:
        # vacant table: draft for the waiter to confirm (unchanged)
        item_status = "draft"
        order = db.query(DineinOrder).filter(
            DineinOrder.client_id == client_id, DineinOrder.table_id == t.id,
            DineinOrder.status.ilike("draft")).first()
        if not order:
            order = DineinOrder(client_id=client_id, table_id=t.id, status="draft",
                                price=0, gst=0, cst=0, total_price=0, created_by="qr")
            db.add(order)
            db.flush()
            order.dinein_order_id = f"D{order.id}"

    def price_of(m):
        return round(float(m.unit_price or 0) * (1 - float(m.discount or 0) / 100), 2)

    total = float(order.total_price or 0)
    for i in body.items:
        m = menu[i.item_id]
        allowed = {int(x) for x in (m.line_item_id or [])}
        main_key = f"main_{m.id}_{uuid.uuid4().hex[:8]}"
        p = price_of(m)
        db.add(OrderItem(order_id=order.id, client_id=client_id, item_id=m.id, item_name=m.name,
                         slug=m.slug, quantity=i.quantity, unit_price=p,
                         line_total=round(p * i.quantity, 2), status=item_status,
                         frontend_unique_key=main_key))
        total += p * i.quantity
        for a in i.addon_ids:
            if a not in allowed or is_pkg(menu[a].category_id):
                raise HTTPException(status_code=400, detail="Invalid add-on")
            am = menu[a]
            ap = price_of(am)
            db.add(OrderItem(order_id=order.id, client_id=client_id, item_id=am.id, item_name=am.name,
                             slug=am.slug, quantity=i.quantity, unit_price=ap,
                             line_total=round(ap * i.quantity, 2), status=item_status,
                             frontend_unique_key=f"addon_{main_key}_{am.id}_{uuid.uuid4().hex[:8]}"))
            total += ap * i.quantity

    order.price = total
    order.total_price = total
    db.commit()
    return {"message": "Order sent"}