# Tests for the profile, the statistics and the account.
from datetime import datetime, timedelta, timezone

from app.agent.assistant import profile_summary
from app.models import Application, Profile, Stage, User
from app.routers.profile import compute_stats
from tests.conftest import register_and_login


# A new user has an empty profile.
def test_profile_starts_empty(client, auth_headers):
    r = client.get("/profile", headers=auth_headers)
    assert r.status_code == 200
    body = r.json()
    assert body["email"] == "student@example.com"
    assert body["university"] is None
    assert body["target_roles"] == []
    assert body["has_cv"] is False
    assert body["stats"]["total"] == 0
    assert body["stats"]["interview_rate"] is None


# Fields that were not sent stay the same.
def test_update_profile_only_changes_sent_fields(client, auth_headers):
    r = client.patch(
        "/profile",
        json={
            "full_name": "  Deniz Kaya ",
            "university": "Örnek Üniversitesi",
            "graduation_year": 2027,
            "target_roles": ["Backend Intern", "Backend Intern", " Data Intern "],
        },
        headers=auth_headers,
    )
    assert r.status_code == 200
    body = r.json()
    assert body["full_name"] == "Deniz Kaya"
    assert body["target_roles"] == ["Backend Intern", "Data Intern"]

    r = client.patch("/profile", json={"department": "Computer Engineering"}, headers=auth_headers)
    body = r.json()
    assert body["department"] == "Computer Engineering"
    assert body["university"] == "Örnek Üniversitesi"  # untouched


# Wrong values are refused.
def test_profile_validation(client, auth_headers):
    assert client.patch("/profile", json={"graduation_year": 1800}, headers=auth_headers).status_code == 422
    assert client.patch("/profile", json={"target_roles": ["x"] * 11}, headers=auth_headers).status_code == 422


# The profile needs a login.
def test_profile_requires_login(client):
    assert client.get("/profile").status_code == 401


# The interview rate and the numbers are correct.
def test_stats_are_computed_in_code():
    now = datetime(2026, 12, 21, tzinfo=timezone.utc)
    apps = [
        Application(stage=Stage.saved),
        Application(stage=Stage.applied),
        Application(stage=Stage.applied),
        Application(stage=Stage.interview, interview_at=now + timedelta(days=2)),
        Application(stage=Stage.interview, interview_at=(now - timedelta(days=1)).replace(tzinfo=None)),
        Application(stage=Stage.rejected),
    ]
    stats = compute_stats(apps, now)
    assert stats.total == 6
    assert stats.by_stage[Stage.applied] == 2
    assert stats.interview_rate == 40  # 2 of 5 sent applications reached interview
    assert stats.upcoming_interviews == 1


# The profile shows the numbers and if there is a CV.
def test_profile_stats_and_cv_flag(client, auth_headers):
    client.post("/applications", json={"company": "A", "position": "P", "stage": "applied"}, headers=auth_headers)
    client.post("/applications", json={"company": "B", "position": "P", "stage": "interview"}, headers=auth_headers)
    client.put("/profile/cv", json={"text": "Deniz Kaya, Python, React. " * 5}, headers=auth_headers)
    body = client.get("/profile", headers=auth_headers).json()
    assert body["stats"]["total"] == 2
    assert body["stats"]["interview_rate"] == 50
    assert body["has_cv"] is True


# The password can be changed with the current one.
def test_change_password(client, auth_headers):
    r = client.post(
        "/auth/change-password",
        json={"current_password": "wrong-one", "new_password": "newsecret1"},
        headers=auth_headers,
    )
    assert r.status_code == 400
    r = client.post(
        "/auth/change-password",
        json={"current_password": "secret123", "new_password": "newsecret1"},
        headers=auth_headers,
    )
    assert r.status_code == 204
    old = client.post("/auth/login", data={"username": "student@example.com", "password": "secret123"})
    new = client.post("/auth/login", data={"username": "student@example.com", "password": "newsecret1"})
    assert old.status_code == 401
    assert new.status_code == 200


# Deleting the account deletes all its data.
def test_delete_account_removes_all_data(client, auth_headers):
    other = register_and_login(client, email="other@example.com")
    client.post("/applications", json={"company": "A", "position": "P"}, headers=auth_headers)
    client.post("/applications", json={"company": "Kept", "position": "P"}, headers=other)
    client.put("/profile/cv", json={"text": "Deniz Kaya, Python, React. " * 5}, headers=auth_headers)
    client.patch("/profile", json={"university": "X"}, headers=auth_headers)

    r = client.request("DELETE", "/auth/me", json={"password": "wrong-one"}, headers=auth_headers)
    assert r.status_code == 400
    r = client.request("DELETE", "/auth/me", json={"password": "secret123"}, headers=auth_headers)
    assert r.status_code == 204

    assert client.get("/profile", headers=auth_headers).status_code == 401
    login = client.post("/auth/login", data={"username": "student@example.com", "password": "secret123"})
    assert login.status_code == 401
    # the other user's data is untouched
    assert [a["company"] for a in client.get("/applications", headers=other).json()] == ["Kept"]


# The profile is given to the assistant as short lines.
def test_profile_summary_for_assistant():
    user = User(email="a@b.c", hashed_password="x")
    assert profile_summary(user) == ""
    user.profile = Profile(
        university="Örnek Üniversitesi",
        department="Computer Engineering",
        graduation_year=2027,
        target_roles=["Backend Intern"],
        preferred_locations=[],
    )
    text = profile_summary(user)
    assert "Örnek Üniversitesi, Computer Engineering (graduating 2027)" in text
    assert "Target roles: Backend Intern" in text
    assert "Preferred locations" not in text


# The email can be changed with the password.
def test_change_email(client, auth_headers):
    register_and_login(client, email="taken@example.com")
    bad_pw = client.post("/auth/change-email", json={"new_email": "new@example.com", "password": "nope-nope"}, headers=auth_headers)
    assert bad_pw.status_code == 400
    taken = client.post("/auth/change-email", json={"new_email": "Taken@example.com", "password": "secret123"}, headers=auth_headers)
    assert taken.status_code == 409
    invalid = client.post("/auth/change-email", json={"new_email": "not-an-email", "password": "secret123"}, headers=auth_headers)
    assert invalid.status_code == 422

    r = client.post("/auth/change-email", json={"new_email": "New@Example.com", "password": "secret123"}, headers=auth_headers)
    assert r.status_code == 200
    assert r.json()["email"] == "new@example.com"
    assert client.get("/profile", headers=auth_headers).json()["email"] == "new@example.com"  # same session keeps working
    login = client.post("/auth/login", data={"username": "new@example.com", "password": "secret123"})
    assert login.status_code == 200
