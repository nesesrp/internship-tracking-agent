"""Business rules shared by the API routes and the agent's approved suggestions."""

from datetime import date

from app.models import Application, ApplicationEvent, EventType, Stage


# Adds one line to the timeline of a card.
def log_event(application: Application, type_: EventType, message: str) -> None:
    application.events.append(ApplicationEvent(type=type_, message=message))


# Used in two places: when the user moves a card and when a suggestion is approved.
def change_stage(application: Application, stage: Stage, note: str | None = None) -> bool:
    """Move an application to another stage. Returns False if it was already there."""
    old = application.stage
    # Same stage: nothing to do.
    if stage == old:
        return False
    application.stage = stage
    # When a card moves to Applied, save today's date.
    if stage == Stage.applied and application.applied_on is None:
        application.applied_on = date.today()
    # Write the change to the timeline, for example "Stage: applied → interview".
    message = f"Stage: {old.value} → {stage.value}"
    if note:
        message += f" ({note})"
    log_event(application, EventType.stage_changed, message)
    return True
