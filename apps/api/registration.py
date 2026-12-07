"""Self-service registration with email confirmation and no account enumeration.

POST session/register/ answers the same 202 message whether the address and
username are free or not. What differs is the email that goes to the address:
  * free address and username: an inactive account is created, put in the
    pending group, and a single-use confirmation link is sent;
  * address of an account still awaiting confirmation: the link is sent again;
  * address of an existing account: a notice that someone tried to register
    with it; no account is created;
  * free address but a taken username: a note to choose another username.
POST session/confirm/ activates a pending account from that link. An account an
administrator disabled is not pending, so a link can never reactivate it.
"""
import logging
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model, login
from django.contrib.auth.models import Group
from django.contrib.auth.tokens import PasswordResetTokenGenerator
from django.core.mail import send_mail
from django.db import IntegrityError, transaction
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .accounts import RegisterSerializer
from .auth import LoginSessionAuthentication, SessionSerializer, session_result
from .common import ApiError, ApiView, StrictSerializer
from .throttling import AuthenticationThrottle, client_address

security_log = logging.getLogger('iz2.security')
PENDING_GROUP = 'iz2-pending-email-confirmation'
# An unconfirmed account stops holding its username and address after this.
PENDING_DAYS = 7
REGISTER_MESSAGE = ('If this address can be used, we have sent a message to it. '
                    'Follow the link in it to finish creating your account.')


class ConfirmationTokens(PasswordResetTokenGenerator):
    key_salt = 'apps.api.registration.ConfirmationTokens'

    def _make_hash_value(self, user, timestamp):
        # Activation changes is_active, so a used link stops working.
        return f'{user.pk}{user.password}{user.is_active}{user.email}{timestamp}'


tokens = ConfirmationTokens()


class RegisterResultSerializer(serializers.Serializer):
    detail = serializers.CharField()


class ConfirmSerializer(StrictSerializer):
    uid = serializers.CharField(max_length=64)
    token = serializers.CharField(max_length=128)


def pending_group():
    return Group.objects.get_or_create(name=PENDING_GROUP)[0]


def is_pending(user):
    return not user.is_active and user.groups.filter(name=PENDING_GROUP).exists()


def drop_stale_pending(username, email):
    """Free a username or address held by an account that was never confirmed."""
    cutoff = timezone.now() - timedelta(days=PENDING_DAYS)
    User = get_user_model()
    stale = User.objects.filter(is_active=False, last_login=None, groups__name=PENDING_GROUP,
                                date_joined__lt=cutoff).filter(username__iexact=username) | User.objects.filter(
        is_active=False, last_login=None, groups__name=PENDING_GROUP, date_joined__lt=cutoff, email__iexact=email)
    stale.distinct().delete()


def confirmation_link(request, user):
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    return request.build_absolute_uri(f'/app/confirm?uid={uid}&token={tokens.make_token(user)}')


def mail(to, subject, body):
    # A mail failure must not turn into a different answer for the caller.
    try:
        send_mail(subject, body, settings.DEFAULT_FROM_EMAIL, [to], fail_silently=False)
    except Exception:  # noqa: BLE001 - logged, never shown
        security_log.exception('registration_mail_failed')


def send_confirmation(request, user):
    mail(user.email, 'Confirm your IZ2 account',
         f'Hello {user.get_username()},\n\nConfirm your IZ2 account by opening this link within '
         f'{settings.PASSWORD_RESET_TIMEOUT // 86400} days:\n\n{confirmation_link(request, user)}\n\n'
         'If you did not create an account, ignore this message; nothing more will happen.\n')


class RegisterView(ApiView):
    permission_classes = [AllowAny]
    authentication_classes = [LoginSessionAuthentication]
    throttle_classes = [AuthenticationThrottle]
    throttle_scope = 'api_register'

    @extend_schema(summary='Request an account', request=RegisterSerializer, responses={202: RegisterResultSerializer},
        description='Starts registration and always answers with the same message, whether or not the email or '
        'username is already in use. The account is created inactive and activated from the emailed link '
        '(POST session/confirm/). Requires anonymous CSRF bootstrap.')
    def post(self, request):
        if request.user.is_authenticated:
            raise ApiError('already_authenticated', 'Sign out before creating another account.', 409)
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        username, email = data['username'], data['email']
        User = get_user_model()
        drop_stale_pending(username, email)
        owner = User.objects.filter(email__iexact=email).first()
        if owner is not None:
            if is_pending(owner):
                send_confirmation(request, owner)
            else:
                mail(owner.email, 'Someone tried to register with your address',
                     'Someone tried to create a new IZ2 account with this email address. No account was created.\n\n'
                     'If it was you, sign in with your existing account instead. If not, you can ignore this message.\n')
            outcome = 'address_in_use'
        elif User.objects.filter(username__iexact=username).exists():
            mail(email, 'Choose another IZ2 username',
                 'You asked for an IZ2 account, but the username you chose is already taken. No account was created.\n\n'
                 'Register again with a different username.\n')
            outcome = 'username_in_use'
        else:
            try:
                with transaction.atomic():
                    user = User.objects.create_user(username=username, email=email, password=data['password'],
                                                    is_active=False, is_staff=False, is_superuser=False)
                    user.groups.add(pending_group())
            except IntegrityError:
                # A concurrent registration took the name or address: same answer, no account.
                outcome = 'conflict'
            else:
                send_confirmation(request, user)
                outcome = 'created'
        security_log.info('registration outcome=%s address=%s', outcome, client_address(request))
        return Response({'detail': REGISTER_MESSAGE}, status=202, headers={'Cache-Control': 'no-store'})


class ConfirmView(ApiView):
    permission_classes = [AllowAny]
    authentication_classes = [LoginSessionAuthentication]
    throttle_classes = [AuthenticationThrottle]
    throttle_scope = 'api_confirm'

    @extend_schema(summary='Confirm an account email', request=ConfirmSerializer, responses=SessionSerializer,
        description='Activates the pending account named by the emailed link and signs it in. '
        'An invalid, used or expired link gets one generic error.')
    def post(self, request):
        serializer = ConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        User = get_user_model()
        try:
            pk = int(force_str(urlsafe_base64_decode(serializer.validated_data['uid'])))
            user = User.objects.get(pk=pk)
        except (TypeError, ValueError, OverflowError, User.DoesNotExist):
            user = None
        if user is None or not is_pending(user) or not tokens.check_token(user, serializer.validated_data['token']):
            security_log.warning('confirmation_rejected address=%s', client_address(request))
            raise ApiError('confirmation_invalid', 'This confirmation link is invalid or has expired.', 400)
        with transaction.atomic():
            user.is_active = True
            user.save(update_fields=['is_active'])
            user.groups.remove(pending_group())
        login(request._request, user, backend='apps.api.backends.UsernameOrEmailBackend')
        request.user = user
        security_log.info('registration_confirmed user=%s', user.pk)
        return Response(session_result(request), headers={'Cache-Control': 'no-store'})
