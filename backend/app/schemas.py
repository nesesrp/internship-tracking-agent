from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints

from app.models import EventType, Stage, SuggestionKind, SuggestionStatus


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


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=72)


class EmailChange(BaseModel):
    new_email: EmailStr
    password: str


class AccountDelete(BaseModel):
    password: str


# ---------- profile ----------
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class ProfileUpdate(BaseModel):
    """Only the fields sent are changed."""

    full_name: str | None = Field(default=None, max_length=255)
    university: str | None = Field(default=None, max_length=255)
    department: str | None = Field(default=None, max_length=255)
    graduation_year: int | None = Field(default=None, ge=1990, le=2100)
    target_roles: list[ShortText] | None = Field(default=None, max_length=10)
    preferred_locations: list[ShortText] | None = Field(default=None, max_length=10)


class ProfileStats(BaseModel):
    total: int
    by_stage: dict[Stage, int]
    interview_rate: int | None  # % of sent applications that reached interview or offer
    upcoming_interviews: int


class ProfileOut(BaseModel):
    email: EmailStr
    full_name: str | None
    member_since: datetime
    university: str | None
    department: str | None
    graduation_year: int | None
    target_roles: list[str]
    preferred_locations: list[str]
    has_cv: bool
    cv_updated_at: datetime | None
    stats: ProfileStats


# ---------- reminders ----------
class ReminderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    application_id: int
    kind: Literal["interview", "deadline"]
    title: str
    body: str
    fire_at: datetime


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


# ---------- agent ----------
class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=40)


class SuggestionOut(BaseModel):
    id: int
    kind: SuggestionKind
    status: SuggestionStatus
    application_id: int | None
    company: str | None
    payload: dict
    reason: str | None
    summary: str
    created_at: datetime


class ChatResponse(BaseModel):
    reply: str
    suggestions: list[SuggestionOut]


# ---------- interview prep ----------
class InterviewPrepRequest(BaseModel):
    language: Literal["tr", "en"] = "en"


class InterviewQuestion(BaseModel):
    category: Literal["technical", "behavioral", "cv", "role", "company"]
    question: str
    why: str
    tip: str


class InterviewPrepContent(BaseModel):
    summary: str
    focus_topics: list[str]
    questions: list[InterviewQuestion]
    questions_to_ask: list[str]


class InterviewPrepOut(InterviewPrepContent):
    id: int
    application_id: int
    language: str
    based_on_posting: bool
    created_at: datetime


# ---------- CV ----------
class CvTextIn(BaseModel):
    text: str = Field(min_length=50, max_length=20000)


class CvOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    filename: str | None
    text: str
    updated_at: datetime


class LanguageRequest(BaseModel):
    language: Literal["tr", "en"] = "en"


class Requirement(BaseModel):
    skill: str
    importance: Literal["required", "nice_to_have"]
    in_cv: bool
    evidence: str
    how_to_close: str


class CvMatchOut(BaseModel):
    id: int
    application_id: int
    score: int
    summary: str
    requirements: list[Requirement]
    strengths: list[str]
    created_at: datetime


class CvExperience(BaseModel):
    title: str
    organization: str
    period: str
    bullets: list[str]


class CvProject(BaseModel):
    name: str
    bullets: list[str]


class CvEducation(BaseModel):
    school: str
    degree: str
    period: str


class CvChange(BaseModel):
    change: str
    reason: str


class TailoredCvOut(BaseModel):
    id: int
    application_id: int
    language: str
    name: str
    contact: str
    headline: str
    summary: str
    skills: list[str]
    experience: list[CvExperience]
    projects: list[CvProject]
    education: list[CvEducation]
    other: list[str]
    changes: list[CvChange]
    warnings: list[str]
    created_at: datetime
