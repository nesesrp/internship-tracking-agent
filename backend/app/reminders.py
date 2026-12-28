"""Reminder rules for interviews and application deadlines.

Plain code, no AI. The backend decides *what* to remind and *when*; the phone schedules the
returned list as local notifications (they also fire when the app is closed).
"""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from app.models import Application, Stage

INTERVIEW_STAGES = (Stage.applied, Stage.interview)
DEADLINE_DAYS_BEFORE = (3, 1, 0)  # remind 3 days before, 1 day before and on the day
DEADLINE_HOUR = time(9, 0)  # deadline reminders go out at 09:00 local time
HORIZON = timedelta(days=60)
MAX_REMINDERS = 60  # iOS keeps at most 64 scheduled notifications per app

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


@dataclass
class Reminder:
    id: str
    application_id: int
    kind: str  # "interview" | "deadline"
    title: str
    body: str
    fire_at: datetime  # UTC


def _as_utc(value: datetime) -> datetime:
    # SQLite gives back naive datetimes; they are stored as UTC
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _day_month(d: date) -> str:
    return f"{d.day} {MONTHS[d.month - 1]}"


def _interview_texts(app: Application, local: datetime, hours_before: int) -> tuple[str, str]:
    clock = local.strftime("%H:%M")
    if hours_before == 24:
        return "Interview tomorrow 🗓", f"{app.company} · {app.position}, tomorrow at {clock}. Have a look at your prep questions."
    return "Interview in 1 hour 🎯", f"{app.company} at {clock}. Good luck!"


def _deadline_texts(app: Application, days_left: int) -> tuple[str, str]:
    title = (
        f"{app.company}: last day to apply ⏰"
        if days_left == 0
        else f"{app.company}: {days_left} day{'s' if days_left > 1 else ''} left to apply ⏰"
    )
    return title, f"The deadline for {app.position} is {_day_month(app.deadline)}. You haven't applied yet."


def build_reminders(
    applications: list[Application],
    now: datetime,
    tz: ZoneInfo,
    interviews: bool = True,
    deadlines: bool = True,
    past: timedelta = timedelta(0),
) -> list[Reminder]:
    """Reminders from `now - past` up to the horizon, soonest first.

    past=0 gives only the ones still to be scheduled; the in-app list also asks for recent ones.
    """
    now = _as_utc(now)
    out: list[Reminder] = []

    for app in applications:
        if interviews and app.interview_at is not None and app.stage in INTERVIEW_STAGES:
            at = _as_utc(app.interview_at)
            local = at.astimezone(tz)
            for hours in (24, 1):
                title, body = _interview_texts(app, local, hours)
                out.append(Reminder(f"interview-{hours}h-{app.id}", app.id, "interview", title, body, at - timedelta(hours=hours)))

        # only postings not applied to yet: once applied, the deadline no longer matters
        if deadlines and app.deadline is not None and app.stage == Stage.saved:
            for days in DEADLINE_DAYS_BEFORE:
                day = app.deadline - timedelta(days=days)
                fire = datetime.combine(day, DEADLINE_HOUR, tzinfo=tz).astimezone(timezone.utc)
                title, body = _deadline_texts(app, days)
                out.append(Reminder(f"deadline-{days}d-{app.id}", app.id, "deadline", title, body, fire))

    selected = [r for r in out if now - past < r.fire_at <= now + HORIZON]
    selected.sort(key=lambda r: r.fire_at)
    return selected[:MAX_REMINDERS]
