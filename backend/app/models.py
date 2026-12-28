# Database tables. Each class is one table, and each field is one column (SQLAlchemy).
import enum
from datetime import date, datetime, timezone

from sqlalchemy import JSON, Date, DateTime, Enum, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


# The current time in UTC. Used for the created and updated times.
def utcnow() -> datetime:
    return datetime.now(timezone.utc)


# The five columns of the board.
class Stage(str, enum.Enum):
    saved = "saved"
    applied = "applied"
    interview = "interview"
    offer = "offer"
    rejected = "rejected"


# Types of timeline entries.
class EventType(str, enum.Enum):
    created = "created"
    stage_changed = "stage_changed"
    updated = "updated"


# A suggestion can add a new application or change an existing one.
class SuggestionKind(str, enum.Enum):
    create = "create"  # add a new application
    update = "update"  # change stage / dates / notes of an existing one


# A suggestion waits (pending) until the user approves or rejects it.
class SuggestionStatus(str, enum.Enum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"


# Users. Only the hash of the password is kept.
class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    full_name: Mapped[str | None] = mapped_column(String(255))
    hashed_password: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    # cascade: when the user is deleted, the applications are deleted too.
    applications: Mapped[list["Application"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    profile: Mapped["Profile | None"] = relationship(cascade="all, delete-orphan", uselist=False)

# School and goals of the user. One profile for each user.
class Profile(Base):
    """Extra details about the user. Kept in its own table so the users table stays unchanged."""

    __tablename__ = "profiles"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True, index=True)
    university: Mapped[str | None] = mapped_column(String(255))
    department: Mapped[str | None] = mapped_column(String(255))
    graduation_year: Mapped[int | None]
    target_roles: Mapped[list] = mapped_column(JSON, default=list)  # e.g. ["Backend Intern"]
    preferred_locations: Mapped[list] = mapped_column(JSON, default=list)  # e.g. ["İstanbul", "Remote"]
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


# One card on the board.
class Application(Base):
    __tablename__ = "applications"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Connects the record to its owner.
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)

    company: Mapped[str] = mapped_column(String(255))
    position: Mapped[str] = mapped_column(String(255))
    location: Mapped[str | None] = mapped_column(String(255))
    source: Mapped[str | None] = mapped_column(String(100))  # LinkedIn, Kariyer.net, Youthall...
    url: Mapped[str | None] = mapped_column(String(1000))
    description: Mapped[str | None] = mapped_column(Text)  # raw job posting text
    notes: Mapped[str | None] = mapped_column(Text)

    stage: Mapped[Stage] = mapped_column(Enum(Stage), default=Stage.saved, index=True)
    applied_on: Mapped[date | None] = mapped_column(Date)
    deadline: Mapped[date | None] = mapped_column(Date)
    interview_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )

    user: Mapped[User] = relationship(back_populates="applications")
    # These records belong to the card. They are deleted together with it.
    events: Mapped[list["ApplicationEvent"]] = relationship(
        back_populates="application",
        cascade="all, delete-orphan",
        order_by="ApplicationEvent.created_at",
    )
    interview_preps: Mapped[list["InterviewPrep"]] = relationship(cascade="all, delete-orphan")
    cv_matches: Mapped[list["CvMatch"]] = relationship(cascade="all, delete-orphan")
    tailored_cvs: Mapped[list["TailoredCv"]] = relationship(cascade="all, delete-orphan")


# One line in the timeline of a card.
class ApplicationEvent(Base):
    """Timeline entry for an application card (also feeds the agenda later)."""

    __tablename__ = "application_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id"), index=True)
    type: Mapped[EventType] = mapped_column(Enum(EventType))
    message: Mapped[str] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    application: Mapped[Application] = relationship(back_populates="events")


# A change the AI suggested. It waits here for the user's decision.
class Suggestion(Base):
    """A change proposed by the AI agent. Nothing is applied until the user approves it."""

    __tablename__ = "suggestions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    application_id: Mapped[int | None] = mapped_column(
        ForeignKey("applications.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[SuggestionKind] = mapped_column(Enum(SuggestionKind))
    # The suggested change as JSON, for example the new stage and the interview date.
    payload: Mapped[dict] = mapped_column(JSON)
    reason: Mapped[str | None] = mapped_column(String(500))
    status: Mapped[SuggestionStatus] = mapped_column(
        Enum(SuggestionStatus), default=SuggestionStatus.pending, index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    application: Mapped[Application | None] = relationship()


# The saved interview questions of an application.
class InterviewPrep(Base):
    """AI-generated interview preparation for one application (latest one is shown)."""

    __tablename__ = "interview_preps"

    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = mapped_column(
        ForeignKey("applications.id", ondelete="CASCADE"), index=True
    )
    language: Mapped[str] = mapped_column(String(5))
    based_on_posting: Mapped[bool] = mapped_column(default=True)
    content: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


# The text of the user's CV. The PDF file is not saved.
class Resume(Base):
    """The user's current CV as plain text (extracted from PDF or pasted)."""

    __tablename__ = "resumes"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True, index=True)
    filename: Mapped[str | None] = mapped_column(String(255))
    text: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


# Result of comparing the CV with a posting.
class CvMatch(Base):
    """CV vs. job posting comparison. The AI judges each requirement; the score is computed in code."""

    __tablename__ = "cv_matches"

    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = mapped_column(
        ForeignKey("applications.id", ondelete="CASCADE"), index=True
    )
    score: Mapped[int]
    # The whole AI answer is saved as JSON, so the AI is not called again each time.
    content: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


# The CV rewritten for one posting.
class TailoredCv(Base):
    """A CV rewritten for one posting. Only reorganises what is already in the user's CV."""

    __tablename__ = "tailored_cvs"

    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = mapped_column(
        ForeignKey("applications.id", ondelete="CASCADE"), index=True
    )
    language: Mapped[str] = mapped_column(String(5))
    content: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
