"""Self-service registration, email confirmation and password reset.

POST session/register/ creates an active account from a username, an email and
one password, signs it in at once and emails a confirmation link. Until that
link is opened the account sits in the "unconfirmed email" group; nothing is
blocked, the profile only marks the address as unconfirmed. A taken username or
address gets one combined answer (and the owner of a taken address is told by
email), so the form does not say which of the two exists. Quotas limit attempts
per address (api_register) and created accounts per address and per /24 or /64
network (api_register_address, api_register_network).

POST session/confirm/ marks the address confirmed (single use: confirming
changes the token's hash input). POST account/email/confirm/ resends the link.

POST session/password-reset/ answers the same for every address and emails a
link only to an active account with that address. POST
session/password-reset/confirm/ sets a new password from that link: it expires
after PASSWORD_RESET_LINK_SECONDS and stops working once the password changes.
"""
import logging

from django.conf import settings
from django.contrib.auth import get_user_model, login
from django.contrib.auth.models import Group
from django.contrib.auth.tokens import PasswordResetTokenGenerator
from django.db import IntegrityError, transaction
from django.utils.crypto import constant_time_compare, salted_hmac
from django.utils.encoding import force_bytes, force_str
from django.utils.http import base36_to_int, urlsafe_base64_decode, urlsafe_base64_encode
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import Throttled
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from . import mail
from .accounts import password_value, username_value
from .auth import LoginSessionAuthentication, SessionSerializer, session_result
from .common import ApiError, ApiView, StrictSerializer
from .throttling import (AuthenticationThrottle, ThrottleUnavailable, client_address, record_registration,
                         registration_wait)

security_log = logging.getLogger('iz2.security')
UNCONFIRMED_GROUP = 'iz2-pending-email-confirmation'
REGISTRATION_CONFLICT = ('This username or email cannot be used. If you already have an account, '
                         'sign in or reset your password.')
RESET_MESSAGE = ('If an account uses this address, we have sent it a link to choose a new password. '
                 'The link works once, for one hour.')
RESEND_MESSAGE = 'If your address still needs confirming, we have sent a new link.'
LANGUAGE_FIELD = serializers.ChoiceField(choices=list(mail.LANGUAGES), required=False)


class ConfirmationTokens(PasswordResetTokenGenerator):
    key_salt = 'apps.api.registration.ConfirmationTokens'

    def _make_hash_value(self, user, timestamp, unconfirmed=None):
        # Confirming removes the group membership, so a used link stops working.
        state = is_unconfirmed(user) if unconfirmed is None else unconfirmed
        return f'{user.pk}{user.email}{state}{timestamp}'

    def issued_while_unconfirmed(self, user, token):
        """True for a genuine link this account was sent, whatever its age or later use.

        Lets the holder of a real link hear "already confirmed" or "expired"; a
        made-up uid or token learns nothing about the account.
        """
        try:
            stamp_b36, _ = str(token).split('-')
            stamp = base36_to_int(stamp_b36)
        except ValueError:
            return False
        for secret in [self.secret, *self.secret_fallbacks]:
            digest = salted_hmac(self.key_salt, self._make_hash_value(user, stamp, unconfirmed=True),
                                 secret=secret, algorithm=self.algorithm).hexdigest()[::2]
            if constant_time_compare(f'{stamp_b36}-{digest}', token):
                return True
        return False


class ResetTokens(PasswordResetTokenGenerator):
    """Django's reset token (bound to the password hash and last sign-in), with a short life."""
    key_salt = 'apps.api.registration.ResetTokens'

    def check_token(self, user, token):
        if not super().check_token(user, token):
            return False
        age = self._num_seconds(self._now()) - base36_to_int(token.split('-')[0])
        return age <= settings.PASSWORD_RESET_LINK_SECONDS


confirmation_tokens = ConfirmationTokens()
reset_tokens = ResetTokens()


class RegisterSerializer(StrictSerializer):
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(min_length=8, max_length=128, trim_whitespace=False, write_only=True)
    language = LANGUAGE_FIELD

    def validate_username(self, value):
        return username_value(value)

    def validate_email(self, value):
        return value.strip().lower()

    def validate(self, attrs):
        candidate = get_user_model()(username=attrs['username'], email=attrs['email'])
        password_value(attrs['password'], candidate, 'password')
        return attrs


class DetailSerializer(serializers.Serializer):
    detail = serializers.CharField()


class LinkSerializer(StrictSerializer):
    uid = serializers.CharField(max_length=64)
    token = serializers.CharField(max_length=128)


class ResendLinkSerializer(LinkSerializer):
    language = LANGUAGE_FIELD


class ResetRequestSerializer(StrictSerializer):
    email = serializers.EmailField(max_length=254)
    language = LANGUAGE_FIELD


class ResetConfirmSerializer(LinkSerializer):
    password = serializers.CharField(min_length=8, max_length=128, trim_whitespace=False, write_only=True)


class EmptySerializer(StrictSerializer):
    language = LANGUAGE_FIELD


def unconfirmed_group():
    return Group.objects.get_or_create(name=UNCONFIRMED_GROUP)[0]


def is_unconfirmed(user):
    return user.groups.filter(name=UNCONFIRMED_GROUP).exists()


def uid_of(user):
    return urlsafe_base64_encode(force_bytes(user.pk))


def user_from_uid(value):
    User = get_user_model()
    try:
        return User.objects.get(pk=int(force_str(urlsafe_base64_decode(value))))
    except (TypeError, ValueError, OverflowError, User.DoesNotExist):
        return None


def site_link(request, path):
    """An absolute link for an email: SITE_URL, else the request's own (validated) host."""
    return settings.SITE_URL + path if settings.SITE_URL else request.build_absolute_uri(path)


def send_confirmation(request, user, language):
    link = site_link(request, f'/app/confirm?uid={uid_of(user)}&token={confirmation_tokens.make_token(user)}')
    return mail.send('confirm', user.email, language, link, username=user.get_username(),
                     days=settings.PASSWORD_RESET_TIMEOUT // 86400)


class RegisterView(ApiView):
    permission_classes = [AllowAny]
    authentication_classes = [LoginSessionAuthentication]
    throttle_classes = [AuthenticationThrottle]
    throttle_scope = 'api_register'

    @extend_schema(summary='Create an account', request=RegisterSerializer, responses={201: SessionSerializer},
        description='Creates an ordinary account from a username, email and password and signs it in. A '
        'confirmation link is emailed; the account works before it is opened. A taken username or email gets '
        'one combined 400 answer. Requires anonymous CSRF bootstrap.')
    def post(self, request):
        if request.user.is_authenticated:
            raise ApiError('already_authenticated', 'Sign out before creating another account.', 409)
        # Checked before the form is read, so a reached limit answers alike for free and taken names.
        try:
            wait = registration_wait(request)
        except ThrottleUnavailable:
            raise ApiError('authentication_unavailable',
                           'Account access is temporarily unavailable. Please try again shortly.', 503) from None
        if wait:
            security_log.warning('registration_limited address=%s', client_address(request))
            raise Throttled(wait=wait)
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        language = data.get('language') or mail.request_language(request)
        User = get_user_model()
        owner = User.objects.filter(email__iexact=data['email']).first()
        if owner is None and not User.objects.filter(username__iexact=data['username']).exists():
            try:
                with transaction.atomic():
                    user = User.objects.create_user(username=data['username'], email=data['email'],
                        password=data['password'], is_staff=False, is_superuser=False)
                    user.groups.add(unconfirmed_group())
            except IntegrityError:
                user = None  # a concurrent registration took the name or address
            if user is not None:
                record_registration(request)
                login(request._request, user, backend='apps.api.backends.UsernameOrEmailBackend')
                request.user = user
                send_confirmation(request, user, language)
                security_log.info('registration_created user=%s address=%s', user.pk, client_address(request))
                return Response(session_result(request), status=201, headers={'Cache-Control': 'no-store'})
        if owner is not None:
            mail.send('address_in_use', owner.email, language, site_link(request, '/app/reset-password'))
        security_log.info('registration_refused address=%s', client_address(request))
        raise ApiError('registration_unavailable', REGISTRATION_CONFLICT, 400)


class ConfirmView(ApiView):
    permission_classes = [AllowAny]
    authentication_classes = [LoginSessionAuthentication]
    throttle_classes = [AuthenticationThrottle]
    throttle_scope = 'api_confirm'

    @extend_schema(summary='Confirm an account email', request=LinkSerializer, responses=SessionSerializer,
        description='Marks the email of the account named by the emailed link as confirmed. It does not sign '
        'anyone in; the answer is the caller\'s current session. A genuine link that was already used answers '
        '409 already_confirmed, a genuine expired one 400 confirmation_expired; anything else 400 '
        'confirmation_invalid.')
    def post(self, request):
        serializer = LinkSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = user_from_uid(serializer.validated_data['uid'])
        token = serializer.validated_data['token']
        genuine = user is not None and confirmation_tokens.issued_while_unconfirmed(user, token)
        if genuine and not is_unconfirmed(user):
            raise ApiError('already_confirmed', 'This email is already confirmed.', 409)
        if genuine and not confirmation_tokens.check_token(user, token):
            raise ApiError('confirmation_expired', 'This confirmation link has expired.', 400)
        if not genuine:
            security_log.warning('confirmation_rejected address=%s', client_address(request))
            raise ApiError('confirmation_invalid', 'This confirmation link is invalid or has expired.', 400)
        user.groups.remove(unconfirmed_group())
        security_log.info('email_confirmed user=%s', user.pk)
        return Response(session_result(request), headers={'Cache-Control': 'no-store'})


class ResendConfirmationView(ApiView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthenticationThrottle]
    throttle_scope = 'api_confirm_mail'

    @extend_schema(summary='Send the confirmation link again', request=EmptySerializer,
        responses={202: DetailSerializer}, description='Emails a new confirmation link to the signed-in '
        'account when its address is not confirmed yet.')
    def post(self, request):
        serializer = EmptySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = request.user
        if is_unconfirmed(user):
            send_confirmation(request, user, serializer.validated_data.get('language') or mail.request_language(request))
        return Response({'detail': RESEND_MESSAGE}, status=202,
                        headers={'Cache-Control': 'no-store'})


class ResendFromLinkView(ApiView):
    permission_classes = [AllowAny]
    authentication_classes = [LoginSessionAuthentication]
    throttle_classes = [AuthenticationThrottle]
    throttle_scope = 'api_confirm_mail'

    @extend_schema(summary='Send a new confirmation link from an old one', request=ResendLinkSerializer,
        responses={202: DetailSerializer}, description='For a visitor who is not signed in: when the old link is '
        'genuine (even expired) and the address is still unconfirmed, a new link goes to the account\'s email. '
        'Always answers the same. Requires anonymous CSRF bootstrap.')
    def post(self, request):
        serializer = ResendLinkSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user = user_from_uid(data['uid'])
        if (user is not None and user.is_active and is_unconfirmed(user)
                and confirmation_tokens.issued_while_unconfirmed(user, data['token'])):
            send_confirmation(request, user, data.get('language') or mail.request_language(request))
            security_log.info('confirmation_resent user=%s', user.pk)
        return Response({'detail': RESEND_MESSAGE}, status=202, headers={'Cache-Control': 'no-store'})


class PasswordResetRequestView(ApiView):
    permission_classes = [AllowAny]
    authentication_classes = [LoginSessionAuthentication]
    throttle_classes = [AuthenticationThrottle]
    throttle_scope = 'api_password_reset'

    @extend_schema(summary='Request a password-reset link', request=ResetRequestSerializer,
        responses={202: DetailSerializer}, description='Always answers the same. An active account with this '
        'email receives a single-use link that expires after one hour. Requires anonymous CSRF bootstrap.')
    def post(self, request):
        serializer = ResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data['email'].strip()
        language = serializer.validated_data.get('language') or mail.request_language(request)
        for user in get_user_model().objects.filter(email__iexact=email, is_active=True)[:1]:
            link = site_link(request, f'/app/reset-password?uid={uid_of(user)}&token={reset_tokens.make_token(user)}')
            mail.send('reset', user.email, language, link, username=user.get_username(),
                      minutes=settings.PASSWORD_RESET_LINK_SECONDS // 60)
        security_log.info('password_reset_requested address=%s', client_address(request))
        return Response({'detail': RESET_MESSAGE}, status=202, headers={'Cache-Control': 'no-store'})


class PasswordResetConfirmView(ApiView):
    permission_classes = [AllowAny]
    authentication_classes = [LoginSessionAuthentication]
    throttle_classes = [AuthenticationThrottle]
    throttle_scope = 'api_confirm'

    @extend_schema(summary='Set a new password from a reset link', request=ResetConfirmSerializer,
        responses=SessionSerializer, description='Sets the new password, ends the account\'s other sessions, '
        'confirms its email and signs in here. An invalid, used or expired link gets one error.')
    def post(self, request):
        serializer = ResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user = user_from_uid(data['uid'])
        if user is None or not user.is_active or not reset_tokens.check_token(user, data['token']):
            security_log.warning('password_reset_rejected address=%s', client_address(request))
            raise ApiError('reset_link_invalid', 'This password-reset link is invalid or has expired.', 400)
        password_value(data['password'], user, 'password')
        with transaction.atomic():
            user.set_password(data['password'])
            user.save(update_fields=['password'])
            # The link reached this address, which confirms it.
            user.groups.remove(unconfirmed_group())
        # The new password hash ends every other session of this account.
        login(request._request, user, backend='apps.api.backends.UsernameOrEmailBackend')
        request.user = user
        security_log.info('password_reset_done user=%s', user.pk)
        return Response(session_result(request), headers={'Cache-Control': 'no-store'})
