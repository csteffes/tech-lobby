"""Quarter IDs shared by the archive reader and snapshot builder."""
from __future__ import annotations

import os
import re
from datetime import date, datetime, timedelta, timezone

QUARTERS = ("first_quarter", "second_quarter", "third_quarter", "fourth_quarter")
ORDINALS = ("1st", "2nd", "3rd", "4th")


def as_of():
    return date.fromisoformat(os.environ["INPUT_AS_OF"]) if os.getenv("INPUT_AS_OF") else datetime.now(timezone.utc).date()


def calendar(through=None, today=None):
    """Use the same supported range in every step. Never publish a quarter before close.

    A release runner can pass the last *validated* period to hold a candidate
    release back. By default leave a week after the regular filing deadline.
    """
    today = today or as_of()
    through = through or os.getenv("LOBBIED_THROUGH")
    if through and not re.fullmatch(r"\d{4}-q[1-4]", through):
        raise ValueError("LOBBIED_THROUGH must have the form YYYY-qN")
    periods = []
    for year in range(2025, today.year + 1):
        for n, key in enumerate(QUARTERS, 1):
            pid = f"{year}-q{n}"
            due = date(year + (n == 4), n * 3 % 12 + 1, 20)
            while due.weekday() >= 5 or (due.month == 1 and due.weekday() == 0 and due.day <= 21):
                due += timedelta(days=1)
            if today < due or (through and pid > through) or (not through and today < due + timedelta(days=7)):
                continue
            periods.append((pid, year, key, f"{year} Q{n}"))
    if not periods or (through and periods[-1][0] != through):
        raise ValueError("Requested LDA period is not eligible for release")
    return periods
