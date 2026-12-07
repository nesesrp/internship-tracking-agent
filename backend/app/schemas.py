from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models import EventType, Stage


# ---------- auth ----------
class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)
    full_name: str | None = None


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    full_name: str | None
    created_at: datetime


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


# ---------- applications ----------
class ApplicationBase(BaseModel):
    company: str = Field(min_length=1, max_length=255)
    position: str = Field(min_length=1, max_length=255)
    location: str | None = None
    source: str | None = None
    url: str | None = None
    description: str | None = None
    notes: str | None = None
    applied_on: date | None = None
    deadline: date | None = None
    interview_at: datetime | None = None


class ApplicationCreate(ApplicationBase):
    stage: Stage = Stage.saved


class ApplicationUpdate(BaseModel):
    """All fields optional; only the ones sent are changed. Stage has its own endpoint."""

    company: str | None = Field(default=None, min_length=1, max_length=255)
    position: str | None = Field(default=None, min_length=1, max_length=255)
    location: str | None = None
    source: str | None = None
    url: str | None = None
    description: str | None = None
    notes: str | None = None
    applied_on: date | None = None
    deadline: date | None = None
    interview_at: datetime | None = None


class StageUpdate(BaseModel):
    stage: Stage


class ApplicationOut(ApplicationBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    stage: Stage
    created_at: datetime
    updated_at: datetime


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    type: EventType
    message: str
    created_at: datetime


BoardOut = dict[Stage, list[ApplicationOut]]
