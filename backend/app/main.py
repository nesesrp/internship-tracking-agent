# Start point of the backend. It creates the API and connects all the routers.
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

from app import models  # noqa: F401  (registers tables)
from app.database import Base, engine
from app.llm import LLMUnavailable
from app.routers import agent, applications, auth, cv, interview, profile, reminders, suggestions


# Runs once when the server starts: creates the database tables if they do not exist.
@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield


# The API itself. FastAPI also makes a test page at /docs.
app = FastAPI(
    title="InternPath API",
    version="0.1.0",
    lifespan=lifespan,
)

# CORS: decides which web pages may call this API. It is open to all during development.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # mobile/dev clients; restrict before deployment
    allow_methods=["*"],
    allow_headers=["*"],
)



# If the AI cannot answer, return error 503. The other parts of the app keep working.
@app.exception_handler(LLMUnavailable)
async def llm_unavailable(_: Request, exc: LLMUnavailable):
    # AI is optional: the board, calendar and reminders keep working without it
    return JSONResponse(status_code=503, content={"detail": str(exc)})


# Each router has the endpoints of one part of the app (login, board, CV, chat...).
app.include_router(auth.router)
app.include_router(applications.router)
app.include_router(interview.router)
app.include_router(profile.router)
app.include_router(reminders.router)
app.include_router(cv.router)
app.include_router(agent.router)
app.include_router(suggestions.router)


# A simple check: is the server running?
@app.get("/health", tags=["system"])
def health():
    return {"status": "ok"}
