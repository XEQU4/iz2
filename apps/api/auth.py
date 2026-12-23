"""Same-origin session bootstrap/login/logout for the React client."""
from django.contrib.auth import authenticate, login, logout
from django.middleware.csrf import get_token, rotate_token
from drf_spectacular.utils import extend_schema
import logging

from django.utils.crypto import salted_hmac
from rest_framework import serializers
from rest_framework.authentication import SessionAuthentication
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.exceptions import Throttled

from .backends import find_login_user
from .throttling import AuthenticationThrottle, ThrottleUnavailable, client_address, consume_auth_quota

from .common import ApiError, ApiView, StrictSerializer

security_log = logging.getLogger('iz2.security')


class SessionUserSerializer(serializers.Serializer):
    id = serializers.IntegerField(allow_null=True)
    username = serializers.CharField(allow_null=True)
    email = serializers.CharField(allow_null=True, allow_blank=True)
    email_confirmed = serializers.BooleanField(allow_null=True)
    role = serializers.ChoiceField(choices=['anonymous', 'user', 'staff'])


class CapabilitiesSerializer(serializers.Serializer):
    can_save_views = serializers.BooleanField()
    can_start_jobs = serializers.BooleanField()


class SessionSerializer(serializers.Serializer):
    user = SessionUserSerializer()
    csrf_token = serializers.CharField()
    capabilities = CapabilitiesSerializer()


class LoginSerializer(StrictSerializer):
    username = serializers.CharField(max_length=254, help_text='Username, or the account email (any letter case).')
    password = serializers.CharField(max_length=128, trim_whitespace=False, write_only=True)


def session_result(request):
    user = request.user
    authenticated = user.is_authenticated
    return {'user': {'id': user.pk if authenticated else None,
        'username': user.get_username() if authenticated else None,
        'email': user.email if authenticated else None,
        'email_confirmed': (not user.groups.filter(name='iz2-pending-email-confirmation').exists())
        if authenticated else None,
        'role': 'staff' if authenticated and user.is_staff else 'user' if authenticated else 'anonymous'},
        'csrf_token': get_token(request._request),
        'capabilities': {'can_save_views': bool(authenticated),
            'can_start_jobs': bool(authenticated and user.is_staff)}}


class LoginSessionAuthentication(SessionAuthentication):
    def authenticate(self, request):
        # Standard SessionAuthentication skips CSRF for anonymous users; login must not.
        self.enforce_csrf(request)
        return super().authenticate(request)


class SessionView(ApiView):
    permission_classes = [AllowAny]
    @extend_schema(summary='Read session and CSRF token', responses=SessionSerializer, description='Get current role and a CSRF token. '
        'The response sets a csrftoken cookie. Send X-CSRFToken and session cookies on writes.')
    def get(self, request):
        return Response(session_result(request), headers={'Cache-Control': 'no-store'})


class LoginView(ApiView):
    permission_classes = [AllowAny]
    authentication_classes = [LoginSessionAuthentication]
    throttle_classes = [AuthenticationThrottle]
    throttle_scope = 'api_login'

    @extend_schema(summary='Sign in', request=LoginSerializer, responses=SessionSerializer, description='CSRF-protected '
        'Django session login with a username or email. Bootstrap CSRF with GET /api/v1/session/ first.')
    def post(self, request):
        data = LoginSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        identifier = data.validated_data['username']
        account = find_login_user(identifier)
        # Every attempt also counts against one per-account quota, named by the resolved
        # username (or the typed text when nothing matches), so switching between a
        # username and its email does not double the allowance. It runs for every
        # attempt, so its cost does not reveal whether an account exists.
        try:
            wait = consume_auth_quota(request, 'api_login',
                account.get_username() if account is not None else identifier,
                include_address=False, kind='account')
        except ThrottleUnavailable:
            raise ApiError('authentication_unavailable',
                'Account access is temporarily unavailable. Please try again shortly.', 503) from None
        if wait:
            raise Throttled(wait=wait)
        user = authenticate(request=request._request, allow_email=True, **data.validated_data)
        if user is None:
            # Logged without the typed name or password: a short keyed digest groups repeats.
            security_log.warning('login_failed address=%s account=%s', client_address(request),
                                 salted_hmac('iz2-login-log', identifier.strip().casefold()).hexdigest()[:12])
            # One message for an unknown account, a wrong password and an unconfirmed
            # or disabled account: no account enumeration.
            raise ApiError('invalid_credentials', 'Invalid username, email or password.', 403)
        login(request._request, user)
        # Refresh DRF request user after Django rotates the login session/CSRF secret.
        request.user = user
        return Response(session_result(request), headers={'Cache-Control': 'no-store'})


class LogoutView(ApiView):
    permission_classes = [IsAuthenticated]

    @extend_schema(summary='Sign out', request=None, responses={204: None}, description='End this authenticated session. '
        'Requires CSRF. Bootstrap again before a subsequent login.')
    def post(self, request):
        if request.data:
            raise ApiError('validation_error', 'Logout does not accept a request body.')
        logout(request._request)
        rotate_token(request._request)
        return Response(status=204, headers={'Cache-Control': 'no-store'})
