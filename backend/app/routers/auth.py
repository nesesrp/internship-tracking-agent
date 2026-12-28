# Sign-up, login and account actions.
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models import Resume, Suggestion, User
from app.schemas import AccountDelete, EmailChange, PasswordChange, Token, UserCreate, UserOut
from app.security import create_access_token, hash_password, verify_password

# Group of endpoints. All addresses in this file start with this prefix.
router = APIRouter(prefix="/auth", tags=["auth"])


# Sign up. The same email cannot be used twice.
@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(data: UserCreate, db: Session = Depends(get_db)):
    email = data.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")
    user = User(email=email, full_name=data.full_name, hashed_password=hash_password(data.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


# Log in: check the password and give a token.
@router.post("/login", response_model=Token)
def login(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    """OAuth2 form login: put the email in the `username` field."""
    user = db.scalar(select(User).where(User.email == form.username.lower()))
    # Same message for both cases, so nobody can learn which emails exist.
    if user is None or not verify_password(form.password, user.hashed_password):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")
    return Token(access_token=create_access_token(user.id))


# Information about the logged-in user.
@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


# Change the password. The current one is needed.
@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(
    data: PasswordChange, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    if not verify_password(data.current_password, user.hashed_password):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Current password is incorrect")
    user.hashed_password = hash_password(data.new_password)
    db.commit()


# Change the email. The password is needed.
@router.post("/change-email", response_model=UserOut)
def change_email(data: EmailChange, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The email is the login name, so changing it needs the password."""
    if not verify_password(data.password, user.hashed_password):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Password is incorrect")
    email = data.new_email.lower()
    if email != user.email and db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")
    user.email = email
    db.commit()
    db.refresh(user)
    return user


# Delete the account with all its data.
@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    data: AccountDelete, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """Deletes the account and everything stored for it (KVKK: right to erasure)."""
    if not verify_password(data.password, user.hashed_password):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Password is incorrect")
    db.execute(delete(Suggestion).where(Suggestion.user_id == user.id))
    db.execute(delete(Resume).where(Resume.user_id == user.id))
    db.delete(user)  # applications (with their events, preps, CV results) and profile cascade
    db.commit()
