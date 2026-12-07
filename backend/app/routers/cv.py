from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agent.cv import match_cv, tailor_cv
from app.cv_text import CvFileError, extract_text
from app.database import get_db
from app.deps import get_current_user
from app.llm import LLMProvider, LLMUnavailable, get_llm
from app.models import Application, CvMatch, Resume, TailoredCv, User
from app.schemas import CvMatchOut, CvOut, CvTextIn, LanguageRequest, TailoredCvOut

router = APIRouter(tags=["cv"])


# ---------------------------------------------------------------- the user's CV
def _resume(user: User, db: Session) -> Resume | None:
    return db.scalar(select(Resume).where(Resume.user_id == user.id))


def _save_resume(user: User, db: Session, text: str, filename: str | None) -> Resume:
    resume = _resume(user, db) or Resume(user_id=user.id)
    resume.text = text
    resume.filename = filename
    db.add(resume)
    db.commit()
    db.refresh(resume)
    return resume


@router.get("/profile/cv", response_model=CvOut)
def get_cv(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    resume = _resume(user, db)
    if resume is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No CV uploaded yet")
    return resume


@router.put("/profile/cv", response_model=CvOut)
def save_cv_text(data: CvTextIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Save pasted CV text."""
    return _save_resume(user, db, data.text.strip(), None)


@router.post("/profile/cv/upload", response_model=CvOut)
async def upload_cv(
    file: UploadFile = File(...), user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """Upload a PDF (or .txt) CV; its text is extracted and stored. The file itself is not kept."""
    data = await file.read()
    try:
        text = extract_text(file.filename or "cv", data)
    except CvFileError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(e)) from e
    return _save_resume(user, db, text, file.filename)


@router.delete("/profile/cv", status_code=status.HTTP_204_NO_CONTENT)
def delete_cv(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    resume = _resume(user, db)
    if resume:
        db.delete(resume)
        db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------- per application
def _owned(app_id: int, user: User, db: Session) -> Application:
    application = db.get(Application, app_id)
    if application is None or application.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found")
    return application


def _require_cv(user: User, db: Session) -> Resume:
    resume = _resume(user, db)
    if resume is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Upload your CV first")
    return resume


def _match_out(m: CvMatch) -> CvMatchOut:
    return CvMatchOut(id=m.id, application_id=m.application_id, score=m.score, created_at=m.created_at, **m.content)


def _tailored_out(t: TailoredCv) -> TailoredCvOut:
    return TailoredCvOut(id=t.id, application_id=t.application_id, language=t.language, created_at=t.created_at, **t.content)


def _latest(model, app_id: int, db: Session):
    return db.scalars(
        select(model).where(model.application_id == app_id).order_by(model.created_at.desc(), model.id.desc())
    ).first()


@router.get("/applications/{app_id}/cv-match", response_model=CvMatchOut)
def latest_match(app_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _owned(app_id, user, db)
    match = _latest(CvMatch, app_id, db)
    if match is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No CV match yet")
    return _match_out(match)


@router.post("/applications/{app_id}/cv-match", response_model=CvMatchOut, status_code=status.HTTP_201_CREATED)
def create_match(
    app_id: int,
    data: LanguageRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    llm: LLMProvider = Depends(get_llm),
):
    application = _owned(app_id, user, db)
    resume = _require_cv(user, db)
    result = match_cv(llm, application, resume.text, data.language)
    if not result["requirements"]:
        raise LLMUnavailable("The AI could not analyse this posting. Please try again.")
    score = result.pop("score")
    match = CvMatch(application_id=application.id, score=score, content=result)
    db.add(match)
    db.commit()
    db.refresh(match)
    return _match_out(match)


@router.get("/applications/{app_id}/tailored-cv", response_model=TailoredCvOut)
def latest_tailored(app_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _owned(app_id, user, db)
    tailored = _latest(TailoredCv, app_id, db)
    if tailored is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No tailored CV yet")
    return _tailored_out(tailored)


@router.post("/applications/{app_id}/tailored-cv", response_model=TailoredCvOut, status_code=status.HTTP_201_CREATED)
def create_tailored(
    app_id: int,
    data: LanguageRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    llm: LLMProvider = Depends(get_llm),
):
    application = _owned(app_id, user, db)
    resume = _require_cv(user, db)
    content = tailor_cv(llm, application, resume.text, data.language)
    if not content["summary"]:
        raise LLMUnavailable("The AI could not create the CV. Please try again.")
    tailored = TailoredCv(application_id=application.id, language=data.language, content=content)
    db.add(tailored)
    db.commit()
    db.refresh(tailored)
    return _tailored_out(tailored)
