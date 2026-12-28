"""Agent tests with a scripted fake LLM: no network, no API key needed."""

from datetime import date, timedelta

import pytest

from app.config import settings
from app.llm import get_llm
from app.main import app as fastapi_app
from tests.conftest import register_and_login


# A fake AI. It gives the same answer every time, so the tests are free and stable.
class FakeLLM:
    """Calls the given tools in order, then returns a fixed reply."""

    # Which tools to call and what to answer.
    def __init__(self, calls=(), reply="ok"):
        self.calls = list(calls)
        self.reply = reply
        self.results = []
        self.history = None
        self.system = None

    # Does the same job as the real run function, but without the internet.
    def run(self, system, history, tools, execute_tool):
        self.system, self.history = system, history
        for name, args in self.calls:
            self.results.append(execute_tool(name, args))
        return self.reply


# Puts the fake AI in place of Gemini.
@pytest.fixture()
def use_llm():
    # The test gives its own fake AI here.
    def _use(fake):
        fastapi_app.dependency_overrides[get_llm] = lambda: fake
        return fake

    yield _use
    fastapi_app.dependency_overrides.pop(get_llm, None)


# Helper: sends a chat message.
def chat(client, headers, text="hi"):
    return client.post("/agent/chat", json={"messages": [{"role": "user", "content": text}]}, headers=headers)


# Helper: adds an application.
def add(client, headers, **body):
    r = client.post("/applications", json={"company": "Nova", "position": "Intern", **body}, headers=headers)
    return r.json()


# Without an AI key the chat gives error 503.
def test_without_api_key_returns_503(client, auth_headers, monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", None)
    r = chat(client, auth_headers)
    assert r.status_code == 503
    assert "not configured" in r.json()["detail"]
    # the rest of the app keeps working without the AI
    assert client.get("/applications/board", headers=auth_headers).status_code == 200


# The answer comes back and the prompt is sent to the AI.
def test_reply_and_system_prompt(client, auth_headers, use_llm):
    fake = use_llm(FakeLLM(reply="Merhaba!"))
    r = chat(client, auth_headers, "selam")
    assert r.status_code == 200
    assert r.json() == {"reply": "Merhaba!", "suggestions": []}
    assert date.today().isoformat() in fake.system
    assert fake.history[-1].content == "selam"


# The tools show only the data of the logged-in user.
def test_read_tools_only_see_own_data(client, auth_headers, use_llm):
    add(client, auth_headers, company="Nova", stage="applied")
    other = register_and_login(client, "other@example.com")
    add(client, other, company="Secret Corp")

    fake = use_llm(FakeLLM(calls=[("list_applications", {}), ("application_stats", {})]))
    chat(client, auth_headers)
    listed, stats = fake.results
    assert [a["company"] for a in listed["applications"]] == ["Nova"]
    assert stats["total"] == 1 and stats["by_stage"]["applied"] == 1


# The tool finds the coming dates.
def test_upcoming_dates(client, auth_headers, use_llm):
    soon = (date.today() + timedelta(days=3)).isoformat()
    later = (date.today() + timedelta(days=60)).isoformat()
    add(client, auth_headers, company="Soon", deadline=soon)
    add(client, auth_headers, company="Later", deadline=later)
    add(client, auth_headers, company="Interview", stage="interview", interview_at=f"{soon}T14:00:00")

    fake = use_llm(FakeLLM(calls=[("upcoming_dates", {"days": 14})]))
    chat(client, auth_headers)
    items = fake.results[0]["items"]
    assert {(i["type"], i["application"]["company"]) for i in items} == {
        ("deadline", "Soon"),
        ("interview", "Interview"),
    }


# The main idea of the project: nothing changes before the user approves.
def test_proposal_is_not_applied_until_approved(client, auth_headers, use_llm):
    app = add(client, auth_headers, stage="applied")
    use_llm(
        FakeLLM(
            calls=[
                (
                    "propose_application_update",
                    {
                        "application_id": app["id"],
                        "stage": "interview",
                        "interview_at": "2026-12-21T14:00",
                        "reason": "You said you got an interview invitation",
                    },
                )
            ],
            reply="I prepared a suggestion.",
        )
    )
    r = chat(client, auth_headers, "Nova'dan 21 Aralık 14:00 mülakat daveti geldi")
    suggestion = r.json()["suggestions"][0]
    assert suggestion["status"] == "pending"
    assert suggestion["summary"] == "Move Nova to Interview · interview 21 Dec 2026 14:00"

    # nothing changed yet
    assert client.get(f"/applications/{app['id']}", headers=auth_headers).json()["stage"] == "applied"
    pending = client.get("/suggestions", headers=auth_headers).json()
    assert [s["id"] for s in pending] == [suggestion["id"]]

    r = client.post(f"/suggestions/{suggestion['id']}/approve", headers=auth_headers)
    assert r.json()["status"] == "approved"
    updated = client.get(f"/applications/{app['id']}", headers=auth_headers).json()
    assert updated["stage"] == "interview"
    assert updated["interview_at"].startswith("2026-12-21T14:00")
    events = client.get(f"/applications/{app['id']}/events", headers=auth_headers).json()
    assert "agent suggestion approved" in events[-1]["message"]

    # cannot approve twice
    assert client.post(f"/suggestions/{suggestion['id']}/approve", headers=auth_headers).status_code == 409


# After Reject, the application stays the same.
def test_reject_keeps_application_unchanged(client, auth_headers, use_llm):
    app = add(client, auth_headers)
    use_llm(FakeLLM(calls=[("propose_application_update", {"application_id": app["id"], "stage": "rejected", "reason": "x"})]))
    sid = chat(client, auth_headers).json()["suggestions"][0]["id"]
    assert client.post(f"/suggestions/{sid}/reject", headers=auth_headers).json()["status"] == "rejected"
    assert client.get(f"/applications/{app['id']}", headers=auth_headers).json()["stage"] == "saved"
    assert client.get("/suggestions", headers=auth_headers).json() == []


# A new application can be suggested and approved.
def test_propose_new_application(client, auth_headers, use_llm):
    use_llm(
        FakeLLM(
            calls=[
                (
                    "propose_new_application",
                    {"company": "Ege Bilişim", "position": "Backend Intern", "stage": "applied", "reason": "You applied today"},
                )
            ]
        )
    )
    s = chat(client, auth_headers, "Bugün Ege Bilişim'e backend intern olarak başvurdum").json()["suggestions"][0]
    assert s["summary"] == "Add Backend Intern at Ege Bilişim as Applied"
    assert client.get("/applications", headers=auth_headers).json() == []

    client.post(f"/suggestions/{s['id']}/approve", headers=auth_headers)
    apps = client.get("/applications", headers=auth_headers).json()
    assert apps[0]["company"] == "Ege Bilişim"
    assert apps[0]["applied_on"] == date.today().isoformat()


# If the AI makes up a position, the code refuses it.
def test_made_up_position_is_refused(client, auth_headers, use_llm):
    fake = use_llm(
        FakeLLM(
            calls=[
                ("propose_new_application", {"company": "Aselsan", "position": "Intern", "stage": "offer", "reason": "x"}),
                ("propose_new_application", {"company": "Aselsan", "position": "İç Denetim Stajyeri", "stage": "offer", "reason": "x"}),
            ]
        )
    )
    r = chat(client, auth_headers, "offer tablosuna Aselsan'ı ekle, pozisyon iç denetim stajyeri")
    assert "Ask the user" in fake.results[0]["error"]  # "Intern" was never said
    assert "error" not in fake.results[1]  # same words as the user, different case
    [s] = r.json()["suggestions"]
    assert s["summary"] == "Add İç Denetim Stajyeri at Aselsan as Offer"


# The agent cannot change another user's data.
def test_agent_cannot_touch_other_users_applications(client, auth_headers, use_llm):
    other = register_and_login(client, "other@example.com")
    foreign = add(client, other, company="Secret Corp")
    fake = use_llm(
        FakeLLM(
            calls=[
                ("get_application", {"application_id": foreign["id"]}),
                ("propose_application_update", {"application_id": foreign["id"], "stage": "offer", "reason": "x"}),
            ]
        )
    )
    r = chat(client, auth_headers)
    assert fake.results == [{"error": "Application not found"}, {"error": "Application not found"}]
    assert r.json()["suggestions"] == []


# Wrong values are sent back to the AI as an error.
def test_invalid_proposal_values_return_error_to_model(client, auth_headers, use_llm):
    app = add(client, auth_headers)
    fake = use_llm(
        FakeLLM(calls=[("propose_application_update", {"application_id": app["id"], "deadline": "next friday", "reason": "x"})])
    )
    r = chat(client, auth_headers)
    assert "error" in fake.results[0]
    assert r.json()["suggestions"] == []


# The last message must be from the user.
def test_conversation_must_end_with_user(client, auth_headers, use_llm):
    use_llm(FakeLLM())
    r = client.post(
        "/agent/chat",
        json={"messages": [{"role": "user", "content": "hi"}, {"role": "assistant", "content": "hello"}]},
        headers=auth_headers,
    )
    assert r.status_code == 422


# The assistant can read the saved interview questions.
def test_get_interview_prep_tool(client, auth_headers, use_llm):
    app = add(client, auth_headers, stage="interview")
    fake = use_llm(FakeLLM(calls=[("get_interview_prep", {"application_id": app["id"]})]))
    chat(client, auth_headers)
    assert fake.results[0]["prep"] is None
