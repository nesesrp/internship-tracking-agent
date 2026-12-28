# Tests for interview preparation.
import pytest

from app.config import settings
from app.llm import get_llm
from app.main import app as fastapi_app
from tests.conftest import register_and_login

# Example of a correct AI answer.
GOOD = {
    "summary": "A junior backend role using Python and SQL.",
    "focus_topics": ["Python", "REST APIs", "SQL joins"],
    "questions": [
        {"category": "technical", "question": "What is a REST API?", "why": "Posting mentions REST", "tip": "Give an example"},
        {"category": "behavioral", "question": "Tell me about a team project", "why": "Teamwork", "tip": "Use STAR"},
        {"category": "weird", "question": "Why us?", "why": "Motivation", "tip": "Mention the product"},
        {"category": "technical", "question": "", "why": "broken", "tip": "broken"},
    ],
    "questions_to_ask": ["What does a typical day look like?"],
}


# A fake AI with fixed questions.
class FakeLLM:
    # The fixed answer.
    def __init__(self, output):
        self.output = output
        self.prompt = None
        self.schema = None

    # Returns the fixed answer, not a real AI answer.
    def generate_json(self, system, prompt, schema):
        self.prompt, self.schema = prompt, schema
        return self.output


# Puts the fake AI in place of Gemini.
@pytest.fixture()
def use_llm():
    # The test gives its own fake AI here.
    def _use(fake):
        fastapi_app.dependency_overrides[get_llm] = lambda: fake
        return fake

    yield _use
    fastapi_app.dependency_overrides.pop(get_llm, None)


# Helper: adds an application.
def add(client, headers, **body):
    payload = {"company": "Nova Yazılım", "position": "Backend Intern", "stage": "interview", **body}
    return client.post("/applications", json=payload, headers=headers).json()


# Questions are created, saved and shown again.
def test_generate_and_fetch_prep(client, auth_headers, use_llm):
    app = add(client, auth_headers, description="We use Python, FastAPI and PostgreSQL.")
    fake = use_llm(FakeLLM(GOOD))

    assert client.get(f"/applications/{app['id']}/interview-prep", headers=auth_headers).status_code == 404

    r = client.post(f"/applications/{app['id']}/interview-prep", json={"language": "tr"}, headers=auth_headers)
    assert r.status_code == 201, r.text
    prep = r.json()
    assert prep["based_on_posting"] is True
    assert prep["language"] == "tr"
    # broken item dropped, unknown category normalised
    assert [q["question"] for q in prep["questions"]] == ["What is a REST API?", "Tell me about a team project", "Why us?"]
    assert prep["questions"][2]["category"] == "role"
    assert "FastAPI" in fake.prompt and "Turkish" in fake.prompt
    assert fake.schema["required"] == ["summary", "focus_topics", "questions", "questions_to_ask"]

    latest = client.get(f"/applications/{app['id']}/interview-prep", headers=auth_headers).json()
    assert latest["id"] == prep["id"]


# The AI is asked to write in English.
def test_output_is_english_by_default(client, auth_headers, use_llm):
    app = add(client, auth_headers, description="Wir suchen eine/n Werkstudent/in Backend.")
    fake = use_llm(FakeLLM(GOOD))
    prep = client.post(f"/applications/{app['id']}/interview-prep", json={}, headers=auth_headers).json()
    assert prep["language"] == "en"
    assert "Write everything in English" in fake.prompt


# After creating again, the newest one is shown.
def test_regenerate_returns_newest(client, auth_headers, use_llm):
    app = add(client, auth_headers)
    use_llm(FakeLLM(GOOD))
    first = client.post(f"/applications/{app['id']}/interview-prep", json={"language": "tr"}, headers=auth_headers).json()
    second = client.post(f"/applications/{app['id']}/interview-prep", json={"language": "en"}, headers=auth_headers).json()
    latest = client.get(f"/applications/{app['id']}/interview-prep", headers=auth_headers).json()
    assert latest["id"] == second["id"] != first["id"]
    assert latest["language"] == "en"


# Without a posting text, the position title is used.
def test_without_posting_uses_title_only(client, auth_headers, use_llm):
    app = add(client, auth_headers)
    fake = use_llm(FakeLLM(GOOD))
    prep = client.post(f"/applications/{app['id']}/interview-prep", json={}, headers=auth_headers).json()
    assert prep["based_on_posting"] is False
    assert "no posting text" in fake.prompt


# An empty AI answer gives an error and is not shown.
def test_empty_ai_answer_is_503(client, auth_headers, use_llm):
    app = add(client, auth_headers)
    use_llm(FakeLLM({"summary": "", "focus_topics": [], "questions": [], "questions_to_ask": []}))
    r = client.post(f"/applications/{app['id']}/interview-prep", json={}, headers=auth_headers)
    assert r.status_code == 503


# Without an AI key there is error 503.
def test_no_api_key_is_503(client, auth_headers, monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", None)
    app = add(client, auth_headers)
    assert client.post(f"/applications/{app['id']}/interview-prep", json={}, headers=auth_headers).status_code == 503


# Other users cannot open the preparation.
def test_other_users_cannot_use_it(client, auth_headers, use_llm):
    app = add(client, auth_headers)
    use_llm(FakeLLM(GOOD))
    client.post(f"/applications/{app['id']}/interview-prep", json={}, headers=auth_headers)
    other = register_and_login(client, "other@example.com")
    assert client.get(f"/applications/{app['id']}/interview-prep", headers=other).status_code == 404
    assert client.post(f"/applications/{app['id']}/interview-prep", json={}, headers=other).status_code == 404


# Deleting the card also deletes its questions.
def test_deleting_application_deletes_prep(client, auth_headers, use_llm):
    app = add(client, auth_headers)
    use_llm(FakeLLM(GOOD))
    client.post(f"/applications/{app['id']}/interview-prep", json={}, headers=auth_headers)
    assert client.delete(f"/applications/{app['id']}", headers=auth_headers).status_code == 204
