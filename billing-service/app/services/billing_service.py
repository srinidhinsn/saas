from sqlalchemy.orm import Session
from fastapi import HTTPException
from entity.billing_entity import BillingDocumentEntity, BillingDocumentItemEntity
from models.billing_model import BillingDocument, BillingDocumentItem
from typing import List, Dict, Any, Optional
# billing_service.py
from models.billing_model import PaymentStatusEnum, ApprovalStatusEnum 

from sqlalchemy import and_, or_,func, text
from datetime import date, datetime, time, timedelta
import os, zlib
from entity.billing_entity import BillingDocumentEntity
from zoneinfo import ZoneInfo
from sqlalchemy import BigInteger, cast
from utils.numbering import get_config, render, seq_pattern,period_bounds
TIMEZONE = os.getenv("TIMEZONE", "UTC")

def _next_invoice_number(db: Session, client_id: str) -> str:
    now_local = datetime.now(ZoneInfo(TIMEZONE)).replace(tzinfo=None)
    fmt, reset = get_config("invoice", client_id)
    ps, pe = period_bounds(reset, now_local)

    lock_key = zlib.crc32(f"invoice:{client_id}".encode())
    db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": lock_key})

    pat = seq_pattern(fmt, now_local)
    last = (db.query(func.max(cast(func.substring(BillingDocumentEntity.document_number, pat), BigInteger)))
              .filter(BillingDocumentEntity.client_id == client_id,BillingDocumentEntity.document_number.op("~")(pat),
                      BillingDocumentEntity.invoice_date >= ps,BillingDocumentEntity.invoice_date < pe,)
              .scalar()) or 0
    return render(fmt, now_local, last + 1)

# ---------------------------------- support functions ----------------------------------
# Get Items by Document ID
def get_billing_document_items(document_id: int, client_id: str, db: Session) -> list[BillingDocumentItem]:
    items = db.query(BillingDocumentItemEntity).join(BillingDocumentEntity).filter(
        BillingDocumentItemEntity.document_id == document_id,
        BillingDocumentEntity.client_id == client_id,
        BillingDocumentItemEntity.is_active == True
    ).all()
    return BillingDocumentItemEntity.copyToModels(items)

def _merge_payment_methods(existing_list, incoming_list):
    existing = [e for e in (existing_list or []) if isinstance(e, dict)]
    verified = [e for e in existing if e.get("verified_at")]
    result, used = [], set()

    for new in incoming_list or []:
        idx = next((i for i, v in enumerate(verified)
                    if i not in used and v.get("method") == new.get("method")), None)
        if idx is not None:
            used.add(idx)
            result.append(verified[idx])
        else:
            result.append(new)

    result += [v for i, v in enumerate(verified) if i not in used]
    return result

def _validate_payment_total(methods, total_amount):
    if not methods or total_amount is None:
        return
    s = round(sum(float(m.get("amount") or 0) for m in methods if isinstance(m, dict)), 2)
    if abs(s - float(total_amount)) > 0.01:
        raise HTTPException(status_code=400,detail=f"Payment split ({s}) does not match total ({float(total_amount)})")
    
# ---------------------------------- endpoint functions ----------------------------------

# 1. /create_document
def create_document_service(doc: BillingDocument, db: Session) -> BillingDocument:
    try:
        document_data = doc.dict(exclude_unset=True)
        target = None 
        if document_data.get("document_type") == "Invoice" and document_data.get("order_id") and document_data.get("client_id"):
            existing = (
                db.query(BillingDocumentEntity)
                .filter(
                    BillingDocumentEntity.client_id == document_data["client_id"],
                    BillingDocumentEntity.order_id == str(document_data["order_id"]),
                    BillingDocumentEntity.document_type == "Invoice",
                    BillingDocumentEntity.is_active == True,
                )
                .order_by(BillingDocumentEntity.id.desc())
                .first()
            )
            if existing:
                incoming_status = document_data.pop("status", None)
                incoming_payment_methods = document_data.pop("payment_method", None)

                for key, value in document_data.items():
                    setattr(existing, key, value)

                if incoming_payment_methods is not None:
                    existing.payment_method = _merge_payment_methods(existing.payment_method, incoming_payment_methods)

                if incoming_status and existing.status in (None, "Draft"):
                    existing.status = incoming_status

                target = existing

        if target is None:
            if "payment_status" not in document_data:
                document_data["payment_status"] = PaymentStatusEnum.pending
            if "approval_status" not in document_data:
                document_data["approval_status"] = ApprovalStatusEnum.pending
            if "document_version" not in document_data:
                document_data["document_version"] = 1
            target = BillingDocumentEntity(**document_data)
            db.add(target)
        _validate_payment_total(target.payment_method, target.total_amount)
        db.commit()
        db.refresh(target)
        return BillingDocumentEntity.copyToModel(target)

    except Exception as e:
        db.rollback()
        print(f"Error while creating document: {e}")
        raise e


# 2. /read_document
def read_documents_service(client_id: str, document_type: str = None, status: str = None,order_id: str = None, db: Session = None, limit=100, offset=0, from_date: date = None, to_date: date = None,):
    query = db.query(BillingDocumentEntity).filter(
        BillingDocumentEntity.client_id == client_id,
        BillingDocumentEntity.is_active == True
    )
    if document_type:
        query = query.filter(BillingDocumentEntity.document_type == document_type)
    if status:
        query = query.filter(BillingDocumentEntity.status == status)
    if order_id:
        query = query.filter(BillingDocumentEntity.order_id == str(order_id))
        
    if not order_id:
        to_date = to_date or date.today()
        from_date = from_date or (to_date - timedelta(days=30))
        query = query.filter(
            BillingDocumentEntity.document_date >= datetime.combine(from_date, time.min),
            BillingDocumentEntity.document_date <  datetime.combine(to_date + timedelta(days=1), time.min),
        ) 
    query = query.order_by(BillingDocumentEntity.updated_at.desc().nullslast(), BillingDocumentEntity.id.desc())
    query = query.offset(offset).limit(limit)
    results = query.all()
    return BillingDocumentEntity.copyToModels(results)

# 3. /update_document
def update_document_service(updates: BillingDocument, client_id: str, db: Session) -> BillingDocument:
    db_doc = db.query(BillingDocumentEntity).filter(
        BillingDocumentEntity.id == updates.id,
        BillingDocumentEntity.client_id == client_id,
        BillingDocumentEntity.is_active == True
    ).first()

    if not db_doc:
        raise HTTPException(status_code=404, detail="Document not found")
    update_data = updates.dict(exclude_unset=True)
    incoming_payment_methods = update_data.pop("payment_method", None)
    # Update the new fields
    for key, value in update_data.items():
        setattr(db_doc, key, value)
    if incoming_payment_methods is not None:
        db_doc.payment_method = _merge_payment_methods(db_doc.payment_method, incoming_payment_methods)
        _validate_payment_total(db_doc.payment_method, db_doc.total_amount)
    db.commit()
    db.refresh(db_doc)
    return BillingDocumentEntity.copyToModel(db_doc)


# 4. /delete_document
def delete_document_service(id: int, client_id: str, db: Session) -> BillingDocument:
    db_doc = db.query(BillingDocumentEntity).filter(
        BillingDocumentEntity.id == id,
        BillingDocumentEntity.client_id == client_id,
        BillingDocumentEntity.is_active == True
    ).first()

    if not db_doc:
        raise HTTPException(status_code=404, detail="Document not found")

    db_doc.is_active = False
    db.commit()
    db.refresh(db_doc)
    return BillingDocumentEntity.copyToModel(db_doc)

# 5. /create (billing_document_items)
# def create_items_service(document_id: int, items: list[BillingDocumentItem], client_id: str, db: Session) -> list[BillingDocumentItem]:
#     for item in items:
#         db_item = BillingDocumentItemEntity(
#             **item.dict(exclude_unset=True),
#             document_id=document_id
#         )
#         db.add(db_item)

#     db.commit()
#     return get_billing_document_items(document_id, client_id, db)

# 5. /create (billing_document_items)
def create_items_service(document_id: int, items: list[BillingDocumentItem], client_id: str, db: Session) -> list[BillingDocumentItem]:
    for item in items:
        payload = item.dict(exclude_unset=True, exclude_defaults=True)
        db_item = BillingDocumentItemEntity(**payload, document_id=document_id)

        # Ensure unit_price present or derive it (if you map from order items)
        if db_item.unit_price is None:
            db_item.unit_price = 0.0  # or lookup from order-service payload

        # Recompute total on the server side
        db_item.total = (db_item.quantity or 0) * (db_item.unit_price or 0)
        # If you have discount/tax fields, do:
        # net = (db_item.quantity or 0) * (db_item.unit_price or 0)
        # net_after_discount = net * (1 - (db_item.discount or 0)/100)
        # db_item.total = net_after_discount * (1 + (db_item.tax_rate or 0)/100)

        db.add(db_item)

    db.commit()
    return get_billing_document_items(document_id, client_id, db)



# 6. /read (billing_document_items)
def read_items_service(document_id: Optional[int], client_id: str, db: Session) -> list[BillingDocumentItem]:
    query = db.query(BillingDocumentItemEntity).join(BillingDocumentEntity).filter(
        BillingDocumentItemEntity.is_active == True,
        BillingDocumentEntity.client_id == client_id
    )

    if document_id:
        query = query.filter(BillingDocumentItemEntity.document_id == document_id)

    results = query.all()
    return BillingDocumentItemEntity.copyToModels(results)

# 7. /update (billing_document_items)
def update_items_service(items: list[BillingDocumentItem], client_id: str, db: Session) -> list[BillingDocumentItem]:
    updated_items = []
    for item in items:
        db_item = db.query(BillingDocumentItemEntity).filter(
            BillingDocumentItemEntity.id == item.id,
            BillingDocumentItemEntity.is_active == True
        ).first()
        if not db_item:
            raise HTTPException(status_code=404, detail=f"Item with ID {item.id} not found")

        for key, value in item.dict(exclude_unset=True).items():
            setattr(db_item, key, value)

        db.commit()
        db.refresh(db_item)
        updated_items.append(BillingDocumentItemEntity.copyToModel(db_item))

    return updated_items

# 8. /delete (billing_document_items)
def delete_items_service(ids: list[int], client_id: str, db: Session) -> list[BillingDocumentItem]:
    deleted_items = []
    items = db.query(BillingDocumentItemEntity).join(BillingDocumentEntity).filter(
        BillingDocumentItemEntity.id.in_(ids),
        BillingDocumentEntity.client_id == client_id,
        BillingDocumentItemEntity.is_active == True
    ).all()

    for item in items:
        item.is_active = False
        db.commit()
        db.refresh(item)
        deleted_items.append(item)

    return BillingDocumentItemEntity.copyToModels(deleted_items)

# ----------------------------------------- for invoice  -------------------------------------------------------------

# def upsert_from_order_payload(db: Session, payload: Dict[str, Any]) -> Dict[str, Any]:
#     """
#     Upserts a draft billing document and replaces its items from an order summary.
#     Enforces one editable doc per (client_id, order_id) while status is Draft/Created/Pending.
#     """
#     client_id = payload.get("client_id")
#     order_id  = str(payload.get("order_id"))
#     if not client_id or not order_id:
#         raise ValueError("client_id and order_id are required")

#     editable_statuses = ("Draft", "Created", "Pending", None)

#     doc = db.query(BillingDocumentEntity).filter(
#         and_(
#             BillingDocumentEntity.client_id == client_id,
#             BillingDocumentEntity.order_id == order_id,
#             BillingDocumentEntity.status.in_(editable_statuses),
#         )
#     ).first()

#     if not doc:
#         doc = BillingDocumentEntity(
#             client_id=client_id,
#             document_type="Invoice",
#             status="Draft",
#             order_id=order_id,
#             currency="INR",
#             notes="Synced from order-service",
#         )
#         db.add(doc)
#         db.flush()

#     # Optional reference
#     table_id = payload.get("table_id")
#     if table_id is not None:
#         doc.reference_number = f"Table-{table_id}"

#     # Replace lines
#     db.query(BillingDocumentItemEntity).filter(
#         BillingDocumentItemEntity.document_id == doc.id
#     ).delete()

#     items: List[Dict[str, Any]] = payload.get("items") or []
#     line_no = 1
#     for it in items:
#         desc = it.get("item_name") or it.get("slug") or f"Item-{it.get('item_id')}"
#         qty  = float(it.get("quantity") or 0.0)
#         db.add(BillingDocumentItemEntity(
#             document_id   = doc.id,
#             item_ref_id   = str(it.get("item_id")) if it.get("item_id") is not None else None,
#             description   = desc,
#             quantity      = qty,
#             unit_price    = 0.0,  # update later if you start storing per-line prices
#             discount      = 0.0,
#             tax_rate      = 0.0,
#             total         = 0.0,
#             item_category = None,
#             item_discount = 0.0,
#             item_tax_code = "Standard",
#         ))
#         line_no += 1

#     # Totals mapped from order header
#     totals = payload.get("totals") or {}
#     price = float(totals.get("price") or 0.0)
#     gst   = float(totals.get("gst") or 0.0)
#     cst   = float(totals.get("cst") or 0.0)
#     disc  = float(totals.get("discount") or 0.0)
#     grand = float(totals.get("total_price") or 0.0)

#     # Simple, explicit mapping:
#     doc.subtotal        = price or (grand - (gst + cst) + disc)
#     doc.tax_amount      = gst + cst
#     doc.discount_amount = disc
#     doc.total_amount    = grand

#     db.commit()
#     return {"invoice_id": doc.id, "invoice_number": doc.document_number, "document_status": doc.status}



def upsert_from_order_payload(db: Session, payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Upserts a draft/created invoice for (client_id, order_id) and replaces its items
    using an order summary payload coming from order-service.
    Copies per-line unit_price and line_total (as total) when available.
    """
    def _flt(x, d=0.0):
        try:
            return round(float(x), 2)
        except Exception:
            return d

    # -------- Required keys --------
    client_id = payload.get("client_id")
    order_id  = str(payload.get("order_id"))
    if not client_id or not order_id:
        raise ValueError("client_id and order_id are required")

    # -------- Find or create editable doc for this (client, order) --------
    editable_statuses = ("Draft", "Created", "Pending")
    doc = (
        db.query(BillingDocumentEntity)
        .filter(
            and_(
                BillingDocumentEntity.client_id == client_id,
                BillingDocumentEntity.order_id == order_id,
                or_(
                    BillingDocumentEntity.status.in_(editable_statuses),
                    BillingDocumentEntity.status.is_(None),
                ),
            )
        )
        .first()
    )

    if not doc:
        doc = BillingDocumentEntity(
            client_id=client_id,
            document_type="Invoice",
            status="Draft",
            order_id=order_id,
            customer_id=payload.get("customer_id"),
            shipping_address=payload.get("delivery_address"),
            currency="INR",
            notes="Synced from order-service",
        )
        db.add(doc)
        db.flush()  # get doc.id

    # Optional reference: "Table-<id>"
    table_id = payload.get("table_id")
    if table_id is not None:
        doc.reference_number = f"Table-{table_id}"
    doc.customer_id = payload.get("customer_id")
    doc.shipping_address = payload.get("delivery_address")

    # -------- Replace lines --------
    db.query(BillingDocumentItemEntity).filter(
        BillingDocumentItemEntity.document_id == doc.id
    ).delete(synchronize_session=False)

    items: List[Dict[str, Any]] = payload.get("items") or []
    for it in items:
        desc = it.get("item_name") or it.get("slug") or f"Item-{it.get('item_id')}"
        qty  = _flt(it.get("quantity"), 0.0)
        unit_price = _flt(it.get("unit_price"), 0.0)   # <-- COPY unit price from order payload
        line_total = _flt(it.get("line_total"), qty * unit_price)  # <-- COPY line total; fallback compute

        db.add(
            BillingDocumentItemEntity(
                document_id     = doc.id,
                item_ref_id     = str(it.get("item_id")) if it.get("item_id") is not None else None,
                description     = desc,
                quantity        = qty,
                unit_price      = unit_price,   # <-- set
                discount        = _flt(it.get("discount"), 0.0),
                tax_rate        = _flt(it.get("tax_rate"), 0.0),
                total           = line_total,   # <-- set (billing column is "total", not "line_total")
                unit_of_measure = "Unit",
                item_category   = None,
                item_discount   = _flt(it.get("item_discount"), 0.0),
                item_tax_code   = it.get("item_tax_code") or "Standard",
                is_active       = True,
            )
        )

    # -------- Map header totals --------
    totals = payload.get("totals") or {}
    price = _flt(totals.get("price"))          # subtotal
    gst   = _flt(totals.get("gst"))
    cst   = _flt(totals.get("cst"))
    disc  = _flt(totals.get("discount"))
    grand = _flt(totals.get("total_price"))

    # If subtotal not explicitly provided, back-calc from grand:
    if price == 0.0 and (grand or 0) != 0:
        price = _flt(grand - (gst + cst) + disc)

    doc.subtotal        = price
    doc.tax_amount      = _flt(gst + cst)
    doc.discount_amount = disc
    doc.total_amount    = grand

    db.commit()
    db.refresh(doc)
    return {
        "invoice_id": doc.id,
        "invoice_number": doc.document_number,
        "document_status": doc.status,
    }


def validate_invoice_ready(db: Session, doc: BillingDocumentEntity) -> None:
    """
    Basic validations before marking an invoice as Created.
    Expand as needed (party info, tax rules, etc.).
    """
    # must be a draft-like status
    if doc.status not in ("Draft", "Created", "Pending"):
        raise ValueError(f"Document not in a generatable state (status={doc.status})")

    # at least one line
    lines_exist = db.query(BillingDocumentItemEntity.id)\
                    .filter(BillingDocumentItemEntity.document_id == doc.id)\
                    .first()
    if not lines_exist:
        raise ValueError("No line items on the document")

    # totals should exist (header)
    if doc.total_amount is None:
        raise ValueError("Total amount missing")

def generate_invoice(db: Session, client_id: str, invoice_id: int,
                     document_date: Optional[datetime] = None,
                     due_in_days: int = 0) -> dict:
    """
    Move Draft -> Created, set document_date (if missing), and due_date (optional).
    Does NOT assign a document_number (that happens on 'issue').
    """
    doc = db.query(BillingDocumentEntity).filter(
        BillingDocumentEntity.id == invoice_id,
        BillingDocumentEntity.client_id == client_id
    ).first()
    if not doc:
        raise ValueError("Invoice not found")

    # validations
    validate_invoice_ready(db, doc)

    # set dates
    if not document_date:
        document_date = datetime.now()
    doc.document_date = doc.document_date or document_date
    if due_in_days and not doc.due_date:
        doc.due_date = document_date + timedelta(days=due_in_days)

    # move to Created (lock draft)
    doc.status = "Created"

    db.commit()
    return {
        "invoice_id": doc.id,
        "status": doc.status,
        "document_number": doc.document_number,
        "document_date": doc.document_date.isoformat() if doc.document_date else None,
        "due_date": doc.due_date.isoformat() if doc.due_date else None,
        "total_amount": doc.total_amount
    }

def issue_invoice(db: Session, client_id: str, invoice_id: int) -> dict:
    doc = db.query(BillingDocumentEntity).filter(
        BillingDocumentEntity.id == invoice_id,
        BillingDocumentEntity.client_id == client_id
    ).first()
    if not doc:
        raise ValueError("Invoice not found")

    # Only allow Create/Draft to be issued
    if doc.status not in ("Created", "Draft"):
        raise ValueError(f"Cannot issue invoice in status {doc.status}")

    # Assign number if missing
    if not doc.document_number:
        doc.document_number = _next_invoice_number(db, client_id)

    doc.status = "Issued"
    doc.invoice_date = datetime.now(ZoneInfo(TIMEZONE)).replace(tzinfo=None)
    if not doc.payment_status:
        doc.payment_status = PaymentStatusEnum.pending
    db.commit()
    db.refresh(doc)
    return {
        "invoice_id": doc.id,
        "document_number": doc.document_number,
        "status": doc.status,
        "invoice_date": doc.invoice_date.isoformat()
    }
