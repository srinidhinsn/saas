from fastapi import APIRouter, Depends, HTTPException, Header, Path
from sqlalchemy.orm import Session
from typing import List
from uuid import UUID
from database.postgres import get_db
from models.table_model import Table , TablesModel
from entity.table_entity import DiningTable , Tables
from models.response_model import ResponseModel 
from models.saas_context import SaasContext
from utils.auth import verify_token
from utils.services import add_master_value , get_master_values ,delete_master_value
import io
import os
import re
import zipfile
from urllib.parse import quote

import qrcode
from fastapi.responses import StreamingResponse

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

    zip_buffer = io.BytesIO()
    used_names = set()

    with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        for t in tables:
            url = f"{base_url}/saas/{client_id}/order?table={quote(t.name)}"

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