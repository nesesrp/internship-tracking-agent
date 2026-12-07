# Internship & Job Application Tracking Agent

Software Engineering final project: an agentic assistant that helps students track internship and job applications, using AI only where it makes sense (parsing and translating postings, CV matching and tailoring, cover letters, interview preparation) and classic code for everything else (board, calendar, reminders, data).

## Status

| Week | Scope | State |
|---|---|---|
| 1 | Backend skeleton, data model, auth (JWT), applications CRUD, stage changes, timeline events, tests | ✅ |
| 2 | Mobile app (Expo): login, Kanban board, add posting, detail with stage change and timeline | ✅ |
| 2 | `parse_job`, `translate_job` · CV upload, `match_cv` | ⏳ |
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

## Mobile app

Expo (React Native) · Expo Router · TypeScript

```bash
# 1) backend must be reachable from the phone / simulator
cd backend && source .venv/bin/activate
uvicorn app.main:app --host 0.0.0.0 --reload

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
│   └── routers/
│       ├── auth.py
│       └── applications.py
└── tests/
mobile/
└── src/
    ├── app/               # screens (Expo Router)
    │   ├── _layout.tsx
    │   ├── index.tsx      # redirect to login or board
    │   ├── login.tsx
    │   ├── board.tsx      # Kanban board
    │   ├── add.tsx
    │   └── application/[id].tsx
    ├── components/
    └── lib/               # api client, auth context, types, theme
```
