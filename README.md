# Internship & Job Application Tracking Agent

Software Engineering final project: an agentic assistant that helps students track internship and job applications, using AI only where it makes sense (parsing and translating postings, CV matching and tailoring, cover letters, interview preparation) and classic code for everything else (board, calendar, reminders, data).

## Status

| Week | Scope | State |
|---|---|---|
| 1 | Backend skeleton, data model, auth (JWT), applications CRUD, stage changes, timeline events, tests | ✅ |
| 2 | Mobile app (Expo): login, Kanban board, add posting, detail with stage change and timeline | ✅ |
| 2 | CV upload (PDF/text), `match_cv`, `tailor_cv`, PDF export | ✅ |
| 2 | `parse_job`, `translate_job` | ⏳ |
| 3 | Interview preparation (`generate_interview_questions`) | ✅ |
| 3 | `draft_letter`, agenda/calendar, reminders | ⏳ |
| 4 | In-app chat agent (Gemini, tool calling, approve/reject suggestions) | ✅ |
| 4 | Evaluation, report, demo | ⏳ |

## Backend

FastAPI · SQLAlchemy · SQLite in development (PostgreSQL via `DATABASE_URL`) · bcrypt · JWT

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # then set SECRET_KEY
uvicorn app.main:app --reload --reload-dir app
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
| GET / POST | `/applications/{id}/interview-prep` | Latest / generate interview preparation |
| GET / PUT / DELETE | `/profile/cv` | Current CV (pasted text) |
| POST | `/profile/cv/upload` | Upload a PDF or .txt CV (text is extracted) |
| GET / POST | `/applications/{id}/cv-match` | Latest / new CV–posting match |
| GET / POST | `/applications/{id}/tailored-cv` | Latest / new CV tailored to the posting |
| POST | `/agent/chat` | Chat with the agent; may return suggestions |
| GET | `/suggestions` | Pending agent suggestions |
| POST | `/suggestions/{id}/approve` · `/reject` | Apply or discard a suggestion |

### AI agent

The in-app assistant uses Gemini with tool calling. Add a free key from https://aistudio.google.com to `backend/.env`:

```
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-3.8-flash
```

Chat agent tools: `list_applications`, `get_application`, `upcoming_dates`, `application_stats`, `get_interview_prep`, `propose_application_update`, `propose_new_application`.

**Interview preparation** (`app/agent/interview.py`): from the job posting, the model returns JSON matching a fixed schema: a role summary, topics to review, 10 questions (technical, behavioral, role, company), each with *why they ask* and *how to answer*, and questions to ask the interviewer. Output is validated before it is saved; Turkish or English. If the user has a CV, two questions are about their own projects.

**CV** (`app/agent/cv.py`, `app/cv_text.py`):
- Upload: text is extracted from the PDF with `pypdf` (classic code); the file itself is not stored.
- `match_cv`: the model lists the posting's requirements and marks each as found in the CV or not (with evidence, or a way to close the gap). The **score is computed in code**: required items count double.
- `tailor_cv`: the model reorders and rewrites the CV for the posting, using only facts from the original CV, and explains each change. Code then flags any skill in the result that does not appear in the original CV text as a warning. The app exports it as a PDF (`expo-print`, `expo-sharing`).
The agent never writes to the database: `propose_*` tools store a pending suggestion, and the backend applies it only when the user taps **Approve**. Without a key the assistant returns 503 and the rest of the app keeps working. All LLM calls go through `app/llm.py`, so the provider can be swapped in one place.

Stages: `saved → applied → interview → offer / rejected`

### Tests

```bash
cd backend
python -m pytest
```

## Mobile app

Expo (React Native) · Expo Router · TypeScript

```bash
# 1) backend must be reachable from the phone / simulator
cd backend && source .venv/bin/activate
uvicorn app.main:app --host 0.0.0.0 --reload --reload-dir app

# 2) in another terminal
cd mobile
npm install
npx expo start          # press i for the iOS simulator, w for web,
                        # or scan the QR code with Expo Go on a phone (same Wi-Fi)
```

The app finds the backend automatically (LAN IP of the dev machine on a phone, `localhost` on web and the simulator). To point it elsewhere set `EXPO_PUBLIC_API_URL`.

Screens: login / sign up · Kanban board (Saved, Applied, Interview, Offer, Rejected) · add posting · application detail (move stage, timeline, delete).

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
│   ├── services.py        # shared business rules (stage changes, timeline)
│   ├── llm.py             # LLM provider layer (Gemini)
│   ├── cv_text.py         # PDF/text CV extraction
│   ├── agent/             # chat tools, system prompt, interview prep, CV match/tailor
│   └── routers/
│       ├── auth.py
│       ├── applications.py
│       ├── agent.py
│       ├── interview.py
│       ├── cv.py
│       └── suggestions.py
└── tests/
mobile/
└── src/
    ├── app/               # screens (Expo Router)
    │   ├── _layout.tsx
    │   ├── index.tsx      # redirect to login or board
    │   ├── login.tsx
    │   ├── board.tsx      # Kanban board
    │   ├── add.tsx
    │   ├── chat.tsx       # AI assistant
    │   ├── interview/[id].tsx  # interview prep
    │   ├── cv.tsx         # upload / paste CV
    │   ├── cv-match/[id].tsx   # match score + tailored CV
    │   └── application/[id].tsx
    ├── components/
    └── lib/               # api client, auth context, types, theme
```
