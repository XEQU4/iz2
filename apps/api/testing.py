"""Test helper: data routes need a signed-in account (apps.core.access, DRF permissions)."""
from django.contrib.auth import get_user_model


def sign_in(client, *, staff=False):
    """Sign the test client in as an ordinary (or staff) account and return it."""
    User = get_user_model()
    name = 'synthetic-staff' if staff else 'synthetic-reader'
    user = User.objects.filter(username=name).first() or User.objects.create_user(
        name, f'{name}@example.invalid', 'Synthetic-pass-123', is_staff=staff)
    client.force_login(user)
    return user
