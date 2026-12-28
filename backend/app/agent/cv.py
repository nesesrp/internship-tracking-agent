"""match_cv() and tailor_cv(): AI where judgement is needed, code for scores and checks."""

import re
from typing import Literal

from app.llm import LLMProvider
from app.models import Application

# Allowed languages for the AI answer.
Language = Literal["tr", "en"]
# Name of the language in the prompt.
LANGUAGE_NAME = {"tr": "Turkish", "en": "English"}


# The posting part of the prompt.
def _posting_block(app: Application) -> str:
    posting = (app.description or "").strip()
    lines = [f"Company: {app.company}", f"Position: {app.position}"]
    if posting:
        lines.append(f'Job posting:\n"""\n{posting[:8000]}\n"""')
    else:
        lines.append("There is no posting text; infer typical requirements from the position title only.")
    return "\n".join(lines)


# The CV part of the prompt.
def _cv_block(cv_text: str) -> str:
    return f'Candidate CV:\n"""\n{cv_text[:12000]}\n"""'


# ---------------------------------------------------------------- match_cv
# The format of the answer: a list of requirements, each with in_cv true or false.
MATCH_SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string", "description": "2-3 sentences on how well the CV fits this posting."},
        "requirements": {
            "type": "array",
            "description": "Every skill / qualification the posting asks for (5-15 items).",
            "items": {
                "type": "object",
                "properties": {
                    "skill": {"type": "string"},
                    "importance": {"type": "string", "enum": ["required", "nice_to_have"]},
                    "in_cv": {"type": "boolean"},
                    "evidence": {
                        "type": "string",
                        "description": "If in_cv: where the CV shows it (short). Otherwise empty.",
                    },
                    "how_to_close": {
                        "type": "string",
                        "description": "If not in_cv: one concrete way for a student to close the gap. Otherwise empty.",
                    },
                },
                "required": ["skill", "importance", "in_cv", "evidence", "how_to_close"],
            },
        },
        "strengths": {
            "type": "array",
            "items": {"type": "string"},
            "description": "2-4 things in the CV that make the candidate stand out for this role.",
        },
    },
    "required": ["summary", "requirements", "strengths"],
}

# Instructions for the comparison.
MATCH_SYSTEM = """You compare a student's CV with a job posting. List the requirements of the posting \
and decide for each one whether the CV clearly shows it. Be strict and honest: mark in_cv true only if \
the CV mentions the skill or clearly equivalent experience. Never assume skills that are not written."""

# A required skill counts twice in the score.
WEIGHTS = {"required": 2, "nice_to_have": 1}


# The score is calculated here by code, not by the AI.
def compute_score(requirements: list[dict]) -> int:
    """Weighted share of requirements covered by the CV (required counts double)."""
    # Example: 10 of 15 points → 67.
    total = sum(WEIGHTS[r["importance"]] for r in requirements)
    if total == 0:
        return 0
    covered = sum(WEIGHTS[r["importance"]] for r in requirements if r["in_cv"])
    return round(100 * covered / total)


# Compares the CV with the posting: the AI checks each requirement, code gives the score.
def match_cv(llm: LLMProvider, app: Application, cv_text: str, language: Language) -> dict:
    prompt = (
        f"{_posting_block(app)}\n\n{_cv_block(cv_text)}\n\n"
        f"Write summary, evidence, how_to_close and strengths in {LANGUAGE_NAME[language]}."
    )
    data = llm.generate_json(MATCH_SYSTEM, prompt, MATCH_SCHEMA)
    requirements = []
    # Clean the answer and skip empty items.
    for r in data.get("requirements", []):
        if not isinstance(r, dict) or not str(r.get("skill", "")).strip():
            continue
        importance = r.get("importance") if r.get("importance") in WEIGHTS else "required"
        requirements.append(
            {
                "skill": str(r["skill"]).strip(),
                "importance": importance,
                "in_cv": bool(r.get("in_cv")),
                "evidence": str(r.get("evidence") or "").strip(),
                "how_to_close": str(r.get("how_to_close") or "").strip(),
            }
        )
    # required first, then missing ones first inside each group
    requirements.sort(key=lambda r: (r["importance"] != "required", r["in_cv"]))
    return {
        "score": compute_score(requirements),
        "summary": str(data.get("summary", "")).strip(),
        "requirements": requirements[:20],
        "strengths": [str(s).strip() for s in data.get("strengths", []) if str(s).strip()][:5],
    }


# ---------------------------------------------------------------- tailor_cv
# The format of the new CV.
TAILOR_SCHEMA = {
    "type": "object",
    "properties": {
        "name": {"type": "string", "description": "Candidate name as written in the CV"},
        "contact": {"type": "string", "description": "Contact line from the CV (email, phone, city, links)"},
        "headline": {"type": "string", "description": "One line, e.g. 'Computer Engineering Student · Backend Development'"},
        "summary": {"type": "string", "description": "3-4 sentence profile aimed at this posting"},
        "skills": {"type": "array", "items": {"type": "string"}},
        "experience": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "organization": {"type": "string"},
                    "period": {"type": "string"},
                    "bullets": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["title", "organization", "period", "bullets"],
            },
        },
        "projects": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "bullets": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["name", "bullets"],
            },
        },
        "education": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "school": {"type": "string"},
                    "degree": {"type": "string"},
                    "period": {"type": "string"},
                },
                "required": ["school", "degree", "period"],
            },
        },
        "other": {
            "type": "array",
            "items": {"type": "string"},
            "description": "Languages, certificates, activities from the CV",
        },
        "changes": {
            "type": "array",
            "description": "3-6 main changes compared to the original CV and why",
            "items": {
                "type": "object",
                "properties": {"change": {"type": "string"}, "reason": {"type": "string"}},
                "required": ["change", "reason"],
            },
        },
    },
    "required": ["name", "contact", "headline", "summary", "skills", "experience", "projects", "education", "other", "changes"],
}

# Instructions for the new CV: use only facts from the old one.
TAILOR_SYSTEM = """You tailor a student's CV to one job posting. STRICT RULES:
- Use ONLY facts that are in the original CV. Never add skills, tools, jobs, projects, dates, grades \
or numbers that are not there. If the posting asks for something the CV does not have, leave it out.
- You may: rewrite the summary for this role, reorder sections and bullets so the most relevant come \
first, rephrase bullets with the posting's wording when the meaning is the same, and drop clearly \
irrelevant details.
- Order skills so the ones the posting asks for come first.
- Keep it to one page worth of content."""


# Makes texts easy to compare: small letters, no spaces.
def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9ğüşıöç+#.]", "", s.lower())


# Finds skills in the new CV that are not in the old one. The app shows a warning.
def unverified_skills(skills: list[str], cv_text: str) -> list[str]:
    """Skills in the tailored CV that never appear in the original CV text (possible invention)."""
    original = _norm(cv_text)
    return [s for s in skills if _norm(s) and _norm(s) not in original]


# Cleans a list: keeps only texts that are not empty.
def _strs(items) -> list[str]:
    return [str(i).strip() for i in (items or []) if str(i).strip()]


# Rewrites the CV for one posting.
def tailor_cv(llm: LLMProvider, app: Application, cv_text: str, language: Language) -> dict:
    prompt = (
        f"{_posting_block(app)}\n\n{_cv_block(cv_text)}\n\n"
        f"Write the tailored CV and the list of changes in {LANGUAGE_NAME[language]}."
    )
    d = llm.generate_json(TAILOR_SYSTEM, prompt, TAILOR_SCHEMA)
    content = {
        "name": str(d.get("name", "")).strip(),
        "contact": str(d.get("contact", "")).strip(),
        "headline": str(d.get("headline", "")).strip(),
        "summary": str(d.get("summary", "")).strip(),
        "skills": _strs(d.get("skills"))[:25],
        "experience": [
            {
                "title": str(e.get("title", "")).strip(),
                "organization": str(e.get("organization", "")).strip(),
                "period": str(e.get("period", "")).strip(),
                "bullets": _strs(e.get("bullets"))[:6],
            }
            for e in d.get("experience", [])
            if isinstance(e, dict) and (e.get("title") or e.get("organization"))
        ],
        "projects": [
            {"name": str(p.get("name", "")).strip(), "bullets": _strs(p.get("bullets"))[:5]}
            for p in d.get("projects", [])
            if isinstance(p, dict) and p.get("name")
        ],
        "education": [
            {
                "school": str(e.get("school", "")).strip(),
                "degree": str(e.get("degree", "")).strip(),
                "period": str(e.get("period", "")).strip(),
            }
            for e in d.get("education", [])
            if isinstance(e, dict) and e.get("school")
        ],
        "other": _strs(d.get("other"))[:10],
        "changes": [
            {"change": str(c.get("change", "")).strip(), "reason": str(c.get("reason", "")).strip()}
            for c in d.get("changes", [])
            if isinstance(c, dict) and c.get("change")
        ][:8],
    }
    # The check for made-up skills is done by code, after the AI answers.
    content["warnings"] = unverified_skills(content["skills"], cv_text)
    return content
