"""Source values that stand for "not stated" rather than a real fact."""
from datetime import date

# The Goszakup registry card prints 1970-01-01 (Unix time zero) when it has no
# certificate date. It is an empty value, not a registration on that day.
PLACEHOLDER_DATES = frozenset({date(1970, 1, 1)})


def real_date(value):
    """The date itself, or None when the source used a placeholder for an empty value."""
    return None if value in PLACEHOLDER_DATES else value
