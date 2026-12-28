# Shared setup for all tests.
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app

# A database in memory. The real app.db is never touched.
engine = create_engine(
    "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
)
# Opens sessions on the test database.
TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)


# A test client with empty tables. Each test starts clean.
# The test client itself.
@pytest.fixture()
def client():
    Base.metadata.create_all(bind=engine)

    # Gives the test database instead of the real one.
    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


# Creates a user and returns the header with the token.
def register_and_login(client, email="student@example.com", password="secret123"):
    client.post("/auth/register", json={"email": email, "password": password})
    r = client.post("/auth/login", data={"username": email, "password": password})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


# Ready-to-use login for a test.
# Header with the token of the test user.
@pytest.fixture()
def auth_headers(client):
    return register_and_login(client)
