# Tests for the reminder times.
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from app.models import Application, Stage
from app.reminders import build_reminders

# Time zone used in the tests.
IST = ZoneInfo("Europe/Istanbul")  # UTC+3
# A fixed time, so the results are always the same.
NOW = datetime(2026, 12, 21, 9, 0, tzinfo=timezone.utc)


# Helper: makes an application without the database.
def app_(id_, stage, **kw):
    return Application(id=id_, company=kw.pop("company", "Ege Bilişim"), position="Backend Intern", stage=stage, **kw)


# An interview has two reminders.
def test_interview_reminders_one_day_and_one_hour_before():
    at = datetime(2026, 12, 23, 7, 30)  # naive UTC from SQLite = 10:30 in İstanbul
    rs = build_reminders([app_(1, Stage.interview, company="Nova Yazılım", interview_at=at)], NOW, IST)
    assert [r.id for r in rs] == ["interview-24h-1", "interview-1h-1"]
    assert rs[0].fire_at == datetime(2026, 12, 22, 7, 30, tzinfo=timezone.utc)
    assert rs[0].title == "Interview tomorrow 🗓"
    assert "Nova Yazılım" in rs[0].body and "10:30" in rs[0].body  # local time, not UTC
    assert rs[1].fire_at == datetime(2026, 12, 23, 6, 30, tzinfo=timezone.utc)


# Deadline reminders come at 09:00 in the user's time zone.
def test_deadline_reminders_at_nine_local_time():
    rs = build_reminders([app_(2, Stage.saved, deadline=date(2026, 12, 28))], NOW, IST)
    assert [r.id for r in rs] == ["deadline-3d-2", "deadline-1d-2", "deadline-0d-2"]
    assert rs[0].fire_at == datetime(2026, 12, 25, 6, 0, tzinfo=timezone.utc)  # 09:00 İstanbul
    assert rs[0].title == "Ege Bilişim: 3 days left to apply ⏰"
    assert rs[1].title == "Ege Bilişim: 1 day left to apply ⏰"
    assert rs[2].title == "Ege Bilişim: last day to apply ⏰"
    assert "28 Dec" in rs[0].body


# Old reminders and rejected applications are left out.
def test_past_and_irrelevant_reminders_are_skipped():
    apps = [
        app_(1, Stage.saved, deadline=date(2026, 12, 23)),  # 3-days-before (20 Dec) is in the past
        app_(2, Stage.applied, deadline=date(2026, 12, 28)),  # already applied: no deadline reminder
        app_(3, Stage.rejected, interview_at=datetime(2026, 12, 23, 10, 0)),  # rejected: no interview reminder
        app_(4, Stage.interview, interview_at=datetime(2026, 12, 20, 10, 0)),  # interview already happened
        app_(5, Stage.saved, deadline=date(2027, 6, 1)),  # beyond the 60-day horizon
    ]
    rs = build_reminders(apps, NOW, IST)
    assert [r.id for r in rs] == ["deadline-1d-1", "deadline-0d-1"]


# Each reminder type can be turned off, and the list is sorted by time.
def test_toggles_and_sorting():
    apps = [
        app_(1, Stage.saved, deadline=date(2026, 12, 28)),
        app_(2, Stage.interview, interview_at=datetime(2026, 12, 22, 12, 0)),
    ]
    assert all(r.kind == "deadline" for r in build_reminders(apps, NOW, IST, interviews=False))
    assert all(r.kind == "interview" for r in build_reminders(apps, NOW, IST, deadlines=False))
    rs = build_reminders(apps, NOW, IST)
    assert [r.fire_at for r in rs] == sorted(r.fire_at for r in rs)


# The endpoint returns the list.
def test_reminders_endpoint(client, auth_headers):
    soon = (datetime.now(timezone.utc) + timedelta(days=3)).replace(microsecond=0)
    deadline = (datetime.now(timezone.utc) + timedelta(days=10)).date()
    client.post(
        "/applications",
        json={"company": "Nova", "position": "Intern", "stage": "interview", "interview_at": soon.isoformat()},
        headers=auth_headers,
    )
    client.post(
        "/applications",
        json={"company": "Ege", "position": "Intern", "deadline": deadline.isoformat()},
        headers=auth_headers,
    )

    r = client.get("/reminders", params={"tz": "Europe/Istanbul"}, headers=auth_headers)
    assert r.status_code == 200
    kinds = [x["kind"] for x in r.json()]
    assert kinds.count("interview") == 2 and kinds.count("deadline") == 3
    assert r.json()[0]["title"].startswith("Interview tomorrow")

    only = client.get("/reminders", params={"deadlines": "false"}, headers=auth_headers).json()
    assert {x["kind"] for x in only} == {"interview"}
    assert client.get("/reminders", params={"tz": "Mars/Base"}, headers=auth_headers).status_code == 422
    assert client.get("/reminders").status_code == 401


# The notifications screen can also show recent reminders.
def test_recent_reminders_for_the_in_app_list():
    apps = [app_(1, Stage.saved, deadline=date(2026, 12, 20))]  # deadline was yesterday
    assert build_reminders(apps, NOW, IST) == []
    recent = build_reminders(apps, NOW, IST, past=timedelta(days=7))
    assert [r.id for r in recent] == ["deadline-3d-1", "deadline-1d-1", "deadline-0d-1"]
    assert [r.id for r in build_reminders(apps, NOW, IST, past=timedelta(days=2))] == ["deadline-0d-1"]


# past_days adds the reminders of the last days.
def test_past_days_parameter(client, auth_headers):
    yesterday = (datetime.now(timezone.utc) - timedelta(days=1)).date()
    client.post("/applications", json={"company": "Ege", "position": "Intern", "deadline": yesterday.isoformat()}, headers=auth_headers)
    assert client.get("/reminders", headers=auth_headers).json() == []
    assert len(client.get("/reminders", params={"past_days": 7}, headers=auth_headers).json()) == 3
    assert client.get("/reminders", params={"past_days": 99}, headers=auth_headers).status_code == 422
