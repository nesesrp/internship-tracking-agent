"""Tools the agent can call. Every tool only sees the current user's data.

Read tools return data. Write intentions go through `propose_*` tools, which
store a pending Suggestion; the backend applies it only after the user approves.
"""

import json
from datetime import date, datetime, timedelta
from typing import Any

from pydantic import BaseModel, ValidationError, field_validator
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.llm import ToolSpec
from app.models import (
    Application,
    InterviewPrep,
    Stage,
    Suggestion,
    SuggestionKind,
    SuggestionStatus,
    User,
)

STAGE_VALUES = [s.value for s in Stage]

TOOL_SPECS: list[ToolSpec] = [
    ToolSpec(
        name="list_applications",
        description="List the user's applications, optionally filtered by stage or a search text "
        "(matches company, position, location, source).",
        parameters={
            "type": "object",
            "properties": {
                "stage": {"type": "string", "enum": STAGE_VALUES},
                "search": {"type": "string"},
            },
        },
    ),
    ToolSpec(
        name="get_application",
        description="Get all details of one application, including the job posting text, notes and timeline.",
        parameters={
            "type": "object",
            "properties": {"application_id": {"type": "integer"}},
            "required": ["application_id"],
        },
    ),
    ToolSpec(
        name="upcoming_dates",
        description="Application deadlines and interviews in the next N days (and overdue deadlines).",
        parameters={
            "type": "object",
            "properties": {"days": {"type": "integer", "minimum": 1, "maximum": 90}},
        },
    ),
    ToolSpec(
        name="application_stats",
        description="Number of applications per stage and how many were applied to in the last 30 days.",
        parameters={"type": "object", "properties": {}},
    ),
    ToolSpec(
        name="get_interview_prep",
        description="Get the saved interview preparation (questions, tips, focus topics) for an application, "
        "e.g. to quiz the user or give feedback on their answers.",
        parameters={
            "type": "object",
            "properties": {"application_id": {"type": "integer"}},
            "required": ["application_id"],
        },
    ),
    ToolSpec(
        name="propose_application_update",
        description="Propose a change to an existing application (stage, interview date/time, deadline, "
        "or a note to append). The change is NOT applied: the user sees a card and approves or rejects it.",
        parameters={
            "type": "object",
            "properties": {
                "application_id": {"type": "integer"},
                "stage": {"type": "string", "enum": STAGE_VALUES},
                "interview_at": {"type": "string", "description": "ISO 8601 local date-time, e.g. 2026-12-21T14:00"},
                "deadline": {"type": "string", "description": "YYYY-MM-DD"},
                "note": {"type": "string", "description": "Short note to append to the application's notes"},
                "reason": {"type": "string", "description": "One short sentence shown to the user"},
            },
            "required": ["application_id", "reason"],
        },
    ),
    ToolSpec(
        name="propose_new_application",
        description="Propose adding a new application the user mentioned (e.g. 'I applied to X today'). "
        "Use only values the user gave; stage = the column they named (default applied only if they say they "
        "applied). Ask for the position if it is missing. Not applied until the user approves.",
        parameters={
            "type": "object",
            "properties": {
                "company": {"type": "string"},
                "position": {"type": "string"},
                "stage": {"type": "string", "enum": STAGE_VALUES},
                "source": {"type": "string"},
                "location": {"type": "string"},
                "deadline": {"type": "string", "description": "YYYY-MM-DD"},
                "interview_at": {"type": "string", "description": "ISO 8601 local date-time"},
                "reason": {"type": "string", "description": "One short sentence shown to the user"},
            },
            "required": ["company", "position", "reason"],
        },
    ),
]


# ---------- payload validation for proposals ----------
class _Dates(BaseModel):
    stage: Stage | None = None
    deadline: date | None = None
    interview_at: datetime | None = None

    @field_validator("interview_at")
    @classmethod
    def _naive(cls, v: datetime | None):
        # store wall-clock time as the user said it
        return v.replace(tzinfo=None) if v else v


class UpdatePayload(_Dates):
    note: str | None = None


class CreatePayload(_Dates):
    company: str
    position: str
    source: str | None = None
    location: str | None = None


def _summary(a: Application) -> dict[str, Any]:
    return {
        "id": a.id,
        "company": a.company,
        "position": a.position,
        "stage": a.stage.value,
        "source": a.source,
        "location": a.location,
        "applied_on": a.applied_on.isoformat() if a.applied_on else None,
        "deadline": a.deadline.isoformat() if a.deadline else None,
        "interview_at": a.interview_at.isoformat() if a.interview_at else None,
    }


def _norm(text: str) -> str:
    """Lower-case for comparing what the user wrote with what the model proposes (Turkish İ/I aware)."""
    text = text.lower().replace("\u0307", "")  # "İ".lower() leaves a combining dot
    return " ".join(text.split())


class AgentTools:
    def __init__(self, db: Session, user: User, user_text: str = ""):
        self.db = db
        self.user = user
        # everything the user wrote in this conversation; proposals may only use values from it
        self.user_text = _norm(user_text)
        self.created_suggestions: list[Suggestion] = []

    # dispatcher used by the LLM provider
    def execute(self, name: str, args: dict[str, Any]) -> dict[str, Any]:
        handler = getattr(self, f"tool_{name}", None)
        if handler is None:
            return {"error": f"Unknown tool {name}"}
        try:
            return handler(**args)
        except TypeError as e:
            return {"error": f"Bad arguments: {e}"}

    def _owned(self, application_id: Any) -> Application | None:
        try:
            app = self.db.get(Application, int(application_id))
        except (TypeError, ValueError):
            return None
        return app if app and app.user_id == self.user.id else None

    def _apps(self):
        return select(Application).where(Application.user_id == self.user.id)

    # ----- read tools -----
    def tool_list_applications(self, stage: str | None = None, search: str | None = None):
        query = self._apps()
        if stage:
            if stage not in STAGE_VALUES:
                return {"error": f"stage must be one of {STAGE_VALUES}"}
            query = query.where(Application.stage == Stage(stage))
        if search:
            like = f"%{search}%"
            query = query.where(
                or_(
                    Application.company.ilike(like),
                    Application.position.ilike(like),
                    Application.location.ilike(like),
                    Application.source.ilike(like),
                )
            )
        apps = self.db.scalars(query.order_by(Application.updated_at.desc())).all()
        return {"count": len(apps), "applications": [_summary(a) for a in apps]}

    def tool_get_application(self, application_id: int):
        app = self._owned(application_id)
        if app is None:
            return {"error": "Application not found"}
        data = _summary(app)
        data["url"] = app.url
        data["notes"] = app.notes
        data["job_posting"] = (app.description or "")[:6000] or None
        data["timeline"] = [
            {"date": e.created_at.isoformat(timespec="minutes"), "event": e.message} for e in app.events[-15:]
        ]
        return data

    def tool_upcoming_dates(self, days: int = 14):
        days = max(1, min(int(days), 90))
        today = date.today()
        until = today + timedelta(days=days)
        items = []
        for a in self.db.scalars(self._apps()):
            if a.deadline and a.deadline <= until and a.stage == Stage.saved:
                items.append(
                    {
                        "type": "deadline",
                        "date": a.deadline.isoformat(),
                        "days_left": (a.deadline - today).days,
                        "application": _summary(a),
                    }
                )
            if a.interview_at and today <= a.interview_at.date() <= until:
                items.append(
                    {
                        "type": "interview",
                        "date": a.interview_at.isoformat(timespec="minutes"),
                        "days_left": (a.interview_at.date() - today).days,
                        "application": _summary(a),
                    }
                )
        items.sort(key=lambda i: i["date"])
        return {"today": today.isoformat(), "window_days": days, "items": items}

    def tool_application_stats(self):
        apps = self.db.scalars(self._apps()).all()
        by_stage = {s.value: 0 for s in Stage}
        for a in apps:
            by_stage[a.stage.value] += 1
        month_ago = date.today() - timedelta(days=30)
        recent = sum(1 for a in apps if a.applied_on and a.applied_on >= month_ago)
        return {"total": len(apps), "by_stage": by_stage, "applied_last_30_days": recent}

    def tool_get_interview_prep(self, application_id: int):
        app = self._owned(application_id)
        if app is None:
            return {"error": "Application not found"}
        prep = self.db.scalars(
            select(InterviewPrep)
            .where(InterviewPrep.application_id == app.id)
            .order_by(InterviewPrep.created_at.desc(), InterviewPrep.id.desc())
        ).first()
        if prep is None:
            return {
                "prep": None,
                "message": "No preparation yet. The user can create it with 'Prepare for interview' "
                "on the application screen.",
            }
        return {"company": app.company, "position": app.position, "prep": prep.content}

    # ----- proposal tools (never change applications directly) -----
    def _store(self, kind: SuggestionKind, payload: dict, reason: str, app: Application | None):
        suggestion = Suggestion(
            user_id=self.user.id,
            application_id=app.id if app else None,
            kind=kind,
            payload=payload,
            reason=(reason or "")[:500],
        )
        self.db.add(suggestion)
        self.db.flush()
        self.created_suggestions.append(suggestion)
        return {
            "suggestion_id": suggestion.id,
            "status": "waiting_for_user_approval",
            "message": "A card was shown to the user. Tell them to approve it; do not say it is done.",
        }

    def tool_propose_application_update(self, application_id: int, reason: str = "", **changes):
        app = self._owned(application_id)
        if app is None:
            return {"error": "Application not found"}
        try:
            payload = UpdatePayload(**changes)
        except ValidationError as e:
            return {"error": f"Invalid values: {e.errors()[0]['msg']}"}
        data = json.loads(payload.model_dump_json(exclude_none=True))
        if not data:
            return {"error": "Nothing to change"}
        return self._store(SuggestionKind.update, data, reason, app)

    def tool_propose_new_application(self, reason: str = "", **fields):
        # guard against made-up values: the position must come from the user, not from the model
        position = _norm(str(fields.get("position", "")))
        if self.user_text and position and position not in self.user_text:
            return {
                "error": "The user did not say this position. Ask the user which position it is, "
                "then propose again with their exact words."
            }
        try:
            payload = CreatePayload(**fields)
        except ValidationError as e:
            return {"error": f"Invalid values: {e.errors()[0]['msg']}"}
        data = json.loads(payload.model_dump_json(exclude_none=True))
        return self._store(SuggestionKind.create, data, reason, None)


