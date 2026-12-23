"""The current account's signed-in sessions, read from Django's session store.

A session records only a coarse device label ("Chrome on Windows"), the time
of sign-in and a last-activity time rounded to a few minutes. No IP address or
full user-agent string is kept, and session keys never leave the server: the
API names a session by a keyed hash.
"""
import re
from datetime import timedelta
from importlib import import_module

from django.conf import settings
from django.contrib.auth import HASH_SESSION_KEY, SESSION_KEY
from django.contrib.auth.signals import user_logged_in
from django.contrib.sessions.models import Session
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from django.utils.dateparse import parse_datetime
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .common import ApiError, ApiView
from .throttling import AuthenticationThrottle

DEVICE_KEY = 'iz2_device'
SIGNED_IN_KEY = 'iz2_signed_in'
SEEN_KEY = 'iz2_seen'
SEEN_INTERVAL = timedelta(minutes=5)
MAX_SCANNED = 5000

BROWSERS = (('Edg/', 'Edge'), ('OPR/', 'Opera'), ('YaBrowser/', 'Yandex Browser'), ('Firefox/', 'Firefox'),
            ('Chrome/', 'Chrome'), ('Safari/', 'Safari'))
SYSTEMS = (('Windows', 'Windows'), ('iPhone', 'iOS'), ('iPad', 'iPadOS'), ('Android', 'Android'),
           ('Mac OS X', 'macOS'), ('Linux', 'Linux'))


def device_label(user_agent):
    """A coarse, non-identifying label such as "Chrome on Windows"."""
    text = user_agent if isinstance(user_agent, str) else ''
    browser = next((name for marker, name in BROWSERS if marker in text), None)
    system = next((name for marker, name in SYSTEMS if marker in text), None)
    if browser and system:
        return f'{browser} on {system}'
    return browser or system or 'Unknown device'


def record_sign_in(sender, request, user, **kwargs):
    session = getattr(request, 'session', None)
    if session is None:
        return
    now = timezone.now().isoformat()
    session[DEVICE_KEY] = device_label(request.META.get('HTTP_USER_AGENT'))
    session[SIGNED_IN_KEY] = now
    session[SEEN_KEY] = now


user_logged_in.connect(record_sign_in, dispatch_uid='iz2-record-sign-in')


class SessionActivityMiddleware:
    """Note the last activity of a signed-in session, at most every few minutes."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        user = getattr(request, 'user', None)
        session = getattr(request, 'session', None)
        if user is not None and user.is_authenticated and session is not None and session.session_key:
            seen = parse_datetime(session.get(SEEN_KEY) or '')
            now = timezone.now()
            if seen is None or now - seen >= SEEN_INTERVAL:
                # SessionMiddleware saves the modified session on the way out.
                session[SEEN_KEY] = now.isoformat()
                session.setdefault(DEVICE_KEY, device_label(request.META.get('HTTP_USER_AGENT')))
        return response


def public_id(session_key):
    return salted_hmac('iz2.account-session', session_key, algorithm='sha256').hexdigest()[:24]


def _store():
    if settings.SESSION_ENGINE != 'django.contrib.sessions.backends.db':
        raise ApiError('sessions_unavailable', 'Session listing needs the database session store.', 503)
    return import_module(settings.SESSION_ENGINE).SessionStore


def account_sessions(user):
    """Unexpired sessions that still authenticate this user (password changes end the rest)."""
    store = _store()
    auth_hash = user.get_session_auth_hash()
    found = []
    rows = Session.objects.filter(expire_date__gt=timezone.now()).order_by('-expire_date')[:MAX_SCANNED]
    for row in rows.iterator():
        data = store().decode(row.session_data)
        if str(data.get(SESSION_KEY)) != str(user.pk):
            continue
        if not constant_time_compare(data.get(HASH_SESSION_KEY) or '', auth_hash):
            continue
        found.append((row, data))
    return found


class AccountSessionSerializer(serializers.Serializer):
    id = serializers.CharField(help_text='Opaque handle; never the session key.')
    device = serializers.CharField(help_text='Coarse browser and system, such as "Chrome on Windows".')
    signed_in_at = serializers.DateTimeField(allow_null=True)
    last_active_at = serializers.DateTimeField(allow_null=True, help_text='Updated at most every five minutes.')
    expires_at = serializers.DateTimeField()
    current = serializers.BooleanField()


class RevokeResultSerializer(serializers.Serializer):
    revoked = serializers.IntegerField()


def _when(value):
    return parse_datetime(value) if isinstance(value, str) else None


class AccountSessionsView(ApiView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthenticationThrottle]
    throttle_scope = 'api_account'

    @extend_schema(summary='List your active sessions', responses=AccountSessionSerializer(many=True),
        description='Signed-in sessions of the current account, the current one first. Shows a coarse device '
        'label and times only; no IP addresses, user-agent strings or session keys.')
    def get(self, request):
        current = request.session.session_key
        items = [{'id': public_id(row.session_key), 'device': data.get(DEVICE_KEY) or 'Unknown device',
                  'signed_in_at': _when(data.get(SIGNED_IN_KEY)), 'last_active_at': _when(data.get(SEEN_KEY)),
                  'expires_at': row.expire_date, 'current': row.session_key == current}
                 for row, data in account_sessions(request.user)]
        items.sort(key=lambda item: (not item['current'], -(item['last_active_at'] or item['expires_at']).timestamp()))
        return Response(AccountSessionSerializer(items, many=True).data, headers={'Cache-Control': 'no-store'})


class RevokeOtherSessionsView(ApiView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthenticationThrottle]
    throttle_scope = 'api_account'

    @extend_schema(summary='Sign out other sessions', request=None, responses=RevokeResultSerializer,
        description='End every other signed-in session of the current account. This session stays signed in. '
        'Requires CSRF.')
    def post(self, request):
        if request.data:
            raise ApiError('validation_error', 'This request does not accept a body.')
        current = request.session.session_key
        keys = [row.session_key for row, _ in account_sessions(request.user) if row.session_key != current]
        revoked, _ = Session.objects.filter(session_key__in=keys).delete()
        return Response({'revoked': revoked}, headers={'Cache-Control': 'no-store'})
