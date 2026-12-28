from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.deps import get_current_user
from app.models import User
from app.reminders import build_reminders
from app.schemas import ReminderOut

router = APIRouter(prefix="/reminders", tags=["reminders"])


@router.get("", response_model=list[ReminderOut])
def list_reminders(
    tz: str = Query("Europe/Istanbul", description="IANA time zone of the device, e.g. Europe/Istanbul"),
    interviews: bool = True,
    deadlines: bool = True,
    past_days: int = Query(0, ge=0, le=30, description="Also return reminders from the last N days"),
    user: User = Depends(get_current_user),
):
    """Interview and deadline reminders. The app schedules the upcoming ones as local notifications
    and shows recent + upcoming ones in its notifications screen."""
    try:
        zone = ZoneInfo(tz)
    except (ZoneInfoNotFoundError, ValueError):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Unknown time zone: {tz}")
    return build_reminders(
        user.applications,
        now=datetime.now(timezone.utc),
        tz=zone,
        interviews=interviews,
        deadlines=deadlines,
        past=timedelta(days=past_days),
    )
