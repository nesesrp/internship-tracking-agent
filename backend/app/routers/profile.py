# Profile screen: personal details and statistics.
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models import Application, Profile, Resume, Stage, User
from app.schemas import ProfileOut, ProfileStats, ProfileUpdate

# Group of endpoints. All addresses in this file start with this prefix.
router = APIRouter(prefix="/profile", tags=["profile"])

# Saved is not here, because the user has not applied yet.
SENT_STAGES = (Stage.applied, Stage.interview, Stage.offer, Stage.rejected)


# Calculates the numbers on the profile screen.
def compute_stats(applications: list[Application], now: datetime | None = None) -> ProfileStats:
    """Plain code, no AI: counts per stage, interview rate and upcoming interviews."""
    now = now or datetime.now(timezone.utc)
    by_stage = {stage: 0 for stage in Stage}
    upcoming = 0
    for a in applications:
        by_stage[a.stage] += 1
        if a.interview_at is not None:
            at = a.interview_at if a.interview_at.tzinfo else a.interview_at.replace(tzinfo=timezone.utc)
            if at >= now and a.stage in (Stage.applied, Stage.interview):
                upcoming += 1
    # Interview rate = applications that reached interview or offer / all sent applications.
    sent = sum(by_stage[s] for s in SENT_STAGES)
    reached = by_stage[Stage.interview] + by_stage[Stage.offer]
    return ProfileStats(
        total=len(applications),
        by_stage=by_stage,
        interview_rate=round(100 * reached / sent) if sent else None,
        upcoming_interviews=upcoming,
    )


# Collects everything the profile screen shows.
def _profile_out(user: User, db: Session) -> ProfileOut:
    profile = user.profile or Profile()
    resume = db.scalar(select(Resume).where(Resume.user_id == user.id))
    return ProfileOut(
        email=user.email,
        full_name=user.full_name,
        member_since=user.created_at,
        university=profile.university,
        department=profile.department,
        graduation_year=profile.graduation_year,
        target_roles=profile.target_roles or [],
        preferred_locations=profile.preferred_locations or [],
        has_cv=resume is not None,
        cv_updated_at=resume.updated_at if resume else None,
        stats=compute_stats(user.applications),
    )


# Get the profile.
@router.get("", response_model=ProfileOut)
def get_profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _profile_out(user, db)


# Change the profile. Only the fields that were sent are changed.
@router.patch("", response_model=ProfileOut)
def update_profile(
    data: ProfileUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    changes = data.model_dump(exclude_unset=True)
    if "full_name" in changes:
        user.full_name = (changes.pop("full_name") or "").strip() or None
    profile = user.profile or Profile(user_id=user.id)
    for field, value in changes.items():
        if isinstance(value, str):
            value = value.strip() or None
        if field in ("target_roles", "preferred_locations"):
            value = list(dict.fromkeys(value or []))  # drop duplicates, keep order
        setattr(profile, field, value)
    user.profile = profile
    db.commit()
    db.refresh(user)
    return _profile_out(user, db)
