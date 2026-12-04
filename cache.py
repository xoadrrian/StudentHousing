from sqlalchemy.orm import Session


def remember(db: Session, model, key):
    if key is None:
        return None
    store = db.info.setdefault("remembered", {})
    if (model, key) not in store:
        store[(model, key)] = db.get(model, key)
    return store[(model, key)]