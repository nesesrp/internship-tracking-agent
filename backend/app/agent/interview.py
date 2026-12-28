"""generate_interview_questions(): interview preparation from the job posting."""

from typing import Literal

from app.llm import LLMProvider
from app.models import Application

# Allowed languages for the AI answer.
Language = Literal["tr", "en"]

# The five types of questions.
CATEGORIES = ["technical", "behavioral", "cv", "role", "company"]

# The answer of the AI must have exactly these fields.
SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {
            "type": "string",
            "description": "2-3 sentences: what this role is about and what the interviewers will look for.",
        },
        "focus_topics": {
            "type": "array",
            "items": {"type": "string"},
            "description": "5-8 short topics/skills from the posting the candidate should review.",
        },
        "questions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "category": {"type": "string", "enum": CATEGORIES},
                    "question": {"type": "string"},
                    "why": {"type": "string", "description": "Why they would ask this, tied to the posting."},
                    "tip": {"type": "string", "description": "How to answer well: structure and what to mention."},
                },
                "required": ["category", "question", "why", "tip"],
            },
        },
        "questions_to_ask": {
            "type": "array",
            "items": {"type": "string"},
            "description": "3-4 good questions the candidate can ask the interviewer.",
        },
    },
    "required": ["summary", "focus_topics", "questions", "questions_to_ask"],
}

# The instructions for the AI.
SYSTEM = """You are an experienced career coach preparing a university student for an internship or \
entry-level job interview. Base everything on the job posting you are given: name the actual skills, \
tools and responsibilities it mentions. Do not invent facts about the company that are not in the posting. \
Questions must be realistic for a student / junior candidate. Tips should be concrete (e.g. use the \
STAR method for behavioral questions, mention a course or personal project)."""

# Name of the language in the prompt.
LANGUAGE_NAME = {"tr": "Turkish", "en": "English"}


# Writes the request: company, position, posting text, CV and the number of questions.
def build_prompt(app: Application, language: Language, cv_text: str | None = None) -> str:
    posting = (app.description or "").strip()
    lines = [
        f"Company: {app.company}",
        f"Position: {app.position}",
    ]
    if app.location:
        lines.append(f"Location: {app.location}")
    if posting:
        lines.append(f"Job posting:\n\"\"\"\n{posting[:8000]}\n\"\"\"")
    else:
        lines.append(
            "There is no posting text. Use only the position title and keep questions typical for this role."
        )
    # With a CV: 12 questions, 2 of them about the CV. Without a CV: 10 questions.
    if cv_text:
        lines.append(f'Candidate CV:\n"""\n{cv_text[:8000]}\n"""')
        mix = (
            "Give 12 questions: 4 technical, 3 behavioral, 2 about the candidate's CV (category 'cv': ask "
            "about specific projects/experience in the CV or gaps against the posting), 2 about the "
            "role/motivation, 1 about the company."
        )
    else:
        mix = "Give 10 questions: 4 technical, 3 behavioral, 2 about the role/motivation, 1 about the company."
    lines.append(
        f"\nWrite everything in {LANGUAGE_NAME[language]}, even if the posting is in another language. {mix}"
    )
    return "\n".join(lines)


# Checks the answer: questions with a missing part are removed.
def _clean(data: dict) -> dict:
    """Keep only well-formed items so the app never shows broken cards."""
    questions = [
        {k: str(q[k]).strip() for k in ("category", "question", "why", "tip")}
        for q in data.get("questions", [])
        if isinstance(q, dict) and all(q.get(k) for k in ("category", "question", "why", "tip"))
    ]
    for q in questions:
        if q["category"] not in CATEGORIES:
            q["category"] = "role"
    return {
        "summary": str(data.get("summary", "")).strip(),
        "focus_topics": [str(t).strip() for t in data.get("focus_topics", []) if str(t).strip()][:10],
        "questions": questions[:15],
        "questions_to_ask": [str(t).strip() for t in data.get("questions_to_ask", []) if str(t).strip()][:6],
    }


# Main function: prompt → AI → check.
def generate_interview_questions(
    llm: LLMProvider, app: Application, language: Language, cv_text: str | None = None
) -> dict:
    return _clean(llm.generate_json(SYSTEM, build_prompt(app, language, cv_text), SCHEMA))
