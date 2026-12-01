import os
from datetime import datetime

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, Form, File, UploadFile
from sqlalchemy.orm import Session
from supabase import create_client

from database import get_db
from models import Role, User, Ticket, TicketPhoto
from routers.auth import require_role

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_ANON_KEY")

supabase = create_client(
    SUPABASE_URL,
    SUPABASE_KEY
)

router = APIRouter(prefix="/tickets", tags=["Tickets"])


@router.post("/submit")
def submit_ticket(
    title: str = Form(...),
    description: str = Form(...),
    image: UploadFile | None = File(None),
    user: User = Depends(require_role(Role.tenant)),
    db: Session = Depends(get_db),
):
    ticket = Ticket(
        tenant_id=user.id,
        worker_id=None,
        title=title,
        description=description,
        status="open",
        created_at=datetime.utcnow(),
    )

    db.add(ticket)
    db.commit()
    db.refresh(ticket)

    if image and image.filename:

        safe_filename = (
            image.filename
            .replace(" ", "_")
            .replace("(", "")
            .replace(")", "")
        )

        storage_name = f"public/{ticket.id}_{safe_filename}"

        file_bytes = image.file.read()

        try:

            result = supabase.storage.from_("ticket-photos").upload(
                storage_name,
                file_bytes
            )

            photo = TicketPhoto(
                ticket_id=ticket.id,
                storage_path=storage_name,
                uploaded_at=datetime.utcnow(),
            )

            db.add(photo)
            db.commit()

        except Exception as e:

            print("UPLOAD ERROR:", e)
            raise