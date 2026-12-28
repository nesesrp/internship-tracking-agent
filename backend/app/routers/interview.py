# Endpoints for interview preparation.
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agent.interview import generate_interview_questions
from app.database import get_db
from app.deps import get_current_user
from app.llm import LLMProvider, LLMUnavailable, get_llm
from app.models import Application, InterviewPrep, Resume, User
from app.schemas import InterviewPrepOut, InterviewPrepRequest

# Group of endpoints. All addresses in this file start with this prefix.
router = APIRouter(prefix="/applications/{app_id}/interview-prep", tags=["interview prep"])


# The application must belong to the user.
def _owned(app_id: int, user: User, db: Session) -> Application:
    application = db.get(Application, app_id)
    if application is None or application.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found")
    return application


# Prepares the saved questions for the app.
def _out(prep: InterviewPrep) -> InterviewPrepOut:
    return InterviewPrepOut(
        id=prep.id,
        application_id=prep.application_id,
        language=prep.language,
        based_on_posting=prep.based_on_posting,
        created_at=prep.created_at,
        **prep.content,
    )


# Get the last saved preparation. The AI is not called.
@router.get("", response_model=InterviewPrepOut)
def latest_prep(app_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _owned(app_id, user, db)
    prep = db.scalars(
        select(InterviewPrep)
        .where(InterviewPrep.application_id == app_id)
        .order_by(InterviewPrep.created_at.desc(), InterviewPrep.id.desc())
    ).first()
    if prep is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No interview preparation yet")
    return _out(prep)


# Create new questions with the AI and save them.
@router.post("", response_model=InterviewPrepOut, status_code=status.HTTP_201_CREATED)
def create_prep(
    app_id: int,
    data: InterviewPrepRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    llm: LLMProvider = Depends(get_llm),
):
    """Generate interview questions from the job posting (AI) and save them."""
    application = _owned(app_id, user, db)
    # If there is a CV, the AI also asks about it.
    resume = db.scalar(select(Resume).where(Resume.user_id == user.id))
    content = generate_interview_questions(llm, application, data.language, resume.text if resume else None)
    if not content["questions"]:
        raise LLMUnavailable("The AI could not produce questions. Please try again.")
    prep = InterviewPrep(
        application_id=application.id,
        language=data.language,
        based_on_posting=bool((application.description or "").strip()),
        content=content,
    )
    db.add(prep)
    db.commit()
    db.refresh(prep)
    return _out(prep)
