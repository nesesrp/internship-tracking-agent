# Shapes of the data that comes in and goes out (Pydantic).
# Wrong data is refused before it reaches our code, for example a short password.
# Names: ...Create / ...Update = data from the app, ...Out = data sent back to the app.
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints

from app.models import EventType, Stage, SuggestionKind, SuggestionStatus


# ---------- auth ----------
# Sign-up data. The password needs at least 8 characters.
class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)
    full_name: str | None = None


# The hash of the password is not here, so it is never sent to the phone.
class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    full_name: str | None
    created_at: datetime


# Sent to the app after a correct login.
class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


# Data for changing the password.
class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=72)


# Data for changing the email.
class EmailChange(BaseModel):
    new_email: EmailStr
    password: str


# The password is needed to delete the account.
class AccountDelete(BaseModel):
    password: str


# ---------- profile ----------
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


# Profile fields the user can change.
class ProfileUpdate(BaseModel):
    """Only the fields sent are changed."""

    full_name: str | None = Field(default=None, max_length=255)
    university: str | None = Field(default=None, max_length=255)
    department: str | None = Field(default=None, max_length=255)
    graduation_year: int | None = Field(default=None, ge=1990, le=2100)
    target_roles: list[ShortText] | None = Field(default=None, max_length=10)
    preferred_locations: list[ShortText] | None = Field(default=None, max_length=10)


# Numbers on the profile screen.
class ProfileStats(BaseModel):
    total: int
    by_stage: dict[Stage, int]
    interview_rate: int | None  # % of sent applications that reached interview or offer
    upcoming_interviews: int


# Everything the profile screen shows.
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
# One reminder for the phone. fire_at is the time it arrives.
class ReminderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    application_id: int
    kind: Literal["interview", "deadline"]
    title: str
    body: str
    fire_at: datetime


# ---------- applications ----------
# Fields that adding and showing an application have in common.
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


# New card. If no stage is given, it goes to Saved.
class ApplicationCreate(ApplicationBase):
    stage: Stage = Stage.saved


# Fields that can be changed later.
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


# Used when a card is moved to another stage.
class StageUpdate(BaseModel):
    stage: Stage


# One application as it is sent to the app.
class ApplicationOut(ApplicationBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    stage: Stage
    created_at: datetime
    updated_at: datetime


# One line of the timeline.
class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    type: EventType
    message: str
    created_at: datetime


# The board: a list of cards for each stage.
BoardOut = dict[Stage, list[ApplicationOut]]


# ---------- agent ----------
# One chat message, from the user or the assistant.
class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


# The app sends the last messages of the chat, at most 40.
class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=40)


# Data for the card with the Approve and Reject buttons.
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


# The answer of the assistant with its suggestions.
class ChatResponse(BaseModel):
    reply: str
    suggestions: list[SuggestionOut]


# ---------- interview prep ----------
# Request for new questions. The language is English if nothing is sent.
class InterviewPrepRequest(BaseModel):
    language: Literal["tr", "en"] = "en"


# One question with its reason (why) and answer tip.
class InterviewQuestion(BaseModel):
    category: Literal["technical", "behavioral", "cv", "role", "company"]
    question: str
    why: str
    tip: str


# All parts of an interview preparation.
class InterviewPrepContent(BaseModel):
    summary: str
    focus_topics: list[str]
    questions: list[InterviewQuestion]
    questions_to_ask: list[str]


# The saved preparation with its id and date.
class InterviewPrepOut(InterviewPrepContent):
    id: int
    application_id: int
    language: str
    based_on_posting: bool
    created_at: datetime


# ---------- CV ----------
# A pasted CV. It needs at least 50 characters.
class CvTextIn(BaseModel):
    text: str = Field(min_length=50, max_length=20000)


# The saved CV text.
class CvOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    filename: str | None
    text: str
    updated_at: datetime


# Language of the AI answer. English if nothing is sent.
class LanguageRequest(BaseModel):
    language: Literal["tr", "en"] = "en"


# One requirement of the posting: is it in the CV, and how can it be closed?
class Requirement(BaseModel):
    skill: str
    importance: Literal["required", "nice_to_have"]
    in_cv: bool
    evidence: str
    how_to_close: str


# The match result with the score.
class CvMatchOut(BaseModel):
    id: int
    application_id: int
    score: int
    summary: str
    requirements: list[Requirement]
    strengths: list[str]
    created_at: datetime


# One job in the CV.
class CvExperience(BaseModel):
    title: str
    organization: str
    period: str
    bullets: list[str]


# One project in the CV.
class CvProject(BaseModel):
    name: str
    bullets: list[str]


# One school in the CV.
class CvEducation(BaseModel):
    school: str
    degree: str
    period: str


# One change in the new CV and the reason for it.
class CvChange(BaseModel):
    change: str
    reason: str


# The CV rewritten for one posting. `warnings` lists skills that may be made up.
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
