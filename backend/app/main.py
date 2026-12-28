from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

from app import models  # noqa: F401  (registers tables)
from app.database import Base, engine
from app.llm import LLMUnavailable
from app.routers import agent, applications, auth, cv, interview, profile, reminders, suggestions


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title="InternPath API",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # mobile/dev clients; restrict before deployment
    allow_methods=["*"],
    allow_headers=["*"],
)



@app.exception_handler(LLMUnavailable)
async def llm_unavailable(_: Request, exc: LLMUnavailable):
    # AI is optional: the board, calendar and reminders keep working without it
    return JSONResponse(status_code=503, content={"detail": str(exc)})


app.include_router(auth.router)
app.include_router(applications.router)
app.include_router(interview.router)
app.include_router(profile.router)
app.include_router(reminders.router)
app.include_router(cv.router)
app.include_router(agent.router)
app.include_router(suggestions.router)


@app.get("/health", tags=["system"])
def health():
    return {"status": "ok"}
