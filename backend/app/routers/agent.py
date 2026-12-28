# Chat endpoint. The app calls it when the user sends a message.
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.agent.assistant import run_chat
from app.database import get_db
from app.deps import get_current_user
from app.llm import ChatTurn, LLMProvider, LLMUnavailable, get_llm
from app.models import User
from app.routers.suggestions import to_out
from app.schemas import ChatRequest, ChatResponse

# Group of endpoints. All addresses in this file start with this prefix.
router = APIRouter(prefix="/agent", tags=["agent"])


# Takes the messages and returns the answer with the suggestions.
@router.post("/chat", response_model=ChatResponse)
def chat(
    data: ChatRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    llm: LLMProvider = Depends(get_llm),
):
    """Send the conversation so far; the agent answers and may create suggestions to approve."""
    # Turn the messages into our own chat format.
    history = [ChatTurn(m.role, m.content) for m in data.messages]
    while history and history[0].role != "user":  # conversation must start with the user
        history.pop(0)
    if not history or history[-1].role != "user":
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "The last message must be from the user")
    try:
        reply, suggestions = run_chat(db, user, llm, history)
    # The AI failed: undo half-finished work and show the error.
    except LLMUnavailable:
        db.rollback()
        raise
    return ChatResponse(reply=reply, suggestions=[to_out(s) for s in suggestions])
