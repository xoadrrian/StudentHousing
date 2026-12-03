import enum
import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import BigInteger, Date, DateTime, ForeignKey, Integer, Numeric, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database import Base


class Role(str, enum.Enum):
    tenant = "tenant"
    manager = "manager"
    worker = "worker"


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    first_name: Mapped[str] = mapped_column(String(50))
    last_name: Mapped[str] = mapped_column(String(50))
    email: Mapped[str] = mapped_column(String(254), unique=True)

    tenant: Mapped["Tenant | None"] = relationship(back_populates="user", lazy="selectin")
    manager: Mapped["Manager | None"] = relationship(back_populates="user", lazy="selectin")
    worker: Mapped["Worker | None"] = relationship(back_populates="user", lazy="selectin")

    @property
    def role(self) -> Role | None:
        if self.manager is not None:
            return Role.manager
        if self.worker is not None:
            return Role.worker
        if self.tenant is not None:
            return Role.tenant
        return None


class Tenant(Base):
    __tablename__ = "tenant"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)

    room_id: Mapped[int] = mapped_column(Integer)

    user: Mapped[User] = relationship(back_populates="tenant")


class Manager(Base):
    __tablename__ = "manager"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)

    user: Mapped[User] = relationship(back_populates="manager")


class Worker(Base):
    __tablename__ = "worker"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)

    user: Mapped[User] = relationship(back_populates="worker")


class SensorReading(Base):
    __tablename__ = "sensor_reading"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    room_id: Mapped[int]
    measured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    co2_ppm: Mapped[int | None]
    temperature_c: Mapped[Decimal | None] = mapped_column(Numeric)
    humidity_pct: Mapped[Decimal | None] = mapped_column(Numeric)

class Ticket(Base):
    __tablename__ = "ticket"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    tenant_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    worker_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    title: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(String(2000))
    status: Mapped[str] = mapped_column(String(20))
    category: Mapped[str] = mapped_column(String(20), default="repair")  # "repair" or "community"
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Message(Base):
    __tablename__ = "message"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    ticket_id: Mapped[int] = mapped_column(ForeignKey("ticket.id", ondelete="CASCADE"))
    sender_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    body: Mapped[str] = mapped_column(String(2000))
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Building(Base):
    __tablename__ = "building"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    street: Mapped[str] = mapped_column(String(100))
    city: Mapped[str] = mapped_column(String(60))
    postal_code: Mapped[str] = mapped_column(String(10))
    manager_id: Mapped[uuid.UUID] = mapped_column(Uuid)


class TicketPhoto(Base):
    __tablename__ = "ticket_photo"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    ticket_id: Mapped[int] = mapped_column(ForeignKey("ticket.id"))
    storage_path: Mapped[str] = mapped_column(String(255))
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    

class Room(Base):
    __tablename__ = "room"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    building_id: Mapped[int] = mapped_column(Integer)
    number: Mapped[str] = mapped_column(String(10))

class SupplyItem(Base):
    __tablename__ = "supply_item"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    building_id: Mapped[int] = mapped_column(Integer)
    name: Mapped[str] = mapped_column(String(60))
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    responsible_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    status: Mapped[str] = mapped_column(String(20), default="in_stock")
    members: Mapped[list["SupplyItemMember"]] = relationship(
        order_by="SupplyItemMember.position",
        cascade="all, delete-orphan",
        lazy="selectin",
    )

class SupplyItemMember(Base):
    __tablename__ = "supply_item_member"

    item_id: Mapped[int] = mapped_column(ForeignKey("supply_item.id", ondelete="CASCADE"), primary_key=True)
    tenant_id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    position: Mapped[int] = mapped_column(Integer)

#Chores tables
class Chore(Base):
    __tablename__ = "chore"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    building_id: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(60))
    weekdays: Mapped[str] = mapped_column(String(20), default="")
    
    members: Mapped[list["ChoreMember"]] = relationship(
        order_by="ChoreMember.position",
        cascade="all, delete-orphan",
        lazy="selectin",
    )
    turns: Mapped[list["ChoreAssignment"]] = relationship(
        order_by="ChoreAssignment.due_date",
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class ChoreMember(Base):
    __tablename__ = "chore_member"

    chore_id: Mapped[int] = mapped_column(ForeignKey("chore.id", ondelete="CASCADE"), primary_key=True)
    tenant_id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    position: Mapped[int] = mapped_column(Integer)


class ChoreAssignment(Base):
    __tablename__ = "chore_assignment"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    chore_id: Mapped[int] = mapped_column(ForeignKey("chore.id", ondelete="CASCADE"))
    tenant_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    due_date: Mapped[date] = mapped_column(Date)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))