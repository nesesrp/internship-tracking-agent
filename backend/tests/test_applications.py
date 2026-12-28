# Tests for the board and the applications.
from datetime import date

from tests.conftest import register_and_login


# Helper: adds an application.
def create(client, headers, **extra):
    body = {"company": "Nova Yazılım", "position": "Software Intern", **extra}
    r = client.post("/applications", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


# An added application is in the list.
def test_create_and_list(client, auth_headers):
    app = create(client, auth_headers)
    assert app["stage"] == "saved"
    r = client.get("/applications", headers=auth_headers)
    assert [a["id"] for a in r.json()] == [app["id"]]


# The application date is filled in by itself.
def test_created_as_applied_sets_applied_on(client, auth_headers):
    app = create(client, auth_headers, stage="applied")
    assert app["applied_on"] == date.today().isoformat()


# Moving a card writes a line to the timeline.
def test_stage_change_logs_event(client, auth_headers):
    app = create(client, auth_headers)
    r = client.patch(f"/applications/{app['id']}/stage", json={"stage": "interview"}, headers=auth_headers)
    assert r.status_code == 200
    assert r.json()["stage"] == "interview"

    events = client.get(f"/applications/{app['id']}/events", headers=auth_headers).json()
    assert [e["type"] for e in events] == ["created", "stage_changed"]
    assert "saved → interview" in events[-1]["message"]


# An unknown stage name is refused.
def test_invalid_stage_rejected(client, auth_headers):
    app = create(client, auth_headers)
    r = client.patch(f"/applications/{app['id']}/stage", json={"stage": "hired"}, headers=auth_headers)
    assert r.status_code == 422


# Cards are in the correct columns.
def test_board_groups_by_stage(client, auth_headers):
    create(client, auth_headers)
    create(client, auth_headers, company="Kuzey Teknoloji", stage="applied")
    board = client.get("/applications/board", headers=auth_headers).json()
    assert list(board) == ["saved", "applied", "interview", "offer", "rejected"]
    assert len(board["saved"]) == 1 and len(board["applied"]) == 1


# The list can be filtered by stage.
def test_filter_by_stage(client, auth_headers):
    create(client, auth_headers)
    create(client, auth_headers, company="Kuzey Teknoloji", stage="applied")
    r = client.get("/applications?stage=applied", headers=auth_headers)
    assert [a["company"] for a in r.json()] == ["Kuzey Teknoloji"]


# An application can be changed and deleted.
def test_update_and_delete(client, auth_headers):
    app = create(client, auth_headers)
    r = client.patch(f"/applications/{app['id']}", json={"notes": "Referral from a friend"}, headers=auth_headers)
    assert r.json()["notes"] == "Referral from a friend"
    assert r.json()["company"] == "Nova Yazılım"

    assert client.delete(f"/applications/{app['id']}", headers=auth_headers).status_code == 204
    assert client.get(f"/applications/{app['id']}", headers=auth_headers).status_code == 404


# A user cannot open another user's application.
def test_users_cannot_see_each_others_applications(client, auth_headers):
    app = create(client, auth_headers)
    other = register_and_login(client, "other@example.com")
    assert client.get(f"/applications/{app['id']}", headers=other).status_code == 404
    assert client.get("/applications", headers=other).json() == []
