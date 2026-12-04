# Barebones example: a manager adds a new user from the web app.
#
# It does the same two steps as create_test_users.py, but in one request:
#   1. Create the login account in Supabase Auth (Admin API, needs the service-role key)
#   2. Create the row in `users` + the role row (tenant / manager / worker) with the same UUID
#
# .env needs:  SUPABASE_SERVICE_ROLE_KEY=<Supabase dashboard -> Project Settings -> API keys>
# This key bypasses all security. Keep it server-side only, never put it in HTML/JS or on GitHub.

import os
import uuid

import httpx
from fastapi import APIRouter, Depends, Form, Request
from fastapi.templating import Jinja2Templates
from sqlalchemy.orm import Session

from database import get_db
from models import Manager, Role, Tenant, User, Worker
from routers.auth import SUPABASE_URL, require_role

router = APIRouter()
templates = Jinja2Templates(directory="templates")

SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
manager_only = require_role(Role.manager)


def admin_headers() -> dict:
    return {"apikey": SERVICE_ROLE_KEY, "Authorization": f"Bearer {SERVICE_ROLE_KEY}"}


def create_auth_account(email: str, password: str) -> uuid.UUID:
    """Step 1: make the Supabase Auth account. Returns its UUID."""
    r = httpx.post(
        f"{SUPABASE_URL}/auth/v1/admin/users",
        headers=admin_headers(),
        json={"email": email, "password": password, "email_confirm": True},
        timeout=10,
    )
    if r.status_code not in (200, 201):
        raise ValueError(r.json().get("msg") or r.json().get("message") or r.text)
    return uuid.UUID(r.json()["id"])


def delete_auth_account(account_id: uuid.UUID) -> None:
    """Undo step 1 if step 2 fails, so no half-made users are left behind."""
    httpx.delete(f"{SUPABASE_URL}/auth/v1/admin/users/{account_id}", headers=admin_headers(), timeout=10)


@router.get("/users/new")
def new_user_form(request: Request, user: User = Depends(manager_only)):
    return templates.TemplateResponse(request, "addUser.html", {"user": user, "message": None})


@router.post("/users/new")
def create_user(
    request: Request,
    email: str = Form(...),
    password: str = Form(...),
    first_name: str = Form(...),
    last_name: str = Form(...),
    role: Role = Form(...),
    room_id: str = Form(""),  # empty when the field is left blank
    db: Session = Depends(get_db),
    user: User = Depends(manager_only),
):
    def show(message: str, code: int = 200):
        return templates.TemplateResponse(request, "addUser.html",
                                          {"user": user, "message": message}, status_code=code)

    if not SERVICE_ROLE_KEY:
        return show("SUPABASE_SERVICE_ROLE_KEY is missing in .env", 500)
    room = int(room_id) if room_id.strip().isdigit() else None
    if role is Role.tenant and room is None:
        return show("A tenant needs a room number.", 400)

    email = email.strip().lower()

    # Step 1: login account
    try:
        account_id = create_auth_account(email, password)
    except (ValueError, httpx.HTTPError) as e:
        return show(f"Could not create login: {e}", 400)

    # Step 2: profile + role, same UUID
    try:
        db.add(User(id=account_id, first_name=first_name, last_name=last_name, email=email))
        db.flush()
        if role is Role.tenant:
            db.add(Tenant(user_id=account_id, room_id=room))
        elif role is Role.manager:
            db.add(Manager(user_id=account_id))
        else:
            db.add(Worker(user_id=account_id))
        db.commit()
    except Exception as e:
        db.rollback()
        delete_auth_account(account_id)
        return show(f"Could not save user: {e}", 500)

    return show(f"{email} can now log in as {role.value}.")
