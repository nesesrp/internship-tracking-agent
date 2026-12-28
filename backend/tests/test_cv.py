# Tests for the CV: upload, score and tailored CV.
import pytest

from app.agent.cv import compute_score, unverified_skills
from app.llm import get_llm
from app.main import app as fastapi_app
from tests.conftest import register_and_login

# Example CV for the tests.
CV_TEXT = (
    "Ayse Yilmaz - ayse@example.com - Istanbul\n"
    "Computer Engineering student, 3rd year.\n"
    "Skills: Python, SQL, Git, FastAPI\n"
    "Project: Library management REST API with FastAPI and SQLite.\n"
    "Experience: Teaching assistant for Programming 101 (2025)."
)


# Helper: makes a small PDF for the tests.
def make_pdf(text: str) -> bytes:
    """A tiny one-page PDF with real text, built by hand (no extra libraries)."""
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for i, obj in enumerate(objects, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % i + obj + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
    out += b"".join(b"%010d 00000 n \n" % o for o in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF" % (len(objects) + 1, xref)
    return bytes(out)


# A fake AI with fixed answers.
class FakeLLM:
    # The fixed answer.
    def __init__(self, output):
        self.output = output
        self.prompt = None

    # Returns the fixed answer, not a real AI answer.
    def generate_json(self, system, prompt, schema):
        self.prompt = prompt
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


# Helpers: add an application and save a CV.
def add_app(client, headers):
    body = {"company": "Nova", "position": "Backend Intern", "description": "Python, FastAPI, Docker, SQL required."}
    return client.post("/applications", json=body, headers=headers).json()


# Helper: saves the example CV.
def save_cv(client, headers, text=CV_TEXT):
    return client.put("/profile/cv", json={"text": text}, headers=headers)


# ---------------------------------------------------------------- upload
# A pasted CV is saved.
def test_paste_and_get_cv(client, auth_headers):
    assert client.get("/profile/cv", headers=auth_headers).status_code == 404
    assert save_cv(client, auth_headers).status_code == 200
    cv = client.get("/profile/cv", headers=auth_headers).json()
    assert cv["text"].startswith("Ayse Yilmaz") and cv["filename"] is None


# The text is read from a PDF.
def test_upload_pdf_extracts_text(client, auth_headers):
    pdf = make_pdf("Mehmet Demir Python developer with FastAPI and PostgreSQL experience in student projects")
    r = client.post("/profile/cv/upload", files={"file": ("cv.pdf", pdf, "application/pdf")}, headers=auth_headers)
    assert r.status_code == 200, r.text
    assert "FastAPI" in r.json()["text"]
    assert r.json()["filename"] == "cv.pdf"


# A new CV replaces the old one.
def test_upload_txt_replaces_previous(client, auth_headers):
    save_cv(client, auth_headers)
    txt = ("New CV text " * 10).encode()
    r = client.post("/profile/cv/upload", files={"file": ("cv.txt", txt, "text/plain")}, headers=auth_headers)
    assert r.status_code == 200
    assert client.get("/profile/cv", headers=auth_headers).json()["text"].startswith("New CV text")


# Files that cannot be read are refused.
def test_bad_files_rejected(client, auth_headers):
    r = client.post("/profile/cv/upload", files={"file": ("cv.docx", b"xx", "application/octet-stream")}, headers=auth_headers)
    assert r.status_code == 422
    r = client.post("/profile/cv/upload", files={"file": ("cv.pdf", b"%PDF-broken", "application/pdf")}, headers=auth_headers)
    assert r.status_code == 422
    r = client.post("/profile/cv/upload", files={"file": ("cv.txt", b"too short", "text/plain")}, headers=auth_headers)
    assert r.status_code == 422


# The CV can be deleted.
def test_delete_cv(client, auth_headers):
    save_cv(client, auth_headers)
    assert client.delete("/profile/cv", headers=auth_headers).status_code == 204
    assert client.get("/profile/cv", headers=auth_headers).status_code == 404


# ---------------------------------------------------------------- match_cv
# The score rule gives the expected number.
def test_score_is_computed_in_code():
    reqs = [
        {"importance": "required", "in_cv": True},
        {"importance": "required", "in_cv": False},
        {"importance": "nice_to_have", "in_cv": True},
    ]
    assert compute_score(reqs) == 60  # (2 + 1) / (2 + 2 + 1)
    assert compute_score([]) == 0


# Without a CV there is no match.
def test_match_needs_cv(client, auth_headers, use_llm):
    app = add_app(client, auth_headers)
    use_llm(FakeLLM({}))
    assert client.post(f"/applications/{app['id']}/cv-match", json={}, headers=auth_headers).status_code == 409


# The whole match: AI answer, score and saved result.
def test_match_flow(client, auth_headers, use_llm):
    app = add_app(client, auth_headers)
    save_cv(client, auth_headers)
    fake = use_llm(
        FakeLLM(
            {
                "summary": "Good fit.",
                "requirements": [
                    {"skill": "Docker", "importance": "required", "in_cv": False, "evidence": "", "how_to_close": "Dockerise your API"},
                    {"skill": "Python", "importance": "required", "in_cv": True, "evidence": "Skills", "how_to_close": ""},
                    {"skill": "CI/CD", "importance": "nice_to_have", "in_cv": False, "evidence": "", "how_to_close": "GitHub Actions"},
                    {"skill": "", "importance": "required", "in_cv": True, "evidence": "", "how_to_close": ""},
                ],
                "strengths": ["FastAPI project"],
            }
        )
    )
    r = client.post(f"/applications/{app['id']}/cv-match", json={"language": "en"}, headers=auth_headers)
    assert r.status_code == 201, r.text
    m = r.json()
    assert m["score"] == 40  # Python (2) of Docker (2) + Python (2) + CI/CD (1)
    assert [x["skill"] for x in m["requirements"]] == ["Docker", "Python", "CI/CD"]  # required & missing first
    assert "FastAPI" in fake.prompt and "Ayse Yilmaz" in fake.prompt
    assert client.get(f"/applications/{app['id']}/cv-match", headers=auth_headers).json()["id"] == m["id"]


# ---------------------------------------------------------------- tailor_cv
TAILORED = {
    "name": "Ayse Yilmaz",
    "contact": "ayse@example.com · Istanbul",
    "headline": "Computer Engineering Student · Backend",
    "summary": "Backend-focused student with FastAPI experience.",
    "skills": ["FastAPI", "Python", "SQL", "Docker", "Git"],
    "experience": [{"title": "Teaching assistant", "organization": "University", "period": "2025", "bullets": ["Helped 40 students"]}],
    "projects": [{"name": "Library REST API", "bullets": ["Built with FastAPI and SQLite"]}],
    "education": [{"school": "University", "degree": "Computer Engineering", "period": "2023–"}],
    "other": ["English B2"],
    "changes": [{"change": "Moved FastAPI project to the top", "reason": "The posting asks for FastAPI"}],
}


# A skill that is not in the old CV is found.
def test_unverified_skills_detects_invention():
    assert unverified_skills(["Python", "Docker", "fast api"], CV_TEXT) == ["Docker"]


# The whole tailored CV process.
def test_tailored_cv_flow(client, auth_headers, use_llm):
    app = add_app(client, auth_headers)
    save_cv(client, auth_headers)
    use_llm(FakeLLM(TAILORED))
    r = client.post(f"/applications/{app['id']}/tailored-cv", json={"language": "en"}, headers=auth_headers)
    assert r.status_code == 201, r.text
    t = r.json()
    assert t["skills"][0] == "FastAPI"
    assert t["warnings"] == ["Docker"]  # not in the original CV -> flagged
    assert t["changes"][0]["reason"] == "The posting asks for FastAPI"
    assert client.get(f"/applications/{app['id']}/tailored-cv", headers=auth_headers).json()["id"] == t["id"]


# Other users cannot see the results.
def test_cv_endpoints_are_private(client, auth_headers, use_llm):
    app = add_app(client, auth_headers)
    save_cv(client, auth_headers)
    other = register_and_login(client, "other@example.com")
    assert client.get("/profile/cv", headers=other).status_code == 404
    use_llm(FakeLLM(TAILORED))
    assert client.post(f"/applications/{app['id']}/tailored-cv", json={}, headers=other).status_code == 404


# The CV is sent to the AI for interview questions.
def test_interview_prep_uses_cv(client, auth_headers, use_llm):
    app = add_app(client, auth_headers)
    save_cv(client, auth_headers)
    fake = use_llm(
        FakeLLM(
            {
                "summary": "s",
                "focus_topics": ["Docker"],
                "questions": [{"category": "cv", "question": "Tell me about your Library API", "why": "In CV", "tip": "STAR"}],
                "questions_to_ask": [],
            }
        )
    )
    r = client.post(f"/applications/{app['id']}/interview-prep", json={}, headers=auth_headers)
    assert r.status_code == 201
    assert r.json()["questions"][0]["category"] == "cv"
    assert "Library management REST API" in fake.prompt
