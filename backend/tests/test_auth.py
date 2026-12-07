from tests.conftest import register_and_login


def test_register_and_me(client):
    r = client.post("/auth/register", json={"email": "A@Example.com", "password": "secret123"})
    assert r.status_code == 201
    assert r.json()["email"] == "a@example.com"
    assert "hashed_password" not in r.json()

    headers = register_and_login(client, "a@example.com")
    me = client.get("/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["email"] == "a@example.com"


def test_duplicate_email_rejected(client):
    body = {"email": "x@example.com", "password": "secret123"}
    assert client.post("/auth/register", json=body).status_code == 201
    assert client.post("/auth/register", json=body).status_code == 409


def test_short_password_rejected(client):
    r = client.post("/auth/register", json={"email": "y@example.com", "password": "123"})
    assert r.status_code == 422


def test_wrong_password(client):
    client.post("/auth/register", json={"email": "z@example.com", "password": "secret123"})
    r = client.post("/auth/login", data={"username": "z@example.com", "password": "wrongpass"})
    assert r.status_code == 401


def test_protected_route_needs_token(client):
    assert client.get("/applications").status_code == 401
    bad = {"Authorization": "Bearer not-a-token"}
    assert client.get("/applications", headers=bad).status_code == 401
