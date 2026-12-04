import os
import uuid
from datetime import datetime, timezone

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from database import get_db
from models import Building, Message, Role, Room, Tenant, Ticket, TicketPhoto, User, Worker
from routers.auth import get_current_user, require_role

from cache import remember

load_dotenv()

router = APIRouter(prefix="/tickets", tags=["Tickets"])

CATEGORIES = ("repair", "community")
STATUS_TEXT = {"open": "Open", "assigned": "Assigned", "in_progress": "In progress", "resolved": "Resolved"}
PHOTO_BUCKET = "ticket-photos"
MAX_PHOTO_BYTES = 5 * 1024 * 1024  # 5 MB


# ---------- photo storage ----------

_storage_client = None


def storage():
    """Connect to Supabase storage the first time it's needed.
    Uses the secret key (server only); falls back to the anon key if it isn't set yet."""
    global _storage_client
    if _storage_client is None:
        from supabase import create_client
        key = os.getenv("SUPABASE_SERVICE_KEY") or os.getenv("SUPABASE_ANON_KEY")
        _storage_client = create_client(os.getenv("SUPABASE_URL"), key)
    return _storage_client.storage.from_(PHOTO_BUCKET)


def photo_link(ticket_id: int, db: Session) -> str | None:
    photo = db.scalars(select(TicketPhoto).where(TicketPhoto.ticket_id == ticket_id)).first()
    if photo is None:
        return None
    try:
        signed = storage().create_signed_url(photo.storage_path, 3600)  # link works for 1 hour
        return signed.get("signedURL") or signed.get("signed_url")
    except Exception:
        return None


# ---------- helpers ----------

def first_name(user_id: uuid.UUID | None, db: Session) -> str | None:
    if user_id is None:
        return None
    person = remember(db, User, user_id)
    return person.first_name if person else None


def building_of_ticket(ticket: Ticket, db: Session) -> Building | None:
    tenant = remember(db, Tenant, ticket.tenant_id)
    if tenant is None:
        return None
    room = remember(db, Room, tenant.room_id)
    return remember(db, Building, room.building_id) if room else None


def my_part_in(ticket: Ticket, user: User, db: Session) -> str | None:
    """How this user is involved in the ticket: 'tenant', 'worker', 'manager' or None."""
    if user.role == Role.tenant and ticket.tenant_id == user.id:
        return "tenant"
    if user.role == Role.worker and ticket.worker_id == user.id and ticket.category == "repair":
        return "worker"
    if user.role == Role.manager:
        building = building_of_ticket(ticket, db)
        if building is not None and building.manager_id == user.id:
            return "manager"
    return None


def get_ticket_for(ticket_id: int, user: User, db: Session) -> tuple[Ticket, str]:
    ticket = db.get(Ticket, ticket_id)
    part = my_part_in(ticket, user, db) if ticket else None
    if ticket is None or part is None:
        raise HTTPException(404, "Ticket not found")
    return ticket, part


def chat_partner(ticket: Ticket, part: str, db: Session) -> str | None:
    """Who the chat is with, from this person's point of view. None = no chat for them."""
    if ticket.category == "repair":
        if part == "tenant":
            return first_name(ticket.worker_id, db)  # None until a worker is assigned
        if part == "worker":
            return first_name(ticket.tenant_id, db)
        return None  # the manager doesn't join repair chats
    # community complaint: tenant <-> manager
    if part == "tenant":
        building = building_of_ticket(ticket, db)
        return first_name(building.manager_id, db) if building else None
    if part == "manager":
        return first_name(ticket.tenant_id, db)
    return None


def allowed_statuses(ticket: Ticket, part: str) -> list[str]:
    """Which statuses this person may set right now."""
    if ticket.category == "repair" and part == "worker":
        return ["in_progress", "resolved"]
    if ticket.category == "community" and part == "manager":
        return ["open", "in_progress", "resolved"]
    return []


def ticket_summary(ticket: Ticket, db: Session) -> dict:
    tenant = remember(db, Tenant, ticket.tenant_id)
    room = remember(db, Room, tenant.room_id) if tenant else None
    return {
        "id": ticket.id,
        "title": ticket.title,
        "description": ticket.description,
        "category": ticket.category,
        "status": ticket.status,
        "status_text": STATUS_TEXT.get(ticket.status, ticket.status),
        "created_at": ticket.created_at.isoformat() if ticket.created_at else None,
        "tenant_name": first_name(ticket.tenant_id, db),
        "room_number": room.number if room else None,
        "worker_name": first_name(ticket.worker_id, db),
    }


# ---------- creating ----------

@router.post("/submit")
def submit_ticket(
    title: str = Form(...),
    description: str = Form(...),
    category: str = Form("repair"),
    image: UploadFile | None = File(None),
    user: User = Depends(require_role(Role.tenant)),
    db: Session = Depends(get_db),
):
    title, description = title.strip(), description.strip()
    if not title or not description:
        raise HTTPException(400, "Title and description are required")
    if len(title) > 100 or len(description) > 2000:
        raise HTTPException(400, "Title or description is too long")
    if category not in CATEGORIES:
        raise HTTPException(400, "Unknown category")

    # Check the photo before saving anything
    photo_bytes, photo_type = None, None
    if image is not None and image.filename:
        photo_type = image.content_type or ""
        if not photo_type.startswith("image/"):
            raise HTTPException(400, "The attachment must be an image")
        photo_bytes = image.file.read()
        if len(photo_bytes) > MAX_PHOTO_BYTES:
            raise HTTPException(400, "The image is larger than 5 MB")

    ticket = Ticket(
        tenant_id=user.id,
        title=title,
        description=description,
        category=category,
        status="open",
        created_at=datetime.now(timezone.utc),
    )
    db.add(ticket)
    db.commit()

    if photo_bytes is not None:
        extension = photo_type.split("/")[-1].replace("jpeg", "jpg")
        path = f"{ticket.id}/{uuid.uuid4().hex}.{extension}"  # safe name, not the user's file name
        try:
            storage().upload(path, photo_bytes, {"content-type": photo_type})
            db.add(TicketPhoto(ticket_id=ticket.id, storage_path=path, uploaded_at=datetime.now(timezone.utc)))
            db.commit()
        except Exception:
            # The ticket is saved; only the photo failed
            return {"ticket_id": ticket.id, "photo_saved": False}

    return {"ticket_id": ticket.id, "photo_saved": photo_bytes is not None}


# ---------- lists ----------

@router.get("/mine")
def tenant_tickets(user: User = Depends(require_role(Role.tenant)), db: Session = Depends(get_db)):
    tickets = db.scalars(
        select(Ticket).where(Ticket.tenant_id == user.id).order_by(Ticket.created_at.desc())
    ).all()
    return [ticket_summary(t, db) for t in tickets]


@router.get("/manage")
def manager_tickets(user: User = Depends(require_role(Role.manager)), db: Session = Depends(get_db)):
    """All tickets from tenants living in buildings this manager is responsible for."""
    tickets = db.scalars(
        select(Ticket)
        .join(Tenant, Tenant.user_id == Ticket.tenant_id)
        .join(Room, Room.id == Tenant.room_id)
        .join(Building, Building.id == Room.building_id)
        .where(Building.manager_id == user.id)
        .order_by(Ticket.created_at.desc())
    ).all()
    return [ticket_summary(t, db) for t in tickets]


@router.get("/assigned")
def worker_tickets(user: User = Depends(require_role(Role.worker)), db: Session = Depends(get_db)):
    tickets = db.scalars(
        select(Ticket)
        .where(Ticket.worker_id == user.id, Ticket.category == "repair")
        .order_by(Ticket.created_at.desc())
    ).all()
    return [ticket_summary(t, db) for t in tickets]


@router.get("/workers")
def all_workers(user: User = Depends(require_role(Role.manager)), db: Session = Depends(get_db)):
    workers = db.scalars(select(Worker)).all()
    return [{"id": str(w.user_id), "name": first_name(w.user_id, db)} for w in workers]


# ---------- one ticket ----------

@router.get("/{ticket_id}")
def ticket_details(ticket_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ticket, part = get_ticket_for(ticket_id, user, db)
    details = ticket_summary(ticket, db)
    details.update({
        "photo_url": photo_link(ticket.id, db),
        "my_part": part,
        "chat_with": chat_partner(ticket, part, db),
        "chat_closed": ticket.status == "resolved",
        "can_assign": part == "manager" and ticket.category == "repair" and ticket.status != "resolved",
        "allowed_statuses": allowed_statuses(ticket, part),
        "worker_id": str(ticket.worker_id) if ticket.worker_id else None,
    })
    return details


@router.post("/{ticket_id}/assign")
def assign_worker(
    ticket_id: int,
    worker_id: uuid.UUID = Form(...),
    user: User = Depends(require_role(Role.manager)),
    db: Session = Depends(get_db),
):
    ticket, part = get_ticket_for(ticket_id, user, db)
    if ticket.category != "repair":
        raise HTTPException(400, "Community complaints are handled by the manager")
    if db.get(Worker, worker_id) is None:
        raise HTTPException(400, "That person is not a worker")

    ticket.worker_id = worker_id
    if ticket.status == "open":
        ticket.status = "assigned"
    db.commit()
    return ticket_summary(ticket, db)


@router.post("/{ticket_id}/status")
def change_status(
    ticket_id: int,
    status: str = Form(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ticket, part = get_ticket_for(ticket_id, user, db)
    if status not in allowed_statuses(ticket, part):
        raise HTTPException(403, "You can't set this status")
    ticket.status = status
    db.commit()
    return ticket_summary(ticket, db)


# ---------- chat ----------

@router.get("/{ticket_id}/messages")
def list_messages(ticket_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ticket, part = get_ticket_for(ticket_id, user, db)
    if chat_partner(ticket, part, db) is None:
        raise HTTPException(403, "There is no chat for you on this ticket")
    messages = db.scalars(
        select(Message).where(Message.ticket_id == ticket.id).order_by(Message.sent_at, Message.id)
    ).all()
    return [
        {
            "id": m.id,
            "body": m.body,
            "sender_name": first_name(m.sender_id, db),
            "is_mine": m.sender_id == user.id,
            "sent_at": m.sent_at.isoformat() if m.sent_at else None,
        }
        for m in messages
    ]


@router.post("/{ticket_id}/messages")
def send_message(
    ticket_id: int,
    body: str = Form(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ticket, part = get_ticket_for(ticket_id, user, db)
    if chat_partner(ticket, part, db) is None:
        raise HTTPException(403, "There is no chat for you on this ticket")
    if ticket.status == "resolved":
        raise HTTPException(400, "This ticket is resolved, so the chat is closed")
    text = body.strip()
    if not text or len(text) > 2000:
        raise HTTPException(400, "Write a message of at most 2000 characters")

    db.add(Message(ticket_id=ticket.id, sender_id=user.id, body=text, sent_at=datetime.now(timezone.utc)))
    db.commit()
    return {"sent": True}