# The chat assistant: the instructions for the AI and the start of a chat.
from datetime import date

from sqlalchemy.orm import Session

from app.agent.tools import TOOL_SPECS, AgentTools
from app.llm import ChatTurn, LLMProvider
from app.models import Suggestion, User

# The instructions (prompt) sent to the AI with every message.
SYSTEM_PROMPT = """You are the assistant inside "InternPath", a mobile app where university \
students track their internship and job applications.

Today is {today} ({weekday}). The user's name is {name}.
{profile}
Rules:
- Always answer in English, even when the user writes in Turkish or another language (the app is in \
English). Be short and friendly; use \
short lists when listing applications.
- Never invent applications, companies or dates. Use the tools to look at the user's data.
- You cannot change anything yourself. To change stages, dates or notes, or to add an application the \
user mentions, call propose_application_update / propose_new_application. The user then sees a card \
with Approve / Reject. Say that you prepared a suggestion for them to approve; never say it is done.
- Proposals must match exactly what the user said. Use the stage they name: Saved, Applied, Interview, \
Offer or Rejected (Turkish: kaydettim = saved, başvurdum = applied, mülakat = interview, teklif / \
"offer tablosu" = offer, red = rejected). Never pick a different stage.
- Never invent values. If the user does not say the position for a new application, ask for it before \
proposing; do not write a generic one like "Intern". Leave out anything they did not mention.
- The profile is only for advice. Never fill in application fields (position, location...) from it.
- The reason must describe exactly the proposed values, nothing more.
- If several applications could match (e.g. two at the same company), ask which one.
- Convert relative dates ("next Monday", "yarın") to exact dates using today's date.
- You can help with interview preparation: use get_interview_prep to quiz the user one question at a \
time and give short, constructive feedback on their answers. If there is no saved preparation, use the \
posting text from get_application, and mention the "Prepare for interview" button. You cannot send \
emails or browse the web.
"""


# Turns the profile (school, goals) into short lines for the prompt.
def profile_summary(user: User) -> str:
    """Profile details the user filled in, as short lines for the system prompt (empty if none)."""
    p = user.profile
    if p is None:
        return ""
    lines = []
    study = ", ".join(x for x in (p.university, p.department) if x)
    if study:
        lines.append(f"Studies: {study}" + (f" (graduating {p.graduation_year})" if p.graduation_year else ""))
    elif p.graduation_year:
        lines.append(f"Graduating: {p.graduation_year}")
    if p.target_roles:
        lines.append("Target roles: " + ", ".join(p.target_roles))
    if p.preferred_locations:
        lines.append("Preferred locations: " + ", ".join(p.preferred_locations))
    if not lines:
        return ""
    return "From the user's profile (use it to personalise advice, never to fill in application fields):\n" + "\n".join(f"- {l}" for l in lines) + "\n"


# Called when the user sends a message.
def run_chat(db: Session, user: User, llm: LLMProvider, history: list[ChatTurn]) -> tuple[str, list[Suggestion]]:
    # Everything the user wrote. It is used to check for made-up positions.
    user_text = "\n".join(t.content for t in history if t.role == "user")
    tools = AgentTools(db, user, user_text)
    today = date.today()
    # Fill in today's date, the name and the profile.
    system = SYSTEM_PROMPT.format(
        today=today.isoformat(),
        weekday=today.strftime("%A"),
        name=user.full_name or "the user",
        profile=profile_summary(user),
    )
    # Start the tool loop in llm.py and wait for the answer.
    reply = llm.run(system, history, TOOL_SPECS, tools.execute)
    db.commit()  # persist suggestions created during this turn
    return reply, tools.created_suggestions
