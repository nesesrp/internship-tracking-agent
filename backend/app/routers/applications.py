from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models import Application, ApplicationEvent, EventType, Stage, User
from app.schemas import (
    ApplicationCreate,
    ApplicationOut,
    ApplicationUpdate,
    BoardOut,
    EventOut,
    StageUpdate,
)

router = APIRouter(prefix="/applications", tags=["applications"])


def _get_owned(app_id: int, user: User, db: Session) -> Application:
    application = db.get(Application, app_id)
    # 404 for other users' applications too, so ids are not leaked
    if application is None or application.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found")
    return application


def _log(application: Application, type_: EventType, message: str) -> None:
    application.events.append(ApplicationEvent(type=type_, message=message))


@router.get("", response_model=list[ApplicationOut])
def list_applications(
    stage: Stage | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = select(Application).where(Application.user_id == user.id)
    if stage is not None:
        query = query.where(Application.stage == stage)
    return db.scalars(query.order_by(Application.updated_at.desc())).all()


@router.get("/board", response_model=BoardOut)
def board(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Applications grouped by stage, in Kanban column order."""
    columns: dict[Stage, list[Application]] = {stage: [] for stage in Stage}
    apps = db.scalars(
        select(Application)
        .where(Application.user_id == user.id)
        .order_by(Application.updated_at.desc())
    )
    for application in apps:
        columns[application.stage].append(application)
    return columns


@router.post("", response_model=ApplicationOut, status_code=status.HTTP_201_CREATED)
def create_application(
    data: ApplicationCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    application = Application(**data.model_dump(), user_id=user.id)
    if application.stage == Stage.applied and application.applied_on is None:
        application.applied_on = date.today()
    _log(application, EventType.created, f"Added {data.position} at {data.company} ({data.stage.value})")
    db.add(application)
    db.commit()
    db.refresh(application)
    return application


@router.get("/{app_id}", response_model=ApplicationOut)
def get_application(app_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _get_owned(app_id, user, db)


@router.patch("/{app_id}", response_model=ApplicationOut)
def update_application(
    app_id: int,
    data: ApplicationUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    application = _get_owned(app_id, user, db)
    changes = data.model_dump(exclude_unset=True)
    for field, value in changes.items():
        setattr(application, field, value)
    if changes:
        _log(application, EventType.updated, "Updated: " + ", ".join(sorted(changes)))
    db.commit()
    db.refresh(application)
    return application


@router.patch("/{app_id}/stage", response_model=ApplicationOut)
def change_stage(
    app_id: int,
    data: StageUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    application = _get_owned(app_id, user, db)
    old = application.stage
    if data.stage != old:
        application.stage = data.stage
        if data.stage == Stage.applied and application.applied_on is None:
            application.applied_on = date.today()
        _log(application, EventType.stage_changed, f"Stage: {old.value} → {data.stage.value}")
        db.commit()
        db.refresh(application)
    return application


@router.delete("/{app_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_application(app_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.delete(_get_owned(app_id, user, db))
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{app_id}/events", response_model=list[EventOut])
def list_events(app_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _get_owned(app_id, user, db).events
