"""Date/time helpers — every timestamp stored as an ISO STRING so BSON never
hands back naive datetimes (the classic aware/naive TypeError trap)."""

from datetime import date, datetime, timedelta, timezone

from lib.dates import today_iso


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def today() -> date:
    return date.fromisoformat(today_iso())


def days_until(iso_date: str) -> int:
    try:
        return (date.fromisoformat(iso_date[:10]) - today()).days
    except (ValueError, TypeError):
        return 0


def month_label(d: date | None = None) -> str:
    d = d or today()
    return d.strftime("%b %Y")


def add_months(d: date, n: int) -> date:
    month = d.month - 1 + n
    year = d.year + month // 12
    month = month % 12 + 1
    return d.replace(year=year, month=month)


def next_due_date(anchor_day: int = 25) -> str:
    """The 25th of the current month, or of next month once today has passed it."""
    t = today()
    candidate = t.replace(day=min(anchor_day, 28))
    if t.day > anchor_day:
        candidate = add_months(candidate, 1)
    return candidate.isoformat()


def last_n_month_labels(n: int) -> list[str]:
    """Oldest -> current month labels, e.g. ['Jul 2025', ..., 'Dec 2025']."""
    t = today()
    return [month_label(add_months(t.replace(day=1), i - n + 1)) for i in range(n)]


def label_to_year_month(label: str) -> tuple[int, int]:
    d = datetime.strptime(label, "%b %Y")
    return d.year, d.month
