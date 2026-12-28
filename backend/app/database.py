# Database connection.
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import settings

# SQLite needs this option because FastAPI works with more than one thread.
connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}
# The engine is the connection to the database. SessionLocal opens a new session from it.
engine = create_engine(settings.database_url, connect_args=connect_args)
# Opens a session: one conversation with the database.
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


# All tables in models.py are built on this class.
class Base(DeclarativeBase):
    pass


# Gives one database session to each request and closes it at the end.
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
