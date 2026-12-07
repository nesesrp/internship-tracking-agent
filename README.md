# Internship & Job Application Tracking Agent

Software Engineering final project: an agentic assistant that helps students track internship and job applications, using AI only where it makes sense (parsing and translating postings, CV matching and tailoring, cover letters, interview preparation) and classic code for everything else (board, calendar, reminders, data).

## Status

| Week | Scope | State |
|---|---|---|
| 1 | Backend skeleton, data model, auth (JWT), applications CRUD, stage changes, timeline events, tests | ✅ |
| 2 | Mobile app (Expo): login, Kanban board, add posting · `parse_job`, `translate_job` · CV upload, `match_cv` | ⏳ |
| 3 | `tailor_cv`, `draft_letter`, interview preparation, agenda/calendar, reminders | ⏳ |
| 4 | In-app chat agent, evaluation, report, demo | ⏳ |

## Backend

FastAPI · SQLAlchemy · SQLite in development (PostgreSQL via `DATABASE_URL`) · bcrypt · JWT

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # then set SECRET_KEY
uvicorn app.main:app --reload
```

API docs: http://127.0.0.1:8000/docs. Use **Authorize** with your email as `username`.

### Endpoints

| Method | Path | Description |
|---|---|---|
| POST | `/auth/register` | Sign up |
| POST | `/auth/login` | Get an access token (OAuth2 form) |
| GET | `/auth/me` | Current user |
| GET | `/applications` | List applications (optional `?stage=`) |
| GET | `/applications/board` | Applications grouped by stage (Kanban) |
| POST | `/applications` | Add an application |
| GET / PATCH / DELETE | `/applications/{id}` | Read, update, delete |
| PATCH | `/applications/{id}/stage` | Move to another stage |
| GET | `/applications/{id}/events` | Timeline of the card |

Stages: `saved → applied → interview → offer / rejected`

### Tests

```bash
cd backend
python -m pytest
```

## Project structure

```
backend/
├── app/
│   ├── main.py            # FastAPI app, routers, CORS
│   ├── config.py          # settings from .env
│   ├── database.py        # engine, session
│   ├── models.py          # User, Application, ApplicationEvent
│   ├── schemas.py         # request/response models
│   ├── security.py        # password hashing, JWT
│   ├── deps.py            # current-user dependency
│   └── routers/
│       ├── auth.py
│       └── applications.py
└── tests/
```
