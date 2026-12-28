# Finds out who sent the request.
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.security import decode_access_token

# Reads the token from the request header.
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")


# Every private endpoint uses this function. A wrong or old token gives error 401.
def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> User:
    credentials_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    # Get the user id from the token.
    user_id = decode_access_token(token)
    if user_id is None:
        raise credentials_error
    # The token can be valid but the account may be deleted, so check the database too.
    user = db.get(User, user_id)
    if user is None:
        raise credentials_error
    return user
