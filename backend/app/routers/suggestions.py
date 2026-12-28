# Approve and Reject. The suggestions of the AI become real changes only here.
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models import (
    Application,
    EventType,
    Stage,
    Suggestion,
    SuggestionKind,
    SuggestionStatus,
    User,
    utcnow,
)
from app.schemas import SuggestionOut
from app.services import change_stage, log_event

# Group of endpoints. All addresses in this file start with this prefix.
router = APIRouter(prefix="/suggestions", tags=["agent"])

# Names of the stages for the card text.
STAGE_LABEL = {s.value: s.value.capitalize() for s in Stage}


# Writes a date with the time, for the card text.
def _fmt_dt(value: str) -> str:
    return datetime.fromisoformat(value).strftime("%d %b %Y %H:%M")


# Writes a date without the time.
def _fmt_d(value: str) -> str:
    return date.fromisoformat(value).strftime("%d %b %Y")


# Makes the short text on the approval card.
def describe(s: Suggestion) -> str:
    """Human-readable one-liner shown on the approval card."""
    p = s.payload
    parts: list[str] = []
    if s.kind == SuggestionKind.create:
        parts.append(f"Add {p['position']} at {p['company']}")
        if p.get("stage"):
            parts.append(f"as {STAGE_LABEL[p['stage']]}")
    else:
        name = s.application.company if s.application else "application"
        if p.get("stage"):
            parts.append(f"Move {name} to {STAGE_LABEL[p['stage']]}")
        else:
            parts.append(f"Update {name}")
    if p.get("interview_at"):
        parts.append(f"· interview {_fmt_dt(p['interview_at'])}")
    if p.get("deadline"):
        parts.append(f"· deadline {_fmt_d(p['deadline'])}")
    if p.get("note"):
        parts.append(f"· note: “{p['note']}”")
    return " ".join(parts)


# Prepares a suggestion for the app.
def to_out(s: Suggestion) -> SuggestionOut:
    return SuggestionOut(
        id=s.id,
        kind=s.kind,
        status=s.status,
        application_id=s.application_id,
        company=s.application.company if s.application else s.payload.get("company"),
        payload=s.payload,
        reason=s.reason,
        summary=describe(s),
        created_at=s.created_at,
    )


# Finds the suggestion. It must belong to the user and still be waiting.
def _get_pending(suggestion_id: int, user: User, db: Session) -> Suggestion:
    s = db.get(Suggestion, suggestion_id)
    if s is None or s.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Suggestion not found")
    # Already answered: error 409, so a change is never applied twice.
    if s.status != SuggestionStatus.pending:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Suggestion already {s.status.value}")
    return s


# Makes the real change in the database after the user approves.
def _apply(s: Suggestion, user: User, db: Session) -> Application:
    p = s.payload
    interview_at = datetime.fromisoformat(p["interview_at"]) if p.get("interview_at") else None
    deadline = date.fromisoformat(p["deadline"]) if p.get("deadline") else None

    # Case 1: add a new application.
    if s.kind == SuggestionKind.create:
        app = Application(
            user_id=user.id,
            company=p["company"],
            position=p["position"],
            source=p.get("source"),
            location=p.get("location"),
            stage=Stage(p.get("stage", "saved")),
            deadline=deadline,
            interview_at=interview_at,
        )
        if app.stage == Stage.applied:
            app.applied_on = date.today()
        log_event(app, EventType.created, f"Added {app.position} at {app.company} (agent suggestion approved)")
        db.add(app)
        db.flush()
        s.application_id = app.id
        return app

    # Case 2: change an application that already exists.
    app = s.application
    if app is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "The application no longer exists")
    changed: list[str] = []
    if interview_at:
        app.interview_at = interview_at
        changed.append("interview date")
    if deadline:
        app.deadline = deadline
        changed.append("deadline")
    if p.get("note"):
        app.notes = f"{app.notes}\n{p['note']}" if app.notes else p["note"]
        changed.append("notes")
    if changed:
        log_event(app, EventType.updated, "Updated: " + ", ".join(changed) + " (agent suggestion approved)")
    if p.get("stage"):
        change_stage(app, Stage(p["stage"]), note="agent suggestion approved")
    return app


# Lists the waiting suggestions.
@router.get("", response_model=list[SuggestionOut])
def list_suggestions(
    status_: SuggestionStatus | None = Query(SuggestionStatus.pending, alias="status"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = select(Suggestion).where(Suggestion.user_id == user.id)
    if status_ is not None:
        query = query.where(Suggestion.status == status_)
    return [to_out(s) for s in db.scalars(query.order_by(Suggestion.created_at.desc()))]


# The user tapped Approve: make the change and save it.
@router.post("/{suggestion_id}/approve", response_model=SuggestionOut)
def approve(suggestion_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = _get_pending(suggestion_id, user, db)
    _apply(s, user, db)
    s.status = SuggestionStatus.approved
    s.resolved_at = utcnow()
    db.commit()
    db.refresh(s)
    return to_out(s)


# The user tapped Reject: only the status changes, the application stays the same.
@router.post("/{suggestion_id}/reject", response_model=SuggestionOut)
def reject(suggestion_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = _get_pending(suggestion_id, user, db)
    s.status = SuggestionStatus.rejected
    s.resolved_at = utcnow()
    db.commit()
    db.refresh(s)
    return to_out(s)
