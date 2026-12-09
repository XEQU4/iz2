"""When a role was seen in the sources: collection dates, never an appointment date.

* ``observed_since`` is the earlier of the first retrieval that showed the role
  and the update date of a source record that already showed it
  (``source_updated_on``); ``observed_since_basis`` says which.
* ``observed_last`` is the latest retrieval that still showed a current role, or
  the retrieval that no longer showed an inactive one (``observed_ended``).

Legacy imports carry no retrieval time and yield no window. Business dates use
the project time zone (Asia/Qyzylorda).
"""
from django.utils import timezone


def _day(moment):
    return timezone.localdate(moment) if moment else None


def role_window(role):
    if role.source == 'legacy':
        return {'observed_since': None, 'observed_since_basis': None, 'observed_last': None, 'observed_ended': False}
    collected = _day(role.observed_from)
    record = getattr(role, 'source_updated_on', None)
    since = min((day for day in (collected, record) if day), default=None)
    basis = None if since is None else ('source_record' if record and record == since and record != collected
                                        else 'collection')
    if role.is_current:
        observation = role.source_observation
        seen = [day for day in (collected, _day(observation.observed_at) if observation else None) if day]
        last, ended = max(seen, default=None), False
    else:
        last, ended = _day(role.observed_until), role.observed_until is not None
    return {'observed_since': since, 'observed_since_basis': basis, 'observed_last': last, 'observed_ended': ended}


def merge_windows(windows):
    """One company card: the earliest start and, for a current card, the latest confirmation."""
    windows = [window for window in windows if window['observed_since'] or window['observed_last']]
    if not windows:
        return role_window_empty()
    first = min((window for window in windows if window['observed_since']),
                key=lambda window: window['observed_since'], default=None)
    current = [window for window in windows if not window['observed_ended']]
    pool = current or windows
    return {'observed_since': first['observed_since'] if first else None,
            'observed_since_basis': first['observed_since_basis'] if first else None,
            'observed_last': max((window['observed_last'] for window in pool if window['observed_last']), default=None),
            'observed_ended': not current}


def role_window_empty():
    return {'observed_since': None, 'observed_since_basis': None, 'observed_last': None, 'observed_ended': False}
