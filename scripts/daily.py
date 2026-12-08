"""Eastern time without a time-zone database (used by the nightly job and Analytics' what-changed banner)."""

from datetime import date, datetime, timedelta, timezone
from datetime import time as clock


def eastern_now():
    """The time in New York without a time-zone database: EDT (-4) from the 2nd Sunday of March to the
    1st Sunday of November, otherwise EST (-5)."""
    utc = datetime.now(timezone.utc)

    def nth_sunday(month, n):
        d = date(utc.year, month, 1)
        d += timedelta(days=(6 - d.weekday()) % 7)
        return d + timedelta(weeks=n - 1)

    dst = (datetime.combine(nth_sunday(3, 2), clock(7), timezone.utc) <= utc
           < datetime.combine(nth_sunday(11, 1), clock(6), timezone.utc))
    return utc + timedelta(hours=-4 if dst else -5), ("EDT" if dst else "EST")
