from sqlalchemy.orm import Session
from fastapi import HTTPException
from entity.inventory_entity import CategoryEntity


def add_master_value(db: Session, client_id: str, category_id: str, value: str):
    role = value.strip().lower()

    if not role:
        raise HTTPException(status_code=400, detail="Value is required")

    category = db.query(CategoryEntity).filter(
        CategoryEntity.id == category_id,
        CategoryEntity.client_id == client_id
    ).first()

    if not category:
        raise HTTPException(status_code=404, detail="Category not found")

    items = category.sub_categories or []

    if role in [r.lower() for r in items]:
        raise HTTPException(status_code=409, detail="Value already exists")

    category.sub_categories = items + [role]

    existing_row = db.query(CategoryEntity).filter(
        CategoryEntity.id == role,
        CategoryEntity.client_id == client_id
    ).first()

    if not existing_row:
        db.add(
            CategoryEntity(
                id=role,
                client_id=client_id,
                name=role.capitalize(),
                description=f"{role}",
                sub_categories=None,
                slug=f"_{role}_",
            )
        )

    db.commit()
    db.refresh(category)

    return category.sub_categories


def delete_master_value(db: Session, client_id: str, category_id: str, value: str):
    role = value.strip().lower()

    category = db.query(CategoryEntity).filter(
        CategoryEntity.id == category_id,
        CategoryEntity.client_id == client_id
    ).first()

    if not category:
        raise HTTPException(status_code=404, detail="Category not found")

    items = category.sub_categories or []

    if role not in [i.lower() for i in items]:
        raise HTTPException(status_code=404, detail="Value not found")

    category.sub_categories = [i for i in items if i.lower() != role]

    role_row = db.query(CategoryEntity).filter(
        CategoryEntity.id == role,
        CategoryEntity.client_id == client_id
    ).first()

    if role_row:
        db.delete(role_row)

    db.commit()
    db.refresh(category)

    return category.sub_categories


def get_master_values(db: Session, client_id: str, category_id: str):
    category = db.query(CategoryEntity).filter(
        CategoryEntity.id == category_id,
        CategoryEntity.client_id == client_id
    ).first()

    if not category:
        return []

    return category.sub_categories or []


def rename_master_value(
    db: Session,
    client_id: str,
    category_id: str,
    old_value: str,
    new_value: str,
    commit: bool = True,
):
    old = old_value.strip().lower()
    new = new_value.strip().lower()

    if not old or not new:
        raise HTTPException(status_code=400, detail="Value is required")

    category = db.query(CategoryEntity).filter(
        CategoryEntity.id == category_id,
        CategoryEntity.client_id == client_id
    ).first()

    if not category:
        raise HTTPException(status_code=404, detail="Category not found")

    items = list(category.sub_categories or [])

    idx = next((i for i, v in enumerate(items) if v.lower() == old), None)
    if idx is None:
        raise HTTPException(status_code=404, detail="Value not found")

    if old == new:
        return items

    # new value must not clash with a DIFFERENT existing value
    if any(v.lower() == new for j, v in enumerate(items) if j != idx):
        raise HTTPException(status_code=409, detail="Value already exists")

    items[idx] = new                      # keeps the original position
    category.sub_categories = items       # reassign so the JSON change is detected

    # NOTE: no other queries here on purpose. The per-value CategoryEntity row
    # and any slug references are handled by the DB triggers.

    if commit:
        db.commit()
        db.refresh(category)
    else:
        db.flush()

    return category.sub_categories
