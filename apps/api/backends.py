"""Sign in with a username, or with an email where a caller allows it.

Email sign-in is opt-in per call: only the API login view passes
``allow_email=True``. The Django admin and any other ``authenticate()`` caller
match the username alone, which keeps the admin's attack surface as before.
"""
from django.contrib.auth import get_user_model
from django.contrib.auth.backends import ModelBackend


def find_login_user(identifier, *, allow_email=True):
    """The one account an identifier names, or None.

    A username matches exactly, as Django stores it. Otherwise, if allowed, an
    identifier with "@" matches an email ignoring case. Usernames cannot
    contain "@", and emails are unique ignoring case, so at most one account
    can match.
    """
    if not isinstance(identifier, str):
        return None
    value = identifier.strip()
    if not value:
        return None
    User = get_user_model()
    user = User._default_manager.filter(**{User.USERNAME_FIELD: value}).first()
    if user is None and allow_email and '@' in value:
        matches = list(User._default_manager.filter(email__iexact=value)[:2])
        user = matches[0] if len(matches) == 1 else None
    return user


class UsernameOrEmailBackend(ModelBackend):
    """ModelBackend that also accepts an email when the caller passes allow_email=True."""

    def authenticate(self, request, username=None, password=None, allow_email=False, **kwargs):
        if username is None:
            username = kwargs.get(get_user_model().USERNAME_FIELD)
        if username is None or password is None:
            return None
        user = find_login_user(username, allow_email=allow_email is True)
        if user is None:
            # Run the password hasher once, as for a wrong password, so an
            # unknown account is not faster to reject (Django's own mitigation).
            get_user_model()().set_password(password)
            return None
        if user.check_password(password) and self.user_can_authenticate(user):
            return user
        return None
